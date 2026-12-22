/**
 * Neon Serverless Postgres HTTP Helper (Zero dependencies)
 * Uses process.env.DATABASE_URL / POSTGRES_URL injected by Vercel Neon integration.
 */

const ALLOWED_TABLES = new Set([
  'usuarios',
  'cnhs',
  'atestados',
  'recargas',
  'exames',
  'configuracoes',
  'ips_bloqueados',
  'atividades',
  'indicacoes'
]);

const DEFAULT_PK = {
  configuracoes: 'chave'
};

function getConnectionString() {
  const conn = process.env.DATABASE_URL || process.env.POSTGRES_URL || process.env.DATABASE_URL_UNPOOLED || '';
  if (!conn) {
    throw new Error('DATABASE_URL não configurada nas variáveis de ambiente.');
  }
  return conn;
}

function getNeonHttpUrl(conn) {
  const parsed = new URL(conn);
  return `https://${parsed.hostname}/sql`;
}

async function neonQuery(query, params = []) {
  const conn = getConnectionString();
  const httpUrl = getNeonHttpUrl(conn);

  const res = await fetch(httpUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Neon-Connection-String': conn
    },
    body: JSON.stringify({ query, params })
  });

  const text = await res.text();
  let json;
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    throw new Error(`Erro Neon HTTP ${res.status}: ${text.slice(0, 200)}`);
  }

  if (!res.ok) {
    const err = new Error(json.message || `Erro Neon HTTP ${res.status}`);
    err.code = json.code || String(res.status);
    err.detail = json.detail || '';
    throw err;
  }

  return {
    rows: Array.isArray(json.rows) ? json.rows : [],
    rowCount: typeof json.rowCount === 'number' ? json.rowCount : (Array.isArray(json.rows) ? json.rows.length : 0)
  };
}

function sanitizeIdent(name) {
  const clean = String(name || '').trim();
  if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(clean)) {
    throw new Error(`Identificador inválido: ${clean}`);
  }
  return `"${clean}"`;
}

function parseFilterExpr(col, expr, params) {
  const ident = sanitizeIdent(col);
  const str = String(expr);

  if (str.startsWith('not.')) {
    const innerExpr = str.slice(4);
    if (innerExpr.startsWith('is.')) {
      const val = innerExpr.slice(3).toLowerCase();
      if (val === 'null') return `${ident} IS NOT NULL`;
      if (val === 'true') return `${ident} IS NOT TRUE`;
      if (val === 'false') return `${ident} IS NOT FALSE`;
      throw new Error(`Valor NOT IS inválido: ${val}`);
    }
    const innerSql = parseFilterExpr(col, innerExpr, params);
    return `NOT (${innerSql})`;
  }

  if (str.startsWith('eq.')) {
    params.push(str.slice(3));
    return `${ident} = $${params.length}`;
  }
  if (str.startsWith('neq.')) {
    params.push(str.slice(4));
    return `${ident} <> $${params.length}`;
  }
  if (str.startsWith('ilike.')) {
    params.push(str.slice(6).replace(/\*/g, '%'));
    return `${ident} ILIKE $${params.length}`;
  }
  if (str.startsWith('like.')) {
    params.push(str.slice(5).replace(/\*/g, '%'));
    return `${ident} LIKE $${params.length}`;
  }
  if (str.startsWith('gte.')) {
    params.push(str.slice(4));
    return `${ident} >= $${params.length}`;
  }
  if (str.startsWith('gt.')) {
    params.push(str.slice(3));
    return `${ident} > $${params.length}`;
  }
  if (str.startsWith('lte.')) {
    params.push(str.slice(4));
    return `${ident} <= $${params.length}`;
  }
  if (str.startsWith('lt.')) {
    params.push(str.slice(3));
    return `${ident} < $${params.length}`;
  }
  if (str.startsWith('is.')) {
    const val = str.slice(3).toLowerCase();
    if (val === 'null') return `${ident} IS NULL`;
    if (val === 'true') return `${ident} IS TRUE`;
    if (val === 'false') return `${ident} IS FALSE`;
    throw new Error(`Valor IS inválido: ${val}`);
  }
  if (str.startsWith('in.(') && str.endsWith(')')) {
    const inner = str.slice(4, -1);
    if (!inner) return 'FALSE';
    const items = inner.split(',').map(v => v.trim().replace(/^"(.*)"$/, '$1'));
    const placeholders = items.map(v => {
      params.push(v);
      return `$${params.length}`;
    });
    return `${ident} IN (${placeholders.join(', ')})`;
  }

  params.push(str);
  return `${ident} = $${params.length}`;
}

function splitTopLevelCommas(inner) {
  const parts = [];
  let current = '';
  let depth = 0;
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i];
    if (ch === '(') depth++;
    else if (ch === ')') depth--;
    if (ch === ',' && depth === 0) {
      if (current.trim()) parts.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

function parseLogicGroup(logicStr, joiner, params) {
  let inner = String(logicStr || '').trim();
  if (inner.startsWith('(') && inner.endsWith(')')) {
    inner = inner.slice(1, -1);
  }
  if (!inner) return null;

  const parts = splitTopLevelCommas(inner);
  const clauses = parts.map(part => {
    if (/^and\s*\(/i.test(part) && part.endsWith(')')) {
      return parseLogicGroup(part.slice(part.indexOf('(')), 'AND', params);
    }
    if (/^or\s*\(/i.test(part) && part.endsWith(')')) {
      return parseLogicGroup(part.slice(part.indexOf('(')), 'OR', params);
    }
    const dotIdx = part.indexOf('.');
    if (dotIdx <= 0) throw new Error(`Expressão lógica inválida: ${part}`);
    const col = part.slice(0, dotIdx);
    const expr = part.slice(dotIdx + 1);
    return parseFilterExpr(col, expr, params);
  }).filter(Boolean);

  return clauses.length ? `(${clauses.join(` ${joiner} `)})` : null;
}

function buildWhere(queryParams, params) {
  const reserved = new Set(['table', 'select', 'order', 'limit', 'offset', 'on_conflict']);
  const clauses = [];

  for (const [key, rawVal] of Object.entries(queryParams || {})) {
    if (reserved.has(key)) continue;
    const values = Array.isArray(rawVal) ? rawVal : [rawVal];
    for (const val of values) {
      if (val === undefined || val === null) continue;
      if (key === 'or') {
        const orClause = parseLogicGroup(val, 'OR', params);
        if (orClause) clauses.push(orClause);
      } else if (key === 'and') {
        const andClause = parseLogicGroup(val, 'AND', params);
        if (andClause) clauses.push(andClause);
      } else {
        clauses.push(parseFilterExpr(key, val, params));
      }
    }
  }

  return clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
}

function buildSelectCols(selectParam) {
  if (!selectParam || selectParam === '*') return '*';
  return String(selectParam)
    .split(',')
    .map(c => c.trim())
    .filter(Boolean)
    .map(c => (c === '*' ? '*' : sanitizeIdent(c)))
    .join(', ');
}

function buildOrderBy(orderParam) {
  if (!orderParam) return '';
  const parts = String(orderParam)
    .split(',')
    .map(p => p.trim())
    .filter(Boolean)
    .map(p => {
      const segs = p.split('.');
      const col = sanitizeIdent(segs[0]);
      const dir = (segs[1] || 'asc').toLowerCase() === 'desc' ? 'DESC' : 'ASC';
      const nulls = segs[2] === 'nullsfirst' ? ' NULLS FIRST' : (segs[2] === 'nullslast' ? ' NULLS LAST' : '');
      return `${col} ${dir}${nulls}`;
    });
  return parts.length ? `ORDER BY ${parts.join(', ')}` : '';
}

async function handleRestOperation({ table, method, queryParams = {}, body = null, headers = {} }) {
  const cleanTable = String(table || '').trim();
  if (!ALLOWED_TABLES.has(cleanTable)) {
    const err = new Error(`Tabela não permitida: ${cleanTable}`);
    err.status = 400;
    throw err;
  }

  const tableIdent = `public.${sanitizeIdent(cleanTable)}`;
  const prefer = String(headers.prefer || headers.Prefer || '').toLowerCase();
  const returnRep = prefer.includes('return=representation');

  if (method === 'GET') {
    const params = [];
    const cols = buildSelectCols(queryParams.select);
    const whereSql = buildWhere(queryParams, params);
    const orderSql = buildOrderBy(queryParams.order);
    let limitSql = '';
    if (queryParams.limit !== undefined && queryParams.limit !== '') {
      const lim = Math.max(0, parseInt(queryParams.limit, 10));
      if (!Number.isNaN(lim)) {
        params.push(lim);
        limitSql = `LIMIT $${params.length}`;
      }
    }
    let offsetSql = '';
    if (queryParams.offset !== undefined && queryParams.offset !== '') {
      const off = Math.max(0, parseInt(queryParams.offset, 10));
      if (!Number.isNaN(off)) {
        params.push(off);
        offsetSql = `OFFSET $${params.length}`;
      }
    }

    const sql = `SELECT ${cols} FROM ${tableIdent} ${whereSql} ${orderSql} ${limitSql} ${offsetSql}`;
    const res = await neonQuery(sql, params);
    return { status: 200, data: res.rows };
  }

  if (method === 'POST') {
    const rows = Array.isArray(body) ? body : (body && typeof body === 'object' ? [body] : []);
    if (rows.length === 0) {
      return { status: 201, data: [] };
    }

    const colSet = new Set();
    rows.forEach(r => Object.keys(r || {}).forEach(k => colSet.add(k)));
    const cols = Array.from(colSet);
    if (cols.length === 0) {
      return { status: 201, data: [] };
    }

    const colIdents = cols.map(sanitizeIdent).join(', ');
    const params = [];
    const valueTuples = rows.map(row => {
      const placeholders = cols.map(col => {
        let val = row[col];
        if (val !== null && typeof val === 'object') {
          val = JSON.stringify(val);
        }
        params.push(val === undefined ? null : val);
        return `$${params.length}`;
      });
      return `(${placeholders.join(', ')})`;
    });

    let conflictSql = '';
    if (prefer.includes('resolution=merge-duplicates') || queryParams.on_conflict) {
      const conflictCol = queryParams.on_conflict || DEFAULT_PK[cleanTable] || 'id';
      const conflictIdent = sanitizeIdent(conflictCol);
      const updateCols = cols.filter(c => c !== conflictCol);
      if (updateCols.length > 0) {
        const sets = updateCols.map(c => `${sanitizeIdent(c)} = EXCLUDED.${sanitizeIdent(c)}`).join(', ');
        conflictSql = `ON CONFLICT (${conflictIdent}) DO UPDATE SET ${sets}`;
      } else {
        conflictSql = `ON CONFLICT (${conflictIdent}) DO NOTHING`;
      }
    } else if (prefer.includes('resolution=ignore-duplicates')) {
      const conflictCol = queryParams.on_conflict || DEFAULT_PK[cleanTable] || 'id';
      conflictSql = `ON CONFLICT (${sanitizeIdent(conflictCol)}) DO NOTHING`;
    }

    const retSql = returnRep ? 'RETURNING *' : '';
    const sql = `INSERT INTO ${tableIdent} (${colIdents}) VALUES ${valueTuples.join(', ')} ${conflictSql} ${retSql}`;
    const res = await neonQuery(sql, params);
    return { status: 201, data: returnRep ? res.rows : [] };
  }

  if (method === 'PATCH') {
    const patchObj = Array.isArray(body) ? body[0] : body;
    if (!patchObj || typeof patchObj !== 'object' || Object.keys(patchObj).length === 0) {
      return { status: 200, data: [] };
    }

    const params = [];
    const setClauses = Object.entries(patchObj).map(([k, v]) => {
      let val = v;
      if (val !== null && typeof val === 'object') {
        val = JSON.stringify(val);
      }
      params.push(val === undefined ? null : val);
      return `${sanitizeIdent(k)} = $${params.length}`;
    });

    const whereSql = buildWhere(queryParams, params);
    if (!whereSql) {
      const err = new Error('PATCH requer pelo menos um filtro.');
      err.status = 400;
      throw err;
    }

    const retSql = returnRep ? 'RETURNING *' : '';
    const sql = `UPDATE ${tableIdent} SET ${setClauses.join(', ')} ${whereSql} ${retSql}`;
    const res = await neonQuery(sql, params);
    return { status: 200, data: returnRep ? res.rows : [] };
  }

  if (method === 'DELETE') {
    const params = [];
    const whereSql = buildWhere(queryParams, params);
    if (!whereSql) {
      const err = new Error('DELETE requer pelo menos um filtro.');
      err.status = 400;
      throw err;
    }
    const retSql = returnRep ? 'RETURNING *' : '';
    const sql = `DELETE FROM ${tableIdent} ${whereSql} ${retSql}`;
    const res = await neonQuery(sql, params);
    return { status: 200, data: returnRep ? res.rows : [] };
  }

  const err = new Error(`Método não suportado: ${method}`);
  err.status = 405;
  throw err;
}

async function dbRestFetch(restPath, init = {}) {
  const cleanPath = String(restPath || '').replace(/^\/?rest\/v1\//, '');
  const urlObj = new URL(`http://local/${cleanPath}`);
  const table = urlObj.pathname.replace(/^\/+/, '');
  const queryParams = {};
  for (const [k, v] of urlObj.searchParams.entries()) {
    if (queryParams[k] === undefined) queryParams[k] = v;
    else if (Array.isArray(queryParams[k])) queryParams[k].push(v);
    else queryParams[k] = [queryParams[k], v];
  }
  const method = (init.method || 'GET').toUpperCase();
  let body = null;
  if (init.body) {
    body = typeof init.body === 'string' ? JSON.parse(init.body) : init.body;
  }
  try {
    const result = await handleRestOperation({
      table,
      method,
      queryParams,
      body,
      headers: init.headers || {}
    });
    return {
      ok: result.status >= 200 && result.status < 300,
      status: result.status,
      async json() { return result.data; },
      async text() { return JSON.stringify(result.data); }
    };
  } catch (err) {
    return {
      ok: false,
      status: err.status || 500,
      async json() { return { error: err.message, message: err.message }; },
      async text() { return JSON.stringify({ error: err.message }); }
    };
  }
}

module.exports = {
  neonQuery,
  handleRestOperation,
  dbRestFetch,
  ALLOWED_TABLES
};

const { handleRestOperation } = require('./_neon');

function sendJson(res, status, payload) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, apikey, Prefer');
  res.end(JSON.stringify(payload));
}

function isBlockedDirectOrExternal(req) {
  const ua = String(req.headers['user-agent'] || '');
  const fetchMode = String(req.headers['sec-fetch-mode'] || '').toLowerCase();
  const fetchDest = String(req.headers['sec-fetch-dest'] || '').toLowerCase();
  const fetchSite = String(req.headers['sec-fetch-site'] || '').toLowerCase();

  // Bloqueia abertura direta na barra do navegador
  if (fetchMode === 'navigate' || fetchDest === 'document') {
    return true;
  }
  // Bloqueia chamadas de outros sites externos
  if (fetchSite === 'cross-site') {
    return true;
  }
  // Bloqueia ferramentas CLI / scrapers / bots
  if (!ua || /httrack|webcopy|cyotek|wget|curl|python|scrapy|postman|insomnia|httpie|go-http-client|node-fetch|axios|libwww-perl/i.test(ua)) {
    return true;
  }
  return false;
}

async function readBody(req) {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === 'object') return req.body;
    if (typeof req.body === 'string' && req.body.trim()) {
      return JSON.parse(req.body);
    }
  }
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString('utf8');
  if (!raw || !raw.trim()) return null;
  return JSON.parse(raw);
}

module.exports = async (req, res) => {
  if (req.method === 'OPTIONS') {
    return sendJson(res, 200, { ok: true });
  }

  if (isBlockedDirectOrExternal(req)) {
    return sendJson(res, 403, { error: 'Acesso direto não autorizado.' });
  }

  try {
    const urlObj = new URL(req.url, `https://${req.headers.host || 'localhost'}`);
    const queryParams = {};
    for (const [k, v] of urlObj.searchParams.entries()) {
      if (queryParams[k] === undefined) {
        queryParams[k] = v;
      } else if (Array.isArray(queryParams[k])) {
        queryParams[k].push(v);
      } else {
        queryParams[k] = [queryParams[k], v];
      }
    }

    let table = queryParams.table || '';
    if (!table) {
      const m = urlObj.pathname.match(/\/rest\/v1\/([a-zA-Z0-9_]+)/);
      if (m) table = m[1];
    }

    const body = (req.method === 'POST' || req.method === 'PATCH') ? await readBody(req) : null;
    const result = await handleRestOperation({
      table,
      method: req.method,
      queryParams,
      body,
      headers: req.headers
    });

    if (req.headers.accept && String(req.headers.accept).includes('application/vnd.pgrst.object+json')) {
      const single = Array.isArray(result.data) ? (result.data[0] || null) : result.data;
      return sendJson(res, result.status, single);
    }

    return sendJson(res, result.status, result.data);
  } catch (err) {
    console.error('[api/db]', err.message);
    return sendJson(res, err.status || 500, {
      error: err.message,
      message: err.message,
      code: err.code || undefined,
      detail: err.detail || undefined
    });
  }
};

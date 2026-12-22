const { neonQuery } = require('./_neon');

function sendJson(res, status, payload) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.end(JSON.stringify(payload));
}

async function readBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string' && req.body.trim()) return JSON.parse(req.body);
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString('utf8');
  return raw && raw.trim() ? JSON.parse(raw) : {};
}

module.exports = async (req, res) => {
  if (req.method === 'OPTIONS') return sendJson(res, 200, { ok: true });
  if (req.method !== 'POST') return sendJson(res, 405, { ok: false, error: 'Method not allowed' });

  try {
    const body = await readBody(req);
    const password = String(body.password || '').trim();
    const ip = String(body.ip || '').trim();

    if (!password) {
      return sendJson(res, 400, { ok: false, error: 'Senha obrigatória.' });
    }

    const admins = await neonQuery(
      "SELECT id, nome, email FROM public.usuarios WHERE role = 'admin' AND status = 'approved' AND senha = $1 LIMIT 1",
      [password]
    );

    if (!admins.rows || admins.rows.length === 0) {
      return sendJson(res, 401, { ok: false, error: 'Senha incorreta.' });
    }

    if (ip && ip !== 'desconhecido') {
      await neonQuery('DELETE FROM public.ips_bloqueados WHERE ip = $1', [ip]);
    }

    return sendJson(res, 200, { ok: true, admin: admins.rows[0] });
  } catch (err) {
    console.error('[unlock-admin]', err.message);
    return sendJson(res, 500, { ok: false, error: 'Erro interno.' });
  }
};

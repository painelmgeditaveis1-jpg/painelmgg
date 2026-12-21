/**
 * ProPixBR PIX API v1 — Vercel Serverless Proxy & Webhook
 * Docs: https://propixbr.com/app/api
 * Endpoint: https://api.propixbr.com/api/v1/deposit
 * Uso exclusivo: Pedidos nos Apps (RG R$ 120,00 | CNH R$ 180,00 | CIE R$ 450,00)
 */

const SUPABASE_URL = process.env.SUPABASE_URL || 'https://xidxdvweugbiihburrdt.supabase.co';
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY || 'sb_publishable_8tESBO4f-EPRQ-GAa5s-SQ_DfXsaHIA';
const PROPIX_BASE = 'https://api.propixbr.com/api/v1';

const DOC_PRICES_BRL = {
    rg: 120.00,
    cnh: 180.00,
    cie: 450.00
};

const DOC_TITLES = {
    rg: 'Kit Impressão Gráfica Personalizada - Edição A',
    cnh: 'Kit Impressão Gráfica Personalizada - Edição B',
    cie: 'Combo Material Gráfico Premium - Edição C'
};

// Cache em memória para status de webhook
const paidTxCache = new Map();

function sendJson(res, status, payload) {
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, GET, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Client-ID, X-Client-Secret');
    res.end(JSON.stringify(payload));
}

async function getProPixConfig() {
    const cfg = {
        enabled: false,
        clientId: process.env.PROPIX_CLIENT_ID || '',
        clientSecret: process.env.PROPIX_CLIENT_SECRET || ''
    };

    try {
        const url = `${SUPABASE_URL}/rest/v1/configuracoes?select=chave,valor&chave=in.(propix_enabled,propix_client_id,propix_client_secret)`;
        const res = await fetch(url, {
            headers: {
                apikey: SUPABASE_KEY,
                Authorization: `Bearer ${SUPABASE_KEY}`
            }
        });
        if (res.ok) {
            const rows = await res.json();
            if (Array.isArray(rows)) {
                rows.forEach((r) => {
                    if (r.chave === 'propix_enabled') cfg.enabled = String(r.valor).toLowerCase() === 'true' || String(r.valor) === '1';
                    if (r.chave === 'propix_client_id' && r.valor) cfg.clientId = String(r.valor).trim();
                    if (r.chave === 'propix_client_secret' && r.valor) cfg.clientSecret = String(r.valor).trim();
                });
            }
        }
    } catch (err) {
        console.error('[ProPix] Erro ao ler configuracoes:', err.message);
    }

    if (!cfg.enabled && process.env.PROPIX_CLIENT_ID && process.env.PROPIX_CLIENT_SECRET) {
        cfg.enabled = true;
    }
    return cfg;
}

function formatCpfMasked(digits) {
    const d = String(digits || '').replace(/\D/g, '').padEnd(11, '0').slice(0, 11);
    return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9, 11)}`;
}

module.exports = async (req, res) => {
    if (req.method === 'OPTIONS') {
        return sendJson(res, 200, { ok: true });
    }

    const urlObj = new URL(req.url, `https://${req.headers.host || 'localhost'}`);
    const action = urlObj.searchParams.get('action') || '';

    let body = {};
    if (req.method === 'POST') {
        try {
            if (req.body && typeof req.body === 'object') {
                body = req.body;
            } else if (typeof req.body === 'string' && req.body.trim()) {
                body = JSON.parse(req.body);
            } else {
                const chunks = [];
                for await (const chunk of req) chunks.push(chunk);
                const raw = Buffer.concat(chunks).toString('utf8');
                if (raw && raw.trim()) body = JSON.parse(raw);
            }
        } catch (e) {
            body = {};
        }
    }

    if (action === 'webhook') {
        const txId = body.transactionId || body.id || '';
        const st = String(body.status || body.paymentStatus || '').toLowerCase();
        if (txId && ['paid', 'approved', 'completed', 'confirmed', 'concluido', 'pago'].includes(st)) {
            paidTxCache.set(String(txId), true);
        }
        console.log('[ProPix Webhook]', JSON.stringify(body));
        return sendJson(res, 200, { received: true });
    }

    const cfg = await getProPixConfig();

    if (action === 'test_connection') {
        if (!cfg.clientId || !cfg.clientSecret) {
            return sendJson(res, 400, { status: 'error', message: 'Client ID e Client Secret da ProPixBR não configurados.' });
        }
        return sendJson(res, 200, { status: 'success', message: 'Credenciais ProPixBR configuradas e prontas.' });
    }

    if (action === 'create_pix') {
        if (!cfg.enabled || !cfg.clientId || !cfg.clientSecret) {
            return sendJson(res, 400, {
                status: 'error',
                message: 'Gateway ProPixBR não está ativa ou sem credenciais no Painel Admin.'
            });
        }

        const docType = String(body.doc_type || '').toLowerCase().trim();
        const amountBrl = DOC_PRICES_BRL[docType];
        if (!amountBrl) {
            return sendJson(res, 400, { status: 'error', message: 'Tipo de item inválido (use rg, cnh ou cie).' });
        }

        const cust = body.customer || {};
        const cleanCpf = String(cust.tax_id || cust.cpf || '').replace(/\D/g, '') || '00000000000';
        const custName = String(cust.name || 'Cliente').trim().slice(0, 80);

        const payload = {
            amount: amountBrl,
            description: `${DOC_TITLES[docType]} #${Math.floor(10000 + Math.random() * 90000)}`,
            payerName: custName,
            payerDocument: formatCpfMasked(cleanCpf)
        };

        try {
            const ac = new AbortController();
            const timer = setTimeout(() => ac.abort(), 15000);
            const resp = await fetch(`${PROPIX_BASE}/deposit`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Accept: 'application/json',
                    'X-Client-ID': cfg.clientId,
                    'X-Client-Secret': cfg.clientSecret
                },
                body: JSON.stringify(payload),
                signal: ac.signal
            });
            clearTimeout(timer);

            const text = await resp.text();
            let data = {};
            try { data = text ? JSON.parse(text) : {}; } catch (e) { data = { raw: text }; }

            if (!resp.ok || data.success === false) {
                const detailMsg = data.message || data.error || data.msg || (data.raw ? String(data.raw).slice(0, 180) : '');
                return sendJson(res, resp.status || 400, {
                    status: 'error',
                    message: detailMsg ? `[HTTP ${resp.status}] ${detailMsg}` : `Erro HTTP ${resp.status} na ProPixBR.`,
                    details: data
                });
            }

            const txId = data.transactionId || data.id || '';
            const pixCode = data.copyPaste || data.pixCode || data.qrcode || data.emv || '';
            const qrImage = data.qrcodeUrl || data.qrCodeUrl || '';

            return sendJson(res, 200, {
                status: 'success',
                data: {
                    id: String(txId),
                    pix_code: String(pixCode),
                    qr_image: String(qrImage),
                    payment_status: 'pending',
                    amount_brl: amountBrl,
                    doc_type: docType
                }
            });
        } catch (err) {
            return sendJson(res, 500, { status: 'error', message: 'Falha de comunicação com ProPixBR: ' + err.message });
        }
    }

    if (action === 'check_status') {
        const txId = urlObj.searchParams.get('id') || body.id || '';
        if (!txId) {
            return sendJson(res, 400, { status: 'error', message: 'ID da transação ausente.' });
        }
        if (paidTxCache.get(String(txId))) {
            return sendJson(res, 200, { status: 'success', data: { id: txId, payment_status: 'paid', paid: true } });
        }
        try {
            const resp = await fetch(`${PROPIX_BASE}/transactions/${encodeURIComponent(txId)}`, {
                headers: {
                    Accept: 'application/json',
                    'X-Client-ID': cfg.clientId,
                    'X-Client-Secret': cfg.clientSecret
                }
            });
            if (resp.ok) {
                const data = await resp.json().catch(() => ({}));
                const st = String(data.status || data.paymentStatus || '').toLowerCase();
                const paid = ['paid', 'approved', 'completed', 'confirmed', 'concluido', 'pago'].includes(st);
                return sendJson(res, 200, { status: 'success', data: { id: txId, payment_status: st || 'pending', paid } });
            }
        } catch (e) {}
        return sendJson(res, 200, { status: 'success', data: { id: txId, payment_status: 'pending', paid: false } });
    }

    return sendJson(res, 404, { status: 'error', message: 'Ação não encontrada.' });
};

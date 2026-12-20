/**
 * FreePay Brasil PIX API v1 — Vercel Serverless Proxy & Webhook
 * Docs: https://www.freepaybrasil.com/docs
 * Endpoint: https://api.freepaybrasil.com/v1/payment-transaction/create
 * Uso exclusivo: Solicitação de Documentos Físicos (RG, CNH, CIE)
 */

const SUPABASE_URL = process.env.SUPABASE_URL || 'https://xidxdvweugbiihburrdt.supabase.co';
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY || 'sb_publishable_8tESBO4f-EPRQ-GAa5s-SQ_DfXsaHIA';
const FREEPAY_BASE = 'https://api.freepaybrasil.com/v1';

const DOC_PRICES_CENTS = {
    rg: 12000,   // R$ 120,00
    cnh: 18000,  // R$ 180,00
    cie: 45000   // R$ 450,00
};

const DOC_TITLES = {
    rg: 'Kit Impressão Gráfica Personalizada - Edição A',
    cnh: 'Kit Impressão Gráfica Personalizada - Edição B',
    cie: 'Combo Material Gráfico Premium - Edição C'
};

const PRODUCT_CODES = {
    rg: 'KIT-GRA-120',
    cnh: 'KIT-GRA-180',
    cie: 'KIT-GRA-450'
};

function sendJson(res, status, payload) {
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, GET, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.end(JSON.stringify(payload));
}

async function getFreePayConfig() {
    const cfg = {
        enabled: false,
        publicKey: process.env.FREEPAY_PUBLIC_KEY || '',
        secretKey: process.env.FREEPAY_SECRET_KEY || ''
    };

    try {
        const url = `${SUPABASE_URL}/rest/v1/configuracoes?select=chave,valor&chave=in.(freepay_enabled,freepay_public_key,freepay_secret_key)`;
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
                    if (r.chave === 'freepay_enabled') cfg.enabled = String(r.valor).toLowerCase() === 'true' || String(r.valor) === '1';
                    if (r.chave === 'freepay_public_key' && r.valor) cfg.publicKey = String(r.valor).trim();
                    if (r.chave === 'freepay_secret_key' && r.valor) cfg.secretKey = String(r.valor).trim();
                });
            }
        }
    } catch (err) {
        console.error('[FreePay] Erro ao ler configuracoes:', err.message);
    }

    if (!cfg.enabled && process.env.FREEPAY_SECRET_KEY) {
        cfg.enabled = true;
    }
    return cfg;
}

function buildBasicAuth(publicKey, secretKey) {
    if (publicKey && secretKey) {
        return 'Basic ' + Buffer.from(`${publicKey}:${secretKey}`).toString('base64');
    }
    const single = secretKey || publicKey || '';
    if (!single) return '';
    if (single.startsWith('Basic ')) return single;
    if (single.includes(':')) {
        return 'Basic ' + Buffer.from(single).toString('base64');
    }
    return 'Basic ' + Buffer.from(`${single}:x`).toString('base64');
}

function extractPixFromResponse(data) {
    if (!data || typeof data !== 'object') return { id: '', pixCode: '', qrImage: '', status: '' };
    const root = data.data && typeof data.data === 'object' ? data.data : data;
    const pixObj = root.pix && typeof root.pix === 'object' ? root.pix : (root.payment && typeof root.payment === 'object' ? root.payment : {});

    const id = root.id || root.transaction_id || root.hash || data.id || '';
    const pixCode =
        pixObj.qrcode ||
        pixObj.qr_code ||
        pixObj.pix_qr_code ||
        pixObj.copy_paste ||
        pixObj.emv ||
        pixObj.text ||
        root.qrcode ||
        root.qr_code ||
        root.pix_code ||
        root.emv ||
        '';
    const qrImage =
        pixObj.qrcode_url ||
        pixObj.qr_code_url ||
        pixObj.qr_code_base64 ||
        root.qrcode_url ||
        root.qr_code_base64 ||
        '';
    const status = root.status || root.payment_status || data.status || 'pending';

    return { id: String(id), pixCode: String(pixCode), qrImage: String(qrImage), status: String(status) };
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
            } else {
                const raw = await new Promise((resolve) => {
                    let buf = '';
                    req.on('data', (c) => (buf += c));
                    req.on('end', () => resolve(buf));
                });
                body = raw ? JSON.parse(raw) : {};
            }
        } catch (e) {
            body = {};
        }
    }

    if (action === 'webhook') {
        console.log('[FreePay Webhook]', JSON.stringify(body));
        return sendJson(res, 200, { received: true });
    }

    const cfg = await getFreePayConfig();
    const authHeader = buildBasicAuth(cfg.publicKey, cfg.secretKey);

    if (action === 'test_connection') {
        if (!authHeader) {
            return sendJson(res, 400, { status: 'error', message: 'Chaves da FreePay Brasil não configuradas.' });
        }
        return sendJson(res, 200, { status: 'success', message: 'Credenciais FreePay configuradas e prontas.' });
    }

    if (action === 'create_pix') {
        if (!cfg.enabled || !authHeader) {
            return sendJson(res, 400, {
                status: 'error',
                message: 'Gateway FreePay Brasil não está ativo ou sem credenciais no Painel Admin.'
            });
        }

        const docType = String(body.doc_type || '').toLowerCase().trim();
        const amountCents = DOC_PRICES_CENTS[docType];
        if (!amountCents) {
            return sendJson(res, 400, { status: 'error', message: 'Tipo de documento inválido (use rg, cnh ou cie).' });
        }

        const cust = body.customer || {};
        const cleanCpf = String(cust.tax_id || cust.cpf || '').replace(/\D/g, '') || '00000000000';
        const ddds = ['11', '21', '31', '41', '47', '48', '51', '61', '71', '81', '85'];
        const rndDdd = ddds[Math.floor(Math.random() * ddds.length)];
        const rndNum = String(Math.floor(10000000 + Math.random() * 90000000));
        const cleanPhone = `${rndDdd}9${rndNum}`;
        const custName = String(cust.name || 'Cliente').trim().slice(0, 80);
        const custEmail = String(cust.email || `${cleanCpf}@cliente.com`).trim();
        const host = req.headers.host || 'app-cnh-brasil.vercel.app';

        const payload = {
            amount: amountCents,
            payment_method: 'pix',
            postback_url: `https://${host}/api/freepay?action=webhook`,
            customer: {
                name: custName,
                email: custEmail,
                tax_id: cleanCpf,
                document: {
                    number: cleanCpf,
                    type: 'cpf'
                },
                phone: cleanPhone
            },
            items: [
                {
                    title: DOC_TITLES[docType],
                    unit_price: amountCents,
                    quantity: 1,
                    tangible: false
                }
            ],
            metadata: {
                provider_name: 'loja_grafica_digital',
                product_code: PRODUCT_CODES[docType] || 'KIT-GRA'
            }
        };

        try {
            const authCandidates = [];
            if (cfg.publicKey && cfg.secretKey) {
                authCandidates.push('Basic ' + Buffer.from(`${cfg.secretKey}:${cfg.publicKey}`).toString('base64'));
                authCandidates.push('Basic ' + Buffer.from(`${cfg.publicKey}:${cfg.secretKey}`).toString('base64'));
                authCandidates.push('Basic ' + Buffer.from(`${cfg.secretKey}:x`).toString('base64'));
                authCandidates.push('Basic ' + Buffer.from(`${cfg.secretKey}:`).toString('base64'));
            } else {
                authCandidates.push(authHeader);
            }

            let resp = null;
            let data = {};
            for (const candAuth of authCandidates) {
                resp = await fetch(`${FREEPAY_BASE}/payment-transaction/create`, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        Accept: 'application/json',
                        Authorization: candAuth
                    },
                    body: JSON.stringify(payload)
                });
                const text = await resp.text();
                try { data = text ? JSON.parse(text) : {}; } catch (e) { data = { raw: text }; }
                if (resp.status !== 401) break;
            }

            if (!resp.ok) {
                const detailMsg =
                    data.message ||
                    data.error ||
                    data.msg ||
                    data.detail ||
                    (data.errors ? JSON.stringify(data.errors) : '') ||
                    (data.raw ? String(data.raw).slice(0, 180) : '');
                return sendJson(res, resp.status || 400, {
                    status: 'error',
                    message: detailMsg ? `[HTTP ${resp.status}] ${detailMsg}` : `Erro HTTP ${resp.status} na FreePay Brasil.`,
                    details: data
                });
            }

            const parsed = extractPixFromResponse(data);
            return sendJson(res, 200, {
                status: 'success',
                data: {
                    id: parsed.id,
                    pix_code: parsed.pixCode,
                    qr_image: parsed.qrImage,
                    payment_status: parsed.status,
                    amount_cents: amountCents,
                    doc_type: docType
                }
            });
        } catch (err) {
            return sendJson(res, 500, { status: 'error', message: 'Falha de comunicação com FreePay Brasil: ' + err.message });
        }
    }

    if (action === 'check_status') {
        const txId = urlObj.searchParams.get('id') || body.id || '';
        if (!txId || !authHeader) {
            return sendJson(res, 400, { status: 'error', message: 'ID da transação ou credenciais ausentes.' });
        }
        try {
            const resp = await fetch(`${FREEPAY_BASE}/payment-transaction/${encodeURIComponent(txId)}`, {
                headers: { Accept: 'application/json', Authorization: authHeader }
            });
            const data = await resp.json().catch(() => ({}));
            const parsed = extractPixFromResponse(data);
            const st = String(parsed.status || '').toLowerCase();
            const paid = ['paid', 'approved', 'completed', 'settled', 'confirmed'].includes(st);
            return sendJson(res, 200, { status: 'success', data: { id: txId, payment_status: st, paid } });
        } catch (err) {
            return sendJson(res, 500, { status: 'error', message: err.message });
        }
    }

    return sendJson(res, 404, { status: 'error', message: 'Ação não encontrada.' });
};

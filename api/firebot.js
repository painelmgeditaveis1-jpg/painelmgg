/**
 * FireBot PIX API v1 — Vercel Serverless Proxy & Webhook
 * Docs: https://www.firebotbr.com/integracoes/docs
 * Base URL: https://firebotbr.com/api/v1
 */

const SUPABASE_URL = process.env.SUPABASE_URL || 'https://xidxdvweugbiihburrdt.supabase.co';
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY || 'sb_publishable_8tESBO4f-EPRQ-GAa5s-SQ_DfXsaHIA';
const FIREBOT_BASE = 'https://firebotbr.com/api/v1';

async function getFireBotConfig() {
    const cfg = {
        enabled: false,
        apiKey: process.env.FIREBOT_API_KEY || '',
        storeUrl: process.env.FIREBOT_STORE_URL || ''
    };

    try {
        const url = `${SUPABASE_URL}/rest/v1/configuracoes?select=chave,valor&chave=in.(firebot_enabled,firebot_api_key,firebot_store_url)`;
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
                    if (r.chave === 'firebot_enabled') cfg.enabled = String(r.valor).toLowerCase() === 'true' || String(r.valor) === '1';
                    if (r.chave === 'firebot_api_key' && r.valor) cfg.apiKey = String(r.valor).trim();
                    if (r.chave === 'firebot_store_url' && r.valor) cfg.storeUrl = String(r.valor).trim();
                });
            }
        }
    } catch (err) {
        console.error('[FireBot] Erro ao ler configuracoes do Supabase:', err.message);
    }

    if (!cfg.enabled && process.env.FIREBOT_API_KEY) {
        cfg.enabled = true;
    }
    return cfg;
}

function sendJson(res, status, payload) {
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, GET, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-API-Key');
    res.end(JSON.stringify(payload));
}

async function firebotRequest(path, method, apiKey, bodyObj) {
    const headers = {
        Accept: 'application/json',
        'X-API-Key': apiKey
    };
    const init = { method, headers };
    if (bodyObj !== undefined) {
        headers['Content-Type'] = 'application/json';
        init.body = JSON.stringify(bodyObj);
    }
    const resp = await fetch(`${FIREBOT_BASE}${path}`, init);
    const text = await resp.text();
    let data = {};
    try { data = text ? JSON.parse(text) : {}; } catch (e) { data = { raw: text }; }
    return { status: resp.status, ok: resp.ok, data };
}

function isPaidStatus(status) {
    const s = String(status || '').trim().toUpperCase();
    return ['PAID', 'APPROVED', 'CONCLUIDO', 'CONCLUÍDO', 'COMPLETED', 'SETTLED', 'CONFIRMED'].includes(s);
}

async function processPaidCharge({ chargeId, amountVal, userId, userNome, plan }) {
    let credited = false;
    let newSaldo = null;
    let planActivated = false;

    const chkRes = await fetch(`${SUPABASE_URL}/rest/v1/recargas?select=id,status,user_id,valor,metodo&id=eq.${encodeURIComponent(chargeId)}&limit=1`, {
        headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` }
    });
    const existing = chkRes.ok ? await chkRes.json() : [];
    const recRow = Array.isArray(existing) && existing.length > 0 ? existing[0] : null;
    const alreadyApproved = recRow && recRow.status === 'approved';
    const targetUserId = userId || (recRow && recRow.user_id) || null;
    const finalAmount = parseFloat(amountVal || (recRow && recRow.valor) || 0) || 0;

    if (alreadyApproved && targetUserId) {
        const uChk = await fetch(`${SUPABASE_URL}/rest/v1/usuarios?select=saldo&id=eq.${encodeURIComponent(String(targetUserId))}&limit=1`, {
            headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` }
        });
        const uRows = uChk.ok ? await uChk.json() : [];
        if (Array.isArray(uRows) && uRows.length > 0) {
            newSaldo = parseFloat(uRows[0].saldo) || 0;
        }
    }

    if (!alreadyApproved && targetUserId) {
        const userIdEnc = encodeURIComponent(String(targetUserId));
        const uRes = await fetch(`${SUPABASE_URL}/rest/v1/usuarios?select=id,saldo&id=eq.${userIdEnc}&limit=1`, {
            headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` }
        });
        const users = uRes.ok ? await uRes.json() : [];
        if (Array.isArray(users) && users.length > 0) {
            if (plan && plan.nome) {
                const now = new Date();
                const validade = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString();
                await fetch(`${SUPABASE_URL}/rest/v1/usuarios?id=eq.${userIdEnc}`, {
                    method: 'PATCH',
                    headers: {
                        apikey: SUPABASE_KEY,
                        Authorization: `Bearer ${SUPABASE_KEY}`,
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify({
                        plano: String(plan.nome),
                        plano_status: 'ativo',
                        plano_desconto: Number(plan.desc || 0),
                        plano_comissao: Number(plan.com || 0),
                        plano_validade: validade,
                        plano_ativado_em: now.toISOString()
                    })
                });
                planActivated = true;
            } else {
                const cur = parseFloat(users[0].saldo) || 0;
                newSaldo = +(cur + finalAmount).toFixed(2);

                let bonusIndicado = 0;
                let bonusIndicador = 0;
                let pendingInd = null;
                try {
                    const indRes = await fetch(`${SUPABASE_URL}/rest/v1/indicacoes?select=*&indicado_id=eq.${userIdEnc}&status=eq.pendente&limit=1`, {
                        headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` }
                    });
                    const indRows = indRes.ok ? await indRes.json() : [];
                    if (Array.isArray(indRows) && indRows.length > 0) {
                        pendingInd = indRows[0];
                    }
                } catch (eInd) {}

                if (pendingInd) {
                    let minDep = 20.0;
                    let cfgBIndicado = 20.0;
                    let cfgBIndicador = 40.0;
                    try {
                        const cfgRes = await fetch(`${SUPABASE_URL}/rest/v1/configuracoes?select=chave,valor&chave=in.(ref_min_deposit,ref_bonus_indicado,ref_bonus_indicador)`, {
                            headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` }
                        });
                        const cfgRows = cfgRes.ok ? await cfgRes.json() : [];
                        if (Array.isArray(cfgRows)) {
                            cfgRows.forEach(c => {
                                if (c.chave === 'ref_min_deposit') minDep = parseFloat(c.valor) || 20.0;
                                if (c.chave === 'ref_bonus_indicado') cfgBIndicado = parseFloat(c.valor) || 20.0;
                                if (c.chave === 'ref_bonus_indicador') cfgBIndicador = parseFloat(c.valor) || 40.0;
                            });
                        }
                    } catch (eCfg) {}

                    if (finalAmount >= minDep) {
                        bonusIndicado = parseFloat(pendingInd.bonus_indicado) || cfgBIndicado;
                        bonusIndicador = parseFloat(pendingInd.bonus_indicador) || cfgBIndicador;
                        newSaldo = +(newSaldo + bonusIndicado).toFixed(2);
                    } else {
                        pendingInd = null;
                    }
                }

                await fetch(`${SUPABASE_URL}/rest/v1/usuarios?id=eq.${userIdEnc}`, {
                    method: 'PATCH',
                    headers: {
                        apikey: SUPABASE_KEY,
                        Authorization: `Bearer ${SUPABASE_KEY}`,
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify({ saldo: newSaldo })
                });
                credited = true;

                if (pendingInd) {
                    try {
                        if (pendingInd.indicador_id && bonusIndicador > 0) {
                            const indrEnc = encodeURIComponent(String(pendingInd.indicador_id));
                            const rIndr = await fetch(`${SUPABASE_URL}/rest/v1/usuarios?select=id,saldo&id=eq.${indrEnc}&limit=1`, {
                                headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` }
                            });
                            const rIndrRows = rIndr.ok ? await rIndr.json() : [];
                            if (Array.isArray(rIndrRows) && rIndrRows.length > 0) {
                                const newIndrSaldo = +((parseFloat(rIndrRows[0].saldo) || 0) + bonusIndicador).toFixed(2);
                                await fetch(`${SUPABASE_URL}/rest/v1/usuarios?id=eq.${indrEnc}`, {
                                    method: 'PATCH',
                                    headers: {
                                        apikey: SUPABASE_KEY,
                                        Authorization: `Bearer ${SUPABASE_KEY}`,
                                        'Content-Type': 'application/json'
                                    },
                                    body: JSON.stringify({ saldo: newIndrSaldo })
                                });
                            }
                        }
                        await fetch(`${SUPABASE_URL}/rest/v1/indicacoes?id=eq.${encodeURIComponent(String(pendingInd.id))}`, {
                            method: 'PATCH',
                            headers: {
                                apikey: SUPABASE_KEY,
                                Authorization: `Bearer ${SUPABASE_KEY}`,
                                'Content-Type': 'application/json'
                            },
                            body: JSON.stringify({
                                status: 'pago',
                                valor_deposito: finalAmount,
                                bonus_indicador: bonusIndicador,
                                bonus_indicado: bonusIndicado,
                                pago_em: new Date().toISOString()
                            })
                        });
                    } catch (ePayInd) {}
                }
            }
        }
    }

    if (!alreadyApproved) {
        if (recRow) {
            await fetch(`${SUPABASE_URL}/rest/v1/recargas?id=eq.${encodeURIComponent(chargeId)}`, {
                method: 'PATCH',
                headers: {
                    apikey: SUPABASE_KEY,
                    Authorization: `Bearer ${SUPABASE_KEY}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ status: 'approved' })
            });
        } else {
            await fetch(`${SUPABASE_URL}/rest/v1/recargas`, {
                method: 'POST',
                headers: {
                    apikey: SUPABASE_KEY,
                    Authorization: `Bearer ${SUPABASE_KEY}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    id: chargeId,
                    user_id: targetUserId,
                    user_nome: userNome || 'Cliente PIX',
                    valor: finalAmount,
                    metodo: plan ? `FireBot Plano ${plan.nome}` : 'FireBot PIX',
                    status: 'approved',
                    data: new Date().toISOString()
                })
            });
        }
    }

    return { credited, newSaldo, planActivated };
}

module.exports = async function handler(req, res) {
    if (req.method === 'OPTIONS') {
        return sendJson(res, 200, { ok: true });
    }

    let body = {};
    if (req.method === 'POST') {
        if (req.body && typeof req.body === 'object') {
            body = req.body;
        } else {
            try {
                const chunks = [];
                for await (const chunk of req) chunks.push(chunk);
                const raw = Buffer.concat(chunks).toString('utf8');
                if (raw) body = JSON.parse(raw);
            } catch (e) {
                return sendJson(res, 400, { ok: false, error: 'JSON inválido na requisição.' });
            }
        }
    } else if (req.method === 'GET') {
        body = req.query || {};
    } else {
        return sendJson(res, 405, { ok: false, error: 'Método não permitido.' });
    }

    const cfg = await getFireBotConfig();

    // Suporte a Webhook FireBot (POST sem 'action', contendo transactionId / status)
    if (req.method === 'POST' && !body.action && (body.transactionId || body.id || body.data?.transactionId)) {
        const txId = String(body.transactionId || body.id || body.data?.transactionId || '').trim();
        const txStatus = body.status || body.data?.status || '';
        const txAmount = body.amount || body.data?.amount || 0;
        if (txId && isPaidStatus(txStatus)) {
            try {
                const result = await processPaidCharge({
                    chargeId: txId,
                    amountVal: txAmount,
                    userId: null,
                    userNome: 'Cliente PIX',
                    plan: null
                });
                return sendJson(res, 200, { ok: true, received: true, ...result });
            } catch (err) {
                return sendJson(res, 500, { ok: false, error: err.message });
            }
        }
        return sendJson(res, 200, { ok: true, received: true, ignored: true });
    }

    const action = String(body.action || 'status').trim();
    const configured = Boolean(cfg.apiKey);

    if (action === 'status') {
        return sendJson(res, 200, { ok: true, enabled: cfg.enabled && configured, configured });
    }

    const activeApiKey = (body.api_key ? String(body.api_key).trim() : cfg.apiKey);
    const activeStoreUrl = (body.store_url ? String(body.store_url).trim() : cfg.storeUrl);

    if (!activeApiKey) {
        return sendJson(res, 400, { ok: false, error: 'Chave Privada FireBot (X-API-Key) não configurada.' });
    }

    try {
        if (action === 'test_connection') {
            // Testa a chave consultando um endpoint leve de status/saldo
            const probeRoutes = ['/pix/status/test_connection_check', '/balance', '/pix/test'];
            let lastStatus = 0;
            let lastData = {};
            for (const route of probeRoutes) {
                const r = await firebotRequest(route, 'GET', activeApiKey);
                lastStatus = r.status;
                lastData = r.data;
                if (r.status === 401 || r.status === 403) {
                    return sendJson(res, 401, { ok: false, error: 'Chave Privada (X-API-Key) inválida ou sem permissão na FireBot.', details: r.data });
                }
                if (r.ok) {
                    return sendJson(res, 200, { ok: true, connected: true, data: r.data });
                }
            }
            return sendJson(res, 200, {
                ok: true,
                connected: lastStatus !== 401 && lastStatus !== 403,
                note: 'Chave aceita pelo servidor (rota de saldo/status não exposta na API pública).',
                status: lastStatus,
                details: lastData
            });
        }

        if (action === 'create_charge') {
            if (!cfg.enabled) {
                return sendJson(res, 400, { ok: false, error: 'Gateway FireBot está desativado no painel Admin.' });
            }
            const amount = Number(parseFloat(body.amount).toFixed(2));
            if (isNaN(amount) || amount < 1.0) {
                return sendJson(res, 400, { ok: false, error: 'Valor mínimo para cobrança PIX é R$ 1,00.' });
            }

            const payerName = String(body.payer_name || 'Cliente MG Editaveis').trim().slice(0, 100);
            const payerDoc = String(body.payer_document || '').replace(/\D/g, '');
            if (payerDoc.length !== 11 && payerDoc.length !== 14) {
                return sendJson(res, 400, { ok: false, error: 'Informe um CPF (11 dígitos) ou CNPJ válido para gerar o PIX.' });
            }

            const rawEmail = String(body.payer_email || '').trim();
            const payerEmail = rawEmail && rawEmail.includes('@') ? rawEmail : `cliente.${payerDoc.slice(0, 6)}@mgeditaveis.com`;
            const rawPhone = String(body.payer_phone || '').replace(/\D/g, '');
            const payerPhone = rawPhone.length >= 10 ? rawPhone.slice(0, 11) : '11999999999';

            const protoHost = req.headers['x-forwarded-host'] || req.headers.host || 'mgeditaveis.vercel.app';
            const fallbackStoreUrl = `https://${protoHost}/recargas.html`;
            const storeUrl = (activeStoreUrl && activeStoreUrl.startsWith('https://')) ? activeStoreUrl : fallbackStoreUrl;

            const externalId = String(body.external_id || `mg-${Date.now()}-${Math.floor(Math.random() * 10000)}`).slice(0, 120);
            const description = String(body.description || `Recarga MG Editaveis - ${externalId}`).slice(0, 140);

            const payload = {
                productType: 'DIGITAL',
                storeUrl,
                amount,
                description,
                customer: {
                    name: payerName,
                    email: payerEmail,
                    cpf: payerDoc,
                    phone: payerPhone
                },
                qrStyle: 'plain'
            };

            const r = await firebotRequest('/pix/create', 'POST', activeApiKey, payload);
            if (!r.ok || r.data?.success === false) {
                return sendJson(res, r.status || 400, {
                    ok: false,
                    error: r.data?.message || r.data?.error || 'Erro ao criar cobrança PIX na FireBot.',
                    details: r.data
                });
            }

            const d = r.data || {};
            const txId = String(d.transactionId || d.id || externalId);
            const charge = {
                id: txId,
                transactionId: txId,
                saleId: d.saleId || null,
                amount: Number(d.amount || amount),
                status: d.status || 'PENDING',
                pix_copy_paste: d.pixCopiaECola || d.pix_copy_paste || d.qrCode || '',
                qr_code_url: d.qrCodeUrl || d.qr_code_url || '',
                qr_code_base64: d.qrCodeBase64 || d.qr_code_base64 || '',
                createdAt: d.createdAt || new Date().toISOString()
            };

            let recargaSaved = false;
            try {
                const recRes = await fetch(`${SUPABASE_URL}/rest/v1/recargas`, {
                    method: 'POST',
                    headers: {
                        apikey: SUPABASE_KEY,
                        Authorization: `Bearer ${SUPABASE_KEY}`,
                        'Content-Type': 'application/json',
                        Prefer: 'resolution=merge-duplicates'
                    },
                    body: JSON.stringify({
                        id: txId,
                        user_id: body.user_id || null,
                        user_nome: body.user_nome ? String(body.user_nome) : payerName,
                        valor: amount,
                        metodo: body.metodo ? String(body.metodo) : 'FireBot PIX',
                        status: 'pending',
                        comprovante: externalId,
                        data: new Date().toISOString()
                    })
                });
                recargaSaved = recRes.ok;
            } catch (errInsert) {
                console.error('[FireBot] Erro ao registrar recarga pending:', errInsert.message);
            }

            return sendJson(res, 200, { ok: true, charge, recarga_saved: recargaSaved });
        }

        if (action === 'check_charge') {
            const chargeId = String(body.id || '').trim();
            if (!chargeId) {
                return sendJson(res, 400, { ok: false, error: 'ID da transação não informado.' });
            }

            // 1. Verifica primeiro no Supabase (caso o Webhook FireBot já tenha aprovado)
            let remoteStatus = 'PENDING';
            let remoteAmount = 0;
            try {
                const chkSup = await fetch(`${SUPABASE_URL}/rest/v1/recargas?select=id,status,valor&id=eq.${encodeURIComponent(chargeId)}&limit=1`, {
                    headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` }
                });
                const rows = chkSup.ok ? await chkSup.json() : [];
                if (Array.isArray(rows) && rows.length > 0 && rows[0].status === 'approved') {
                    remoteStatus = 'PAID';
                    remoteAmount = parseFloat(rows[0].valor) || 0;
                }
            } catch (eSup) {}

            // 2. Se ainda pendente, consulta os endpoints padrão de status da FireBot
            if (!isPaidStatus(remoteStatus)) {
                const statusRoutes = [
                    `/pix/status/${encodeURIComponent(chargeId)}`,
                    `/pix/${encodeURIComponent(chargeId)}`,
                    `/transactions/${encodeURIComponent(chargeId)}`
                ];
                for (const route of statusRoutes) {
                    const r = await firebotRequest(route, 'GET', activeApiKey);
                    if (r.ok && r.data) {
                        const st = r.data.status || r.data.data?.status || '';
                        if (st) remoteStatus = st;
                        if (r.data.amount || r.data.data?.amount) {
                            remoteAmount = parseFloat(r.data.amount || r.data.data?.amount) || remoteAmount;
                        }
                        break;
                    }
                }
            }

            const paid = isPaidStatus(remoteStatus);
            const charge = {
                id: chargeId,
                amount: remoteAmount,
                status: paid ? 'paid' : String(remoteStatus).toLowerCase()
            };

            let credited = false;
            let newSaldo = null;
            let planActivated = false;

            if (paid) {
                try {
                    const resCredit = await processPaidCharge({
                        chargeId,
                        amountVal: remoteAmount,
                        userId: body.user_id || null,
                        userNome: body.user_nome || 'Cliente PIX',
                        plan: body.plan || null
                    });
                    credited = resCredit.credited;
                    newSaldo = resCredit.newSaldo;
                    planActivated = resCredit.planActivated;
                } catch (errCredit) {
                    console.error('[FireBot] Erro ao creditar saldo/plano:', errCredit.message);
                }
            }

            return sendJson(res, 200, { ok: true, charge, credited, new_saldo: newSaldo, plan_activated: planActivated });
        }

        return sendJson(res, 400, { ok: false, error: 'Ação inválida.' });
    } catch (err) {
        return sendJson(res, 500, { ok: false, error: 'Falha na comunicação com a API FireBot: ' + err.message });
    }
};

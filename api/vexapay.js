/**
 * VexaPay PIX API v1 — Vercel Serverless Proxy
 * Docs: https://vexapay.site/docs/
 * Base URL: https://vexapay.site/api/v1
 */

const SUPABASE_URL = process.env.SUPABASE_URL || 'https://yvkxqpuuvfigmvzvgrtr.supabase.co';
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY || 'sb_publishable_smaQYEmS2FJJRfNPuZT6pA_IGmsFAXj';
const VEXAPAY_BASE = 'https://vexapay.site/api/v1';

async function getVexaPayConfig() {
    const cfg = {
        enabled: false,
        clientId: process.env.VEXAPAY_CLIENT_ID || '',
        clientSecret: process.env.VEXAPAY_CLIENT_SECRET || ''
    };

    try {
        const url = `${SUPABASE_URL}/rest/v1/configuracoes?select=chave,valor&chave=in.(vexapay_enabled,vexapay_client_id,vexapay_client_secret)`;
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
                    if (r.chave === 'vexapay_enabled') cfg.enabled = String(r.valor).toLowerCase() === 'true' || String(r.valor) === '1';
                    if (r.chave === 'vexapay_client_id' && r.valor) cfg.clientId = String(r.valor).trim();
                    if (r.chave === 'vexapay_client_secret' && r.valor) cfg.clientSecret = String(r.valor).trim();
                });
            }
        }
    } catch (err) {
        console.error('[VexaPay] Erro ao ler configuracoes do Supabase:', err.message);
    }

    if (!cfg.enabled && process.env.VEXAPAY_CLIENT_ID && process.env.VEXAPAY_CLIENT_SECRET) {
        cfg.enabled = true;
    }
    return cfg;
}

function sendJson(res, status, payload) {
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, GET, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.end(JSON.stringify(payload));
}

async function vexaRequest(path, method, cfg, bodyObj) {
    const headers = {
        Authorization: `Bearer ${cfg.clientSecret}`,
        'X-Client-Id': cfg.clientId
    };
    const init = { method, headers };
    if (bodyObj !== undefined) {
        headers['Content-Type'] = 'application/json';
        init.body = JSON.stringify(bodyObj);
    }
    const resp = await fetch(`${VEXAPAY_BASE}${path}`, init);
    const text = await resp.text();
    let data = {};
    try { data = text ? JSON.parse(text) : {}; } catch (e) { data = { raw: text }; }
    return { status: resp.status, ok: resp.ok, data };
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

    const action = String(body.action || 'status').trim();
    const cfg = await getVexaPayConfig();
    const configured = Boolean(cfg.clientId && cfg.clientSecret);

    if (action === 'status') {
        return sendJson(res, 200, { ok: true, enabled: cfg.enabled && configured, configured });
    }

    // Permite testar credenciais passadas pelo Admin antes de salvar, se enviadas
    const activeCfg = {
        clientId: (body.client_id ? String(body.client_id).trim() : cfg.clientId),
        clientSecret: (body.client_secret ? String(body.client_secret).trim() : cfg.clientSecret)
    };

    if (!activeCfg.clientId || !activeCfg.clientSecret) {
        return sendJson(res, 400, { ok: false, error: 'Credenciais VexaPay (Client ID / Client Secret) não configuradas.' });
    }

    try {
        if (action === 'balance') {
            const r = await vexaRequest('/balance', 'GET', activeCfg);
            if (!r.ok) {
                return sendJson(res, r.status || 400, { ok: false, error: r.data?.message || r.data?.error || 'Erro ao consultar saldo VexaPay.', details: r.data });
            }
            return sendJson(res, 200, { ok: true, balance: r.data });
        }

        if (action === 'create_charge') {
            if (!cfg.enabled) {
                return sendJson(res, 400, { ok: false, error: 'Gateway VexaPay está desativado no painel Admin.' });
            }
            const amount = Number(parseFloat(body.amount).toFixed(2));
            if (isNaN(amount) || amount < 1.0) {
                return sendJson(res, 400, { ok: false, error: 'Valor mínimo para cobrança PIX é R$ 1,00.' });
            }
            const payerName = String(body.payer_name || 'Cliente MG Editaveis').trim().slice(0, 100);
            const payerDoc = String(body.payer_document || '').replace(/\D/g, '');
            if (payerDoc.length !== 11) {
                return sendJson(res, 400, { ok: false, error: 'Informe um CPF válido (11 dígitos) para gerar o PIX.' });
            }
            const externalId = String(body.external_id || `mg-${Date.now()}-${Math.floor(Math.random() * 10000)}`).slice(0, 120);
            const description = String(body.description || `Recarga MG Editaveis - ${externalId}`).slice(0, 140);

            const r = await vexaRequest('/charges', 'POST', activeCfg, {
                amount,
                external_id: externalId,
                payer: {
                    name: payerName,
                    document: payerDoc
                },
                description
            });

            if (!r.ok) {
                return sendJson(res, r.status || 400, {
                    ok: false,
                    error: r.data?.message || r.data?.error || 'Erro ao criar cobrança PIX na VexaPay.',
                    details: r.data
                });
            }

            const charge = r.data || {};
            let recargaSaved = false;
            // Registra imediatamente em recargas como 'pending' para aparecer no Admin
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
                        id: String(charge.id || externalId),
                        user_id: body.user_id || null,
                        user_nome: body.user_nome ? String(body.user_nome) : payerName,
                        valor: amount,
                        metodo: body.metodo ? String(body.metodo) : 'VexaPay PIX',
                        status: 'pending',
                        comprovante: externalId,
                        data: new Date().toISOString()
                    })
                });
                recargaSaved = recRes.ok;
            } catch (errInsert) {
                console.error('[VexaPay] Erro ao registrar recarga pending:', errInsert.message);
            }

            return sendJson(res, 200, { ok: true, charge, recarga_saved: recargaSaved });
        }

        if (action === 'check_charge') {
            const chargeId = String(body.id || '').trim();
            if (!chargeId) {
                return sendJson(res, 400, { ok: false, error: 'ID da cobrança não informado.' });
            }
            const r = await vexaRequest(`/charges/${encodeURIComponent(chargeId)}`, 'GET', activeCfg);
            if (!r.ok) {
                return sendJson(res, r.status || 400, {
                    ok: false,
                    error: r.data?.message || r.data?.error || 'Erro ao consultar cobrança PIX.',
                    details: r.data
                });
            }

            let credited = false;
            let newSaldo = null;
            let planActivated = false;
            const charge = r.data || {};
            if (charge.status === 'paid') {
                try {
                    const chkRes = await fetch(`${SUPABASE_URL}/rest/v1/recargas?select=id,status,user_id,valor&id=eq.${encodeURIComponent(chargeId)}&limit=1`, {
                        headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` }
                    });
                    const existing = chkRes.ok ? await chkRes.json() : [];
                    const recRow = Array.isArray(existing) && existing.length > 0 ? existing[0] : null;
                    const alreadyApproved = recRow && recRow.status === 'approved';
                    const targetUserId = body.user_id || (recRow && recRow.user_id) || null;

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
                            const val = parseFloat(charge.amount) || 0;
                            if (body.plan && body.plan.nome) {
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
                                        plano: String(body.plan.nome),
                                        plano_status: 'ativo',
                                        plano_desconto: Number(body.plan.desc || 0),
                                        plano_comissao: Number(body.plan.com || 0),
                                        plano_validade: validade,
                                        plano_ativado_em: now.toISOString()
                                    })
                                });
                                planActivated = true;
                            } else {
                                const cur = parseFloat(users[0].saldo) || 0;
                                newSaldo = +(cur + val).toFixed(2);

                                // Bônus de indicação SOMENTE se o usuário tiver indicação pendente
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

                                    if (val >= minDep) {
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
                                                valor_deposito: val,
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
                                    user_nome: body.user_nome || 'Cliente PIX',
                                    valor: parseFloat(charge.amount) || 0,
                                    metodo: body.plan ? `VexaPay Plano ${body.plan.nome}` : 'VexaPay PIX',
                                    status: 'approved',
                                    data: new Date().toISOString()
                                })
                            });
                        }
                    }
                } catch (errCredit) {
                    console.error('[VexaPay] Erro ao creditar saldo/plano no servidor:', errCredit.message);
                }
            }

            return sendJson(res, 200, { ok: true, charge, credited, new_saldo: newSaldo, plan_activated: planActivated });
        }

        return sendJson(res, 400, { ok: false, error: 'Ação inválida.' });
    } catch (err) {
        return sendJson(res, 500, { ok: false, error: 'Falha na comunicação com a API VexaPay: ' + err.message });
    }
};

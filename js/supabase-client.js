// ============================================================
// MG EDITÁVEIS - CONEXÃO & SERVIÇOS NEON POSTGRES (VERCEL)
// Configuração 100% Nativa para Vercel (/api/db -> /rest/v1/*)
// ============================================================

(function () {
    'use strict';

    function createNeonRestClient() {
        return {
            from(table) {
                const state = {
                    table,
                    method: 'GET',
                    selectCols: '*',
                    filters: [],
                    orders: [],
                    limitVal: null,
                    offsetVal: null,
                    body: null,
                    prefer: [],
                    onConflict: null,
                    isSingle: false,
                    isMaybeSingle: false
                };

                const builder = {
                    select(cols = '*') {
                        if (state.method === 'GET') {
                            state.selectCols = String(cols).replace(/\s+/g, '');
                        } else if (!state.prefer.includes('return=representation')) {
                            state.prefer.push('return=representation');
                        }
                        return builder;
                    },
                    insert(rows) {
                        state.method = 'POST';
                        state.body = rows;
                        return builder;
                    },
                    update(patch) {
                        state.method = 'PATCH';
                        state.body = patch;
                        return builder;
                    },
                    upsert(rows, opts = {}) {
                        state.method = 'POST';
                        state.body = rows;
                        if (!state.prefer.includes('resolution=merge-duplicates')) {
                            state.prefer.push('resolution=merge-duplicates');
                        }
                        if (opts && opts.onConflict) {
                            state.onConflict = opts.onConflict;
                        }
                        return builder;
                    },
                    delete() {
                        state.method = 'DELETE';
                        return builder;
                    },
                    eq(col, val) { state.filters.push([col, `eq.${val}`]); return builder; },
                    neq(col, val) { state.filters.push([col, `neq.${val}`]); return builder; },
                    ilike(col, val) { state.filters.push([col, `ilike.${val}`]); return builder; },
                    like(col, val) { state.filters.push([col, `like.${val}`]); return builder; },
                    gt(col, val) { state.filters.push([col, `gt.${val}`]); return builder; },
                    gte(col, val) { state.filters.push([col, `gte.${val}`]); return builder; },
                    lt(col, val) { state.filters.push([col, `lt.${val}`]); return builder; },
                    lte(col, val) { state.filters.push([col, `lte.${val}`]); return builder; },
                    is(col, val) { state.filters.push([col, `is.${val}`]); return builder; },
                    in(col, arr) {
                        const list = Array.isArray(arr) ? arr.join(',') : String(arr);
                        state.filters.push([col, `in.(${list})`]);
                        return builder;
                    },
                    or(expr) { state.filters.push(['or', `(${expr})`]); return builder; },
                    order(col, opts = {}) {
                        const dir = opts && opts.ascending === false ? 'desc' : 'asc';
                        state.orders.push(`${col}.${dir}`);
                        return builder;
                    },
                    limit(n) { state.limitVal = n; return builder; },
                    range(from, to) {
                        state.offsetVal = from;
                        state.limitVal = (to - from) + 1;
                        return builder;
                    },
                    single() { state.isSingle = true; return builder; },
                    maybeSingle() { state.isMaybeSingle = true; return builder; },
                    async _exec() {
                        const params = new URLSearchParams();
                        if (state.method === 'GET') {
                            params.set('select', state.selectCols || '*');
                        }
                        if (state.onConflict) {
                            params.set('on_conflict', state.onConflict);
                        }
                        state.filters.forEach(([k, v]) => params.append(k, v));
                        if (state.orders.length > 0) {
                            params.set('order', state.orders.join(','));
                        }
                        if (state.limitVal !== null && state.limitVal !== undefined) {
                            params.set('limit', String(state.limitVal));
                        }
                        if (state.offsetVal !== null && state.offsetVal !== undefined) {
                            params.set('offset', String(state.offsetVal));
                        }

                        const url = `/rest/v1/${encodeURIComponent(state.table)}?${params.toString()}`;
                        const headers = { 'Content-Type': 'application/json' };
                        if (state.prefer.length > 0) {
                            headers['Prefer'] = state.prefer.join(',');
                        }

                        try {
                            const res = await fetch(url, {
                                method: state.method,
                                headers,
                                body: (state.method === 'POST' || state.method === 'PATCH') ? JSON.stringify(state.body) : undefined
                            });
                            const text = await res.text();
                            let json = null;
                            try { json = text ? JSON.parse(text) : null; } catch (e) { json = null; }

                            if (!res.ok) {
                                return {
                                    data: null,
                                    error: {
                                        message: (json && (json.message || json.error)) || `Erro HTTP ${res.status}`,
                                        code: json && json.code
                                    }
                                };
                            }

                            if (state.isSingle) {
                                const row = Array.isArray(json) ? json[0] : json;
                                if (!row) {
                                    return { data: null, error: { message: 'Registro não encontrado', code: 'PGRST116' } };
                                }
                                return { data: row, error: null };
                            }
                            if (state.isMaybeSingle) {
                                const row = Array.isArray(json) ? (json[0] || null) : (json || null);
                                return { data: row, error: null };
                            }

                            return { data: Array.isArray(json) ? json : (json ? [json] : []), error: null };
                        } catch (err) {
                            return { data: null, error: { message: err.message || 'Erro de rede' } };
                        }
                    },
                    then(resolve, reject) {
                        return builder._exec().then(resolve, reject);
                    }
                };

                return builder;
            }
        };
    }

    window.supabase = { createClient: createNeonRestClient };

    let _instance = null;

    // Helper interno para obter a instância ativa com segurança
    function getClient() {
        if (!_instance) {
            _instance = createNeonRestClient();
        }
        return _instance;
    }

    // Inicializa imediatamente se o SDK já estiver disponível
    getClient();

    // Getters dinâmicos para window.supabaseInstance e window.supabaseClient
    try {
        Object.defineProperty(window, 'supabaseInstance', {
            get() { return getClient(); },
            set(val) { _instance = val; },
            configurable: true
        });
        Object.defineProperty(window, 'supabaseClient', {
            get() { return getClient(); },
            set(val) { _instance = val; },
            configurable: true
        });
    } catch(e) {
        window.supabaseInstance = getClient();
        window.supabaseClient = window.supabaseInstance;
    }

    // ============================================================
    // SERVIÇOS DE BANCO DE DADOS (USUÁRIOS, CNH, ATESTADOS, EXAMES, RECARGAS)
    // ============================================================
    window.MGSupabase = {
        get client() {
            return getClient();
        },

        // ─── 1. AUTENTICAÇÃO E USUÁRIOS ───────────────────────────
        async login(email, senha) {
            const client = getClient();
            if (!client) throw new Error('Cliente Supabase não inicializado.');

            const cleanEmail = (email || '').trim().toLowerCase();
            const { data, error } = await client
                .from('usuarios')
                .select('*')
                .ilike('email', cleanEmail)
                .limit(1);

            if (error) throw error;
            if (!data || data.length === 0) {
                return { success: false, message: 'Usuário não cadastrado no banco de dados.' };
            }

            const user = data[0];
            if (user.senha !== senha) {
                return { success: false, message: 'Senha incorreta.' };
            }

            if (user.status === 'blocked') {
                return { success: false, blocked: true, message: 'Sua conta está bloqueada pelo Administrador.' };
            }

            if (user.status === 'pending') {
                return {
                    success: false,
                    pending: true,
                    user: user,
                    message: 'Cadastro em análise! Seu acesso ainda não foi liberado pelo Administrador.'
                };
            }

            return { success: true, user: user };
        },

        async register({ nome, email, senha, phone }) {
            const client = getClient();
            if (!client) throw new Error('Cliente Supabase não inicializado.');

            const cleanEmail = (email || '').trim().toLowerCase();

            // Verifica duplicidade de e-mail
            const { data: existing, error: checkErr } = await client
                .from('usuarios')
                .select('id')
                .ilike('email', cleanEmail)
                .limit(1);

            if (checkErr) throw checkErr;
            if (existing && existing.length > 0) {
                return { success: false, message: 'Este e-mail já está cadastrado no sistema.' };
            }

            // Insere novo usuário com saldo zero e status pendente
            const { data, error } = await client
                .from('usuarios')
                .insert([{
                    nome: (nome || '').trim(),
                    email: cleanEmail,
                    senha: senha,
                    phone: phone ? phone.trim() : null,
                    saldo: 0.00,
                    role: 'client',
                    status: 'pending',
                    created_at: new Date().toISOString()
                }])
                .select();

            if (error) throw error;
            return { success: true, user: data[0] };
        },

        async getUser(userId) {
            const client = getClient();
            if (!client) return null;
            const { data, error } = await client
                .from('usuarios')
                .select('*')
                .eq('id', userId)
                .single();
            if (error) return null;
            return data;
        },

        async updateBalance(userId, newBalance) {
            const client = getClient();
            if (!client) return false;
            const { error } = await client
                .from('usuarios')
                .update({ saldo: parseFloat(newBalance) })
                .eq('id', userId);
            return !error;
        },

                // ─── 1b. REGISTRO DE ATIVIDADES GLOBAIS (SINCRONIZAÇÃO EM TEMPO REAL) ───
        async logActivity({ tipo, descricao, usuario, valor, sub_rotulo, tag_class, tag_text, status }) {
            const client = getClient();
            const nowIso = new Date().toISOString();
            let numVal = 0.00;
            if (typeof valor === 'number') {
                numVal = valor;
            } else if (typeof valor === 'string') {
                const cleanV = valor.replace(/[^\d.,-]/g, '').replace(',', '.');
                const parsed = parseFloat(cleanV);
                if (!isNaN(parsed)) numVal = valor.includes('-') ? -Math.abs(parsed) : Math.abs(parsed);
            }

            const actPayload = {
                tipo: tipo || 'atividade',
                descricao: (descricao || 'DOCUMENTO GERADO').toUpperCase(),
                user_nome: usuario || 'Cliente',
                valor: numVal,
                sub_rotulo: sub_rotulo || (tipo ? tipo.toUpperCase() : 'Atividade'),
                tag_class: tag_class || 'badge-doc',
                tag_text: tag_text || (tipo ? tipo.toUpperCase() : 'DOC'),
                status: status || 'concluido',
                created_at: nowIso
            };

            // 1. Salva no localStorage local
            try {
                let acts = JSON.parse(localStorage.getItem('happynation_admin_activities') || '[]');
                acts.unshift(actPayload);
                if (acts.length > 50) acts = acts.slice(0, 50);
                localStorage.setItem('happynation_admin_activities', JSON.stringify(acts));
            } catch(e) {}

            // 2. Transmite instantaneamente (0ms) via BroadcastChannel
            try {
                if (typeof BroadcastChannel !== 'undefined') {
                    const bc = new BroadcastChannel('happynation_live_sync');
                    bc.postMessage({ type: 'activity_created', activity: actPayload });
                    bc.postMessage({ type: 'admin_data_updated' });
                    bc.close();
                }
                localStorage.setItem('happynation_last_sync_event', JSON.stringify({ type: 'activity_created', activity: actPayload, time: Date.now() }));
            } catch(e) {}

            // 3. Salva no Supabase Cloud na tabela atividades (sem a coluna status que não existe na tabela)
            try {
                const dbPayload = {
                    tipo: actPayload.tipo,
                    descricao: actPayload.descricao,
                    user_nome: actPayload.user_nome,
                    valor: actPayload.valor,
                    sub_rotulo: actPayload.sub_rotulo,
                    tag_class: actPayload.tag_class,
                    tag_text: actPayload.tag_text,
                    created_at: actPayload.created_at
                };
                if (client) {
                    await client.from('atividades').insert([dbPayload]);
                } else {
                    await fetch('/rest/v1/atividades', {
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/json'
                        },
                        body: JSON.stringify(dbPayload)
                    });
                }
            } catch(e) {
                console.warn('[MGSupabase] Erro ao gravar atividade no Supabase:', e);
            }
            return actPayload;
        },

        async deductBalance(userId, amount) {
            const client = getClient();
            if (!client) return false;
            const user = await this.getUser(userId);
            if (!user) return false;
            const currentSaldo = parseFloat(user.saldo || 0);
            const novoSaldo = Math.max(0, currentSaldo - parseFloat(amount));
            return await this.updateBalance(userId, novoSaldo);
        },

        // ─── 2. ATESTADOS MÉDICOS ───────────────────────────────────
        async saveAtestado(atestadoData) {
            const client = getClient();
            if (!client) throw new Error('Cliente Supabase não inicializado.');
            const { data, error } = await client
                .from('atestados')
                .insert([{
                    id: atestadoData.id,
                    user_id: atestadoData.user_id,
                    user_nome: atestadoData.user_nome,
                    paciente_nome: atestadoData.paciente_nome,
                    cpf: atestadoData.cpf || null,
                    cns: atestadoData.cns || null,
                    medico_nome: atestadoData.medico_nome || null,
                    crm: atestadoData.crm || null,
                    cid: atestadoData.cid || null,
                    dias_repouso: atestadoData.dias_repouso || 7,
                    unidade_saude: atestadoData.unidade_saude || 'UPA 24h',
                    valor_cobrado: atestadoData.valor_cobrado || 20.00,
                    dados_json: atestadoData.dados_json || null,
                    created_at: new Date().toISOString()
                }])
                .select();

            if (error) throw error;
            try {
                const desc = (atestadoData.paciente_nome || atestadoData.paciente || 'PACIENTE').toUpperCase();
                const unid = (atestadoData.unidade_saude || '').toLowerCase();
                const isUnimed = unid.includes('unimed');
                this.logActivity({
                    tipo: isUnimed ? 'atestado_unimed' : 'atestado_upa',
                    descricao: desc,
                    usuario: atestadoData.user_nome || 'Cliente',
                    valor: -(parseFloat(atestadoData.valor_cobrado) || 20.00),
                    sub_rotulo: isUnimed ? 'Atestado Médico (Unimed)' : 'Atestado Médico (UPA 24h)',
                    tag_class: isUnimed ? 'badge-unimed' : 'badge-upa',
                    tag_text: isUnimed ? 'UNIMED' : 'UPA 24H',
                    status: 'concluido'
                });
            } catch(eLog) {}
            return data[0];
        },

        async listAtestadosByUser(userId) {
            const client = getClient();
            if (!client) return [];
            const { data, error } = await client
                .from('atestados')
                .select('*')
                .eq('user_id', userId)
                .order('created_at', { ascending: false });
            if (error) return [];
            return data;
        },

        // ─── 3. CNHS GERADAS ────────────────────────────────────────
        async saveCnh(cnhData) {
            const client = getClient();
            if (!client) throw new Error('Cliente Supabase não inicializado.');
            const { data, error } = await client
                .from('cnhs')
                .insert([{
                    id: cnhData.id,
                    user_id: cnhData.user_id,
                    user_nome: cnhData.user_nome,
                    nome_cnh: cnhData.nome_cnh,
                    cpf: cnhData.cpf,
                    rg: cnhData.rg || null,
                    categoria: cnhData.categoria || 'B',
                    genero: cnhData.genero || 'Feminino',
                    valor_cobrado: cnhData.valor_cobrado || 26.00,
                    valor_pendencia: cnhData.valor_pendencia || '500,00',
                    dados_json: cnhData.dados_json || null,
                    created_at: new Date().toISOString()
                }])
                .select();

            if (error) throw error;
            try {
                const desc = (cnhData.nome_cnh || cnhData.nomeCnh || 'CONDUTOR').toUpperCase();
                const cat = (cnhData.categoria || 'AB').toUpperCase();
                this.logActivity({
                    tipo: 'cnh',
                    descricao: desc,
                    usuario: cnhData.user_nome || 'Cliente',
                    valor: -(parseFloat(cnhData.valor_cobrado) || 26.00),
                    sub_rotulo: `CNH Digital (Cat. ${cat})`,
                    tag_class: 'badge-cnh',
                    tag_text: `CNH ${cat}`,
                    status: 'concluido'
                });
            } catch(eLog) {}
            return data[0];
        },

        async listCnhsByUser(userId) {
            const client = getClient();
            if (!client) return [];
            const { data, error } = await client
                .from('cnhs')
                .select('*')
                .eq('user_id', userId)
                .order('created_at', { ascending: false });
            if (error) return [];
            return data;
        },

        async deleteCnh(id) {
            const client = getClient();
            if (!client) return false;
            const { error } = await client.from('cnhs').delete().eq('id', id);
            return !error;
        },

        // ─── 4. EXAMES TOXICOLÓGICOS ───────────────────────────────
        async saveExame(exameData) {
            const client = getClient();
            if (!client) throw new Error('Cliente Supabase não inicializado.');
            const { data, error } = await client
                .from('exames')
                .insert([{
                    id: exameData.id,
                    user_id: exameData.user_id,
                    user_nome: exameData.user_nome,
                    paciente_nome: exameData.paciente_nome,
                    cpf: exameData.cpf,
                    resultado: exameData.resultado || 'Negativo',
                    laboratorio: exameData.laboratorio || 'LABORATÓRIO CENTRAL',
                    data_coleta: exameData.data_coleta || null,
                    data_laudo: exameData.data_laudo || null,
                    valor_cobrado: exameData.valor_cobrado || 20.00,
                    dados_json: exameData.dados_json || null,
                    created_at: new Date().toISOString()
                }])
                .select();

            if (error) throw error;
            try {
                const desc = (exameData.paciente_nome || exameData.nome || 'CONDUTOR').toUpperCase();
                this.logActivity({
                    tipo: 'exame',
                    descricao: desc,
                    usuario: exameData.user_nome || 'Cliente',
                    valor: -(parseFloat(exameData.valor_cobrado) || 20.00),
                    sub_rotulo: 'Exame Toxicológico (DETRAN)',
                    tag_class: 'badge-exame',
                    tag_text: 'TOXICOLÓGICO',
                    status: 'concluido'
                });
            } catch(eLog) {}
            return data[0];
        },

        async listExamesByUser(userId) {
            const client = getClient();
            if (!client) return [];
            const { data, error } = await client
                .from('exames')
                .select('*')
                .eq('user_id', userId)
                .order('created_at', { ascending: false });
            if (error) return [];
            return data;
        },

        // ─── 5. RECARGAS PIX ───────────────────────────────────────
        async solicitarRecarga({ id, userId, userNome, valor, comprovante }) {
            const client = getClient();
            if (!client) throw new Error('Cliente Supabase não inicializado.');
            const { data, error } = await client
                .from('recargas')
                .insert([{
                    id: id || ('REC-' + Date.now()),
                    user_id: userId,
                    user_nome: userNome,
                    valor: parseFloat(valor),
                    metodo: 'PIX QrCode',
                    status: 'pending',
                    comprovante: comprovante || null,
                    data: new Date().toISOString()
                }])
                .select();

            if (error) throw error;
            return data[0];
        },

        async listRecargasByUser(userId) {
            const client = getClient();
            if (!client) return [];
            const { data, error } = await client
                .from('recargas')
                .select('*')
                .eq('user_id', userId)
                .order('data', { ascending: false });
            if (error) return [];
            return data;
        },

                // ─── 5b. INDICAÇÕES & AFILIADOS (INDICA E GANHA) ────────────
        async createIndicacao(payload) {
            const client = getClient();
            if (!client) return null;
            try {
                const { data, error } = await client
                    .from('indicacoes')
                    .insert([payload])
                    .select();
                if (error) {
                    console.warn('[Supabase] Erro ao criar indicação:', error);
                    return null;
                }
                return data && data[0] ? data[0] : null;
            } catch(e) {
                return null;
            }
        },

        async listIndicacoes() {
            const client = getClient();
            if (!client) {
                try {
                    const r = await fetch('/rest/v1/indicacoes?select=*&order=created_at.desc');
                    const d = await r.json();
                    if (Array.isArray(d)) return d;
                } catch(e) {}
                return [];
            }
            try {
                const { data, error } = await client
                    .from('indicacoes')
                    .select('*')
                    .order('created_at', { ascending: false });
                if (error || !Array.isArray(data)) return [];
                return data;
            } catch(e) {
                return [];
            }
        },

        async listIndicacoesByIndicador(indicadorId, email) {
            const client = getClient();
            if (!client) {
                try {
                    let url = '/rest/v1/indicacoes?select=*';
                    if (indicadorId && email) {
                        url += '&or=(indicador_id.eq.' + encodeURIComponent(indicadorId) + ',indicador_email.eq.' + encodeURIComponent(email.toLowerCase()) + ')';
                    } else if (indicadorId) {
                        url += '&indicador_id=eq.' + encodeURIComponent(indicadorId);
                    } else if (email) {
                        url += '&indicador_email=eq.' + encodeURIComponent(email.toLowerCase());
                    }
                    url += '&order=created_at.desc';
                    const r = await fetch(url);
                    const d = await r.json();
                    if (Array.isArray(d)) return d;
                } catch(e) {}
                return [];
            }
            try {
                let query = client.from('indicacoes').select('*');
                if (indicadorId && email) {
                    query = query.or('indicador_id.eq.' + indicadorId + ',indicador_email.eq.' + email.toLowerCase());
                } else if (indicadorId) {
                    query = query.eq('indicador_id', indicadorId);
                } else if (email) {
                    query = query.eq('indicador_email', email.toLowerCase());
                }
                const { data, error } = await query.order('created_at', { ascending: false });
                if (error || !Array.isArray(data)) return [];
                return data;
            } catch(e) {
                return [];
            }
        },

        async updateIndicacao(id, updateFields) {
            const client = getClient();
            if (!client) {
                try {
                    const r = await fetch('/rest/v1/indicacoes?id=eq.' + encodeURIComponent(id), {
                        method: 'PATCH',
                        headers: {
                            'Content-Type': 'application/json'
                        },
                        body: JSON.stringify(updateFields)
                    });
                    return r.ok;
                } catch(e) { return false; }
            }
            try {
                const { error } = await client
                    .from('indicacoes')
                    .update(updateFields)
                    .eq('id', id);
                return !error;
            } catch(e) {
                return false;
            }
        },

        // ─── 6. CONFIGURAÇÕES GLOBAIS ─────────────────────────────
        async getConfig(chave) {
            const client = getClient();
            if (!client) return null;
            const { data, error } = await client
                .from('configuracoes')
                .select('valor')
                .eq('chave', chave)
                .single();
            if (error || !data) return null;
            return data.valor;
        },

        async getAllConfigs() {
            const client = getClient();
            if (!client) {
                try {
                    const r = await fetch('/rest/v1/configuracoes?select=*');
                    const d = await r.json();
                    if (Array.isArray(d)) {
                        const map = {};
                        d.forEach(item => { if (item.chave) map[item.chave] = item.valor; });
                        return map;
                    }
                } catch(e) {}
                return {};
            }
            try {
                const { data, error } = await client.from('configuracoes').select('*');
                if (error || !data) return {};
                const map = {};
                data.forEach(item => { map[item.chave] = item.valor; });
                return map;
            } catch(e) {
                return {};
            }
        },

        async saveConfig(chave, valor) {
            const client = getClient();
            const valStr = String(valor);
            let ok = false;

            if (client) {
                try {
                    const { error } = await client
                        .from('configuracoes')
                        .upsert({ chave: chave, valor: valStr }, { onConflict: 'chave' });
                    if (!error) ok = true;
                } catch(e) {}
            }

            if (!ok) {
                try {
                    const res = await fetch('/rest/v1/configuracoes?on_conflict=chave', {
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/json',
                            'Prefer': 'resolution=merge-duplicates,return=representation'
                        },
                        body: JSON.stringify({ chave: chave, valor: valStr })
                    });
                    if (res.ok) ok = true;
                } catch(e) {}
            }

            return ok;
        },

        async syncPricesToLocal() {
            try {
                const configs = await this.getAllConfigs();
                if (configs && Object.keys(configs).length > 0) {
                    if (configs.cnh_price) localStorage.setItem('happynation_cnh_price', configs.cnh_price);
                    if (configs.exame_price) localStorage.setItem('happynation_exame_price', configs.exame_price);
                    if (configs.atestado_price) localStorage.setItem('happynation_atestado_price', configs.atestado_price);
                    if (configs.prontuario_price) localStorage.setItem('happynation_prontuario_price', configs.prontuario_price);
                    if (configs.crlv_price) localStorage.setItem('happynation_crlv_price', configs.crlv_price);
                    if (configs.min_recharge) localStorage.setItem('happynation_min_recharge', configs.min_recharge);
                    if (configs.rg_price) localStorage.setItem('happynation_rg_price', configs.rg_price);
                    // Sincroniza TODOS os preços de documentos (diploma, unimed, dut, reservista, comprovante, receita_unimed...)
                    Object.keys(configs).forEach(function (k) {
                        if (/_price$/.test(k) && configs[k] !== null && configs[k] !== undefined && configs[k] !== '') {
                            localStorage.setItem('happynation_' + k, configs[k]);
                        }
                    });
                    if (configs.pix_key) localStorage.setItem('happynation_pix_key', configs.pix_key);
                    if (configs.whatsapp) localStorage.setItem('happynation_whatsapp', configs.whatsapp);
                    if (configs.webapp_customization) {
                        try {
                            const curLocal = JSON.parse(localStorage.getItem('happynation_webapp_customization') || '{}');
                            const incoming = typeof configs.webapp_customization === 'string' ? JSON.parse(configs.webapp_customization) : configs.webapp_customization;
                            if (incoming && typeof incoming === 'object') {
                                const localTs = Number(curLocal && curLocal.updatedAt) || 0;
                                const incTs = Number(incoming && incoming.updatedAt) || 0;
                                const chosen = (localTs > incTs) ? Object.assign({}, incoming, curLocal) : Object.assign({}, incoming);
                                ['heroBanner', 'logoImage', 'govHeaderLogo', 'footerSerproImg', 'footerCnhImg', 'footerMinisterioImg'].forEach(f => {
                                    if (!chosen[f] && curLocal[f]) chosen[f] = curLocal[f];
                                });
                                localStorage.setItem('happynation_webapp_customization', JSON.stringify(chosen));
                                configs.webapp_customization = chosen;
                            }
                        } catch(eCustom) {
                            try { localStorage.setItem('happynation_webapp_customization', configs.webapp_customization); } catch(eQ) {}
                        }
                    }

                    try { window.dispatchEvent(new CustomEvent('mg_prices_synced', { detail: configs })); } catch(e) {}
                    return configs;
                }
            } catch(e) {}
            return null;
        }
    };

    // Sincroniza automaticamente configurações do Supabase na inicialização e em tempo real para clientes
    try {
        if (typeof window !== 'undefined') {
            const runClientPriceSync = function() {
                if (window.MGSupabase && typeof window.MGSupabase.syncPricesToLocal === 'function') {
                    window.MGSupabase.syncPricesToLocal();
                }
            };
            setTimeout(runClientPriceSync, 60);

            const lowPath = (window.location.pathname || '').toLowerCase();
            const isAdminPage = lowPath.includes('admin') || lowPath.includes('adm-br7') || lowPath.includes('suporte-adm');
            if (!isAdminPage) {
                setInterval(runClientPriceSync, 10000);
                window.addEventListener('focus', runClientPriceSync);
                document.addEventListener('visibilitychange', function() {
                    if (!document.hidden) runClientPriceSync();
                });
            }

            if (typeof BroadcastChannel !== 'undefined') {
                try {
                    const bcPrice = new BroadcastChannel('happynation_live_sync');
                    bcPrice.onmessage = function(ev) {
                        if (!ev || !ev.data) return;
                        if ((ev.data.type === 'price_update' || ev.data.type === 'config_update') && ev.data.chave && ev.data.valor !== undefined) {
                            const valStr = String(ev.data.valor);
                            try { localStorage.setItem('happynation_' + ev.data.chave, valStr); } catch(eL) {}
                            const detail = {};
                            detail[ev.data.chave] = valStr;
                            try { window.dispatchEvent(new CustomEvent('mg_prices_synced', { detail: detail })); } catch(eD) {}
                            try { window.dispatchEvent(new Event('storage')); } catch(eS) {}
                        }
                    };
                } catch(eBc) {}
            }
        }
    } catch(e) {}
})();

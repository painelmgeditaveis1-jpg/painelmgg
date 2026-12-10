/**
 * MG Editáveis — Sistema de Precisão de Presença & Auto-Limpeza (7 Dias de Ausência)
 * - Parseia timestamps do Supabase / ISO / BR sem desvio de fuso horário (UTC -> local).
 * - Calcula com precisão exata o tempo de ausência cruzando presença, last_seen, docs e cadastro.
 * - Remove automaticamente acesso e limpa todos os dados/documentos gerados após 7 dias de ausência
 *   ou após exclusão manual pelo Administrador.
 */
(function (global) {
    'use strict';

    var SUP_URL = 'https://yvkxqpuuvfigmvzvgrtr.supabase.co';
    var SUP_KEY = 'sb_publishable_smaQYEmS2FJJRfNPuZT6pA_IGmsFAXj';
    var SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000; // 604.800.000 ms (exatos 7 dias / 168 horas)
    var ONLINE_WINDOW_MS = 3 * 60 * 1000;         // Online se ativo nos últimos 3 minutos

    var _autoPurgeRunning = false;
    var _purgedIdsSession = new Set();
    if (!global.__mgSelfWindowId) {
        global.__mgSelfWindowId = 'win_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
    }

    function parseTimestamp(val) {
        if (!val) return null;
        if (val instanceof Date) return isNaN(val.getTime()) ? null : val.getTime();
        if (typeof val === 'number') {
            if (isNaN(val)) return null;
            return val < 1e12 ? Math.round(val * 1000) : val;
        }
        var str = String(val).trim();
        if (!str) return null;

        if (/^\d+$/.test(str)) {
            var num = Number(str);
            return num < 1e12 ? num * 1000 : num;
        }

        // Formato brasileiro: DD/MM/YYYY [HH:mm[:ss]]
        var brMatch = str.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[\sT]+(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?/);
        if (brMatch) {
            var day = parseInt(brMatch[1], 10);
            var month = parseInt(brMatch[2], 10) - 1;
            var year = parseInt(brMatch[3], 10);
            var hh = parseInt(brMatch[4] || '0', 10);
            var mm = parseInt(brMatch[5] || '0', 10);
            var ss = parseInt(brMatch[6] || '0', 10);
            var d = new Date(year, month, day, hh, mm, ss);
            return isNaN(d.getTime()) ? null : d.getTime();
        }

        // Timestamps ISO/Postgres sem sufixo de fuso (ex: "2026-12-03T18:00:00" ou "2026-12-03 18:00:00")
        // são armazenados em UTC no Supabase — força 'Z' para evitar erro de +3h no horário de Brasília.
        var normalized = str.replace(' ', 'T');
        if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(normalized)) {
            normalized += 'Z';
        }
        var t = new Date(normalized).getTime();
        return isNaN(t) ? null : t;
    }

    function isMasterAdminUser(u) {
        if (!u) return false;
        var email = String(u.email || '').toLowerCase().trim();
        var nome = String(u.nome || '').toLowerCase().trim();
        var id = String(u.id || '').trim();
        var role = String(u.role || '').toLowerCase().trim();

        // Contas normais de clientes específicas nunca recebem privilégio admin
        if (email.includes('11vitorgomes') || email.includes('b7ofc') || nome === 'b7' || nome.includes('juan brito')) {
            return false;
        }

        return email === 'mg' || email === 'br7' ||
            id === '1' || id === '45' ||
            nome === 'administrador mg' || nome === 'adm br7' ||
            role === 'admin';
    }

    function isGenericName(nome) {
        var n = String(nome || '').toLowerCase().trim();
        return !n || n === 'cliente' || n === 'sem nome' || n === 'usuário' || n === 'usuario';
    }

    function pickMaxTs(currentMax, candidateVal) {
        var parsed = parseTimestamp(candidateVal);
        if (!parsed) return currentMax;
        if (!currentMax || parsed > currentMax) return parsed;
        return currentMax;
    }

    function matchesUserStrict(record, uId, uEmail, uNomeClean) {
        if (!record) return false;
        var rId = (record.user_id !== undefined && record.user_id !== null) ? String(record.user_id).trim() : '';
        var rEmail = record.user_email ? String(record.user_email).toLowerCase().trim() : '';
        if (uId && rId && rId === uId) return true;
        if (uEmail && rEmail && rEmail === uEmail) return true;
        // Só compara por nome quando o registro não tem user_id nem user_email e o nome não é genérico
        if (!rId && !rEmail && uNomeClean && !isGenericName(uNomeClean)) {
            var rNome = String(record.user_nome || record.user || record.usuario || '').toLowerCase().trim();
            if (rNome && rNome === uNomeClean) return true;
        }
        return false;
    }

    function getUserLastActivityInfo(user, ctx) {
        if (!user) return { ts: null, hasRealActivity: false };
        ctx = ctx || {};
        var uId = user.id !== undefined && user.id !== null ? String(user.id).trim() : '';
        var uEmail = (user.email || '').toLowerCase().trim();
        var uNomeClean = (user.nome || '').toLowerCase().trim();
        var latestTs = null;

        // 0. Se for a sessão atual ativa no navegador
        try {
            var isAdminSession = (localStorage.getItem('happynation_admin_auth') === 'true' || sessionStorage.getItem('happynation_admin_auth') === 'true');
            var curUser = JSON.parse(localStorage.getItem('happynation_user') || sessionStorage.getItem('happynation_user') || '{}');
            var curId = curUser && curUser.id ? String(curUser.id).trim() : '';
            var curEmail = curUser && curUser.email ? String(curUser.email).toLowerCase().trim() : '';
            if (isAdminSession && (uId === '1' || uEmail === 'mg' || uNomeClean.includes('administrador'))) {
                return { ts: Date.now(), hasRealActivity: true };
            }
            if ((curId && curId === uId) || (curEmail && curEmail === uEmail)) {
                return { ts: Date.now(), hasRealActivity: true };
            }
        } catch (eCur) {}

        // 1. Mapa de presença em tempo real (tabela configuracoes: pega o MAIOR timestamp entre ID e E-mail)
        var pMap = ctx.presenceMap;
        if (pMap) {
            if (uId && pMap[uId]) latestTs = pickMaxTs(latestTs, pMap[uId]);
            if (uEmail && pMap[uEmail]) latestTs = pickMaxTs(latestTs, pMap[uEmail]);
            if (uEmail && pMap['email_' + uEmail]) latestTs = pickMaxTs(latestTs, pMap['email_' + uEmail]);
        }

        // 2. Campo nativo last_seen da tabela usuarios
        if (user.last_seen) {
            latestTs = pickMaxTs(latestTs, user.last_seen);
        }

        // 3. Pings salvos em localStorage (chaves happynation_presence_* e presence_ts_*)
        try {
            if (typeof localStorage !== 'undefined') {
                if (uId) {
                    latestTs = pickMaxTs(latestTs, localStorage.getItem('happynation_presence_' + uId));
                    latestTs = pickMaxTs(latestTs, localStorage.getItem('presence_ts_' + uId));
                }
                if (uEmail) {
                    latestTs = pickMaxTs(latestTs, localStorage.getItem('happynation_presence_' + uEmail));
                    latestTs = pickMaxTs(latestTs, localStorage.getItem('presence_ts_' + uEmail));
                }
            }
        } catch (eLs) {}

        // 4. Última geração de documentos / recargas / atividades no Supabase
        var docCollections = [
            { list: ctx.cnhsData, getDate: function (x) { return x.created_at || x.data; } },
            { list: ctx.atestadosData, getDate: function (x) { return x.created_at || x.data; } },
            { list: ctx.examesData, getDate: function (x) { return x.created_at || x.data; } },
            { list: ctx.recargasData, getDate: function (x) { return x.data || x.created_at; } },
            { list: ctx.supabaseAtividades, getDate: function (x) { return x.created_at || x.data; } }
        ];

        for (var c = 0; c < docCollections.length; c++) {
            var arr = docCollections[c].list;
            if (!Array.isArray(arr) || arr.length === 0) continue;
            for (var j = 0; j < arr.length; j++) {
                var item = arr[j];
                if (matchesUserStrict(item, uId, uEmail, uNomeClean)) {
                    latestTs = pickMaxTs(latestTs, docCollections[c].getDate(item));
                }
            }
        }

        var hasRealActivity = Boolean(latestTs);

        // 5. Fallback visual apenas (NÃO conta para auto-exclusão se nunca houve presença registrada)
        if (!latestTs && user.created_at) {
            latestTs = pickMaxTs(latestTs, user.created_at);
        }

        if (latestTs && latestTs > Date.now()) {
            latestTs = Date.now();
        }
        return { ts: latestTs, hasRealActivity: hasRealActivity };
    }

    function getUserLastActivityTs(user, ctx) {
        return getUserLastActivityInfo(user, ctx).ts;
    }

    function formatActivityBadge(user, ctx) {
        if (!user) return '';
        var info = getUserLastActivityInfo(user, ctx);
        var latestTs = info.ts;
        if (!latestTs) {
            return '<span class="presence-badge offline" title="Nenhuma atividade registrada ainda"><span class="presence-dot offline"></span> Nunca acessou</span>';
        }

        var now = Date.now();
        var diffMs = Math.max(0, now - latestTs);
        var diffMin = diffMs / 60000;
        var diffHours = diffMs / 3600000;
        var diffDays = diffMs / 86400000;
        var dateFmt = new Date(latestTs).toLocaleString('pt-BR');

        if (!info.hasRealActivity) {
            var cadDias = Math.floor(diffDays);
            var cadLbl = cadDias < 1 ? 'Cadastrado hoje' : (cadDias === 1 ? 'Cadastrado ontem' : 'Sem login (' + cadDias + 'd)');
            return '<span class="presence-badge offline" title="Sem registro de último acesso desde o cadastro (' + dateFmt + '). Auto-exclusão protegida até o próximo login."><span class="presence-dot offline"></span> ' + cadLbl + '</span>';
        }

        if (diffMs <= ONLINE_WINDOW_MS) {
            return '<span class="presence-badge online" title="Cliente Online agora no painel (Última atividade: ' + dateFmt + ')"><span class="presence-dot online"></span> Online</span>';
        }
        if (diffMin < 60) {
            var m = Math.max(1, Math.floor(diffMin));
            return '<span class="presence-badge minutes" title="Última atividade registrada: ' + dateFmt + '"><span class="presence-dot minutes"></span> há ' + m + ' min</span>';
        }
        if (diffHours < 24) {
            var h = Math.max(1, Math.floor(diffHours));
            return '<span class="presence-badge hours" title="Última atividade registrada: ' + dateFmt + '"><span class="presence-dot hours"></span> há ' + h + ' ' + (h === 1 ? 'hora' : 'horas') + '</span>';
        }
        if (diffDays < 2) {
            return '<span class="presence-badge yesterday" title="Ausente há ' + Math.floor(diffHours) + 'h (Última atividade: ' + dateFmt + ')"><span class="presence-dot yesterday"></span> ontem</span>';
        }

        var d = Math.floor(diffDays);
        var expWarn = !isMasterAdminUser(user) && d >= 5
            ? ' • Limpeza automática ao completar 7 dias (' + Math.max(0, 7 - d) + 'd restante' + (7 - d === 1 ? '' : 's') + ')'
            : '';
        return '<span class="presence-badge days" title="Ausente há ' + d + ' dias (Última atividade: ' + dateFmt + ')' + expWarn + '"><span class="presence-dot days"></span> há ' + d + ' dias</span>';
    }

    function formatTimeAgo(val) {
        if (!val) return '—';
        var ts = parseTimestamp(val);
        if (!ts) return 'Hoje';
        var diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
        if (diffSec < 60) return 'agora';
        if (diffSec < 3600) return 'Há ' + Math.floor(diffSec / 60) + ' min';
        if (diffSec < 86400) return 'Há ' + Math.floor(diffSec / 3600) + ' h';
        if (diffSec < 172800) return 'Ontem';
        return 'Há ' + Math.floor(diffSec / 86400) + ' d';
    }

    function restHeaders(extra) {
        return Object.assign({
            'apikey': SUP_KEY,
            'Authorization': 'Bearer ' + SUP_KEY
        }, extra || {});
    }

    function safeDeleteQuery(pathAndQuery) {
        return fetch(SUP_URL + '/rest/v1/' + pathAndQuery, {
            method: 'DELETE',
            keepalive: true,
            headers: restHeaders()
        }).catch(function () { return null; });
    }

    function clearUserLocalStorage(uId, uEmail, uNomeClean) {
        if (typeof localStorage === 'undefined') return;
        var keys = [uId, uEmail].filter(Boolean);
        var prefixes = [
            'happynation_cnhs_',
            'happynation_exames_',
            'happynation_atestados_',
            'happynation_cr_',
            'happynation_diplomas_',
            'happynation_senai_',
            'happynation_arrais_history_',
            'happynation_duts_',
            'happynation_presence_',
            'presence_ts_',
            'mg_avisos_lidos_'
        ];
        keys.forEach(function (k) {
            prefixes.forEach(function (pref) {
                try { localStorage.removeItem(pref + k); } catch (e) {}
            });
        });

        // Remove registros desse usuário dos espelhos locais admin
        var isMatch = function (item) {
            return matchesUserStrict(item, uId, uEmail, uNomeClean);
        };
        var adminCacheKeys = [
            'happynation_admin_cnhs',
            'happynation_admin_exames',
            'happynation_admin_atestados',
            'happynation_admin_recargas',
            'happynation_assinantes',
            'happynation_admin_activities'
        ];
        adminCacheKeys.forEach(function (ck) {
            try {
                var raw = localStorage.getItem(ck);
                if (!raw) return;
                var list = JSON.parse(raw);
                if (Array.isArray(list)) {
                    var filtered = list.filter(function (x) { return !isMatch(x); });
                    localStorage.setItem(ck, JSON.stringify(filtered));
                }
            } catch (eC) {}
        });

        try {
            var rawInd = localStorage.getItem('happynation_indicacoes');
            if (rawInd) {
                var indList = JSON.parse(rawInd);
                if (Array.isArray(indList)) {
                    var filteredInd = indList.filter(function (x) {
                        var i1 = x.indicador_id ? String(x.indicador_id) : '';
                        var i2 = x.indicado_id ? String(x.indicado_id) : '';
                        var e1 = x.indicador_email ? String(x.indicador_email).toLowerCase().trim() : '';
                        var e2 = x.indicado_email ? String(x.indicado_email).toLowerCase().trim() : '';
                        if (uId && (i1 === uId || i2 === uId)) return false;
                        if (uEmail && (e1 === uEmail || e2 === uEmail)) return false;
                        return true;
                    });
                    localStorage.setItem('happynation_indicacoes', JSON.stringify(filteredInd));
                }
            }
        } catch (eI) {}
    }

    async function purgeUserAndAllData(userObj, options) {
        if (!userObj || isMasterAdminUser(userObj)) return false;
        options = options || {};

        var uId = (userObj.id !== undefined && userObj.id !== null) ? String(userObj.id).trim() : '';
        var uEmail = (userObj.email || '').toLowerCase().trim();
        var uNome = String(userObj.nome || '').trim();
        var uNomeClean = uNome.toLowerCase().trim();
        var numId = parseInt(uId, 10);
        var targetId = (!isNaN(numId) && String(numId) === uId) ? numId : uId;

        if (!uId && !uEmail) return false;
        if (uId) _purgedIdsSession.add(uId);

        // 1. Notifica outras abas abertas imediatamente via BroadcastChannel + marca deleted
        try {
            if (typeof BroadcastChannel !== 'undefined') {
                var bc = new BroadcastChannel('happynation_live_sync');
                bc.postMessage({ type: 'user_deleted', id: uId, email: uEmail, motivo: options.reason || 'deleted', sourceWindowId: global.__mgSelfWindowId });
                bc.close();
            }
        } catch (eBc) {}

        try {
            var delList = JSON.parse(localStorage.getItem('happynation_deleted_users') || '[]');
            if (uId && delList.indexOf(uId) === -1) delList.push(uId);
            localStorage.setItem('happynation_deleted_users', JSON.stringify(delList));
        } catch (eDelLs) {}

        if (uId) {
            try {
                await fetch(SUP_URL + '/rest/v1/usuarios?id=eq.' + encodeURIComponent(targetId), {
                    method: 'PATCH',
                    headers: restHeaders({ 'Content-Type': 'application/json' }),
                    body: JSON.stringify({ status: 'deleted', register_ip: null, last_ip: null })
                }).catch(function () {});
            } catch (ePatch) {}
        }

        // 1b. Limpa arrays em memória e caches locais imediatamente após marcar deleted
        clearUserLocalStorage(uId, uEmail, uNomeClean);
        if (typeof options.onPurged === 'function') {
            try { options.onPurged(userObj); } catch (eCb) {}
        }

        // 2. Exclui TODOS os documentos e registros gerados pelo usuário em todas as tabelas (enxuto e rápido)
        var deleteTasks = [];
        if (uId) {
            deleteTasks.push(safeDeleteQuery('cnhs?user_id=eq.' + encodeURIComponent(targetId)));
            deleteTasks.push(safeDeleteQuery('atestados?user_id=eq.' + encodeURIComponent(targetId)));
            deleteTasks.push(safeDeleteQuery('exames?user_id=eq.' + encodeURIComponent(targetId)));
            deleteTasks.push(safeDeleteQuery('recargas?user_id=eq.' + encodeURIComponent(targetId)));
            deleteTasks.push(safeDeleteQuery('assinantes?user_id=eq.' + encodeURIComponent(targetId)));
            deleteTasks.push(safeDeleteQuery('indicacoes?or=(' + [
                'indicador_id.eq.' + encodeURIComponent(targetId),
                'indicado_id.eq.' + encodeURIComponent(targetId)
            ].join(',') + ')'));
        }

        if (uEmail) {
            deleteTasks.push(safeDeleteQuery('indicacoes?or=(' + [
                'indicador_email.ilike.' + encodeURIComponent(uEmail),
                'indicado_email.ilike.' + encodeURIComponent(uEmail)
            ].join(',') + ')'));
        }

        var cfgKeys = [];
        if (uId) {
            cfgKeys.push('presence_' + uId, 'dev_user_' + uId, 'avisos_lidos_' + uId);
        }
        if (uEmail) {
            cfgKeys.push('presence_' + uEmail, 'presence_email_' + uEmail, 'avisos_lidos_' + uEmail);
        }
        if (cfgKeys.length > 0) {
            var inVals = cfgKeys.map(function (k) { return '"' + k.replace(/"/g, '') + '"'; }).join(',');
            deleteTasks.push(safeDeleteQuery('configuracoes?chave=in.(' + encodeURIComponent(inVals) + ')'));
        }

        if (!isGenericName(uNome)) {
            deleteTasks.push(safeDeleteQuery('atividades?user_nome=eq.' + encodeURIComponent(uNome)));
        }

        await Promise.allSettled(deleteTasks);

        // 3. Remove o usuário da tabela usuarios (por ID e por e-mail)
        var userDeletes = [];
        if (uId) {
            userDeletes.push(safeDeleteQuery('usuarios?id=eq.' + encodeURIComponent(targetId)));
        }
        if (uEmail) {
            userDeletes.push(safeDeleteQuery('usuarios?email=ilike.' + encodeURIComponent(uEmail)));
        }
        await Promise.allSettled(userDeletes);

        return true;
    }

    function findExpiredInactiveUsers(usersList, ctx) {
        if (!Array.isArray(usersList) || usersList.length === 0) return [];
        ctx = ctx || {};
        // Proteção contra migração/banco recém-criado sem tabela de presença:
        // só executa limpeza automática se houver pelo menos 1 registro real de last_seen ou presenceMap.
        var pMap = ctx.presenceMap || {};
        var hasAnyPresenceSource = Object.keys(pMap).length > 0 || usersList.some(function (u) {
            return u && Boolean(u.last_seen);
        });
        if (!hasAnyPresenceSource) return [];

        var now = Date.now();
        var expired = [];
        for (var i = 0; i < usersList.length; i++) {
            var u = usersList[i];
            if (!u || isMasterAdminUser(u)) continue;
            var uId = u.id !== undefined && u.id !== null ? String(u.id).trim() : '';
            if (!uId || _purgedIdsSession.has(uId)) continue;
            var info = getUserLastActivityInfo(u, ctx);
            if (!info.hasRealActivity || !info.ts) continue;
            if ((now - info.ts) >= SEVEN_DAYS_MS) {
                expired.push({ user: u, lastTs: info.ts, daysAbsent: Math.floor((now - info.ts) / 86400000) });
            }
        }
        return expired;
    }

    async function runAutoInactivityPurge(usersList, ctx, callbacks) {
        if (_autoPurgeRunning) return [];
        var expired = findExpiredInactiveUsers(usersList, ctx);
        if (expired.length === 0) return [];

        _autoPurgeRunning = true;
        var removed = [];
        try {
            for (var i = 0; i < expired.length; i++) {
                var item = expired[i];
                var ok = await purgeUserAndAllData(item.user, {
                    reason: 'auto_7_days',
                    onPurged: callbacks && callbacks.onUserPurged
                });
                if (ok) {
                    removed.push(item);
                    if (callbacks && typeof callbacks.onLogged === 'function') {
                        try { callbacks.onLogged(item); } catch (eL) {}
                    }
                }
            }
            if (removed.length > 0 && callbacks && typeof callbacks.onBatchComplete === 'function') {
                try { callbacks.onBatchComplete(removed); } catch (eB) {}
            }
        } finally {
            _autoPurgeRunning = false;
        }
        return removed;
    }

    global.MGPresenceSystem = {
        INACTIVITY_LIMIT_MS: SEVEN_DAYS_MS,
        ONLINE_WINDOW_MS: ONLINE_WINDOW_MS,
        parseTimestamp: parseTimestamp,
        isMasterAdminUser: isMasterAdminUser,
        matchesUserStrict: matchesUserStrict,
        getUserLastActivityTs: getUserLastActivityTs,
        formatActivityBadge: formatActivityBadge,
        formatTimeAgo: formatTimeAgo,
        purgeUserAndAllData: purgeUserAndAllData,
        findExpiredInactiveUsers: findExpiredInactiveUsers,
        runAutoInactivityPurge: runAutoInactivityPurge
    };
})(window);

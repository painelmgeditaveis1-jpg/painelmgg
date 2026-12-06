/**
 * MG Editáveis — Sistema Global de Avisos & Notificações em Tempo Real (ADM -> Cliente)
 * - Sincroniza via Supabase Realtime (tabela avisos_admin + configuracoes), BroadcastChannel e polling leve.
 * - Atualiza automaticamente o sininho de notificações em todas as páginas do cliente:
 *   sininho vermelho + contador numérico quando houver avisos não lidos, toast ao vivo em tempo real,
 *   modal/dropdown de leitura e botão "Marcar todas como lidas".
 */
(function () {
    'use strict';

    if (window.__MGAvisosSyncInitialized) return;
    window.__MGAvisosSyncInitialized = true;

    var SUP_URL = 'https://jrbcrgfgujsejobmclix.supabase.co';
    var SUP_KEY = 'sb_publishable_l3aStCvJbn5AoyYVvEf3sw_ZAJxMAoF';
    var CONFIG_KEY = 'mg_avisos_globais';
    var LOCAL_CACHE_KEY = 'mg_avisos_globais_cache';
    var BC_NAME = 'happynation_live_sync';

    var ICON_BELL_SVG = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>';
    var ICON_BELL_LG_SVG = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>';
    var ICON_CHECK_ALL_SVG = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 7 17l-5-5"/><path d="m22 10-7.5 7.5L13 16"/></svg>';
    var ICON_CLOSE_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>';

    var TIPO_META = {
        aviso: {
            label: 'Aviso',
            svg: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>',
            color: '#38bdf8',
            bg: 'rgba(56,189,248,0.12)',
            border: 'rgba(56,189,248,0.28)'
        },
        importante: {
            label: 'Importante',
            svg: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>',
            color: '#f59e0b',
            bg: 'rgba(245,158,11,0.12)',
            border: 'rgba(245,158,11,0.3)'
        },
        novidade: {
            label: 'Novidade',
            svg: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>',
            color: '#00dc82',
            bg: 'rgba(0,220,130,0.12)',
            border: 'rgba(0,220,130,0.28)'
        },
        urgente: {
            label: 'Urgente',
            svg: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polygon points="7.86 2 16.14 2 22 7.86 22 16.14 16.14 22 7.86 22 2 16.14 2 7.86 7.86 2"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>',
            color: '#ef4444',
            bg: 'rgba(239,68,68,0.14)',
            border: 'rgba(239,68,68,0.34)'
        }
    };

    var _notices = [];
    var _readIds = [];
    var _readSyncedFromCloud = false;
    var _initialLoadDone = false;
    var _knownIds = new Set();
    var _bc = null;
    var _rtChannel = null;
    var _pollTimer = null;
    var _bellEl = null;
    var _panelOpen = false;
    var _listeners = [];

    function getCurrentUser() {
        try {
            var raw = localStorage.getItem('happynation_user') || sessionStorage.getItem('happynation_user');
            if (!raw) return null;
            return JSON.parse(raw);
        } catch (e) {
            return null;
        }
    }

    function getUserKey() {
        var u = getCurrentUser();
        if (!u) return 'anon';
        var raw = (u.id ? String(u.id) : '') || (u.email ? String(u.email).toLowerCase().trim() : '');
        return (raw || 'anon').replace(/[^a-z0-9_@.-]/gi, '_');
    }

    function getReadStorageKey() {
        return 'mg_avisos_lidos_' + getUserKey();
    }

    function getReadCloudKey() {
        return 'avisos_lidos_' + getUserKey();
    }

    function getToastedSessionKey() {
        return 'mg_avisos_toasted_' + getUserKey();
    }

    function isClientPage() {
        var p = (window.location.pathname || '').toLowerCase();
        if (p.includes('admin.html') || p.includes('adm-br7.html')) return false;
        if (p.includes('/admin/') || p.includes('login.html') || p.includes('validar-')) return false;
        if (p.includes('/app/') || p.includes('autenticacao.html')) return false;
        return true;
    }

    function escapeHtml(str) {
        return String(str || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function formatDateBr(iso) {
        if (!iso) return '';
        try {
            var d = new Date(iso);
            if (isNaN(d.getTime())) return String(iso);
            return d.toLocaleString('pt-BR', {
                day: '2-digit',
                month: '2-digit',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit'
            });
        } catch (e) {
            return '';
        }
    }

    function normalizeNotice(n) {
        if (!n || typeof n !== 'object') return null;
        return {
            id: String(n.id || ('av_' + Date.now())),
            titulo: String(n.titulo || 'Aviso da Administração').trim(),
            mensagem: String(n.mensagem || '').trim(),
            tipo: TIPO_META[n.tipo] ? n.tipo : 'aviso',
            autor: String(n.autor || 'Administração MG').trim(),
            ativo: n.ativo !== false,
            created_at: n.created_at || new Date().toISOString()
        };
    }

    function sortNotices(list) {
        return (Array.isArray(list) ? list : [])
            .map(normalizeNotice)
            .filter(function (n) { return n && n.ativo !== false && (n.titulo || n.mensagem); })
            .sort(function (a, b) {
                return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
            });
    }

    function loadLocalCache() {
        try {
            var raw = localStorage.getItem(LOCAL_CACHE_KEY);
            if (raw) _notices = sortNotices(JSON.parse(raw));
        } catch (e) {}

        try {
            var rRaw = localStorage.getItem(getReadStorageKey());
            if (rRaw) {
                var parsed = JSON.parse(rRaw);
                if (Array.isArray(parsed)) _readIds = parsed.map(String);
            }
        } catch (e) {}
    }

    function saveLocalCache(list) {
        try {
            localStorage.setItem(LOCAL_CACHE_KEY, JSON.stringify(list));
        } catch (e) {}
    }

    function saveReadIdsLocal(ids) {
        _readIds = Array.from(new Set((ids || []).map(String)));
        try {
            localStorage.setItem(getReadStorageKey(), JSON.stringify(_readIds));
        } catch (e) {}
    }

    function syncReadIdsToCloud(ids) {
        var u = getCurrentUser();
        if (!u) return Promise.resolve(false);
        return fetch(SUP_URL + '/rest/v1/configuracoes', {
            method: 'POST',
            headers: {
                'apikey': SUP_KEY,
                'Authorization': 'Bearer ' + SUP_KEY,
                'Content-Type': 'application/json',
                'Prefer': 'resolution=merge-duplicates'
            },
            body: JSON.stringify({
                chave: getReadCloudKey(),
                valor: JSON.stringify(_readIds)
            })
        }).then(function (r) { return r.ok; }).catch(function () { return false; });
    }

    function fetchReadIdsFromCloud() {
        var u = getCurrentUser();
        if (!u || _readSyncedFromCloud) return Promise.resolve(_readIds);
        return fetch(SUP_URL + '/rest/v1/configuracoes?chave=eq.' + encodeURIComponent(getReadCloudKey()) + '&select=valor', {
            headers: { 'apikey': SUP_KEY, 'Authorization': 'Bearer ' + SUP_KEY }
        })
            .then(function (r) { return r.ok ? r.json() : []; })
            .then(function (rows) {
                _readSyncedFromCloud = true;
                if (Array.isArray(rows) && rows.length > 0 && rows[0].valor) {
                    try {
                        var cloudIds = JSON.parse(rows[0].valor);
                        if (Array.isArray(cloudIds)) {
                            saveReadIdsLocal(_readIds.concat(cloudIds.map(String)));
                        }
                    } catch (e) {}
                }
                return _readIds;
            })
            .catch(function () { return _readIds; });
    }

    function syncConfigMirror(list) {
        return fetch(SUP_URL + '/rest/v1/configuracoes', {
            method: 'POST',
            headers: {
                'apikey': SUP_KEY,
                'Authorization': 'Bearer ' + SUP_KEY,
                'Content-Type': 'application/json',
                'Prefer': 'resolution=merge-duplicates'
            },
            body: JSON.stringify({
                chave: CONFIG_KEY,
                valor: JSON.stringify(list)
            })
        }).then(function (r) { return r.ok; }).catch(function () { return false; });
    }

    async function fetchNotices() {
        var fetched = null;

        // 1. Tenta tabela dedicada public.avisos_admin
        try {
            var res = await fetch(SUP_URL + '/rest/v1/avisos_admin?ativo=eq.true&order=created_at.desc&limit=50', {
                headers: { 'apikey': SUP_KEY, 'Authorization': 'Bearer ' + SUP_KEY }
            });
            if (res.ok) {
                var rows = await res.json();
                if (Array.isArray(rows)) {
                    fetched = sortNotices(rows);
                }
            }
        } catch (e) {}

        // 2. Fallback para configuracoes (chave mg_avisos_globais) caso a tabela ainda não exista ou retorne vazia com cache na configuracoes
        if (fetched === null) {
            try {
                var rCfg = await fetch(SUP_URL + '/rest/v1/configuracoes?chave=eq.' + encodeURIComponent(CONFIG_KEY) + '&select=valor', {
                    headers: { 'apikey': SUP_KEY, 'Authorization': 'Bearer ' + SUP_KEY }
                });
                if (rCfg.ok) {
                    var cfgRows = await rCfg.json();
                    if (Array.isArray(cfgRows) && cfgRows.length > 0 && cfgRows[0].valor) {
                        var parsed = JSON.parse(cfgRows[0].valor);
                        if (Array.isArray(parsed)) {
                            fetched = sortNotices(parsed);
                        }
                    } else if (Array.isArray(cfgRows) && cfgRows.length === 0) {
                        fetched = [];
                    }
                }
            } catch (e2) {}
        } else if (fetched.length === 0) {
            // Se avisos_admin existe mas está vazia, checa se há avisos antigos salvos em configuracoes antes do SQL ser rodado
            try {
                var rCfg2 = await fetch(SUP_URL + '/rest/v1/configuracoes?chave=eq.' + encodeURIComponent(CONFIG_KEY) + '&select=valor', {
                    headers: { 'apikey': SUP_KEY, 'Authorization': 'Bearer ' + SUP_KEY }
                });
                if (rCfg2.ok) {
                    var cfgRows2 = await rCfg2.json();
                    if (Array.isArray(cfgRows2) && cfgRows2.length > 0 && cfgRows2[0].valor) {
                        var parsed2 = JSON.parse(cfgRows2[0].valor);
                        if (Array.isArray(parsed2) && parsed2.length > 0) {
                            fetched = sortNotices(parsed2);
                        }
                    }
                }
            } catch (e3) {}
        }

        if (fetched !== null) {
            handleIncomingNotices(fetched, true);
        }
        return _notices;
    }

    function getToastedIds() {
        try {
            var raw = sessionStorage.getItem(getToastedSessionKey());
            if (raw) {
                var arr = JSON.parse(raw);
                if (Array.isArray(arr)) return new Set(arr.map(String));
            }
        } catch (e) {}
        return new Set();
    }

    function markToastedId(id) {
        try {
            var set = getToastedIds();
            set.add(String(id));
            sessionStorage.setItem(getToastedSessionKey(), JSON.stringify(Array.from(set).slice(-60)));
        } catch (e) {}
    }

    function handleIncomingNotices(newList, fromCloud) {
        var sorted = sortNotices(newList);
        var prevSet = _knownIds;
        var newlyArrived = [];

        sorted.forEach(function (n) {
            if (_initialLoadDone && !prevSet.has(n.id) && !isNoticeRead(n.id)) {
                newlyArrived.push(n);
            }
            _knownIds.add(n.id);
        });

        _notices = sorted;
        saveLocalCache(sorted);

        if (!_initialLoadDone) {
            _initialLoadDone = true;
            // Na primeira carga da sessão, exibe alerta discreto para avisos não lidos ainda não alertados nesta aba
            var toasted = getToastedIds();
            var unreadFirst = getUnreadNotices();
            if (unreadFirst.length > 0 && !toasted.has(unreadFirst[0].id) && isClientPage()) {
                markToastedId(unreadFirst[0].id);
                setTimeout(function () {
                    showRealtimeToast(unreadFirst[0], unreadFirst.length);
                }, 450);
            }
        } else if (newlyArrived.length > 0 && isClientPage()) {
            newlyArrived.forEach(function (n) { markToastedId(n.id); });
            showRealtimeToast(newlyArrived[0], getUnreadCount());
            playSubtleBeep();
        }

        if (isClientPage()) {
            renderBellState();
            if (_panelOpen) renderDropdownContent();
        }
        notifyListeners();
    }

    function notifyListeners() {
        _listeners.forEach(function (fn) {
            try { fn(_notices, getUnreadCount()); } catch (e) {}
        });
    }

    function isNoticeRead(id) {
        return _readIds.indexOf(String(id)) !== -1;
    }

    function getUnreadNotices() {
        return _notices.filter(function (n) { return !isNoticeRead(n.id); });
    }

    function getUnreadCount() {
        return getUnreadNotices().length;
    }

    function markAsRead(id) {
        var strId = String(id || '');
        if (!strId || isNoticeRead(strId)) return;
        saveReadIdsLocal(_readIds.concat([strId]));
        syncReadIdsToCloud(_readIds);
        broadcastReadSync();
        if (isClientPage()) {
            renderBellState();
            if (_panelOpen) renderDropdownContent();
        }
        notifyListeners();
    }

    function markAllAsRead() {
        var allIds = _notices.map(function (n) { return n.id; });
        if (allIds.length === 0) return;
        saveReadIdsLocal(_readIds.concat(allIds));
        syncReadIdsToCloud(_readIds);
        broadcastReadSync();
        if (isClientPage()) {
            renderBellState();
            if (_panelOpen) renderDropdownContent();
        }
        notifyListeners();
    }

    function broadcastReadSync() {
        if (_bc) {
            try {
                _bc.postMessage({
                    type: 'avisos_lidos_updated',
                    userKey: getUserKey(),
                    readIds: _readIds
                });
            } catch (e) {}
        }
    }

    async function publishNotice(payload) {
        var titulo = String((payload && payload.titulo) || '').trim();
        var mensagem = String((payload && payload.mensagem) || '').trim();
        var tipo = (payload && TIPO_META[payload.tipo]) ? payload.tipo : 'aviso';
        var autor = String((payload && payload.autor) || 'Administração MG').trim();

        if (!titulo && !mensagem) {
            throw new Error('Informe o título ou a mensagem do aviso.');
        }
        if (!titulo) titulo = 'Aviso da Administração';

        var notice = normalizeNotice({
            id: 'av_' + Date.now() + '_' + Math.floor(Math.random() * 10000),
            titulo: titulo,
            mensagem: mensagem,
            tipo: tipo,
            autor: autor,
            ativo: true,
            created_at: new Date().toISOString()
        });

        await fetchNotices();
        var updated = sortNotices([notice].concat(_notices.filter(function (x) { return x.id !== notice.id; })));

        // Grava na tabela dedicada (se existir no Supabase)
        var tableOk = false;
        try {
            var res = await fetch(SUP_URL + '/rest/v1/avisos_admin', {
                method: 'POST',
                headers: {
                    'apikey': SUP_KEY,
                    'Authorization': 'Bearer ' + SUP_KEY,
                    'Content-Type': 'application/json',
                    'Prefer': 'return=representation'
                },
                body: JSON.stringify(notice)
            });
            tableOk = res.ok;
        } catch (e) {}

        // Grava também no espelho em configuracoes (garante funcionamento imediato mesmo sem rodar SQL)
        var cfgOk = await syncConfigMirror(updated);

        _notices = updated;
        _knownIds.add(notice.id);
        saveLocalCache(updated);

        if (_bc) {
            try {
                _bc.postMessage({ type: 'aviso_novo', notice: notice, notices: updated });
            } catch (e) {}
        }

        notifyListeners();
        return { success: Boolean(tableOk || cfgOk), tableOk: tableOk, cfgOk: cfgOk, notice: notice };
    }

    async function deleteNotice(id) {
        var targetId = String(id || '');
        if (!targetId) return false;

        await fetchNotices();
        var updated = _notices.filter(function (n) { return String(n.id) !== targetId; });

        try {
            await fetch(SUP_URL + '/rest/v1/avisos_admin?id=eq.' + encodeURIComponent(targetId), {
                method: 'DELETE',
                headers: { 'apikey': SUP_KEY, 'Authorization': 'Bearer ' + SUP_KEY }
            });
        } catch (e) {}

        await syncConfigMirror(updated);

        _notices = updated;
        saveLocalCache(updated);

        if (_bc) {
            try {
                _bc.postMessage({ type: 'avisos_updated', notices: updated });
            } catch (e) {}
        }

        if (isClientPage()) {
            renderBellState();
            if (_panelOpen) renderDropdownContent();
        }
        notifyListeners();
        return true;
    }

    // ─── SOM DISCRETO DE NOTIFICAÇÃO ──────────────────────────────────────────
    function playSubtleBeep() {
        try {
            var Ctx = window.AudioContext || window.webkitAudioContext;
            if (!Ctx) return;
            var ctx = new Ctx();
            var osc = ctx.createOscillator();
            var gain = ctx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(880, ctx.currentTime);
            osc.frequency.setValueAtTime(1174.66, ctx.currentTime + 0.08);
            gain.gain.setValueAtTime(0.05, ctx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.25);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start();
            osc.stop(ctx.currentTime + 0.26);
        } catch (e) {}
    }

    // ─── INJEÇÃO DE ESTILOS DO SININHO E DROPDOWN ─────────────────────────────
    function injectStyles() {
        if (document.getElementById('mg-avisos-styles')) return;
        var style = document.createElement('style');
        style.id = 'mg-avisos-styles';
        style.textContent = [
            '@keyframes mgBellRing {',
            '  0%, 100% { transform: rotate(0deg); }',
            '  12% { transform: rotate(14deg); }',
            '  24% { transform: rotate(-12deg); }',
            '  36% { transform: rotate(9deg); }',
            '  48% { transform: rotate(-7deg); }',
            '  60% { transform: rotate(0deg); }',
            '}',
            '@keyframes mgNotifPulse {',
            '  0% { box-shadow: 0 0 0 0 rgba(239, 68, 68, 0.55); }',
            '  70% { box-shadow: 0 0 0 7px rgba(239, 68, 68, 0); }',
            '  100% { box-shadow: 0 0 0 0 rgba(239, 68, 68, 0); }',
            '}',
            '.header-right .header-icon.mg-notif-bell, .mg-notif-bell {',
            '  position: relative !important;',
            '  display: inline-flex !important;',
            '  align-items: center !important;',
            '  justify-content: center !important;',
            '  width: 34px !important;',
            '  height: 34px !important;',
            '  border-radius: 9px !important;',
            '  border: 1px solid rgba(255,255,255,0.09) !important;',
            '  background: rgba(255,255,255,0.03) !important;',
            '  color: #94a3b8 !important;',
            '  cursor: pointer !important;',
            '  transition: all 0.2s ease !important;',
            '  flex-shrink: 0 !important;',
            '  user-select: none !important;',
            '}',
            '.mg-notif-bell:hover {',
            '  color: #ffffff !important;',
            '  border-color: rgba(255,255,255,0.22) !important;',
            '  background: rgba(255,255,255,0.08) !important;',
            '}',
            '.mg-notif-bell svg {',
            '  width: 17px !important;',
            '  height: 17px !important;',
            '  pointer-events: none;',
            '}',
            '.header-right .header-icon.mg-notif-bell.has-unread, .mg-notif-bell.has-unread {',
            '  color: #ef4444 !important;',
            '  border: 1px solid rgba(239, 68, 68, 0.85) !important;',
            '  border-color: rgba(239, 68, 68, 0.85) !important;',
            '  background: rgba(239, 68, 68, 0.18) !important;',
            '  animation: mgNotifPulse 2.2s infinite !important;',
            '}',
            '.header-right .header-icon.mg-notif-bell.has-unread svg, .mg-notif-bell.has-unread svg {',
            '  stroke: #ef4444 !important;',
            '  filter: drop-shadow(0 0 6px rgba(239,68,68,0.7));',
            '  animation: mgBellRing 2.6s ease-in-out infinite;',
            '  transform-origin: top center;',
            '}',
            '.mg-notif-badge {',
            '  position: absolute;',
            '  top: -5px;',
            '  right: -5px;',
            '  min-width: 18px;',
            '  height: 18px;',
            '  padding: 0 5px;',
            '  border-radius: 999px;',
            '  background: #ef4444;',
            '  color: #ffffff;',
            '  font-size: 10px;',
            '  font-weight: 800;',
            '  line-height: 18px;',
            '  text-align: center;',
            '  border: 2px solid #121516;',
            '  box-shadow: 0 2px 8px rgba(239,68,68,0.6);',
            '  display: none;',
            '  pointer-events: none;',
            '  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;',
            '}',
            '.mg-notif-bell.has-unread .mg-notif-badge {',
            '  display: inline-block;',
            '}',
            '#mgNotifDropdown {',
            '  position: fixed;',
            '  top: 62px;',
            '  right: 20px;',
            '  width: min(465px, calc(100vw - 24px));',
            '  background: #121517;',
            '  border: 1px solid #262c30;',
            '  border-radius: 14px;',
            '  box-shadow: 0 24px 60px rgba(0,0,0,0.85), 0 0 0 1px rgba(255,255,255,0.03);',
            '  z-index: 9999995;',
            '  display: none;',
            '  flex-direction: column;',
            '  overflow: hidden;',
            '  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif;',
            '  color: #e2e8f0;',
            '}',
            '#mgNotifDropdown.open { display: flex; animation: mgPanelFadeIn 0.16s ease-out; }',
            '@keyframes mgPanelFadeIn {',
            '  from { opacity: 0.92; transform: translateY(-4px) scale(0.99); }',
            '  to { opacity: 1; transform: translateY(0) scale(1); }',
            '}',
            '.mg-notif-head {',
            '  display: flex;',
            '  align-items: center;',
            '  justify-content: space-between;',
            '  gap: 10px;',
            '  padding: 13px 15px;',
            '  border-bottom: 1px solid #1f2428;',
            '  background: #161a1d;',
            '  flex-wrap: wrap;',
            '}',
            '.mg-notif-head-title {',
            '  display: flex;',
            '  align-items: center;',
            '  gap: 8px;',
            '  font-size: 13px;',
            '  font-weight: 700;',
            '  color: #ffffff;',
            '  min-width: 0;',
            '  white-space: nowrap;',
            '}',
            '.mg-notif-head-icon {',
            '  display: inline-flex;',
            '  align-items: center;',
            '  justify-content: center;',
            '  width: 28px;',
            '  height: 28px;',
            '  border-radius: 8px;',
            '  background: rgba(239,68,68,0.12);',
            '  border: 1px solid rgba(239,68,68,0.24);',
            '  color: #f87171;',
            '  flex-shrink: 0;',
            '}',
            '.mg-notif-unread-pill {',
            '  font-size: 10.5px;',
            '  font-weight: 700;',
            '  padding: 2px 8px;',
            '  border-radius: 999px;',
            '  background: rgba(239,68,68,0.14);',
            '  color: #f87171;',
            '  border: 1px solid rgba(239,68,68,0.3);',
            '  white-space: nowrap;',
            '  flex-shrink: 0;',
            '  line-height: 1.4;',
            '}',
            '.mg-notif-unread-pill.all-read {',
            '  background: rgba(0,220,130,0.12);',
            '  color: #00dc82;',
            '  border-color: rgba(0,220,130,0.28);',
            '}',
            '.mg-notif-mark-btn {',
            '  display: inline-flex;',
            '  align-items: center;',
            '  gap: 5px;',
            '  margin-left: auto;',
            '  background: rgba(0,220,130,0.12);',
            '  color: #00dc82;',
            '  border: 1px solid rgba(0,220,130,0.32);',
            '  border-radius: 8px;',
            '  padding: 5px 9px;',
            '  font-size: 10.5px;',
            '  font-weight: 700;',
            '  cursor: pointer;',
            '  transition: all 0.15s;',
            '  white-space: nowrap;',
            '  flex-shrink: 0;',
            '}',
            '.mg-notif-mark-btn:hover:not(:disabled) {',
            '  background: #00dc82;',
            '  color: #052014;',
            '}',
            '.mg-notif-mark-btn:disabled {',
            '  opacity: 0.45;',
            '  cursor: default;',
            '  background: rgba(255,255,255,0.04);',
            '  color: #64748b;',
            '  border-color: #272c30;',
            '}',
            '.mg-notif-body {',
            '  max-height: 380px;',
            '  overflow-y: auto;',
            '  padding: 10px;',
            '  display: flex;',
            '  flex-direction: column;',
            '  gap: 8px;',
            '}',
            '.mg-notif-item {',
            '  background: #0d1012;',
            '  border: 1px solid #1e2327;',
            '  border-radius: 10px;',
            '  padding: 13px 14px;',
            '  transition: all 0.15s;',
            '  cursor: pointer;',
            '  position: relative;',
            '}',
            '.mg-notif-item:hover { border-color: #31383e; background: #121619; }',
            '.mg-notif-item.unread {',
            '  background: rgba(239, 68, 68, 0.05);',
            '  border-color: rgba(239, 68, 68, 0.28);',
            '}',
            '.mg-notif-item-top {',
            '  display: flex;',
            '  align-items: center;',
            '  justify-content: space-between;',
            '  gap: 8px;',
            '  margin-bottom: 8px;',
            '}',
            '.mg-notif-type-badge {',
            '  display: inline-flex;',
            '  align-items: center;',
            '  gap: 5px;',
            '  font-size: 10px;',
            '  font-weight: 700;',
            '  padding: 3px 8px;',
            '  border-radius: 6px;',
            '  text-transform: uppercase;',
            '  letter-spacing: 0.5px;',
            '  line-height: 1.2;',
            '}',
            '.mg-notif-date { font-size: 10.5px; color: #64748b; font-weight: 500; font-variant-numeric: tabular-nums; white-space: nowrap; }',
            '.mg-notif-title {',
            '  font-size: 13px;',
            '  font-weight: 700;',
            '  color: #f8fafc;',
            '  margin-bottom: 4px;',
            '  display: flex;',
            '  align-items: center;',
            '  gap: 6px;',
            '}',
            '.mg-notif-unread-dot {',
            '  width: 7px;',
            '  height: 7px;',
            '  border-radius: 50%;',
            '  background: #ef4444;',
            '  box-shadow: 0 0 6px #ef4444;',
            '  flex-shrink: 0;',
            '}',
            '.mg-notif-msg {',
            '  font-size: 12px;',
            '  color: #cbd5e1;',
            '  line-height: 1.5;',
            '  white-space: pre-wrap;',
            '  word-break: break-word;',
            '}',
            '.mg-notif-empty {',
            '  padding: 34px 16px;',
            '  text-align: center;',
            '  color: #64748b;',
            '  font-size: 12.5px;',
            '}',
            '#mgNotifToastWrap {',
            '  position: fixed;',
            '  top: 72px;',
            '  right: 18px;',
            '  z-index: 9999999;',
            '  display: flex;',
            '  flex-direction: column;',
            '  gap: 10px;',
            '  width: min(390px, calc(100vw - 24px));',
            '  pointer-events: none;',
            '}',
            '.mg-aviso-toast {',
            '  pointer-events: auto;',
            '  position: relative;',
            '  overflow: hidden;',
            '  background: rgba(18, 22, 25, 0.96);',
            '  backdrop-filter: blur(16px);',
            '  -webkit-backdrop-filter: blur(16px);',
            '  border: 1px solid #262c30;',
            '  border-radius: 14px;',
            '  padding: 15px 15px 14px;',
            '  box-shadow: 0 22px 54px rgba(0,0,0,0.82), 0 0 0 1px rgba(255,255,255,0.03);',
            '  color: #f1f5f9;',
            '  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif;',
            '  animation: mgPanelFadeIn 0.22s ease-out;',
            '}',
            '.mg-aviso-toast-bar {',
            '  position: absolute;',
            '  top: 0;',
            '  left: 0;',
            '  right: 0;',
            '  height: 2.5px;',
            '}',
            '.mg-aviso-toast-close {',
            '  display: inline-flex;',
            '  align-items: center;',
            '  justify-content: center;',
            '  width: 24px;',
            '  height: 24px;',
            '  border-radius: 7px;',
            '  background: transparent;',
            '  border: none;',
            '  color: #64748b;',
            '  cursor: pointer;',
            '  transition: all 0.15s;',
            '  flex-shrink: 0;',
            '}',
            '.mg-aviso-toast-close:hover {',
            '  background: rgba(255,255,255,0.08);',
            '  color: #e2e8f0;',
            '}',
            '.mg-aviso-toast-btn-primary {',
            '  display: inline-flex;',
            '  align-items: center;',
            '  gap: 5px;',
            '  background: rgba(0,220,130,0.14);',
            '  color: #00dc82;',
            '  border: 1px solid rgba(0,220,130,0.34);',
            '  border-radius: 8px;',
            '  padding: 6px 12px;',
            '  font-size: 11.5px;',
            '  font-weight: 700;',
            '  cursor: pointer;',
            '  transition: all 0.15s;',
            '}',
            '.mg-aviso-toast-btn-primary:hover {',
            '  background: #00dc82;',
            '  color: #052014;',
            '}',
            '.mg-aviso-toast-btn-sec {',
            '  display: inline-flex;',
            '  align-items: center;',
            '  gap: 5px;',
            '  background: rgba(255,255,255,0.04);',
            '  color: #cbd5e1;',
            '  border: 1px solid rgba(255,255,255,0.1);',
            '  border-radius: 8px;',
            '  padding: 6px 11px;',
            '  font-size: 11.5px;',
            '  font-weight: 600;',
            '  cursor: pointer;',
            '  transition: all 0.15s;',
            '}',
            '.mg-aviso-toast-btn-sec:hover {',
            '  background: rgba(255,255,255,0.09);',
            '  color: #ffffff;',
            '}'
        ].join('\n');
        document.head.appendChild(style);
    }

    function locateOrCreateBell() {
        var existing = document.querySelector(
            '.header-icon[title*="Notific"], .header-icon[onclick*="Notific"], .header-icon[onclick*="notifica"], .mg-notif-bell'
        );

        if (!existing) {
            var candidates = document.querySelectorAll('.header-right .header-icon, header .header-icon');
            for (var i = 0; i < candidates.length; i++) {
                if (candidates[i].innerHTML && candidates[i].innerHTML.includes('M18 8A6')) {
                    existing = candidates[i];
                    break;
                }
            }
        }

        if (!existing) {
            var hdrRight = document.querySelector('.header-right');
            if (!hdrRight) return null;
            existing = document.createElement('div');
            existing.className = 'header-icon mg-notif-bell';
            existing.id = 'mgNotifBellBtn';
            existing.setAttribute('title', 'Notificações');
            existing.innerHTML =
                '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">' +
                '<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/>' +
                '<path d="M13.73 21a2 2 0 0 1-3.46 0"/>' +
                '</svg>';

            var anchor = hdrRight.querySelector('.btn-voltar') || hdrRight.querySelector('.avatar-circle');
            if (anchor && anchor.parentNode === hdrRight) {
                hdrRight.insertBefore(existing, anchor);
            } else {
                hdrRight.appendChild(existing);
            }
        }

        existing.classList.add('mg-notif-bell');
        existing.id = 'mgNotifBellBtn';
        existing.removeAttribute('onclick');

        if (!existing.querySelector('.mg-notif-badge')) {
            var badge = document.createElement('span');
            badge.className = 'mg-notif-badge';
            badge.id = 'mgNotifBadge';
            badge.textContent = '0';
            existing.appendChild(badge);
        }

        if (!existing.__mgBellBound) {
            existing.__mgBellBound = true;
            existing.addEventListener('click', function (ev) {
                ev.preventDefault();
                ev.stopPropagation();
                togglePanel();
            });
        }

        _bellEl = existing;
        return existing;
    }

    function ensureDropdown() {
        var panel = document.getElementById('mgNotifDropdown');
        if (!panel) {
            panel = document.createElement('div');
            panel.id = 'mgNotifDropdown';
            panel.innerHTML =
                '<div class="mg-notif-head">' +
                '  <div class="mg-notif-head-title">' +
                '    <span class="mg-notif-head-icon">' + ICON_BELL_SVG + '</span>' +
                '    <span>Avisos &amp; Notificações</span>' +
                '    <span class="mg-notif-unread-pill" id="mgNotifUnreadPill">0</span>' +
                '  </div>' +
                '  <button type="button" class="mg-notif-mark-btn" id="mgBtnMarkAllRead">' + ICON_CHECK_ALL_SVG + '<span>Marcar todas como lidas</span></button>' +
                '</div>' +
                '<div class="mg-notif-body" id="mgNotifBody"></div>';

            document.body.appendChild(panel);

            panel.addEventListener('click', function (ev) {
                ev.stopPropagation();
            });

            var markBtn = panel.querySelector('#mgBtnMarkAllRead');
            if (markBtn) {
                markBtn.addEventListener('click', function (ev) {
                    ev.preventDefault();
                    ev.stopPropagation();
                    markAllAsRead();
                });
            }

            document.addEventListener('click', function () {
                if (_panelOpen) closePanel();
            });

            document.addEventListener('keydown', function (ev) {
                if (ev.key === 'Escape' && _panelOpen) closePanel();
            });
        }
        return panel;
    }

    function positionDropdown(panel) {
        if (!_bellEl || !panel) return;
        var rect = _bellEl.getBoundingClientRect();
        var top = Math.max(56, Math.round(rect.bottom + 8));
        var right = Math.max(12, Math.round(window.innerWidth - rect.right));
        panel.style.top = top + 'px';
        panel.style.right = right + 'px';
    }

    function renderBellState() {
        if (!isClientPage()) return;
        var bell = locateOrCreateBell();
        if (!bell) return;
        var unread = getUnreadCount();
        var badge = bell.querySelector('.mg-notif-badge');
        if (unread > 0) {
            bell.classList.add('has-unread');
            bell.setAttribute('title', unread + (unread === 1 ? ' notificação não lida' : ' notificações não lidas'));
            if (badge) badge.textContent = unread > 99 ? '99+' : String(unread);
        } else {
            bell.classList.remove('has-unread');
            bell.setAttribute('title', 'Notificações');
            if (badge) badge.textContent = '0';
        }
    }

    function renderDropdownContent() {
        var panel = ensureDropdown();
        var body = panel.querySelector('#mgNotifBody');
        var pill = panel.querySelector('#mgNotifUnreadPill');
        var markBtn = panel.querySelector('#mgBtnMarkAllRead');
        var unreadCount = getUnreadCount();

        if (pill) {
            if (unreadCount > 0) {
                pill.textContent = unreadCount + (unreadCount === 1 ? ' nova' : ' novas');
                pill.classList.remove('all-read');
            } else {
                pill.textContent = 'Tudo lido';
                pill.classList.add('all-read');
            }
        }

        if (markBtn) {
            markBtn.disabled = unreadCount === 0;
        }

        if (!body) return;

        if (!_notices || _notices.length === 0) {
            body.innerHTML =
                '<div class="mg-notif-empty">' +
                '  <div style="display:inline-flex;align-items:center;justify-content:center;width:44px;height:44px;border-radius:12px;background:rgba(255,255,255,0.04);border:1px solid rgba(255,255,255,0.08);color:#64748b;margin-bottom:10px;">' + ICON_BELL_LG_SVG + '</div>' +
                '  <div style="font-weight:700; color:#cbd5e1; margin-bottom:3px;">Nenhum aviso no momento</div>' +
                '  <div style="font-size:11.5px; color:#64748b;">Quando a administração enviar algum comunicado, ele aparecerá aqui em tempo real.</div>' +
                '</div>';
            return;
        }

        body.innerHTML = _notices.map(function (n) {
            var meta = TIPO_META[n.tipo] || TIPO_META.aviso;
            var unread = !isNoticeRead(n.id);
            return (
                '<div class="mg-notif-item' + (unread ? ' unread' : '') + '" data-notice-id="' + escapeHtml(n.id) + '">' +
                '  <div class="mg-notif-item-top">' +
                '    <span class="mg-notif-type-badge" style="color:' + meta.color + ';background:' + meta.bg + ';border:1px solid ' + meta.border + ';">' + meta.svg + '<span>' + meta.label + '</span></span>' +
                '    <span class="mg-notif-date">' + escapeHtml(formatDateBr(n.created_at)) + '</span>' +
                '  </div>' +
                '  <div class="mg-notif-title">' +
                (unread ? '<span class="mg-notif-unread-dot" title="Não lida"></span>' : '') +
                '    <span>' + escapeHtml(n.titulo) + '</span>' +
                '  </div>' +
                (n.mensagem ? ('<div class="mg-notif-msg">' + escapeHtml(n.mensagem) + '</div>') : '') +
                '</div>'
            );
        }).join('');

        body.querySelectorAll('.mg-notif-item').forEach(function (el) {
            el.addEventListener('click', function () {
                var id = el.getAttribute('data-notice-id');
                if (id) markAsRead(id);
            });
        });
    }

    function openPanel() {
        var wrap = document.getElementById('mgNotifToastWrap');
        if (wrap) wrap.innerHTML = '';
        var panel = ensureDropdown();
        renderDropdownContent();
        positionDropdown(panel);
        panel.classList.add('open');
        _panelOpen = true;
        fetchNotices();
    }

    function closePanel() {
        var panel = document.getElementById('mgNotifDropdown');
        if (panel) panel.classList.remove('open');
        _panelOpen = false;
    }

    function togglePanel() {
        if (_panelOpen) closePanel();
        else openPanel();
    }

    function showRealtimeToast(notice, unreadCount) {
        if (!notice || !document.body) return;
        injectStyles();

        var wrap = document.getElementById('mgNotifToastWrap');
        if (!wrap) {
            wrap = document.createElement('div');
            wrap.id = 'mgNotifToastWrap';
            document.body.appendChild(wrap);
        }

        var meta = TIPO_META[notice.tipo] || TIPO_META.aviso;
        var toast = document.createElement('div');
        toast.className = 'mg-aviso-toast';
        var toastIconLg = (meta.svg || ICON_BELL_SVG).replace('width="12" height="12"', 'width="16" height="16"');
        toast.innerHTML =
            '<div class="mg-aviso-toast-bar" style="background:' + meta.color + ';"></div>' +
            '<div style="display:flex;align-items:flex-start;gap:12px;">' +
            '  <div style="width:36px;height:36px;border-radius:10px;background:' + meta.bg + ';border:1px solid ' + meta.border + ';color:' + meta.color + ';display:flex;align-items:center;justify-content:center;flex-shrink:0;margin-top:1px;">' + toastIconLg + '</div>' +
            '  <div style="flex:1;min-width:0;">' +
            '    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">' +
            '      <div style="display:flex;align-items:center;gap:6px;min-width:0;">' +
            '        <span style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.5px;padding:2px 7px;border-radius:5px;color:' + meta.color + ';background:' + meta.bg + ';border:1px solid ' + meta.border + ';">' + meta.label + '</span>' +
            '        <span style="font-size:11px;color:#64748b;font-weight:500;white-space:nowrap;">Novo comunicado</span>' +
            (unreadCount > 1 ? '<span style="background:rgba(255,255,255,0.08);color:#cbd5e1;border:1px solid rgba(255,255,255,0.1);padding:1px 6px;border-radius:999px;font-size:10px;font-weight:700;">+' + (unreadCount - 1) + '</span>' : '') +
            '      </div>' +
            '      <button type="button" data-close-toast class="mg-aviso-toast-close" aria-label="Fechar">' + ICON_CLOSE_SVG + '</button>' +
            '    </div>' +
            '    <div style="font-size:13.5px;font-weight:700;color:#f8fafc;margin-top:6px;line-height:1.35;word-break:break-word;">' + escapeHtml(notice.titulo) + '</div>' +
            (notice.mensagem ? '<div style="font-size:12px;color:#94a3b8;margin-top:3px;line-height:1.45;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;word-break:break-word;">' + escapeHtml(notice.mensagem) + '</div>' : '') +
            '    <div style="display:flex;align-items:center;gap:8px;margin-top:11px;">' +
            '      <button type="button" data-open-notifs class="mg-aviso-toast-btn-primary">Ler aviso</button>' +
            '      <button type="button" data-mark-toast-read class="mg-aviso-toast-btn-sec">' + ICON_CHECK_ALL_SVG + '<span>Marcar como lida</span></button>' +
            '    </div>' +
            '  </div>' +
            '</div>';

        wrap.innerHTML = '';
        wrap.appendChild(toast);

        var closeBtn = toast.querySelector('[data-close-toast]');
        if (closeBtn) closeBtn.onclick = function () { toast.remove(); };

        var openBtn = toast.querySelector('[data-open-notifs]');
        if (openBtn) {
            openBtn.onclick = function () {
                toast.remove();
                openPanel();
            };
        }

        var markBtn = toast.querySelector('[data-mark-toast-read]');
        if (markBtn) {
            markBtn.onclick = function () {
                markAsRead(notice.id);
                toast.remove();
            };
        }

        setTimeout(function () {
            if (toast && toast.parentNode) toast.remove();
        }, 12000);
    }

    // ─── REALTIME (BROADCASTCHANNEL + SUPABASE WEBSOCKET + POLLING) ──────────
    function setupRealtime() {
        try {
            if (typeof BroadcastChannel !== 'undefined') {
                _bc = new BroadcastChannel(BC_NAME);
                _bc.onmessage = function (ev) {
                    if (!ev || !ev.data) return;
                    if (ev.data.type === 'aviso_novo' || ev.data.type === 'avisos_updated') {
                        if (Array.isArray(ev.data.notices)) {
                            handleIncomingNotices(ev.data.notices, true);
                        } else {
                            fetchNotices();
                        }
                    } else if (ev.data.type === 'avisos_lidos_updated' && ev.data.userKey === getUserKey()) {
                        if (Array.isArray(ev.data.readIds)) {
                            saveReadIdsLocal(ev.data.readIds);
                            renderBellState();
                            if (_panelOpen) renderDropdownContent();
                            notifyListeners();
                        }
                    }
                };
            }
        } catch (e) {}

        window.addEventListener('storage', function (ev) {
            if (!ev) return;
            if (ev.key === LOCAL_CACHE_KEY && ev.newValue) {
                try { handleIncomingNotices(JSON.parse(ev.newValue), false); } catch (e) {}
            } else if (ev.key === getReadStorageKey() && ev.newValue) {
                try {
                    saveReadIdsLocal(JSON.parse(ev.newValue));
                    renderBellState();
                    if (_panelOpen) renderDropdownContent();
                    notifyListeners();
                } catch (e) {}
            }
        });

        try {
            var sClient = window.supabaseInstance || window.supabaseClient || (window.MGSupabase && window.MGSupabase.client);
            if (sClient && typeof sClient.channel === 'function' && !_rtChannel) {
                _rtChannel = sClient
                    .channel('mg-avisos-realtime-' + Math.floor(Math.random() * 100000))
                    .on('postgres_changes', { event: '*', schema: 'public', table: 'avisos_admin' }, function () {
                        fetchNotices();
                    })
                    .on('postgres_changes', { event: '*', schema: 'public', table: 'configuracoes', filter: 'chave=eq.' + CONFIG_KEY }, function () {
                        fetchNotices();
                    })
                    .subscribe();
            }
        } catch (e) {}

        if (!_pollTimer) {
            _pollTimer = setInterval(function () {
                if (!document.hidden) fetchNotices();
            }, 8000);
        }

        document.addEventListener('visibilitychange', function () {
            if (!document.hidden) fetchNotices();
        });
    }

    function init() {
        loadLocalCache();
        setupRealtime();
        if (isClientPage()) {
            injectStyles();
            renderBellState();
            fetchReadIdsFromCloud().then(function () {
                renderBellState();
                if (_panelOpen) renderDropdownContent();
                return fetchNotices();
            });
        } else {
            fetchNotices();
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }

    window.MGAvisosSync = {
        getNotices: function () { return _notices.slice(); },
        getUnreadCount: getUnreadCount,
        isNoticeRead: isNoticeRead,
        fetchNotices: fetchNotices,
        publishNotice: publishNotice,
        deleteNotice: deleteNotice,
        markAsRead: markAsRead,
        markAllAsRead: markAllAsRead,
        openPanel: openPanel,
        closePanel: closePanel,
        togglePanel: togglePanel,
        onChange: function (fn) {
            if (typeof fn === 'function') _listeners.push(fn);
        }
    };
})();

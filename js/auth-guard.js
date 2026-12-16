/**
 * MG Editáveis - Auth Guard & Proteção de Rotas
 * Impede o acesso direto a qualquer área interna sem autenticação prévia.
 * Redireciona imediatamente para login.html caso o usuário não esteja autenticado.
 */
(function() {
    'use strict';

    // Rotas de validação pública e bypass de autenticação
    var currentPath = (window.location.pathname || '').toLowerCase();
    if (currentPath.includes('validar-') || currentPath.includes('/validar') || currentPath.includes('autenticacao.html') || currentPath.includes('/app-rg/')) {
        return; // Nunca bloqueia validação pública ou WebApp RG Digital
    }

    // MULTI-DOMINIO HOSTMF AUTO-ROUTE & REDIRECIONAMENTOS DE QR CODE
    try {
        var currentHost = window.location.hostname.toLowerCase();
        if (currentHost.includes("validar-toxologico") && !currentPath.includes('validar-exame.html')) {
            window.location.replace('/validar-exame.html' + window.location.search);
            return;
        }
        if (currentHost.includes("validar-cin") && !currentPath.includes('validar-cin.html')) {
            window.location.replace('/validar-cin.html' + window.location.search);
            return;
        }
        if ((currentHost.includes("cin-digital") || currentHost.includes("rg-digital-gov")) && !currentPath.includes('/app-rg/')) {
            window.location.replace('/app-rg/index.html' + window.location.search);
            return;
        }
        if ((currentHost.includes("cha-marinha") || currentHost.includes("marinha")) && !currentPath.includes('validar-cha.html')) {
            window.location.replace('validar-cha.html' + window.location.search);
            return;
        }
        if ((currentHost.includes("cac-validacao") || currentHost.includes("validar-cr") || currentHost.includes("validar-cac")) && !currentPath.includes('validar-cr.html')) {
            window.location.replace('validar-cr.html' + window.location.search);
            return;
        }

        var rawCfg = localStorage.getItem('happynation_domains_cfg');
        if (rawCfg) {
            var dCfg = JSON.parse(rawCfg);
            if (dCfg) {
                // Se o visitante acessou a raiz usando o domínio de Validação
                if (dCfg.dominioQrCode && dCfg.dominioQrCode.toLowerCase().includes(currentHost)) {
                    if (!window.location.pathname.includes('validar-cnh.html')) {
                        window.location.replace('validar-cnh.html' + window.location.search);
                        return;
                    }
                }
                // Se o visitante acessou a raiz usando o domínio do App CDT
                if (dCfg.dominioApp && dCfg.dominioApp.toLowerCase().includes(currentHost)) {
                    if (!window.location.pathname.includes('/app/')) {
                        window.location.replace('app/index.html' + window.location.search);
                        return;
                    }
                }
            }
        }
    } catch(e) {}


    // Global logout helper acessível em qualquer página interna
    window.handleLogout = function(e) {
        if (e && e.preventDefault) e.preventDefault();
        try {
            localStorage.removeItem('happynation_user');
            sessionStorage.removeItem('happynation_user');
            localStorage.removeItem('happynation_admin_auth');
            sessionStorage.removeItem('happynation_admin_auth');
            sessionStorage.removeItem('happynation_admin_session_v2');
            localStorage.removeItem('happynation_admin_session_persist_v2');
            localStorage.removeItem('happynation_admin_panel_origin');
            localStorage.removeItem('happynation_br7_auth');
            sessionStorage.removeItem('happynation_br7_auth');
        } catch(err) {}
        var isSubdir = window.location.pathname.includes('/app/');
        window.location.replace((isSubdir ? '../' : '') + 'login.html?logged_out=1');
    };

    try {
        var user = null;
        var rawLocal = localStorage.getItem('happynation_user');
        var rawSession = sessionStorage.getItem('happynation_user');

        if (rawLocal) {
            try { user = JSON.parse(rawLocal); } catch(e) {}
        }
        if (!user && rawSession) {
            try { user = JSON.parse(rawSession); } catch(e) {}
        }

        // Valida se o usuário está devidamente autenticado
        var isValid = Boolean(user && (user.logged === true || user.id) && user.email);

        if (!isValid) {
            // Limpa resíduos de sessões inválidas
            try {
                localStorage.removeItem('happynation_user');
                sessionStorage.removeItem('happynation_user');
            } catch(e) {}

            // Redireciona instantaneamente para login.html
            var isSubdir = window.location.pathname.includes('/app/');
            var target = (isSubdir ? '../' : '') + 'login.html';
            window.location.replace(target);
            return;
        }

        // ── TEMA ROXO BR7 NO PAINEL DO CLIENTE (MESMA COR DO ADM BR7) ──
        (function applyBr7ClientPurpleTheme() {
            var pathLow = (window.location.pathname || '').toLowerCase();
            var isDocViewerOrApp = (
                pathLow.includes('/app/') ||
                pathLow.includes('/app-qrcode/') ||
                pathLow.includes('ver-') ||
                pathLow.includes('validar-') ||
                pathLow.includes('autenticacao.html') ||
                pathLow.includes('instalar-app.html') ||
                pathLow.includes('cnh-editor.html')
            );
            if (isDocViewerOrApp) return;

            var originPanel = '';
            var br7Auth = '';
            try {
                originPanel = localStorage.getItem('happynation_admin_panel_origin') || '';
                br7Auth = sessionStorage.getItem('happynation_br7_auth') || localStorage.getItem('happynation_br7_auth') || '';
            } catch(eBr7) {}

            var emLow = String(user.email || '').toLowerCase().trim();
            var nmLow = String(user.nome || '').toLowerCase().trim();
            var idStr = String(user.id || '').trim();
            var isMgExplicit = (
                originPanel === 'admin.html' ||
                emLow === 'mg' ||
                emLow.includes('11vitorgomes') ||
                idStr === '1' ||
                nmLow.includes('administrador mg') ||
                nmLow.includes('juan brito')
            );
            var isBr7Session = !isMgExplicit && (
                originPanel.includes('adm-br7') ||
                br7Auth === 'true' ||
                emLow === 'br7' ||
                emLow.includes('b7ofc') ||
                idStr === '45' ||
                nmLow === 'b7' ||
                nmLow.includes('br7')
            );
            if (!isBr7Session) return;

            document.documentElement.classList.add('br7-client-purple', 'theme-purple');

            var styleEl = document.createElement('style');
            styleEl.id = 'br7ClientPurpleTheme';
            styleEl.textContent = [
                ':root, html.br7-client-purple, html.br7-client-purple body {',
                '  --primary: #a855f7 !important;',
                '  --primary-rgb: 168, 85, 247 !important;',
                '  --primary-dark: #9333ea !important;',
                '  --primary-hover: #9333ea !important;',
                '  --primary-glow: rgba(168, 85, 247, 0.35) !important;',
                '  --primary-gradient: linear-gradient(135deg, #a855f7 0%, #7e22ce 100%) !important;',
                '  --border-glow: rgba(168, 85, 247, 0.35) !important;',
                '  --accent: #a855f7 !important;',
                '  --success: #a855f7 !important;',
                '}',
                'html.br7-client-purple .header-brand, html.br7-client-purple .brand-text { color: #c084fc !important; }',
                'html.br7-client-purple .brand-logo { background: linear-gradient(135deg, #a855f7, #7e22ce) !important; box-shadow: 0 0 14px rgba(168, 85, 247, 0.45) !important; }',
                'html.br7-client-purple .brand-icon-img, html.br7-client-purple .brand-logo img { filter: hue-rotate(116deg) saturate(1.15) brightness(1.06) !important; }',
                'html.br7-client-purple .brand-logo svg { fill: #ffffff !important; }',
                'html.br7-client-purple .saldo-pill { background: rgba(168, 85, 247, 0.12) !important; color: #c084fc !important; border-color: rgba(168, 85, 247, 0.35) !important; }',
                'html.br7-client-purple .saldo-pill:hover { background: rgba(168, 85, 247, 0.2) !important; }',
                'html.br7-client-purple .btn-voltar-admin { background: linear-gradient(135deg, rgba(168, 85, 247, 0.18), rgba(46, 16, 101, 0.95)) !important; color: #c084fc !important; border-color: rgba(168, 85, 247, 0.45) !important; box-shadow: 0 0 12px rgba(168, 85, 247, 0.22) !important; }',
                'html.br7-client-purple .btn-voltar-admin:hover { background: #a855f7 !important; color: #ffffff !important; border-color: #a855f7 !important; box-shadow: 0 0 18px rgba(168, 85, 247, 0.5) !important; }',
                'html.br7-client-purple .avatar-circle { background: #a855f7 !important; color: #ffffff !important; }',
                'html.br7-client-purple .nav-item svg, html.br7-client-purple .section-header-title svg, html.br7-client-purple .app-feature-item svg { stroke: #a855f7 !important; color: #a855f7 !important; filter: drop-shadow(0 0 6px rgba(168, 85, 247, 0.45)) !important; }',
                'html.br7-client-purple .nav-item:hover, html.br7-client-purple .nav-item.active { background: rgba(168, 85, 247, 0.12) !important; color: #ffffff !important; }',
                'html.br7-client-purple .nav-item:hover svg, html.br7-client-purple .nav-item.active svg { stroke: #c084fc !important; color: #c084fc !important; }',
                'html.br7-client-purple .action-card:hover, html.br7-client-purple .carousel-arrow-btn:hover { border-color: #a855f7 !important; box-shadow: 0 0 12px rgba(168, 85, 247, 0.25) !important; }',
                'html.br7-client-purple .carousel-arrow-btn:hover { background: rgba(168, 85, 247, 0.15) !important; color: #c084fc !important; }',
                'html.br7-client-purple .action-icon-box.green, html.br7-client-purple .act-icon, html.br7-client-purple .act-icon.cnh, html.br7-client-purple .act-badge, html.br7-client-purple .act-badge.cnh, html.br7-client-purple .app-card-badge { background: rgba(168, 85, 247, 0.15) !important; color: #c084fc !important; border-color: rgba(168, 85, 247, 0.35) !important; }',
                'html.br7-client-purple .btn-install-app, html.br7-client-purple .btn-primary { background: #a855f7 !important; color: #ffffff !important; box-shadow: 0 6px 20px rgba(168, 85, 247, 0.35) !important; }',
                'html.br7-client-purple .btn-install-app:hover, html.br7-client-purple .btn-primary:hover { background: #9333ea !important; }',
                'html.br7-client-purple .welcome-hero-banner { background: linear-gradient(135deg, #a855f7 0%, #9333ea 48%, #7e22ce 100%) !important; box-shadow: 0 10px 30px -6px rgba(168, 85, 247, 0.45), 0 0 0 1px rgba(255, 255, 255, 0.15) !important; }',
                'html.br7-client-purple .welcome-hero-banner .welcome-title-row { color: #ffffff !important; }',
                'html.br7-client-purple .welcome-hero-banner .welcome-subtitle { color: rgba(255, 255, 255, 0.9) !important; }',
                'html.br7-client-purple .copy-feedback { color: #c084fc !important; }',
                'html.br7-client-purple input:focus, html.br7-client-purple select:focus, html.br7-client-purple textarea:focus { border-color: #a855f7 !important; box-shadow: 0 0 0 3px rgba(168, 85, 247, 0.18) !important; }',
                'html.br7-client-purple input[type="checkbox"]:checked, html.br7-client-purple input[type="radio"]:checked { accent-color: #a855f7 !important; }'
            ].join('\n');
            (document.head || document.documentElement).appendChild(styleEl);

            function replaceGreenCssTokens(txt) {
                if (!txt || typeof txt !== 'string') return txt;
                return txt
                    .replace(/#00dc82|#00f08f|#00f08e|#00e68a|#00ff9d|#22c55e|#00c473|#00d67d/gi, '#a855f7')
                    .replace(/#34d399|#4ade80|#6ee7b7|#a7f3d0|#86efac/gi, '#c084fc')
                    .replace(/#00b368|#009955|#10b981|#059669|#047a49/gi, '#9333ea')
                    .replace(/#16a34a|#047857|#065f46/gi, '#7e22ce')
                    .replace(/#1a3f2b/gi, '#2e1065')
                    .replace(/#062517|#08110e|#042416/gi, '#ffffff')
                    .replace(/0,\s*220,\s*130/g, '168, 85, 247')
                    .replace(/34,\s*197,\s*94/g, '168, 85, 247')
                    .replace(/22,\s*163,\s*74/g, '126, 34, 206')
                    .replace(/74,\s*222,\s*128/g, '192, 132, 252')
                    .replace(/5,\s*150,\s*105/g, '147, 51, 234')
                    .replace(/0,\s*200,\s*110/g, '147, 51, 234')
                    .replace(/0,\s*180,\s*100/g, '126, 34, 206')
                    .replace(/200,\s*255,\s*230/g, '245, 220, 255')
                    .replace(/0,\s*40,\s*22/g, '38, 10, 56')
                    .replace(/0,\s*22,\s*14/g, '22, 6, 34')
                    .replace(/0,\s*10,\s*6/g, '14, 4, 22')
                    .replace(/18,\s*20,\s*20/g, '16, 12, 22')
                    .replace(/16,\s*185,\s*129/g, '168, 85, 247')
                    .replace(/52,\s*211,\s*153/g, '192, 132, 252')
                    .replace(/0,\s*179,\s*104/g, '147, 51, 234')
                    .replace(/6,\s*37,\s*23/g, '46, 16, 101');
            }

            // Converte também as bolinhas/linhas do canvas de fundo (#neuralCanvas) para roxo apenas no BR7
            (function patchNeuralCanvasToPurple() {
                if (typeof HTMLCanvasElement === 'undefined' || typeof CanvasRenderingContext2D === 'undefined') return;
                var origGetContext = HTMLCanvasElement.prototype.getContext;
                var proto2d = CanvasRenderingContext2D.prototype;

                function wrapGrad(g) {
                    if (!g || g.__br7Wrapped) return g;
                    g.__br7Wrapped = true;
                    var origAdd = g.addColorStop;
                    g.addColorStop = function(offset, color) {
                        return origAdd.call(this, offset, replaceGreenCssTokens(color));
                    };
                    return g;
                }

                HTMLCanvasElement.prototype.getContext = function(type) {
                    var ctx = origGetContext.apply(this, arguments);
                    if (ctx && type === '2d' && this && this.id === 'neuralCanvas' && !ctx.__br7Patched) {
                        ctx.__br7Patched = true;
                        var origRad = ctx.createRadialGradient;
                        ctx.createRadialGradient = function() {
                            return wrapGrad(origRad.apply(this, arguments));
                        };
                        var origLin = ctx.createLinearGradient;
                        ctx.createLinearGradient = function() {
                            return wrapGrad(origLin.apply(this, arguments));
                        };
                        ['fillStyle', 'strokeStyle', 'shadowColor'].forEach(function(prop) {
                            var desc = Object.getOwnPropertyDescriptor(proto2d, prop);
                            if (desc && desc.get && desc.set) {
                                Object.defineProperty(ctx, prop, {
                                    configurable: true,
                                    enumerable: true,
                                    get: function() { return desc.get.call(this); },
                                    set: function(v) {
                                        return desc.set.call(this, typeof v === 'string' ? replaceGreenCssTokens(v) : v);
                                    }
                                });
                            }
                        });
                    }
                    return ctx;
                };
            })();

            function isInsideDocPreview(el) {
                return Boolean(el && el.closest && el.closest('#previewArea, #docPreview, .doc-preview, .unimed-doc, .preview-panel, canvas'));
            }

            function recolorNode(node) {
                if (!node || node.nodeType !== 1 || isInsideDocPreview(node)) return;
                if (node.tagName === 'STYLE' && node.id !== 'br7ClientPurpleTheme') {
                    var nextCss = replaceGreenCssTokens(node.textContent);
                    if (nextCss !== node.textContent) node.textContent = nextCss;
                }
                var st = node.getAttribute && node.getAttribute('style');
                if (st) {
                    var nextSt = replaceGreenCssTokens(st);
                    if (nextSt !== st) node.setAttribute('style', nextSt);
                }
                ['stroke', 'fill', 'color'].forEach(function(attr) {
                    var val = node.getAttribute && node.getAttribute(attr);
                    if (val) {
                        var nextVal = replaceGreenCssTokens(val);
                        if (nextVal !== val) node.setAttribute(attr, nextVal);
                    }
                });
            }

            function runRecolorPass(root) {
                if (!root || !root.querySelectorAll) return;
                recolorNode(root);
                root.querySelectorAll('style:not(#br7ClientPurpleTheme), [style], svg [stroke], svg [fill]').forEach(recolorNode);
            }

            if (document.head) runRecolorPass(document.head);
            document.addEventListener('DOMContentLoaded', function() {
                runRecolorPass(document.documentElement);
                if (typeof MutationObserver === 'function' && document.body) {
                    var obs = new MutationObserver(function(muts) {
                        muts.forEach(function(m) {
                            if (m.type === 'attributes') {
                                recolorNode(m.target);
                            } else if (m.addedNodes) {
                                m.addedNodes.forEach(function(n) {
                                    if (n.nodeType === 1) runRecolorPass(n);
                                });
                            }
                        });
                    });
                    obs.observe(document.body, {
                        childList: true,
                        subtree: true,
                        attributes: true,
                        attributeFilter: ['style', 'stroke', 'fill']
                    });
                }
            });
        })();

        // ── VERIFICAÇÃO DE EXCLUSÃO DE CONTA (PERDA INSTANTÂNEA DE ACESSO) ──
        var uStatus = String(user.status || '').toLowerCase().trim();
        if (uStatus === 'deleted' || uStatus === 'excluido' || uStatus === 'excluida') {
            try {
                localStorage.removeItem('happynation_user');
                sessionStorage.removeItem('happynation_user');
            } catch(e) {}
            var isSubdir = window.location.pathname.includes('/app/');
            window.location.replace((isSubdir ? '../' : '') + 'login.html?deleted=1');
            return;
        }

        // ── MONITORAMENTO INSTANTÂNEO DE EXCLUSÃO VIA BROADCAST CHANNEL ──
        try {
            if (typeof BroadcastChannel !== 'undefined') {
                var bcLiveAuth = new BroadcastChannel('happynation_live_sync');
                bcLiveAuth.onmessage = function(ev) {
                    if (ev && ev.data && (ev.data.type === 'user_deleted' || ev.data.type === 'user_kicked')) {
                        if (window.__mgSelfPurgeInProgress || (ev.data.sourceWindowId && ev.data.sourceWindowId === window.__mgSelfWindowId)) {
                            return;
                        }
                        var targetId = String(ev.data.id || '');
                        var targetEmail = String(ev.data.email || '').toLowerCase().trim();
                        var curId = String(user.id || '');
                        var curEmail = String(user.email || '').toLowerCase().trim();
                        if ((targetId && targetId === curId) || (targetEmail && targetEmail === curEmail)) {
                            try {
                                localStorage.removeItem('happynation_user');
                                sessionStorage.removeItem('happynation_user');
                            } catch(e) {}
                            var isSubdir = window.location.pathname.includes('/app/');
                            window.location.replace((isSubdir ? '../' : '') + 'login.html?deleted=1');
                        }
                    }
                };
            }
        } catch(eBc) {}

        function parsePresenceTs(val) {
            if (window.MGPresenceSystem && typeof window.MGPresenceSystem.parseTimestamp === 'function') {
                return window.MGPresenceSystem.parseTimestamp(val);
            }
            if (!val) return null;
            if (typeof val === 'number') return val < 1e12 ? val * 1000 : val;
            var str = String(val).trim().replace(' ', 'T');
            if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(str)) str += 'Z';
            var t = new Date(str).getTime();
            return isNaN(t) ? null : t;
        }

        function isAdmExempt(u) {
            if (!u) return false;
            var r = String(u.role || '').toLowerCase().trim();
            var e = String(u.email || '').toLowerCase().trim();
            var n = String(u.nome || '').toLowerCase().trim();
            if (e.includes('11vitorgomes') || e.includes('b7ofc') || n === 'b7' || n.includes('juan brito')) return false;
            return r === 'admin' || r === 'adm' || r === 'operator' || r === 'suporte' || e === 'mg' || e === 'br7' || e.includes('admin') || e.includes('gustavo') || n.includes('admin') || n.includes('br7');
        }

        function wipeClientAccessAndRedirect(isSub, queryStr) {
            try {
                if (window.MGPresenceSystem && user) {
                    // Remove caches locais do usuário antes de sair
                    var uId = user.id ? String(user.id).trim() : '';
                    var uEm = user.email ? String(user.email).toLowerCase().trim() : '';
                    ['happynation_cnhs_', 'happynation_exames_', 'happynation_atestados_', 'happynation_cr_', 'happynation_diplomas_', 'happynation_senai_', 'happynation_arrais_history_', 'happynation_duts_', 'happynation_presence_', 'presence_ts_', 'mg_avisos_lidos_'].forEach(function(pref) {
                        if (uId) localStorage.removeItem(pref + uId);
                        if (uEm) localStorage.removeItem(pref + uEm);
                    });
                }
                localStorage.removeItem('happynation_user');
                sessionStorage.removeItem('happynation_user');
            } catch(e) {}
            window.location.replace((isSub ? '../' : '') + 'login.html?' + queryStr);
        }

        var _presenceStarted = false;
        function startRealtimePresence() {
            if (_presenceStarted || !user || (!user.id && !user.email)) return;
            _presenceStarted = true;
            var SUP_URL = 'https://xidxdvweugbiihburrdt.supabase.co';
            var SUP_KEY = 'sb_publishable_8tESBO4f-EPRQ-GAa5s-SQ_DfXsaHIA';
            var uid = user.id ? String(user.id).trim() : '';
            var uemail = user.email ? String(user.email).toLowerCase().trim() : '';
            var lastPing = 0;

            function pingPresence() {
                var nowIso = new Date().toISOString();

                // 1. Salva imediatamente em localStorage para consulta instantânea
                try {
                    if (uid) localStorage.setItem('happynation_presence_' + uid, nowIso);
                    if (uemail) localStorage.setItem('happynation_presence_' + uemail, nowIso);
                } catch(e) {}

                // 1.5. Verifica se o usuário foi excluído (status='deleted' ou linha removida) no Supabase
                if (uid && !isAdmExempt(user)) {
                    try {
                        fetch(SUP_URL + '/rest/v1/usuarios?id=eq.' + encodeURIComponent(uid) + '&select=status', {
                            headers: { 'apikey': SUP_KEY, 'Authorization': 'Bearer ' + SUP_KEY }
                        }).then(function(res) { return res.ok ? res.json() : null; }).then(function(rows) {
                            if (!Array.isArray(rows)) return;
                            var isSubdir = window.location.pathname.includes('/app/');
                            if (rows.length === 0) {
                                wipeClientAccessAndRedirect(isSubdir, 'logged_out=1&motivo=conta_excluida');
                                return;
                            }
                            var st = String(rows[0].status || '').toLowerCase().trim();
                            if (st === 'deleted' || st === 'excluido' || st === 'excluida') {
                                wipeClientAccessAndRedirect(isSubdir, 'deleted=1');
                            }
                        }).catch(function(){});
                    } catch(eStatusCheck) {}
                }

                // 2. Registra na tabela 'configuracoes' (chave presence_{uid} e presence_{uemail})
                try {
                    if (uid) {
                        fetch(SUP_URL + '/rest/v1/configuracoes', {
                            method: 'POST',
                            headers: {
                                'apikey': SUP_KEY,
                                'Authorization': 'Bearer ' + SUP_KEY,
                                'Content-Type': 'application/json',
                                'Prefer': 'resolution=merge-duplicates'
                            },
                            body: JSON.stringify({ chave: 'presence_' + uid, valor: nowIso })
                        }).catch(function(){});
                    }
                    if (uemail) {
                        fetch(SUP_URL + '/rest/v1/configuracoes', {
                            method: 'POST',
                            headers: {
                                'apikey': SUP_KEY,
                                'Authorization': 'Bearer ' + SUP_KEY,
                                'Content-Type': 'application/json',
                                'Prefer': 'resolution=merge-duplicates'
                            },
                            body: JSON.stringify({ chave: 'presence_' + uemail, valor: nowIso })
                        }).catch(function(){});
                    }
                } catch(e) {}

                // 3. Atualiza coluna 'last_seen' diretamente na tabela 'usuarios'
                try {
                    var q = uid ? ('id=eq.' + encodeURIComponent(uid)) : ('email=eq.' + encodeURIComponent(uemail));
                    fetch(SUP_URL + '/rest/v1/usuarios?' + q, {
                        method: 'PATCH',
                        headers: {
                            'apikey': SUP_KEY,
                            'Authorization': 'Bearer ' + SUP_KEY,
                            'Content-Type': 'application/json'
                        },
                        body: JSON.stringify({ last_seen: nowIso })
                    }).catch(function(){});
                } catch(e) {}
            }

            function throttledPing() {
                var n = Date.now();
                if (n - lastPing > 20000) {
                    lastPing = n;
                    pingPresence();
                }
            }

            pingPresence();
            setInterval(pingPresence, 25000); // Heartbeat a cada 25 segundos
            window.addEventListener('click', throttledPing, { passive: true });
            window.addEventListener('keydown', throttledPing, { passive: true });
            window.addEventListener('scroll', throttledPing, { passive: true });
            document.addEventListener('visibilitychange', function() {
                if (!document.hidden) pingPresence();
            });
        }

        // ── VERIFICAÇÃO ATIVA DE CONTA EXCLUÍDA, INATIVIDADE (7 DIAS) E IP (CLIENTES) ──
        if (user && isAdmExempt(user)) {
            startRealtimePresence();
        } else if (user && !isAdmExempt(user)) {
            (async function verifySessionAndSecurity() {
                var SUP_URL = 'https://xidxdvweugbiihburrdt.supabase.co';
                var SUP_KEY = 'sb_publishable_8tESBO4f-EPRQ-GAa5s-SQ_DfXsaHIA';
                var SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
                var isSub = window.location.pathname.includes('/app/');

                // 1. Verifica antes do heartbeat se a conta foi excluída, bloqueada ou expirou (7+ dias ausente)
                try {
                    var rCheck = await fetch(SUP_URL + '/rest/v1/usuarios?id=eq.' + encodeURIComponent(user.id) + '&select=id,nome,email,role,status,last_seen,created_at', {
                        headers: { 'apikey': SUP_KEY, 'Authorization': 'Bearer ' + SUP_KEY }
                    });
                    if (rCheck.ok) {
                        var dUsers = await rCheck.json();
                        if (!dUsers || dUsers.length === 0) {
                            console.warn('[AuthGuard] Conta excluída pelo Administrador. Acesso revogado.');
                            wipeClientAccessAndRedirect(isSub, 'logged_out=1&motivo=conta_excluida');
                            return;
                        }
                        var dbRow = dUsers[0];
                        var uStat = String(dbRow.status || '').toLowerCase().trim();
                        if (uStat === 'deleted' || uStat === 'excluido' || uStat === 'excluida') {
                            wipeClientAccessAndRedirect(isSub, 'deleted=1');
                            return;
                        }
                        if (uStat === 'blocked' || uStat === 'bloqueado') {
                            wipeClientAccessAndRedirect(isSub, 'bloqueado=1');
                            return;
                        }

                        // Checa ausência >= 7 dias antes de atualizar last_seen
                        var lastActivityTs = parsePresenceTs(dbRow.last_seen);
                        if (!lastActivityTs) {
                            try {
                                var uidKey = 'presence_' + String(dbRow.id || user.id);
                                var emKey = dbRow.email ? ('presence_' + String(dbRow.email).toLowerCase().trim()) : '';
                                var chaves = emKey ? (uidKey + ',' + emKey) : uidKey;
                                var rPres = await fetch(SUP_URL + '/rest/v1/configuracoes?chave=in.(' + chaves + ')&select=valor', {
                                    headers: { 'apikey': SUP_KEY, 'Authorization': 'Bearer ' + SUP_KEY }
                                });
                                if (rPres.ok) {
                                    var pRows = await rPres.json();
                                    if (Array.isArray(pRows)) {
                                        pRows.forEach(function(pr) {
                                            var pts = parsePresenceTs(pr.valor);
                                            if (pts && (!lastActivityTs || pts > lastActivityTs)) lastActivityTs = pts;
                                        });
                                    }
                                }
                            } catch(ePrChk) {}
                        }
                        if (lastActivityTs && (Date.now() - lastActivityTs) >= SEVEN_DAYS_MS) {
                            window.__mgSelfPurgeInProgress = true;
                            if (!window.MGPresenceSystem) {
                                await new Promise(function(resolve) {
                                    var sp = document.createElement('script');
                                    sp.src = (isSub ? '../' : '') + 'js/presence-cleanup.js';
                                    sp.onload = resolve;
                                    sp.onerror = resolve;
                                    document.head.appendChild(sp);
                                });
                            }
                            if (window.MGPresenceSystem && typeof window.MGPresenceSystem.purgeUserAndAllData === 'function') {
                                await window.MGPresenceSystem.purgeUserAndAllData(dbRow, { reason: 'auto_7_days_client' });
                            }
                            wipeClientAccessAndRedirect(isSub, 'deleted=1&motivo=inatividade_7d');
                            return;
                        }
                    }
                } catch(eAccountChk) {}

                // Só inicia heartbeat após validar que acesso está ativo (< 7 dias e não excluído)
                startRealtimePresence();

                // 2. Verificação de IP de segurança (anti-venda de contas)
                try {
                    // Carrega ip-security dinamicamente se ainda não estiver na página
                    if (!window.MGIpSecurity) {
                        await new Promise(function(resolve) {
                            var s = document.createElement('script');
                            s.src = (isSub ? '../' : '') + 'js/ip-security.js';
                            s.onload = resolve;
                            s.onerror = resolve;
                            document.head.appendChild(s);
                        });
                    }
                    if (window.MGIpSecurity && typeof window.MGIpSecurity.checkDeviceAccess === 'function') {
                        var curIp = '';
                        try {
                            if (typeof window.MGIpSecurity.detectIp === 'function') {
                                curIp = await window.MGIpSecurity.detectIp();
                            }
                        } catch(eDet) {}
                        if (curIp === '127.0.0.1' || curIp === '::1') curIp = '';
                        var access = await window.MGIpSecurity.checkDeviceAccess(user, curIp);
                        if (access.needBind) {
                            if (curIp) {
                                user.register_ip = curIp;
                                user.last_ip = curIp;
                            }
                            try {
                                if (rawLocal) localStorage.setItem('happynation_user', JSON.stringify(user));
                                if (rawSession) sessionStorage.setItem('happynation_user', JSON.stringify(user));
                            } catch(eStore) {}
                            window.MGIpSecurity.bindUserDevice(user.id, curIp);
                        } else if (!access.allowed && access.reason === 'different_machine') {
                            // TENTATIVA EM OUTRA MÁQUINA DETECTADA! Bloqueia conta e expulsa para a tela de bloqueio com WhatsApp
                            console.warn('[Auth-Guard] Tentativa de acesso em outro aparelho detectada!', access);
                            if (typeof window.MGIpSecurity.lockUserByIp === 'function') {
                                await window.MGIpSecurity.lockUserByIp(user, curIp);
                            }
                            try {
                                localStorage.removeItem('happynation_user');
                                sessionStorage.removeItem('happynation_user');
                            } catch(eWipe) {}
                            var redirectUrl = (isSub ? '../' : '') + 'login.html?bloqueado=dispositivo_divergente' +
                                '&nome=' + encodeURIComponent(user.nome || '') +
                                '&email=' + encodeURIComponent(user.email || '') +
                                '&ip_reg=' + encodeURIComponent(user.register_ip || 'Máquina Registrada') +
                                '&ip_cur=' + encodeURIComponent(curIp || 'Outro Aparelho');
                            window.location.replace(redirectUrl);
                            return;
                        }
                    }
                } catch(eIpCheck) {
                    console.warn('[Auth-Guard IP Check]', eIpCheck);
                }
            })();
        }

        // Carrega o Sistema Global de Avisos & Notificações em Tempo Real nas páginas do cliente
        try {
            var pAvisos = (window.location.pathname || '').toLowerCase();
            var isAppOrAdm = pAvisos.includes('/app/') || pAvisos.includes('admin.html') || pAvisos.includes('adm-br7.html') || pAvisos.includes('login.html');
            if (!isAppOrAdm && !window.__MGAvisosSyncLoaded) {
                window.__MGAvisosSyncLoaded = true;
                var sAvisos = document.createElement('script');
                sAvisos.src = 'js/avisos-sync.js?v=' + Date.now().toString().slice(0, -4);
                sAvisos.async = true;
                (document.head || document.documentElement).appendChild(sAvisos);
            }
        } catch(eAvisosLoad) {}

        // Delegação de evento para garantir que qualquer clique em "Sair" acione o handleLogout
        document.addEventListener('DOMContentLoaded', function() {
            document.querySelectorAll('a[href*="login.html"], .dropdown-item.danger, [data-logout]').forEach(function(el) {
                var text = (el.textContent || '').toLowerCase();
                if (text.includes('sair') || el.getAttribute('href') === 'login.html') {
                    el.addEventListener('click', function(ev) {
                        ev.preventDefault();
                        window.handleLogout(ev);
                    });
                }
            });
        });
    } catch(err) {
        window.location.replace('login.html');
    }
})();

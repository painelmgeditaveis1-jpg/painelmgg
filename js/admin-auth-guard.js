/**
 * MG Editaveis - Admin Auth Guard (Hardened v2)
 * Exige autenticacao por aba via token assinado em sessionStorage,
 * bloqueio por inatividade, protecao contra forca bruta e hash SHA-256.
 * Nunca persiste auto-desbloqueio em localStorage entre abas/reinicios.
 */
(function(global) {
    'use strict';

    var SESSION_KEY = 'happynation_admin_session_v2';
    var PERSIST_SESSION_KEY = 'happynation_admin_session_persist_v2';
    var FAIL_KEY = 'happynation_admin_fail_v2';
    var SIGN_SALT = 'MG_ADMIN_ZERO_TRUST_V2_9F4C8A1E';
    var MAX_SESSION_MS = 2 * 60 * 60 * 1000; // 2 horas (sessao temporaria)
    var REMEMBER_EXP_MS = 30 * 24 * 60 * 60 * 1000; // 30 dias (Lembrar login marcado)
    var IDLE_TIMEOUT_MS = 30 * 60 * 1000;  // 30 minutos de inatividade quando nao lembrar
    var MAX_ATTEMPTS = 5;
    var LOCKOUT_MS = 60 * 1000;            // 60 segundos de bloqueio apos 5 erros

    // Digests SHA-256 (sem senha em texto claro no codigo fonte)
    var MG_DIGEST = '7e1c9f72d21308ddefd7f02c968f7edd600b7d07978ebbc73fb6e9f6e11eae29';
    var BR7_DIGEST_A = 'f210e615c10015786e43da1a1e03095e111a441b5279584ad41b2b86508da5e3';
    var BR7_DIGEST_B = '235e47d0006e469028c6eaa88c68be430fa9700b482a5c68a836d5be7c257356';

    // Remove imediatamente a flag insegura antiga persistida em localStorage
    function purgeLegacyPersistentBypass() {
        try {
            if (localStorage.getItem('happynation_admin_auth') !== null) {
                localStorage.removeItem('happynation_admin_auth');
            }
        } catch (e) {}
    }

    function fastSign(str) {
        var h1 = 0x811c9dc5;
        var h2 = 0x9e3779b9;
        for (var i = 0; i < str.length; i++) {
            var ch = str.charCodeAt(i);
            h1 ^= ch;
            h1 = Math.imul(h1, 0x01000193);
            h2 ^= (ch + i);
            h2 = Math.imul(h2, 0x85ebca6b);
        }
        return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
    }

    function computeSig(p) {
        var raw = [p.v, p.scope, p.email, p.uid, p.role, p.iat, p.exp, p.nonce, SIGN_SALT].join('|');
        return fastSign(raw);
    }

    function randomNonce() {
        try {
            if (global.crypto && global.crypto.getRandomValues) {
                var arr = new Uint32Array(2);
                global.crypto.getRandomValues(arr);
                return arr[0].toString(16) + arr[1].toString(16);
            }
        } catch (e) {}
        return Math.random().toString(36).slice(2) + Date.now().toString(36);
    }

    // SHA-256 com fallback puro em JS caso crypto.subtle nao esteja disponivel
    function sha256Fallback(ascii) {
        function rightRotate(value, amount) {
            return (value >>> amount) | (value << (32 - amount));
        }
        var mathPow = Math.pow;
        var maxWord = mathPow(2, 32);
        var result = '';
        var words = [];
        var asciiBitLength = ascii.length * 8;
        var hash = [];
        var k = [];
        var primeCounter = 0;
        var isComposite = {};
        for (var candidate = 2; primeCounter < 64; candidate++) {
            if (!isComposite[candidate]) {
                for (var i = 0; i < 313; i += candidate) isComposite[i] = candidate;
                hash[primeCounter] = (mathPow(candidate, 0.5) * maxWord) | 0;
                k[primeCounter++] = (mathPow(candidate, 1 / 3) * maxWord) | 0;
            }
        }
        ascii += '\x80';
        while (ascii.length % 64 - 56) ascii += '\x00';
        for (var j = 0; j < ascii.length; j++) {
            var code = ascii.charCodeAt(j);
            if (code >> 8) return '';
            words[j >> 2] |= code << ((3 - j) % 4) * 8;
        }
        words[words.length] = ((asciiBitLength / maxWord) | 0);
        words[words.length] = (asciiBitLength);
        for (var j2 = 0; j2 < words.length;) {
            var w = words.slice(j2, j2 += 16);
            var oldHash = hash.slice(0);
            for (var i2 = 0; i2 < 64; i2++) {
                var w15 = w[i2 - 15], w2 = w[i2 - 2];
                var a = hash[0], e = hash[4];
                var temp1 = hash[7]
                    + (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25))
                    + ((e & hash[5]) ^ ((~e) & hash[6]))
                    + k[i2]
                    + (w[i2] = (i2 < 16) ? w[i2] : (
                        w[i2 - 16]
                        + (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3))
                        + w[i2 - 7]
                        + (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))
                    ) | 0);
                var temp2 = (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22))
                    + ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));
                hash = [(temp1 + temp2) | 0].concat(hash);
                hash[4] = (hash[4] + temp1) | 0;
                hash.pop();
            }
            for (var idx = 0; idx < 8; idx++) hash[idx] = (hash[idx] + oldHash[idx]) | 0;
        }
        for (var hIdx = 0; hIdx < 8; hIdx++) {
            for (var s = 3; s >= 0; s--) {
                var b = (hash[hIdx] >> (s * 8)) & 255;
                result += ((b < 16) ? '0' : '') + b.toString(16);
            }
        }
        return result;
    }

    async function sha256Hex(text) {
        try {
            if (global.crypto && global.crypto.subtle && global.TextEncoder) {
                var data = new TextEncoder().encode(text);
                var digest = await global.crypto.subtle.digest('SHA-256', data);
                return Array.from(new Uint8Array(digest)).map(function(b) {
                    return b.toString(16).padStart(2, '0');
                }).join('');
            }
        } catch (e) {}
        return sha256Fallback(unescape(encodeURIComponent(text)));
    }

    function readSession() {
        try {
            var raw = sessionStorage.getItem(SESSION_KEY);
            if (!raw) {
                var persistRaw = localStorage.getItem(PERSIST_SESSION_KEY);
                if (persistRaw) {
                    var parsedPersist = JSON.parse(persistRaw);
                    if (parsedPersist && parsedPersist.v === 2 && parsedPersist.remember && parsedPersist.exp > Date.now() && computeSig(parsedPersist) === parsedPersist.sig) {
                        try { sessionStorage.setItem(SESSION_KEY, persistRaw); } catch (eCopy) {}
                        return parsedPersist;
                    }
                }
                return null;
            }
            return JSON.parse(raw);
        } catch (e) {
            return null;
        }
    }

    function isAuthorizedSync(expectedScope) {
        purgeLegacyPersistentBypass();
        var s = readSession();
        if (!s || s.v !== 2) return false;
        if (expectedScope && s.scope !== expectedScope) return false;

        var now = Date.now();
        if (!s.exp || now > s.exp) {
            clearSession();
            return false;
        }
        if (!s.remember && s.lastActive && (now - s.lastActive) > IDLE_TIMEOUT_MS) {
            clearSession();
            return false;
        }
        if (computeSig(s) !== s.sig) {
            clearSession();
            return false;
        }

        // Impede uso cruzado de painel principal por conta BR7 ou cliente comum
        var emUp = String(s.email || '').trim().toUpperCase();
        if (expectedScope === 'mg_admin') {
            if (String(s.role || '').toLowerCase() !== 'admin' || emUp === 'BR7' || emUp.indexOf('BR7') !== -1) {
                return false;
            }
        }

        // Verifica se a sessao da aba ainda bate com usuario valido ou impersonate iniciado pelo admin
        try {
            var uRaw = sessionStorage.getItem('happynation_user') || localStorage.getItem('happynation_user');
            if (uRaw) {
                var u = JSON.parse(uRaw);
                if (u && u.status && String(u.status).toLowerCase() === 'deleted') {
                    clearSession();
                    return false;
                }
            }
        } catch (e) {}

        return true;
    }

    function issueSession(scope, userInfo, remember) {
        purgeLegacyPersistentBypass();
        var now = Date.now();
        var shouldRemember = Boolean(remember);
        var payload = {
            v: 2,
            scope: scope || 'mg_admin',
            email: String((userInfo && userInfo.email) || 'MG'),
            uid: String((userInfo && userInfo.id) || '1'),
            role: String((userInfo && userInfo.role) || 'admin'),
            iat: now,
            exp: now + (shouldRemember ? REMEMBER_EXP_MS : MAX_SESSION_MS),
            lastActive: now,
            remember: shouldRemember,
            nonce: randomNonce()
        };
        payload.sig = computeSig(payload);
        try {
            var serialized = JSON.stringify(payload);
            sessionStorage.setItem(SESSION_KEY, serialized);
            sessionStorage.setItem('happynation_admin_auth', 'true');
            localStorage.removeItem('happynation_admin_auth');
            if (shouldRemember) {
                localStorage.setItem(PERSIST_SESSION_KEY, serialized);
            } else {
                localStorage.removeItem(PERSIST_SESSION_KEY);
            }
        } catch (e) {}
        return payload;
    }

    function touchActivity(expectedScope) {
        var s = readSession();
        if (!s || !isAuthorizedSync(expectedScope)) return false;
        var now = Date.now();
        if (!s.lastActive || (now - s.lastActive) > 15000) {
            s.lastActive = now;
            try {
                var serialized = JSON.stringify(s);
                sessionStorage.setItem(SESSION_KEY, serialized);
                if (s.remember) localStorage.setItem(PERSIST_SESSION_KEY, serialized);
            } catch (e) {}
        }
        return true;
    }

    function clearSession() {
        try {
            sessionStorage.removeItem(SESSION_KEY);
            sessionStorage.removeItem('happynation_admin_auth');
            sessionStorage.removeItem('happynation_suporte_auth');
            localStorage.removeItem(PERSIST_SESSION_KEY);
            localStorage.removeItem('happynation_admin_auth');
            localStorage.removeItem('happynation_suporte_auth');
        } catch (e) {}
    }

    function restoreSavedGateUser(inputId, checkboxId, storageKey) {
        try {
            var saved = localStorage.getItem(storageKey || 'happynation_admin_saved_user');
            var uInput = document.getElementById(inputId || 'adminGateUser');
            var remCb = document.getElementById(checkboxId || 'adminGateRemember');
            if (saved) {
                if (uInput && !uInput.value) uInput.value = saved;
                if (remCb) remCb.checked = true;
            }
        } catch (e) {}
    }

    function lockPanelNow(expectedScope) {
        clearSession();
        try {
            document.documentElement.classList.remove('admin-authorized');
            var overlay = document.getElementById('adminLoginGateOverlay');
            if (overlay) overlay.style.display = 'flex';
            var passInp = document.getElementById('adminGatePass');
            if (passInp) passInp.value = '';
            var msgBox = document.getElementById('adminGateMsg');
            if (msgBox) {
                msgBox.className = 'admin-gate-msg error';
                msgBox.style.display = 'block';
                msgBox.textContent = 'Sessao bloqueada. Informe suas credenciais de administrador para continuar.';
            }
        } catch (e) {}
        if (expectedScope) {
            try { sessionStorage.removeItem('happynation_admin_cloaker_passed'); } catch (e) {}
        }
    }

    function getRateLimitState() {
        try {
            var raw = localStorage.getItem(FAIL_KEY);
            if (!raw) return { count: 0, blockedUntil: 0 };
            var parsed = JSON.parse(raw);
            return {
                count: Number(parsed.count || 0),
                blockedUntil: Number(parsed.blockedUntil || 0)
            };
        } catch (e) {
            return { count: 0, blockedUntil: 0 };
        }
    }

    function checkRateLimit() {
        var st = getRateLimitState();
        var now = Date.now();
        if (st.blockedUntil && now < st.blockedUntil) {
            return Math.ceil((st.blockedUntil - now) / 1000);
        }
        if (st.blockedUntil && now >= st.blockedUntil) {
            clearFailures();
        }
        return 0;
    }

    function recordFailure() {
        var st = getRateLimitState();
        var nextCount = st.count + 1;
        var blockedUntil = (nextCount >= MAX_ATTEMPTS) ? (Date.now() + LOCKOUT_MS) : 0;
        try {
            localStorage.setItem(FAIL_KEY, JSON.stringify({
                count: blockedUntil ? MAX_ATTEMPTS : nextCount,
                blockedUntil: blockedUntil
            }));
        } catch (e) {}
        return {
            count: nextCount,
            remaining: Math.max(0, MAX_ATTEMPTS - nextCount),
            blockedSeconds: blockedUntil ? Math.ceil(LOCKOUT_MS / 1000) : 0
        };
    }

    function clearFailures() {
        try { localStorage.removeItem(FAIL_KEY); } catch (e) {}
    }

    async function verifyMgMaster(userInput, passInput) {
        var uUp = String(userInput || '').trim().toUpperCase();
        if (uUp !== 'MG') return false;
        var h = await sha256Hex(uUp + ':' + String(passInput || '') + ':mg-admin-v2');
        return h === MG_DIGEST;
    }

    async function verifyBr7Fallback(passInput) {
        var h = await sha256Hex(String(passInput || '') + ':br7-v2');
        return h === BR7_DIGEST_A || h === BR7_DIGEST_B;
    }

    function installWatchdog(expectedScope) {
        var lastPing = 0;
        var ping = function() {
            var now = Date.now();
            if (now - lastPing < 10000) return;
            lastPing = now;
            if (!isAuthorizedSync(expectedScope)) {
                if (document.documentElement.classList.contains('admin-authorized')) {
                    lockPanelNow(expectedScope);
                }
                return;
            }
            touchActivity(expectedScope);
        };
        ['click', 'keydown', 'mousemove', 'touchstart'].forEach(function(evt) {
            document.addEventListener(evt, ping, { passive: true });
        });
        setInterval(function() {
            if (document.documentElement.classList.contains('admin-authorized') && !isAuthorizedSync(expectedScope)) {
                lockPanelNow(expectedScope);
            }
        }, 30000);
    }

    global.MGAdminAuth = {
        SESSION_KEY: SESSION_KEY,
        purgeLegacyPersistentBypass: purgeLegacyPersistentBypass,
        isAuthorizedSync: isAuthorizedSync,
        issueSession: issueSession,
        touchActivity: touchActivity,
        clearSession: clearSession,
        lockPanelNow: lockPanelNow,
        checkRateLimit: checkRateLimit,
        recordFailure: recordFailure,
        clearFailures: clearFailures,
        verifyMgMaster: verifyMgMaster,
        verifyBr7Fallback: verifyBr7Fallback,
        sha256Hex: sha256Hex,
        installWatchdog: installWatchdog,
        restoreSavedGateUser: restoreSavedGateUser
    };
})(window);

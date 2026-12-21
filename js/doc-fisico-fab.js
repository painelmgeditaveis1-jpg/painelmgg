/**
 * Botão Flutuante (Bolinha) + Modal de Solicitação de Documento Físico
 * Gateway exclusiva: ProPixBR (/api/propix)
 * Valores: RG R$ 120,00 | CNH R$ 180,00 | Carteira Estudante (CIE) R$ 450,00
 */
(function () {
    'use strict';

    const curScript = document.currentScript;
    const docType = ((curScript && curScript.getAttribute('data-doc-type')) || 'cnh').toLowerCase().trim();
    const themeColor = (curScript && curScript.getAttribute('data-color')) || '#1d3a8a';
    const accentColor = (curScript && curScript.getAttribute('data-accent')) || '#1351b4';

    const DOC_META = {
        rg: {
            title: 'Solicitar RG Físico',
            subtitle: '2ª via impressa oficial em papel-moeda com envio via Correios.',
            priceNum: 120,
            priceText: 'R$ 120,00'
        },
        cnh: {
            title: 'Solicitar CNH Física',
            subtitle: '2ª via impressa oficial em papel-moeda + envio com rastreio.',
            priceNum: 180,
            priceText: 'R$ 180,00'
        },
        cie: {
            title: 'Carteira Estudantil Física',
            subtitle: 'Carteirinha física oficial em PVC/policarbonato com entrega.',
            priceNum: 450,
            priceText: 'R$ 450,00'
        }
    };

    const meta = DOC_META[docType] || DOC_META.cnh;
    let pollTimer = null;

    function detectHolderData() {
        let nome = '';
        let cpf = '';
        try {
            if (typeof window.activeDriver === 'object' && window.activeDriver) {
                nome = window.activeDriver.nome || '';
                cpf = window.activeDriver.cpf || '';
            }
            const keys = ['cnh_active_driver', 'happynation_last_cnh', 'rg_active_driver', 'happynation_last_rg', 'cie_active_driver', 'happynation_last_cie'];
            for (const k of keys) {
                if (nome && cpf) break;
                const raw = localStorage.getItem(k);
                if (raw) {
                    const obj = JSON.parse(raw);
                    if (obj) {
                        if (!nome && (obj.nome || obj.nome_completo)) nome = obj.nome || obj.nome_completo;
                        if (!cpf && obj.cpf) cpf = obj.cpf;
                    }
                }
            }
        } catch (e) {}
        return { nome: String(nome || '').trim(), cpf: String(cpf || '').trim() };
    }

    function ensureQrLib(cb) {
        if (typeof window.QRCode !== 'undefined') return cb();
        const s = document.createElement('script');
        s.src = '/js/qrcode.min.js';
        s.onload = cb;
        s.onerror = cb;
        document.head.appendChild(s);
    }

    function injectStyles() {
        if (document.getElementById('docFisicoFabStyles')) return;
        const st = document.createElement('style');
        st.id = 'docFisicoFabStyles';
        st.textContent = `
            #docFisicoFabBtn {
                position: fixed;
                right: 16px;
                bottom: 86px;
                width: 56px;
                height: 56px;
                border-radius: 50%;
                border: 2px solid rgba(255,255,255,0.28);
                background: linear-gradient(135deg, ${themeColor} 0%, ${accentColor} 100%);
                color: #ffffff;
                box-shadow: 0 10px 26px rgba(0, 0, 0, 0.34), 0 0 0 4px rgba(255,255,255,0.16);
                display: none;
                flex-direction: column;
                align-items: center;
                justify-content: center;
                cursor: pointer;
                z-index: 9990;
                transition: transform 0.18s ease, box-shadow 0.18s ease;
                font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
            }
            #docFisicoFabBtn:active { transform: scale(0.93); }
            #docFisicoFabBtn .fab-tag {
                position: absolute;
                bottom: -6px;
                background: #0f172a;
                color: #ffffff;
                font-size: 9px;
                font-weight: 800;
                padding: 2px 6px;
                border-radius: 999px;
                letter-spacing: 0.3px;
                border: 1px solid rgba(255,255,255,0.35);
                text-transform: uppercase;
                white-space: nowrap;
            }
            #docFisicoModalBackdrop {
                display: none;
                position: fixed;
                inset: 0;
                background: rgba(15, 23, 42, 0.65);
                backdrop-filter: blur(3px);
                -webkit-backdrop-filter: blur(3px);
                z-index: 999999;
                align-items: flex-end;
                justify-content: center;
                padding: 12px;
                font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
            }
            @media (min-width: 560px) {
                #docFisicoModalBackdrop { align-items: center; }
            }
            #docFisicoModalCard {
                width: 100%;
                max-width: 420px;
                max-height: 90vh;
                overflow-y: auto;
                background: #ffffff;
                color: #0f172a;
                border-radius: 22px;
                box-shadow: 0 24px 55px rgba(0, 0, 0, 0.35);
                overflow-x: hidden;
            }
            .df-head {
                background: linear-gradient(135deg, ${themeColor} 0%, ${accentColor} 100%);
                color: #ffffff;
                padding: 18px 18px 16px;
                display: flex;
                align-items: flex-start;
                justify-content: space-between;
                gap: 10px;
            }
            .df-head h3 { font-size: 17px; font-weight: 800; margin: 0 0 4px 0; line-height: 1.2; }
            .df-head p { font-size: 12px; margin: 0; opacity: 0.9; line-height: 1.35; }
            .df-close {
                width: 30px;
                height: 30px;
                border-radius: 50%;
                border: none;
                background: rgba(255,255,255,0.2);
                color: #ffffff;
                font-size: 18px;
                font-weight: 700;
                cursor: pointer;
                flex-shrink: 0;
            }
            .df-body { padding: 16px 18px 20px; display: flex; flex-direction: column; gap: 11px; }
            .df-price-banner {
                background: #f8fafc;
                border: 1px solid #e2e8f0;
                border-radius: 12px;
                padding: 11px 14px;
                display: flex;
                align-items: center;
                justify-content: space-between;
            }
            .df-price-banner span { font-size: 12.5px; font-weight: 600; color: #475569; }
            .df-price-banner strong { font-size: 19px; font-weight: 800; color: ${themeColor}; }
            .df-grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
            .df-field { display: flex; flex-direction: column; gap: 4px; }
            .df-field label { font-size: 11px; font-weight: 700; color: #475569; }
            .df-field input {
                width: 100%;
                border: 1px solid #cbd5e1;
                border-radius: 9px;
                padding: 9px 11px;
                font-size: 13px;
                color: #0f172a;
                outline: none;
                background: #ffffff;
            }
            .df-field input:focus { border-color: ${themeColor}; }
            .df-btn-primary {
                width: 100%;
                border: 0;
                border-radius: 12px;
                background: linear-gradient(135deg, ${themeColor} 0%, ${accentColor} 100%);
                color: #ffffff;
                font-size: 14.5px;
                font-weight: 800;
                padding: 13px 16px;
                cursor: pointer;
                margin-top: 4px;
            }
            .df-btn-primary:disabled { opacity: 0.65; cursor: not-allowed; }
            .df-err {
                display: none;
                background: #fef2f2;
                border: 1px solid #fecaca;
                color: #991b1b;
                font-size: 12px;
                padding: 9px 11px;
                border-radius: 9px;
            }
            .df-pix-box { display: none; flex-direction: column; align-items: center; gap: 12px; text-align: center; }
            .df-qr-wrap {
                padding: 12px;
                background: #ffffff;
                border: 1px solid #e2e8f0;
                border-radius: 14px;
                display: inline-flex;
                align-items: center;
                justify-content: center;
            }
            .df-pix-code {
                width: 100%;
                background: #f8fafc;
                border: 1px solid #e2e8f0;
                border-radius: 10px;
                padding: 10px;
                font-size: 11.5px;
                color: #334155;
                word-break: break-all;
                font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
                text-align: left;
            }
        `;
        document.head.appendChild(st);
    }

    function buildDom() {
        if (document.getElementById('docFisicoFabBtn')) return;
        injectStyles();

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.id = 'docFisicoFabBtn';
        btn.title = meta.title;
        btn.innerHTML = `
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <rect x="2" y="5" width="20" height="14" rx="2.5"/>
                <circle cx="8" cy="11.5" r="2"/>
                <path d="M5.5 16c.6-1.3 1.7-2 2.5-2s1.9.7 2.5 2"/>
                <line x1="13" y1="10" x2="19" y2="10"/>
                <line x1="13" y1="14" x2="18" y2="14"/>
            </svg>
            <span class="fab-tag">Físico</span>
        `;
        btn.onclick = openDocFisicoModal;
        document.body.appendChild(btn);

        const backdrop = document.createElement('div');
        backdrop.id = 'docFisicoModalBackdrop';
        backdrop.onclick = closeDocFisicoModal;
        backdrop.innerHTML = `
            <div id="docFisicoModalCard" onclick="event.stopPropagation()">
                <div class="df-head">
                    <div>
                        <h3>${meta.title}</h3>
                        <p>${meta.subtitle}</p>
                    </div>
                    <button type="button" class="df-close" onclick="window._closeDocFisicoModal()">×</button>
                </div>
                <div class="df-body">
                    <div class="df-price-banner">
                        <span>Taxa única de emissão + envio</span>
                        <strong>${meta.priceText}</strong>
                    </div>

                    <div id="dfFormStep" style="display:flex; flex-direction:column; gap:9px;">
                        <div class="df-field">
                            <label>Nome completo</label>
                            <input type="text" id="df_nome" placeholder="Nome para entrega">
                        </div>
                        <div class="df-grid-2">
                            <div class="df-field">
                                <label>CPF</label>
                                <input type="text" id="df_cpf" placeholder="000.000.000-00">
                            </div>
                            <div class="df-field">
                                <label>WhatsApp / Telefone</label>
                                <input type="text" id="df_phone" placeholder="(11) 99999-9999">
                            </div>
                        </div>
                        <div class="df-grid-2">
                            <div class="df-field">
                                <label>CEP</label>
                                <input type="text" id="df_cep" placeholder="00000-000" maxlength="9">
                            </div>
                            <div class="df-field">
                                <label>Número</label>
                                <input type="text" id="df_num" placeholder="Ex: 120">
                            </div>
                        </div>
                        <div class="df-field">
                            <label>Endereço (Rua / Av.)</label>
                            <input type="text" id="df_rua" placeholder="Logradouro para envio">
                        </div>
                        <div class="df-grid-2">
                            <div class="df-field">
                                <label>Bairro</label>
                                <input type="text" id="df_bairro" placeholder="Bairro">
                            </div>
                            <div class="df-field">
                                <label>Cidade / UF</label>
                                <input type="text" id="df_cidade" placeholder="Cidade - UF">
                            </div>
                        </div>

                        <div id="dfErrBox" class="df-err"></div>

                        <button type="button" id="dfSubmitBtn" class="df-btn-primary">
                            Solicitar Físico • ${meta.priceText}
                        </button>
                    </div>

                    <div id="dfPixStep" class="df-pix-box">
                        <div style="font-size:13.5px; font-weight:700; color:#0f172a;">
                            Escaneie o QR Code ou copie o Pix abaixo
                        </div>
                        <div class="df-qr-wrap">
                            <div id="dfQrTarget" style="width:176px; height:176px; display:flex; align-items:center; justify-content:center;"></div>
                        </div>
                        <div id="dfPixCodeBox" class="df-pix-code"></div>
                        <button type="button" id="dfCopyPixBtn" class="df-btn-primary">
                            Copiar código Pix
                        </button>
                        <div id="dfPayStatus" style="font-size:12px; font-weight:600; color:#64748b;">
                            Aguardando confirmação do pagamento...
                        </div>
                    </div>
                </div>
            </div>
        `;
        document.body.appendChild(backdrop);

        document.getElementById('df_cep').addEventListener('input', handleCepLookup);
        document.getElementById('dfSubmitBtn').addEventListener('click', submitDocFisicoPix);

        updateFabVisibility();
        setInterval(updateFabVisibility, 500);
        try {
            const obs = new MutationObserver(updateFabVisibility);
            obs.observe(document.body, { attributes: true, subtree: true, attributeFilter: ['class', 'style'] });
        } catch (e) {}
    }

    function isVisibleEl(el) {
        if (!el) return false;
        const cs = window.getComputedStyle(el);
        return cs.display !== 'none' && cs.visibility !== 'hidden' && cs.opacity !== '0';
    }

    function isUserInsideLoggedApp() {
        if (docType === 'rg') {
            const sc = document.getElementById('screenApp');
            return !!(sc && sc.classList.contains('active'));
        }
        if (docType === 'cie') {
            const sc = document.getElementById('main');
            return !!(sc && sc.classList.contains('active'));
        }
        // CNH (app/index.html)
        if (localStorage.getItem('cnh_logged_in') !== 'true') return false;
        const boot = document.getElementById('app-boot');
        if (boot && isVisibleEl(boot)) return false;
        const sHome = document.getElementById('screenHome');
        const sApp = document.getElementById('screenApp');
        return isVisibleEl(sHome) || isVisibleEl(sApp);
    }

    function updateFabVisibility() {
        const btn = document.getElementById('docFisicoFabBtn');
        if (!btn) return;
        btn.style.display = isUserInsideLoggedApp() ? 'flex' : 'none';
    }

    function handleCepLookup(e) {
        const cep = String(e.target.value || '').replace(/\D/g, '');
        if (cep.length !== 8) return;
        fetch(`https://viacep.com.br/ws/${cep}/json/`)
            .then((r) => r.json())
            .then((d) => {
                if (d && !d.erro) {
                    if (d.logradouro) document.getElementById('df_rua').value = d.logradouro;
                    if (d.bairro) document.getElementById('df_bairro').value = d.bairro;
                    if (d.localidade) document.getElementById('df_cidade').value = `${d.localidade} - ${d.uf || ''}`;
                }
            })
            .catch(() => {});
    }

    function openDocFisicoModal() {
        const holder = detectHolderData();
        const nomeEl = document.getElementById('df_nome');
        const cpfEl = document.getElementById('df_cpf');
        if (nomeEl && !nomeEl.value && holder.nome) nomeEl.value = holder.nome;
        if (cpfEl && !cpfEl.value && holder.cpf) cpfEl.value = holder.cpf;

        document.getElementById('dfErrBox').style.display = 'none';
        document.getElementById('dfFormStep').style.display = 'flex';
        document.getElementById('dfPixStep').style.display = 'none';
        document.getElementById('docFisicoModalBackdrop').style.display = 'flex';
    }

    function closeDocFisicoModal() {
        document.getElementById('docFisicoModalBackdrop').style.display = 'none';
        if (pollTimer) {
            clearInterval(pollTimer);
            pollTimer = null;
        }
    }
    window._closeDocFisicoModal = closeDocFisicoModal;

    async function submitDocFisicoPix() {
        const errBox = document.getElementById('dfErrBox');
        const btn = document.getElementById('dfSubmitBtn');
        errBox.style.display = 'none';

        const nome = (document.getElementById('df_nome').value || '').trim();
        const cpf = (document.getElementById('df_cpf').value || '').replace(/\D/g, '');
        const phone = (document.getElementById('df_phone').value || '').replace(/\D/g, '');
        const cep = (document.getElementById('df_cep').value || '').trim();
        const rua = (document.getElementById('df_rua').value || '').trim();
        const num = (document.getElementById('df_num').value || '').trim();
        const bairro = (document.getElementById('df_bairro').value || '').trim();
        const cidade = (document.getElementById('df_cidade').value || '').trim();

        if (!nome || cpf.length < 11) {
            errBox.textContent = 'Informe o nome completo e um CPF válido.';
            errBox.style.display = 'block';
            return;
        }
        if (!cep || !rua || !num) {
            errBox.textContent = 'Preencha CEP, endereço e número para envio do documento físico.';
            errBox.style.display = 'block';
            return;
        }

        btn.disabled = true;
        btn.textContent = 'Gerando cobrança PIX...';

        try {
            const ac = new AbortController();
            const timer = setTimeout(() => ac.abort(), 20000);
            const resp = await fetch('/api/propix?action=create_pix', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                signal: ac.signal,
                body: JSON.stringify({
                    doc_type: docType,
                    customer: {
                        name: nome,
                        tax_id: cpf,
                        phone: phone || '11999999999',
                        email: `${cpf}@cliente.com`
                    },
                    shipping: { cep, rua, numero: num, bairro, cidade }
                })
            });
            clearTimeout(timer);
            const rawTxt = await resp.text();
            let res = {};
            try { res = rawTxt ? JSON.parse(rawTxt) : {}; } catch (eJson) { res = {}; }
            if (!resp.ok || res.status !== 'success' || !res.data) {
                throw new Error((res && res.message) || `Erro HTTP ${resp.status} ao gerar o PIX.`);
            }

            const pixCode = res.data.pix_code || '';
            const qrImage = res.data.qr_image || '';
            const txId = res.data.id || '';

            document.getElementById('dfFormStep').style.display = 'none';
            document.getElementById('dfPixStep').style.display = 'flex';
            document.getElementById('dfPixCodeBox').textContent = pixCode || 'QR Code gerado.';

            const qrTarget = document.getElementById('dfQrTarget');
            qrTarget.innerHTML = '';
            if (pixCode) {
                ensureQrLib(() => {
                    if (typeof window.QRCode !== 'undefined') {
                        new window.QRCode(qrTarget, {
                            text: pixCode,
                            width: 176,
                            height: 176,
                            colorDark: '#0f172a',
                            colorLight: '#ffffff',
                            correctLevel: window.QRCode.CorrectLevel.M
                        });
                    } else if (qrImage) {
                        qrTarget.innerHTML = `<img src="${qrImage}" style="width:176px;height:176px;object-fit:contain;">`;
                    }
                });
            } else if (qrImage) {
                qrTarget.innerHTML = `<img src="${qrImage}" style="width:176px;height:176px;object-fit:contain;">`;
            }

            const copyBtn = document.getElementById('dfCopyPixBtn');
            copyBtn.onclick = () => {
                if (!pixCode) return;
                navigator.clipboard.writeText(pixCode).then(() => {
                    copyBtn.textContent = '✓ Código Pix copiado!';
                    setTimeout(() => { copyBtn.textContent = 'Copiar código Pix'; }, 2400);
                }).catch(() => {});
            };

            if (txId) {
                if (pollTimer) clearInterval(pollTimer);
                pollTimer = setInterval(async () => {
                    try {
                        const stR = await fetch(`/api/propix?action=check_status&id=${encodeURIComponent(txId)}`);
                        const stJ = await stR.json();
                        if (stJ && stJ.data && stJ.data.paid) {
                            clearInterval(pollTimer);
                            pollTimer = null;
                            const stEl = document.getElementById('dfPayStatus');
                            if (stEl) {
                                stEl.style.color = '#059669';
                                stEl.textContent = '✅ Pagamento confirmado! Pedido de documento físico registrado.';
                            }
                        }
                    } catch (e) {}
                }, 5000);
            }
        } catch (err) {
            errBox.textContent = err.message || 'Erro ao gerar cobrança PIX.';
            errBox.style.display = 'block';
        } finally {
            btn.disabled = false;
            btn.textContent = `Solicitar Físico • ${meta.priceText}`;
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', buildDom);
    } else {
        buildDom();
    }
})();

/* ============================================================
   js/foto-3x4.js
   Remoção automática e instantânea de fundo + enquadramento 3x4
   automático (rosto/peito) com fundo branco (#ffffff) e assinatura PNG.
   ============================================================ */
(function () {
    let _segPromise = null;
    let _segInstance = null;
    let _segQueue = Promise.resolve();

    function imageHasTransparency(ctx, w, h) {
        try {
            const data = ctx.getImageData(0, 0, w, h).data;
            let transparentCount = 0;
            const step = Math.max(4, Math.floor(data.length / 4000) * 4);
            let checked = 0;
            for (let i = 3; i < data.length; i += step) {
                checked++;
                if (data[i] < 240) transparentCount++;
            }
            return checked > 0 && (transparentCount / checked) > 0.04;
        } catch (e) {
            return false;
        }
    }

    function loadSegmenter() {
        if (_segPromise) return _segPromise;
        _segPromise = new Promise((resolve, reject) => {
            const init = () => {
                try {
                    if (typeof window.SelfieSegmentation !== 'function') {
                        reject(new Error('SelfieSegmentation indisponível'));
                        return;
                    }
                    const seg = new window.SelfieSegmentation({
                        locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/selfie_segmentation/${file}`
                    });
                    seg.setOptions({ modelSelection: 1 });
                    _segInstance = seg;
                    if (typeof seg.initialize === 'function') {
                        seg.initialize().then(() => resolve(seg)).catch(() => resolve(seg));
                    } else {
                        resolve(seg);
                    }
                } catch (e) {
                    reject(e);
                }
            };
            if (typeof window.SelfieSegmentation === 'function') {
                init();
                return;
            }
            const s = document.createElement('script');
            s.src = 'https://cdn.jsdelivr.net/npm/@mediapipe/selfie_segmentation/selfie_segmentation.js';
            s.crossOrigin = 'anonymous';
            s.onload = init;
            s.onerror = () => reject(new Error('Falha ao carregar segmentador'));
            document.head.appendChild(s);
        });
        return _segPromise;
    }

    function prewarm() {
        try {
            if (typeof requestIdleCallback === 'function') {
                requestIdleCallback(() => { loadSegmenter().catch(() => {}); }, { timeout: 2500 });
            } else {
                setTimeout(() => { loadSegmenter().catch(() => {}); }, 600);
            }
        } catch (e) {}
    }
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', prewarm);
    } else {
        prewarm();
    }

    function removeUniformEdgeBg(ctx, w, h) {
        try {
            const imgData = ctx.getImageData(0, 0, w, h);
            const d = imgData.data;
            const corners = [
                0,
                (w - 1) * 4,
                ((h - 1) * w) * 4,
                ((h - 1) * w + (w - 1)) * 4
            ];
            let br = 0, bg = 0, bb = 0;
            corners.forEach(idx => { br += d[idx]; bg += d[idx + 1]; bb += d[idx + 2]; });
            br /= 4; bg /= 4; bb /= 4;

            const maxDiff = corners.reduce((mx, idx) => Math.max(mx, Math.hypot(d[idx] - br, d[idx + 1] - bg, d[idx + 2] - bb)), 0);
            if (maxDiff > 55) return false;

            const visited = new Uint8Array(w * h);
            const queue = new Int32Array(w * h);
            let head = 0, tail = 0;
            const push = (p) => { if (!visited[p]) { visited[p] = 1; queue[tail++] = p; } };
            for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
            for (let y = 0; y < h; y++) { push(y * w); push(y * w + (w - 1)); }

            const tol = 48;
            while (head < tail) {
                const p = queue[head++];
                const idx = p * 4;
                const dist = Math.hypot(d[idx] - br, d[idx + 1] - bg, d[idx + 2] - bb);
                if (dist <= tol) {
                    const alpha = dist < 24 ? 0 : Math.round(((dist - 24) / (tol - 24)) * 180);
                    d[idx + 3] = alpha;
                    const x = p % w, y = (p - x) / w;
                    if (x > 0) push(p - 1);
                    if (x < w - 1) push(p + 1);
                    if (y > 0) push(p - w);
                    if (y < h - 1) push(p + w);
                }
            }
            ctx.putImageData(imgData, 0, 0);
            return true;
        } catch (e) {
            return false;
        }
    }

    // Analisa o alpha da silhueta para localizar topo da cabeça, largura da cabeça e centro do rosto
    function detectPortraitCropRect(alphaCanvas) {
        const w = alphaCanvas.width;
        const h = alphaCanvas.height;
        try {
            const ctx = alphaCanvas.getContext('2d', { willReadFrequently: true });
            const d = ctx.getImageData(0, 0, w, h).data;

            let topY = -1;
            let botY = -1;
            const rowSpan = new Array(h);

            for (let y = 0; y < h; y++) {
                let rMinX = w;
                let rMaxX = -1;
                const rowOff = y * w * 4;
                for (let x = 0; x < w; x++) {
                    if (d[rowOff + x * 4 + 3] > 110) {
                        if (x < rMinX) rMinX = x;
                        if (x > rMaxX) rMaxX = x;
                    }
                }
                if (rMaxX >= rMinX) {
                    if (topY === -1) topY = y;
                    botY = y;
                    rowSpan[y] = { minX: rMinX, maxX: rMaxX, width: rMaxX - rMinX + 1, midX: (rMinX + rMaxX) / 2 };
                }
            }

            if (topY === -1 || botY <= topY) return null;

            const personH = botY - topY + 1;
            // Amostra a faixa superior (entre 6% e 22% da altura da pessoa, limitada a 28% da imagem) para medir a cabeça
            const sampleStart = Math.min(botY, topY + Math.max(4, Math.round(personH * 0.05)));
            const sampleEnd = Math.min(botY, topY + Math.max(18, Math.round(Math.min(personH * 0.24, h * 0.28))));

            const widths = [];
            let midSum = 0;
            let midCnt = 0;
            for (let y = sampleStart; y <= sampleEnd; y++) {
                const sp = rowSpan[y];
                if (sp && sp.width > 8) {
                    widths.push(sp.width);
                    midSum += sp.midX;
                    midCnt++;
                }
            }
            if (!widths.length) return null;

            widths.sort((a, b) => a - b);
            const headW = widths[Math.floor(widths.length * 0.6)];
            const headCenterX = midSum / midCnt;

            // Padrão 3x4: altura do quadro ~ 3.0x a largura da cabeça (cabeça + pescoço + ombros/peito)
            let cropH = Math.round(headW * 3.05);
            cropH = Math.max(cropH, Math.round(h * 0.26));
            cropH = Math.min(cropH, h);

            let cropW = Math.round(cropH * 0.75);
            if (cropW > w) {
                cropW = w;
                cropH = Math.min(h, Math.round(cropW / 0.75));
            }

            // Centraliza o rosto horizontalmente e deixa ~8% de margem branca acima da cabeça
            let cropX = Math.round(headCenterX - cropW / 2);
            cropX = Math.max(0, Math.min(w - cropW, cropX));

            let cropY = Math.round(topY - cropH * 0.085);
            cropY = Math.max(0, Math.min(h - cropH, cropY));

            return { x: cropX, y: cropY, w: cropW, h: cropH };
        } catch (e) {
            return null;
        }
    }

    function composeOnWhite3x4(fgCanvas, cropRect) {
        const outW = 480;
        const outH = 640;
        const out = document.createElement('canvas');
        out.width = outW;
        out.height = outH;
        const oCtx = out.getContext('2d');
        oCtx.fillStyle = '#ffffff';
        oCtx.fillRect(0, 0, outW, outH);
        oCtx.imageSmoothingEnabled = true;
        oCtx.imageSmoothingQuality = 'high';

        if (cropRect && cropRect.w > 0 && cropRect.h > 0) {
            oCtx.drawImage(fgCanvas, cropRect.x, cropRect.y, cropRect.w, cropRect.h, 0, 0, outW, outH);
        } else {
            const scale = Math.max(outW / fgCanvas.width, outH / fgCanvas.height);
            const dw = Math.round(fgCanvas.width * scale);
            const dh = Math.round(fgCanvas.height * scale);
            const dx = Math.round((outW - dw) / 2);
            const dy = Math.round((outH - dh) * 0.08);
            oCtx.drawImage(fgCanvas, dx, dy, dw, dh);
        }
        return out.toDataURL('image/jpeg', 0.90);
    }

    function processPhoto(dataUrl, callback) {
        if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image')) {
            if (typeof callback === 'function') callback(dataUrl);
            return;
        }
        const img = new Image();
        img.onload = function () {
            _segQueue = _segQueue.then(async () => {
                try {
                    const maxDim = 960;
                    let w = img.width, h = img.height;
                    if (w > maxDim || h > maxDim) {
                        const ratio = Math.min(maxDim / w, maxDim / h);
                        w = Math.max(1, Math.round(w * ratio));
                        h = Math.max(1, Math.round(h * ratio));
                    }
                    const srcCanvas = document.createElement('canvas');
                    srcCanvas.width = w;
                    srcCanvas.height = h;
                    const sCtx = srcCanvas.getContext('2d', { willReadFrequently: true });
                    sCtx.imageSmoothingEnabled = true;
                    sCtx.imageSmoothingQuality = 'high';
                    sCtx.drawImage(img, 0, 0, w, h);

                    if (imageHasTransparency(sCtx, w, h)) {
                        const rect = detectPortraitCropRect(srcCanvas);
                        callback(composeOnWhite3x4(srcCanvas, rect));
                        return;
                    }

                    try {
                        const seg = _segInstance || await Promise.race([
                            loadSegmenter(),
                            new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 6500))
                        ]);
                        const results = await new Promise((res, rej) => {
                            const timer = setTimeout(() => rej(new Error('seg timeout')), 6500);
                            seg.onResults((r) => { clearTimeout(timer); res(r); });
                            seg.send({ image: srcCanvas }).catch((err) => { clearTimeout(timer); rej(err); });
                        });
                        if (results && results.segmentationMask) {
                            const maskCanvas = document.createElement('canvas');
                            maskCanvas.width = w;
                            maskCanvas.height = h;
                            const mCtx = maskCanvas.getContext('2d');
                            mCtx.filter = 'blur(1.1px)';
                            mCtx.drawImage(results.segmentationMask, 0, 0, w, h);

                            const fgCanvas = document.createElement('canvas');
                            fgCanvas.width = w;
                            fgCanvas.height = h;
                            const fgCtx = fgCanvas.getContext('2d');
                            fgCtx.drawImage(srcCanvas, 0, 0);
                            fgCtx.globalCompositeOperation = 'destination-in';
                            fgCtx.drawImage(maskCanvas, 0, 0);

                            const rect = detectPortraitCropRect(fgCanvas);
                            callback(composeOnWhite3x4(fgCanvas, rect));
                            return;
                        }
                    } catch (aiErr) {
                        console.warn('[MGFoto3x4 fallback]', aiErr);
                    }

                    const removed = removeUniformEdgeBg(sCtx, w, h);
                    const rect = removed ? detectPortraitCropRect(srcCanvas) : null;
                    callback(composeOnWhite3x4(srcCanvas, rect));
                } catch (e) {
                    callback(dataUrl);
                }
            });
        };
        img.onerror = function () { if (typeof callback === 'function') callback(dataUrl); };
        img.src = dataUrl;
    }

    function trimSignatureCanvas(srcCanvas) {
        try {
            const w = srcCanvas.width, h = srcCanvas.height;
            const ctx = srcCanvas.getContext('2d', { willReadFrequently: true });
            const d = ctx.getImageData(0, 0, w, h).data;
            let minX = w, minY = h, maxX = -1, maxY = -1;
            for (let y = 0; y < h; y++) {
                const row = y * w * 4;
                for (let x = 0; x < w; x++) {
                    if (d[row + x * 4 + 3] > 20) {
                        if (x < minX) minX = x;
                        if (x > maxX) maxX = x;
                        if (y < minY) minY = y;
                        if (y > maxY) maxY = y;
                    }
                }
            }
            if (maxX < minX || maxY < minY) return srcCanvas;
            const pad = 4;
            const sx = Math.max(0, minX - pad);
            const sy = Math.max(0, minY - pad);
            const sw = Math.min(w - sx, (maxX - minX + 1) + pad * 2);
            const sh = Math.min(h - sy, (maxY - minY + 1) + pad * 2);
            const out = document.createElement('canvas');
            out.width = Math.max(1, sw);
            out.height = Math.max(1, sh);
            out.getContext('2d').drawImage(srcCanvas, sx, sy, sw, sh, 0, 0, sw, sh);
            return out;
        } catch (e) {
            return srcCanvas;
        }
    }

    function processSignature(dataUrl, callback) {
        if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image')) {
            if (typeof callback === 'function') callback(dataUrl);
            return;
        }
        const img = new Image();
        img.onload = function () {
            try {
                const maxW = 600, maxH = 260;
                let w = img.width, h = img.height;
                if (w > maxW || h > maxH) {
                    const ratio = Math.min(maxW / w, maxH / h);
                    w = Math.max(1, Math.round(w * ratio));
                    h = Math.max(1, Math.round(h * ratio));
                }
                const canvas = document.createElement('canvas');
                canvas.width = w;
                canvas.height = h;
                const ctx = canvas.getContext('2d', { willReadFrequently: true });
                ctx.imageSmoothingEnabled = true;
                ctx.imageSmoothingQuality = 'high';
                ctx.drawImage(img, 0, 0, w, h);

                const imgData = ctx.getImageData(0, 0, w, h);
                const d = imgData.data;

                // Só pula remoção se a imagem já for majoritariamente transparente (> 25%)
                let transCount = 0;
                const totalPx = w * h;
                for (let i = 3; i < d.length; i += 4) {
                    if (d[i] < 15) transCount++;
                }
                if (totalPx > 0 && (transCount / totalPx) > 0.25) {
                    const trimmed = trimSignatureCanvas(canvas);
                    callback(trimmed.toDataURL('image/png'));
                    return;
                }

                // Estima iluminação local do papel em grade (elimina sombras e fundo irregular 100%)
                const cell = 24;
                const gw = Math.max(1, Math.ceil(w / cell));
                const gh = Math.max(1, Math.ceil(h / cell));
                const grid = new Float32Array(gw * gh);
                for (let gy = 0; gy < gh; gy++) {
                    const y0 = gy * cell;
                    const y1 = Math.min(h, y0 + cell);
                    for (let gx = 0; gx < gw; gx++) {
                        const x0 = gx * cell;
                        const x1 = Math.min(w, x0 + cell);
                        const lums = [];
                        for (let y = y0; y < y1; y += 2) {
                            for (let x = x0; x < x1; x += 2) {
                                const idx = (y * w + x) * 4;
                                if (d[idx + 3] < 20) continue;
                                lums.push(0.299 * d[idx] + 0.587 * d[idx + 1] + 0.114 * d[idx + 2]);
                            }
                        }
                        if (lums.length > 0) {
                            lums.sort((a, b) => a - b);
                            grid[gy * gw + gx] = lums[Math.floor(lums.length * 0.85)];
                        } else {
                            grid[gy * gw + gx] = 245;
                        }
                    }
                }

                const sampleLocalBg = (x, y) => {
                    const fx = Math.max(0, Math.min(gw - 1, (x + 0.5) / cell - 0.5));
                    const fy = Math.max(0, Math.min(gh - 1, (y + 0.5) / cell - 0.5));
                    const x0 = Math.floor(fx), y0 = Math.floor(fy);
                    const x1 = Math.min(gw - 1, x0 + 1), y1 = Math.min(gh - 1, y0 + 1);
                    const tx = fx - x0, ty = fy - y0;
                    const v00 = grid[y0 * gw + x0], v10 = grid[y0 * gw + x1];
                    const v01 = grid[y1 * gw + x0], v11 = grid[y1 * gw + x1];
                    return (v00 * (1 - tx) + v10 * tx) * (1 - ty) + (v01 * (1 - tx) + v11 * tx) * ty;
                };

                for (let y = 0; y < h; y++) {
                    for (let x = 0; x < w; x++) {
                        const i = (y * w + x) * 4;
                        if (d[i + 3] < 20) { d[i + 3] = 0; continue; }
                        const r = d[i], g = d[i + 1], b = d[i + 2];
                        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
                        const sat = Math.max(r, g, b) - Math.min(r, g, b);
                        const localBg = sampleLocalBg(x, y);
                        const diff = (localBg - lum) + (sat > 38 ? 16 : 0);

                        if ((sat < 26 && lum > 115 && diff < 34) || diff <= 24) {
                            d[i + 3] = 0;
                        } else if (diff < 60) {
                            const t = (diff - 24) / (60 - 24);
                            d[i + 3] = Math.round(Math.pow(t, 1.45) * 255);
                            d[i] = Math.max(0, Math.round(r * 0.78));
                            d[i + 1] = Math.max(0, Math.round(g * 0.78));
                            d[i + 2] = Math.max(0, Math.round(b * 0.78));
                        } else {
                            d[i + 3] = 255;
                            d[i] = Math.max(0, Math.round(r * 0.8));
                            d[i + 1] = Math.max(0, Math.round(g * 0.8));
                            d[i + 2] = Math.max(0, Math.round(b * 0.8));
                        }
                    }
                }

                ctx.putImageData(imgData, 0, 0);
                const trimmed = trimSignatureCanvas(canvas);
                callback(trimmed.toDataURL('image/png'));
            } catch (e) {
                callback(dataUrl);
            }
        };
        img.onerror = function () { if (typeof callback === 'function') callback(dataUrl); };
        img.src = dataUrl;
    }

    window.MGFoto3x4 = {
        processPhoto: processPhoto,
        processSignature: processSignature,
        prewarm: loadSegmenter
    };
})();

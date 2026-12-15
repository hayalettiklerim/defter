/* Yaprak — Belge tarayıcı: fotoğrafı kırp (4 köşe, eğik çekimi düzeltir), filtre (renkli / gri / belge / siyah-beyaz),
   birkaç fotoğraftan tek PDF, indir / paylaş (WhatsApp, e-posta…) / kitaplığa ekle. Tamamen cihazda çalışır. */
'use strict';
const Tarayici = (() => {
  const $t = (q, r = document) => r.querySelector(q);

  /* ---------- görüntü işleme ---------- */
  async function bitmap(it) {
    try { return await createImageBitmap(it.file, { imageOrientation: 'from-image' }); }
    catch { return await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = it.url; }); }
  }
  // yönü düzeltilmiş (EXIF + kullanıcının döndürmesi) tam boy tuval, uzun kenar ≤ cap
  async function oriented(it, cap = 4000) {
    const b = await bitmap(it);
    const k = Math.min(1, cap / Math.max(b.width, b.height));
    const w = Math.round(b.width * k), h = Math.round(b.height * k);
    const r = (((it.rot || 0) % 360) + 360) % 360, side = r === 90 || r === 270;
    const c = document.createElement('canvas'); c.width = side ? h : w; c.height = side ? w : h;
    const g = c.getContext('2d');
    g.translate(c.width / 2, c.height / 2); g.rotate(r * Math.PI / 180);
    g.imageSmoothingQuality = 'high'; g.drawImage(b, -w / 2, -h / 2, w, h);
    if (b.close) b.close();
    return c;
  }
  // 4 noktalı perspektif dönüşümü (hedef dikdörtgen → kaynak dörtgen)
  function homography(src, dst) {
    // dst[i] -> src[i]; 8 bilinmeyen
    const A = [], B = [];
    for (let i = 0; i < 4; i++) {
      const [x, y] = dst[i], [u, v] = src[i];
      A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); B.push(u);
      A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); B.push(v);
    }
    // Gauss eliminasyonu
    const n = 8;
    for (let c = 0; c < n; c++) {
      let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
      [A[c], A[p]] = [A[p], A[c]]; [B[c], B[p]] = [B[p], B[c]];
      for (let r = 0; r < n; r++) if (r !== c) { const f = A[r][c] / A[c][c]; for (let k = c; k < n; k++) A[r][k] -= f * A[c][k]; B[r] -= f * B[c]; }
    }
    const h = B.map((b, i) => b / A[i][i]); h.push(1);
    return h;
  }
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  function warp(src, quadN, maxSide) {
    const W0 = src.width, H0 = src.height;
    const q = quadN.map(([x, y]) => [x * W0, y * H0]);   // sol-üst, sağ-üst, sağ-alt, sol-alt
    let w = Math.max(dist(q[0], q[1]), dist(q[3], q[2])), h = Math.max(dist(q[0], q[3]), dist(q[1], q[2]));
    const k = Math.min(1, maxSide / Math.max(w, h)); w = Math.max(8, Math.round(w * k)); h = Math.max(8, Math.round(h * k));
    const H = homography(q, [[0, 0], [w, 0], [w, h], [0, h]]);
    const sd = src.getContext('2d').getImageData(0, 0, W0, H0).data;
    const out = document.createElement('canvas'); out.width = w; out.height = h;
    const og = out.getContext('2d'), im = og.createImageData(w, h), d = im.data;
    for (let y = 0; y < h; y++) {
      const yy = y + 0.5;
      for (let x = 0; x < w; x++) {
        const xx = x + 0.5, Z = H[6] * xx + H[7] * yy + 1;
        let u = (H[0] * xx + H[1] * yy + H[2]) / Z - 0.5, v = (H[3] * xx + H[4] * yy + H[5]) / Z - 0.5;
        if (u < 0) u = 0; if (v < 0) v = 0; if (u > W0 - 1.001) u = W0 - 1.001; if (v > H0 - 1.001) v = H0 - 1.001;
        const x0 = u | 0, y0 = v | 0, fx = u - x0, fy = v - y0;
        const i00 = (y0 * W0 + x0) * 4, i10 = i00 + 4, i01 = i00 + W0 * 4, i11 = i01 + 4, o = (y * w + x) * 4;
        for (let c = 0; c < 3; c++) {
          const a = sd[i00 + c] + (sd[i10 + c] - sd[i00 + c]) * fx, b = sd[i01 + c] + (sd[i11 + c] - sd[i01 + c]) * fx;
          d[o + c] = a + (b - a) * fy;
        }
        d[o + 3] = 255;
      }
    }
    og.putImageData(im, 0, 0);
    return out;
  }
  function scaled(src, maxSide) {
    const k = Math.min(1, maxSide / Math.max(src.width, src.height));
    if (k >= 1) return src;
    const c = document.createElement('canvas'); c.width = Math.round(src.width * k); c.height = Math.round(src.height * k);
    const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(src, 0, 0, c.width, c.height);
    return c;
  }
  // gölge düzeltme: arka plan parlaklığını tahmin edip böl (kâğıt beyaz, yazı net olur)
  function background(c) {
    const s = document.createElement('canvas'), k = 96 / Math.max(c.width, c.height);
    s.width = Math.max(4, Math.round(c.width * k)); s.height = Math.max(4, Math.round(c.height * k));
    const g = s.getContext('2d', { willReadFrequently: true });
    g.drawImage(c, 0, 0, s.width, s.height);
    // en parlak değerler (yazıyı silmek için) — 3x3 maksimum, iki kez
    let d = g.getImageData(0, 0, s.width, s.height);
    for (let pass = 0; pass < 2; pass++) {
      const src = new Uint8ClampedArray(d.data), W = s.width, Hh = s.height;
      for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) {
        for (let ch = 0; ch < 3; ch++) {
          let m = 0;
          for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = Math.min(W - 1, Math.max(0, x + dx)), Y = Math.min(Hh - 1, Math.max(0, y + dy)); const v = src[(Y * W + X) * 4 + ch]; if (v > m) m = v; }
          d.data[(y * W + x) * 4 + ch] = m;
        }
      }
    }
    g.putImageData(d, 0, 0);
    const big = document.createElement('canvas'); big.width = c.width; big.height = c.height;
    const bg = big.getContext('2d', { willReadFrequently: true }); bg.imageSmoothingQuality = 'high';
    try { bg.filter = 'blur(' + Math.round(Math.max(c.width, c.height) / 110) + 'px)'; } catch {}
    bg.drawImage(s, 0, 0, c.width, c.height);
    return bg.getImageData(0, 0, c.width, c.height).data;
  }
  function filter(c, mode) {
    if (!mode || mode === 'renk0') return c;
    const g = c.getContext('2d', { willReadFrequently: true });
    const im = g.getImageData(0, 0, c.width, c.height), d = im.data, n = d.length;
    if (mode === 'gri') {
      for (let i = 0; i < n; i += 4) { const y = d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114; d[i] = d[i + 1] = d[i + 2] = y; }
    } else if (mode === 'renk') {   // renkli + gölge giderme (taranmış gibi)
      const bg = background(c);
      for (let i = 0; i < n; i += 4) for (let ch = 0; ch < 3; ch++) { const b = Math.max(40, bg[i + ch]); d[i + ch] = Math.min(255, d[i + ch] * 255 / b * 1.02); }
    } else {   // 'belge' gri + gölge giderme + kontrast, 'sb' siyah-beyaz
      const bg = background(c);
      for (let i = 0; i < n; i += 4) {
        const y = d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114, b = Math.max(40, bg[i] * 0.299 + bg[i + 1] * 0.587 + bg[i + 2] * 0.114);
        let v = Math.min(1, y / b);
        if (mode === 'sb') v = v > 0.78 ? 1 : v < 0.62 ? 0 : (v - 0.62) / 0.16;
        else v = Math.pow(Math.min(1, Math.max(0, (v - 0.35) / 0.6)), 1.6);
        d[i] = d[i + 1] = d[i + 2] = v * 255;
      }
    }
    g.putImageData(im, 0, 0);
    return c;
  }
  // kırpılmış + düzeltilmiş + filtreli sayfa
  async function process(it, { maxSide = 2400, filter: f = '' } = {}) {
    const base = await oriented(it, Math.max(maxSide * 1.3, 1600));
    let c = it.crop ? warp(base, it.crop, maxSide) : scaled(base, maxSide);
    if (c === base) { const t = document.createElement('canvas'); t.width = c.width; t.height = c.height; t.getContext('2d').drawImage(c, 0, 0); c = t; }
    return filter(c, f);
  }
  async function thumb(it, f) {
    const c = await process(it, { maxSide: 360, filter: f });
    return c.toDataURL('image/jpeg', 0.8);
  }

  /* ---------- kenarları otomatik bul (açık renkli kâğıt, koyu zemin) ---------- */
  function autoQuad(src) {
    const s = document.createElement('canvas'), k = 260 / Math.max(src.width, src.height);
    s.width = Math.round(src.width * k); s.height = Math.round(src.height * k);
    const g = s.getContext('2d', { willReadFrequently: true }); g.drawImage(src, 0, 0, s.width, s.height);
    const d = g.getImageData(0, 0, s.width, s.height).data, W = s.width, H = s.height, N = W * H;
    const Y = new Uint8Array(N), hist = new Uint32Array(256);
    for (let i = 0; i < N; i++) { const v = (d[i * 4] * 0.299 + d[i * 4 + 1] * 0.587 + d[i * 4 + 2] * 0.114) | 0; Y[i] = v; hist[v]++; }
    // Otsu
    let sum = 0; for (let i = 0; i < 256; i++) sum += i * hist[i];
    let sB = 0, wB = 0, best = 0, th = 128;
    for (let t = 0; t < 256; t++) { wB += hist[t]; if (!wB) continue; const wF = N - wB; if (!wF) break; sB += t * hist[t]; const mB = sB / wB, mF = (sum - sB) / wF, v = wB * wF * (mB - mF) ** 2; if (v > best) { best = v; th = t; } }
    // en büyük parlak bölge (merkeze yakın başlat)
    const lab = new Int32Array(N).fill(-1); let bestId = -1, bestSz = 0; const sizes = [];
    for (let i = 0; i < N; i++) {
      if (Y[i] <= th || lab[i] !== -1) continue;
      const id = sizes.length; let sz = 0; const st = [i]; lab[i] = id;
      while (st.length) { const p = st.pop(); sz++; const x = p % W, y = (p / W) | 0; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + dx, Yy = y + dy; if (X < 0 || Yy < 0 || X >= W || Yy >= H) continue; const q = Yy * W + X; if (lab[q] === -1 && Y[q] > th) { lab[q] = id; st.push(q); } } }
      sizes.push(sz); if (sz > bestSz) { bestSz = sz; bestId = id; }
    }
    if (bestId < 0 || bestSz < N * 0.12 || bestSz > N * 0.97) return null;
    let tl = [0, 0, 1e9], tr = [0, 0, -1e9], br = [0, 0, -1e9], bl = [0, 0, 1e9];
    for (let i = 0; i < N; i++) {
      if (lab[i] !== bestId) continue;
      const x = i % W, y = (i / W) | 0;
      if (x + y < tl[2]) tl = [x, y, x + y];
      if (x - y > tr[2]) tr = [x, y, x - y];
      if (x + y > br[2]) br = [x, y, x + y];
      if (x - y < bl[2]) bl = [x, y, x - y];
    }
    const nq = [tl, tr, br, bl].map(([x, y]) => [Math.min(1, Math.max(0, (x + 0.5) / W)), Math.min(1, Math.max(0, (y + 0.5) / H))]);
    // çok küçük/bozuk dörtgeni reddet
    const area = Math.abs((nq[0][0] * nq[1][1] - nq[1][0] * nq[0][1]) + (nq[1][0] * nq[2][1] - nq[2][0] * nq[1][1]) + (nq[2][0] * nq[3][1] - nq[3][0] * nq[2][1]) + (nq[3][0] * nq[0][1] - nq[0][0] * nq[3][1])) / 2;
    return area > 0.15 ? nq : null;
  }

  /* ---------- kırpma ekranı ---------- */
  let ce = null;
  async function openCrop(it, onDone) {
    const m = $t('#cropModal');
    m.classList.add('open');
    $t('#cropTitle').textContent = 'Fotoğrafı kırp';
    ce = { it, onDone, rot: it.rot || 0, quad: it.crop ? it.crop.map((p) => p.slice()) : null, img: null };
    await loadCropImg();
    if (!ce.quad) ce.quad = autoQuad(ce.img) || [[0.03, 0.03], [0.97, 0.03], [0.97, 0.97], [0.03, 0.97]];
    draw();
  }
  async function loadCropImg() {
    $t('#cropBusy').classList.remove('hidden');
    ce.img = await oriented({ ...ce.it, rot: ce.rot }, 1600);
    $t('#cropBusy').classList.add('hidden');
  }
  function layout() {
    const cv = $t('#cropCanvas'), wrap = $t('#cropStage');
    const W = wrap.clientWidth, H = wrap.clientHeight, img = ce.img;
    const k = Math.min((W - 40) / img.width, (H - 40) / img.height);
    const dw = img.width * k, dh = img.height * k, dpr = Math.min(2, devicePixelRatio || 1);
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cv.style.width = W + 'px'; cv.style.height = H + 'px';
    return { k, ox: (W - dw) / 2, oy: (H - dh) / 2, dw, dh, dpr };
  }
  function draw() {
    if (!ce || !ce.img) return;
    const cv = $t('#cropCanvas'), L = layout(), g = cv.getContext('2d');
    ce.L = L;
    g.setTransform(L.dpr, 0, 0, L.dpr, 0, 0);
    g.clearRect(0, 0, cv.width, cv.height);
    g.drawImage(ce.img, L.ox, L.oy, L.dw, L.dh);
    const P = ce.quad.map(([x, y]) => [L.ox + x * L.dw, L.oy + y * L.dh]);
    // dışını karart
    g.save(); g.fillStyle = 'rgba(0,0,0,.5)'; g.beginPath(); g.rect(L.ox, L.oy, L.dw, L.dh);
    g.moveTo(P[0][0], P[0][1]); for (let i = 3; i >= 0; i--) g.lineTo(P[i][0], P[i][1]); g.closePath(); g.fill('evenodd'); g.restore();
    g.strokeStyle = '#3bd17a'; g.lineWidth = 2.5; g.beginPath(); P.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.closePath(); g.stroke();
    // kılavuz çizgiler
    g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 1;
    for (const t of [1 / 3, 2 / 3]) {
      const a = [P[0][0] + (P[1][0] - P[0][0]) * t, P[0][1] + (P[1][1] - P[0][1]) * t], b = [P[3][0] + (P[2][0] - P[3][0]) * t, P[3][1] + (P[2][1] - P[3][1]) * t];
      const c2 = [P[0][0] + (P[3][0] - P[0][0]) * t, P[0][1] + (P[3][1] - P[0][1]) * t], e = [P[1][0] + (P[2][0] - P[1][0]) * t, P[1][1] + (P[2][1] - P[1][1]) * t];
      g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.moveTo(c2[0], c2[1]); g.lineTo(e[0], e[1]); g.stroke();
    }
    // köşe ve kenar tutamakları
    const mids = [0, 1, 2, 3].map((i) => { const a = P[i], b = P[(i + 1) % 4]; return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; });
    mids.forEach(([x, y]) => { g.fillStyle = '#fff'; g.strokeStyle = '#3bd17a'; g.lineWidth = 2.5; g.beginPath(); g.arc(x, y, 7, 0, 7); g.fill(); g.stroke(); });
    P.forEach(([x, y], i) => { g.fillStyle = ce.drag === i ? '#3bd17a' : 'rgba(255,255,255,.95)'; g.strokeStyle = '#3bd17a'; g.lineWidth = 3; g.beginPath(); g.arc(x, y, 12, 0, 7); g.fill(); g.stroke(); });
    // büyüteç (sürüklerken)
    if (ce.drag != null && ce.drag < 4) {
      const [x, y] = P[ce.drag], R = 52, zx = x < L.ox + L.dw / 2 ? L.ox + L.dw - R - 10 : L.ox + R + 10, zy = L.oy + R + 10;
      g.save(); g.beginPath(); g.arc(zx, zy, R, 0, 7); g.clip();
      const sx = (x - L.ox) / L.k, sy = (y - L.oy) / L.k, zs = 2.6;
      g.drawImage(ce.img, sx - R / L.k / zs, sy - R / L.k / zs, 2 * R / L.k / zs, 2 * R / L.k / zs, zx - R, zy - R, 2 * R, 2 * R);
      g.restore(); g.strokeStyle = '#fff'; g.lineWidth = 3; g.beginPath(); g.arc(zx, zy, R, 0, 7); g.stroke();
      g.strokeStyle = '#3bd17a'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(zx - 10, zy); g.lineTo(zx + 10, zy); g.moveTo(zx, zy - 10); g.lineTo(zx, zy + 10); g.stroke();
    }
  }
  function bindCrop() {
    const cv = $t('#cropCanvas');
    const pt = (e) => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    cv.addEventListener('pointerdown', (e) => {
      if (!ce || !ce.L) return;
      const [x, y] = pt(e), L = ce.L;
      const P = ce.quad.map(([qx, qy]) => [L.ox + qx * L.dw, L.oy + qy * L.dh]);
      let best = -1, bd = 34;
      P.forEach(([px, py], i) => { const d = Math.hypot(px - x, py - y); if (d < bd) { bd = d; best = i; } });
      if (best < 0) {   // kenar ortası: iki köşeyi birlikte taşı
        [0, 1, 2, 3].forEach((i) => { const a = P[i], b = P[(i + 1) % 4]; const d = Math.hypot((a[0] + b[0]) / 2 - x, (a[1] + b[1]) / 2 - y); if (d < bd) { bd = d; best = 4 + i; } });
      }
      if (best < 0) return;
      ce.drag = best; ce.last = [x, y]; cv.setPointerCapture(e.pointerId); e.preventDefault(); draw();
    });
    cv.addEventListener('pointermove', (e) => {
      if (!ce || ce.drag == null) return;
      const [x, y] = pt(e), L = ce.L, dx = (x - ce.last[0]) / L.dw, dy = (y - ce.last[1]) / L.dh; ce.last = [x, y];
      const mv = (i) => { ce.quad[i][0] = Math.min(1, Math.max(0, ce.quad[i][0] + dx)); ce.quad[i][1] = Math.min(1, Math.max(0, ce.quad[i][1] + dy)); };
      if (ce.drag < 4) mv(ce.drag); else { mv(ce.drag - 4); mv((ce.drag - 3) % 4); }
      draw();
    });
    const up = () => { if (ce && ce.drag != null) { ce.drag = null; draw(); } };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    addEventListener('resize', () => { if ($t('#cropModal').classList.contains('open')) draw(); });
    $t('#cropAll').onclick = () => { ce.quad = [[0, 0], [1, 0], [1, 1], [0, 1]]; draw(); };
    $t('#cropAuto').onclick = () => { const q = autoQuad(ce.img); if (q) { ce.quad = q; draw(); } else App.toast('Sayfanın kenarları bulunamadı; köşeleri elle sürükle.'); };
    const rot = async (d) => { ce.rot = ((ce.rot + d) % 360 + 360) % 360; await loadCropImg(); ce.quad = autoQuad(ce.img) || [[0.03, 0.03], [0.97, 0.03], [0.97, 0.97], [0.03, 0.97]]; draw(); };
    $t('#cropRotL').onclick = () => rot(-90); $t('#cropRotR').onclick = () => rot(90);
    $t('#cropCancel').onclick = () => { $t('#cropModal').classList.remove('open'); ce = null; };
    $t('#cropOk').onclick = () => {
      const full = ce.quad.every(([x, y], i) => Math.abs(x - [0, 1, 1, 0][i]) < 0.005 && Math.abs(y - [0, 0, 1, 1][i]) < 0.005);
      ce.it.rot = ce.rot; ce.it.crop = full ? null : ce.quad.map((p) => p.slice());
      const cb = ce.onDone; $t('#cropModal').classList.remove('open'); ce = null; cb && cb();
    };
  }

  /* ---------- PDF ---------- */
  const enc = new TextEncoder();
  async function jpegOf(c, q) {
    const blob = await new Promise((res) => c.toBlob(res, 'image/jpeg', q));
    return new Uint8Array(await blob.arrayBuffer());
  }
  // sayfalar: [{jpeg, w, h, gray}] → PDF Blob (A4 ya da fotoğraf boyutu)
  function buildPdf(pages, { size = 'a4', margin = true, title = 'Yaprak' } = {}) {
    const parts = [], offs = []; let pos = 0;
    const push = (x) => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); pos += b.length; };
    const obj = (n, body) => { offs[n] = pos; push(`${n} 0 obj\n`); body(); push('\nendobj\n'); };
    push('%PDF-1.4\n'); push(new Uint8Array([0x25, 0xE2, 0xE3, 0xCF, 0xD3, 0x0A]));
    const n = pages.length, kids = [];
    // 1: katalog, 2: sayfalar, 3: bilgi; her sayfa için 3 nesne (sayfa, içerik, resim)
    for (let i = 0; i < n; i++) kids.push(`${4 + i * 3} 0 R`);
    obj(1, () => push('<< /Type /Catalog /Pages 2 0 R >>'));
    obj(2, () => push(`<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${n} >>`));
    const esc = (s) => '(' + String(s).replace(/[^\x20-\x7e]/g, (ch) => ({ 'ç': 'c', 'Ç': 'C', 'ğ': 'g', 'Ğ': 'G', 'ı': 'i', 'İ': 'I', 'ö': 'o', 'Ö': 'O', 'ş': 's', 'Ş': 'S', 'ü': 'u', 'Ü': 'U' }[ch] || '')).replace(/[()\\]/g, '\\$&') + ')';
    obj(3, () => push(`<< /Title ${esc(title)} /Producer (Yaprak - Sesli Defter) /CreationDate (D:${new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)}) >>`));
    pages.forEach((p, i) => {
      const po = 4 + i * 3, co = po + 1, io = po + 2;
      let PW, PH;
      if (size === 'a4') { const land = p.w > p.h * 1.15; PW = land ? 841.89 : 595.28; PH = land ? 595.28 : 841.89; }
      else { const k = Math.min(72 / 150, 1190 / Math.max(p.w, p.h)); PW = +(p.w * k).toFixed(2); PH = +(p.h * k).toFixed(2); }
      const m = size === 'a4' && margin ? 28 : 0;
      const s = Math.min((PW - 2 * m) / p.w, (PH - 2 * m) / p.h), dw = p.w * s, dh = p.h * s, dx = (PW - dw) / 2, dy = (PH - dh) / 2;
      const cs = `q ${dw.toFixed(2)} 0 0 ${dh.toFixed(2)} ${dx.toFixed(2)} ${dy.toFixed(2)} cm /Im0 Do Q`;
      obj(po, () => push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PW} ${PH}] /Resources << /XObject << /Im0 ${io} 0 R >> >> /Contents ${co} 0 R >>`));
      obj(co, () => { push(`<< /Length ${cs.length} >>\nstream\n`); push(cs); push('\nendstream'); });
      obj(io, () => { push(`<< /Type /XObject /Subtype /Image /Width ${p.w} /Height ${p.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>\nstream\n`); push(p.jpeg); push('\nendstream'); });
    });
    const xref = pos, total = 4 + n * 3;
    let x = `xref\n0 ${total}\n0000000000 65535 f \n`;
    for (let i = 1; i < total; i++) x += String(offs[i]).padStart(10, '0') + ' 00000 n \n';
    push(x + `trailer\n<< /Size ${total} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
    return new Blob(parts, { type: 'application/pdf' });
  }
  async function makePdf(items, opt, onProg) {
    const q = opt.quality === 'yuksek' ? { side: 2600, jq: 0.88 } : opt.quality === 'kucuk' ? { side: 1400, jq: 0.7 } : { side: 2000, jq: 0.8 };
    const pages = [];
    for (let i = 0; i < items.length; i++) {
      onProg && onProg(i, items.length);
      const c = await process(items[i], { maxSide: q.side, filter: opt.filter });
      pages.push({ jpeg: await jpegOf(c, q.jq), w: c.width, h: c.height });
      await new Promise((r) => setTimeout(r, 0));
    }
    return buildPdf(pages, { size: opt.size, margin: opt.margin, title: opt.title });
  }
  function download(blob, name) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 20000);
  }
  async function share(blob, name, title) {
    const file = new File([blob], name, { type: 'application/pdf' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: title || name, text: title || '' }); return 'shared'; }
      catch (e) { if (e && e.name === 'AbortError') return 'cancel'; }
    }
    download(blob, name);
    return 'downloaded';
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bindCrop); else bindCrop();
  return { process, thumb, openCrop, makePdf, buildPdf, download, share, autoQuad, oriented };
})();

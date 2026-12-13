/* Yaprak — açık belgenin sayfalarını oluşturan bağdaştırıcılar (akış belgeleri ve PDF). */
'use strict';
const PAGE_W = 600;
const PDF_G = 100000; // PDF kelime kimliği = sayfa * PDF_G + sayfadaki sıra

if (window.pdfjsLib) {
  // file:// üzerinde gerçek worker açılamaz; pdf.js o zaman ana iş parçacığında çalışır
  if (location.protocol === 'file:') pdfjsLib.GlobalWorkerOptions.workerSrc = 'lib/pdf.worker.min.js';
  else pdfjsLib.GlobalWorkerOptions.workerSrc = new URL('lib/pdf.worker.min.js', location.href).href;
}
let _pdfWorkerScript = null;
function ensurePdfWorkerScript() {
  if (location.protocol !== 'file:' || window.pdfjsWorker) return Promise.resolve();
  if (!_pdfWorkerScript) _pdfWorkerScript = new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'lib/pdf.worker.min.js'; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
  return _pdfWorkerScript;
}

function pageShell(i, total) {
  const el = document.createElement('div');
  el.className = 'page';
  el.dataset.index = i;
  const num = document.createElement('div');
  num.className = 'page-num';
  num.textContent = i + 1;
  el.appendChild(num);
  return el;
}

class FlowDoc {
  constructor(meta, layout) {
    this.meta = meta; this.kind = 'flow';
    this.pages = layout.pages; this.starts = layout.starts; this.total = layout.total;
    this.W = PAGE_W; this.H = 848;
    this.vars = layout.vars || {};
    this._words = new Map();
  }
  get pageCount() { return this.pages.length; }
  pageOf(g) {
    let lo = 0, hi = this.starts.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (this.starts[mid] <= g) lo = mid; else hi = mid - 1; }
    return lo;
  }
  firstG(p) { return this.starts[p] ?? 0; }
  createPage(i) {
    const el = pageShell(i, this.pageCount);
    const c = document.createElement('div');
    c.className = 'page-content flow';
    for (const [k, v] of Object.entries(this.vars)) c.style.setProperty(k, v);
    c.innerHTML = this.pages[i];
    el.appendChild(c);
    el._spans = Array.from(c.querySelectorAll('.w'));
    el._ready = Promise.resolve();
    return el;
  }
  async words(p) {
    if (this._words.has(p)) return this._words.get(p);
    const t = document.createElement('template');
    t.innerHTML = this.pages[p] || '';
    const arr = Array.from(t.content.querySelectorAll('.w')).map((s) => ({ g: +s.dataset.g, t: s.textContent, br: !!s.closest('h1,h2,h3,h4,li,td,th,figcaption') }));
    // blok sonlarını işaretle (başlık sonrası duraklama)
    const spans = Array.from(t.content.querySelectorAll('.w'));
    spans.forEach((s, k) => {
      const nx = spans[k + 1];
      const blk = s.closest('p,h1,h2,h3,h4,h5,h6,li,td,th,figcaption,blockquote');
      arr[k].end = !nx || nx.closest('p,h1,h2,h3,h4,h5,h6,li,td,th,figcaption,blockquote') !== blk;
    });
    this._words.set(p, arr);
    if (this._words.size > 60) this._words.delete(this._words.keys().next().value);
    return arr;
  }
  async pageText(p) { return (await this.words(p)).map((w) => w.t).join(' '); }
  destroy() {}
}

class PdfDoc {
  constructor(meta, pdf, firstViewport) {
    this.meta = meta; this.kind = 'pdf'; this.pdf = pdf;
    this.W = PAGE_W;
    this.H = Math.round(PAGE_W * (firstViewport.height / firstViewport.width));
    this.H = Math.max(500, Math.min(1100, this.H));
    this._text = new Map(); this._pages = new Map();
    this.quality = 1.5;
    this._measure = document.createElement('canvas').getContext('2d');
  }
  static async open(meta, data) {
    await ensurePdfWorkerScript();
    const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(data.slice(0)), isEvalSupported: false }).promise;
    const p1 = await pdf.getPage(1);
    return new PdfDoc(meta, pdf, p1.getViewport({ scale: 1 }));
  }
  get pageCount() { return this.pdf.numPages; }
  pageOf(g) { return Math.floor(g / PDF_G); }
  firstG(p) { return p * PDF_G; }
  async page(p) {
    if (!this._pages.has(p)) this._pages.set(p, this.pdf.getPage(p + 1));
    return this._pages.get(p);
  }
  async textContent(p) {
    if (!this._text.has(p)) this._text.set(p, this.page(p).then((pg) => pg.getTextContent()).catch(() => ({ items: [], styles: {} })));
    return this._text.get(p);
  }
  async words(p) {
    const tc = await this.textContent(p);
    const out = []; let k = 0;
    tc.items.forEach((it, ii) => {
      if (!it.str) return;
      const toks = it.str.split(/\s+/).filter(Boolean);
      toks.forEach((t, j) => out.push({ g: p * PDF_G + k++, t, end: !!(it.hasEOL && j === toks.length - 1) && /[.!?:;]$/.test(t) }));
    });
    return out;
  }
  async pageText(p) { return (await this.words(p)).map((w) => w.t).join(' '); }
  fitBox(vp) {
    const s = Math.min(this.W / vp.width, this.H / vp.height);
    const w = vp.width * s, h = vp.height * s;
    return { s, w, h, x: (this.W - w) / 2, y: (this.H - h) / 2 };
  }
  createPage(i) {
    const el = pageShell(i, this.pageCount);
    el.classList.add('pdf');
    el.querySelector('.page-num').style.display = 'none';
    const loading = document.createElement('div'); loading.className = 'page-loading'; loading.textContent = 'Sayfa yükleniyor…';
    el.appendChild(loading);
    el._spans = [];
    el._ready = (async () => {
      const pg = await this.page(i);
      const vp1 = pg.getViewport({ scale: 1 });
      const box = this.fitBox(vp1);
      const wrap = document.createElement('div');
      wrap.className = 'pdf-wrap';
      Object.assign(wrap.style, { left: box.x + 'px', top: box.y + 'px', width: box.w + 'px', height: box.h + 'px' });
      const canvas = document.createElement('canvas');
      wrap.appendChild(canvas);
      const tl = document.createElement('div'); tl.className = 'text-layer'; wrap.appendChild(tl);
      el.appendChild(wrap);
      el._canvas = canvas; el._box = box; el._q = 0;
      await this.render(el, i);
      loading.remove();
      // metin katmanı
      const tc = await this.textContent(i);
      const vp = pg.getViewport({ scale: box.s });
      let k = 0;
      const frag = document.createDocumentFragment();
      for (const it of tc.items) {
        if (!it.str || !it.str.trim()) continue;
        const tx = pdfjsLib.Util.transform(vp.transform, it.transform);
        const fh = Math.hypot(tx[2], tx[3]);
        if (fh < 1) { k += it.str.split(/\s+/).filter(Boolean).length; continue; }
        const st = tc.styles[it.fontName] || {};
        const fam = st.fontFamily || 'sans-serif';
        const asc = st.ascent ? st.ascent : (st.descent ? 1 + st.descent : 0.8);
        const ang = Math.atan2(tx[1], tx[0]);
        const div = document.createElement('div');
        div.style.left = (tx[4] + fh * asc * Math.sin(ang)) + 'px';
        div.style.top = (tx[5] - fh * asc * Math.cos(ang)) + 'px';
        div.style.fontSize = fh + 'px';
        div.style.fontFamily = fam;
        this._measure.font = `${fh}px ${fam}`;
        const natural = this._measure.measureText(it.str).width || 1;
        const target = (it.width || 0) * box.s;
        const sx = target > 0 ? target / natural : 1;
        div.style.transform = `rotate(${ang}rad) scaleX(${sx})`;
        for (const part of it.str.split(/(\s+)/)) {
          if (!part) continue;
          if (/^\s+$/.test(part)) { div.appendChild(document.createTextNode(part)); continue; }
          const s = document.createElement('span'); s.className = 'w'; s.dataset.g = i * PDF_G + k++; s.textContent = part;
          div.appendChild(s);
        }
        frag.appendChild(div);
      }
      tl.appendChild(frag);
      el._spans = Array.from(tl.querySelectorAll('.w'));
      if (!el._spans.length) el.dataset.notext = '1';
    })().catch((e) => { console.warn(e); loading.textContent = 'Sayfa açılamadı'; });
    return el;
  }
  async render(el, i) {
    const q = Math.max(1, Math.min(4, this.quality));
    if (Math.abs(el._q - q) / q < 0.2 || !el._canvas) return;
    el._q = q;
    const pg = await this.page(i);
    const box = el._box;
    const vp = pg.getViewport({ scale: box.s * q });
    const maxSide = 4096;
    const k = Math.min(1, maxSide / Math.max(vp.width, vp.height));
    const vpr = k < 1 ? pg.getViewport({ scale: box.s * q * k }) : vp;
    const c = document.createElement('canvas');
    c.width = Math.floor(vpr.width); c.height = Math.floor(vpr.height);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
    if (el._task) try { el._task.cancel(); } catch {}
    el._task = pg.render({ canvasContext: ctx, viewport: vpr });
    try { await el._task.promise; } catch (e) { if (e && e.name === 'RenderingCancelledException') return; throw e; }
    el._task = null;
    // hazır olunca yer değiştir (titreme olmasın)
    const old = el._canvas;
    if (old.parentNode) { old.parentNode.replaceChild(c, old); el._canvas = c; }
  }
  setQuality(q, els) {
    this.quality = q;
    for (const [i, el] of els) if (el._canvas) this.render(el, i).catch(() => {});
  }
  async thumbnail(width = 220) {
    const pg = await this.page(0);
    const vp1 = pg.getViewport({ scale: 1 });
    const vp = pg.getViewport({ scale: width / vp1.width });
    const c = document.createElement('canvas'); c.width = Math.floor(vp.width); c.height = Math.floor(vp.height);
    const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
    await pg.render({ canvasContext: ctx, viewport: vp }).promise;
    return c.toDataURL('image/jpeg', 0.78);
  }
  async thumbInto(i, box) {
    const pg = await this.page(i);
    const vp1 = pg.getViewport({ scale: 1 });
    const vp = pg.getViewport({ scale: 232 / vp1.width });
    const c = document.createElement('canvas'); c.width = Math.floor(vp.width); c.height = Math.floor(vp.height);
    const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
    await pg.render({ canvasContext: ctx, viewport: vp }).promise;
    c.style.width = '116px'; box.style.height = Math.round(116 * vp.height / vp.width) + 'px'; box.appendChild(c);
  }
  async outline() {
    try {
      const ol = await this.pdf.getOutline(); if (!ol) return [];
      const out = [];
      const walk = async (items, level) => {
        for (const it of items) {
          if (out.length > 200) return;
          let dest = it.dest;
          try {
            if (typeof dest === 'string') dest = await this.pdf.getDestination(dest);
            if (Array.isArray(dest) && dest[0]) out.push({ level, text: (it.title || '').trim().slice(0, 70), page: typeof dest[0] === 'object' ? await this.pdf.getPageIndex(dest[0]) : dest[0] });
          } catch {}
          if (it.items && it.items.length && level < 3) await walk(it.items, level + 1);
        }
      };
      await walk(ol, 1);
      return out.filter((t) => t.text);
    } catch { return []; }
  }
  destroy() { try { this.pdf.destroy(); } catch {} }
}

// Kapak resmi (PDF dışı belgeler için)
function makeCover(name, kind) {
  const c = document.createElement('canvas'); c.width = 300; c.height = 410;
  const x = c.getContext('2d');
  let h = 0; for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const hue = h % 360;
  const g = x.createLinearGradient(0, 0, 300, 410);
  g.addColorStop(0, `hsl(${hue},55%,42%)`); g.addColorStop(1, `hsl(${(hue + 40) % 360},60%,26%)`);
  x.fillStyle = g; x.fillRect(0, 0, 300, 410);
  x.strokeStyle = 'rgba(255,255,255,.35)'; x.lineWidth = 2; x.strokeRect(22, 22, 256, 366);
  x.strokeStyle = 'rgba(255,255,255,.18)'; x.strokeRect(30, 30, 240, 350);
  x.fillStyle = 'rgba(255,255,255,.9)'; x.font = 'bold 15px sans-serif'; x.textAlign = 'center';
  x.fillText(kind.toUpperCase(), 150, 70);
  x.font = 'bold 28px Georgia, serif';
  const words = name.replace(/\.[^.]+$/, '').split(/[\s_-]+/); const lines = []; let line = '';
  for (const w of words) { const t = line ? line + ' ' + w : w; if (x.measureText(t).width > 220 && line) { lines.push(line); line = w; } else line = t; }
  if (line) lines.push(line);
  lines.slice(0, 6).forEach((l, i) => x.fillText(l.length > 18 ? l.slice(0, 17) + '…' : l, 150, 170 + i * 36 - (Math.min(6, lines.length) - 1) * 18));
  x.font = '40px serif'; x.fillText('📖', 150, 345);
  return c.toDataURL('image/jpeg', 0.82);
}

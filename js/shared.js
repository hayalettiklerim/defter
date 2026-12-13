/* Yaprak — uygulama ve dışa aktarılan defterin ortak parçaları:
   çizimler (mürekkep), yapışkan sekmeler, içindekiler, küçük resim şeridi, tahta modu altyazısı ve odak çubuğu, uyku zamanlayıcı. */
'use strict';

/* ---------- çizimler ---------- */
const Ink = {
  // strokes: [{t:'pen'|'hl', c:'#hex', w:number, p:[x,y,x,y,...]}] — sayfa koordinatlarında (0..W, 0..H)
  path(p) {
    if (p.length < 4) return p.length === 2 ? `M${p[0]} ${p[1]}l0.1 0` : '';
    let d = `M${p[0].toFixed(1)} ${p[1].toFixed(1)}`;
    for (let i = 2; i < p.length - 2; i += 2) {
      const mx = (p[i] + p[i + 2]) / 2, my = (p[i + 1] + p[i + 3]) / 2;
      d += `Q${p[i].toFixed(1)} ${p[i + 1].toFixed(1)} ${mx.toFixed(1)} ${my.toFixed(1)}`;
    }
    return d + `L${p[p.length - 2].toFixed(1)} ${p[p.length - 1].toFixed(1)}`;
  },
  svgOf(el, W, H) {
    let svg = el.querySelector(':scope > svg.ink');
    if (!svg) {
      svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('class', 'ink'); svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('preserveAspectRatio', 'none');
      el.appendChild(svg);
    }
    return svg;
  },
  strokeEl(s) {
    const e = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    e.setAttribute('d', Ink.path(s.p)); e.setAttribute('fill', 'none'); e.setAttribute('stroke', s.c);
    e.setAttribute('stroke-width', s.w); e.setAttribute('stroke-linecap', s.t === 'hl' ? 'square' : 'round'); e.setAttribute('stroke-linejoin', 'round');
    if (s.t === 'hl') { e.setAttribute('stroke-opacity', '0.38'); e.setAttribute('class', 'hl'); }
    return e;
  },
  render(el, strokes, W, H) {
    if (!strokes || !strokes.length) { const o = el.querySelector(':scope > svg.ink'); if (o) o.replaceChildren(); return; }
    const svg = Ink.svgOf(el, W, H);
    svg.replaceChildren(...strokes.map(Ink.strokeEl));
  },
  // silgi: noktaya yakın çizgiler
  hit(strokes, x, y, r) {
    const out = [];
    strokes.forEach((s, i) => { for (let k = 0; k < s.p.length; k += 2) if (Math.hypot(s.p[k] - x, s.p[k + 1] - y) < r + s.w / 2) { out.push(i); break; } });
    return out;
  },
};

/* ---------- yapışkan sekmeler ---------- */
const Tabs = {
  COLORS: ['#f7c948', '#ff8a7a', '#7fd1ae', '#7fb3ff', '#c79bff', '#ffb86b'],
  render(book, layer, tabs, onGo) {
    layer.replaceChildren();
    if (!tabs || !tabs.length || !book.doc) return;
    const W = book.W, H = book.H;
    const vis = book.visible(); const first = vis.length ? vis[0] : -1;
    const closed = book.atCover && book.atCover();
    const sorted = [...tabs].sort((a, b) => a.page - b.page);
    const step = Math.min(70, (H - 80) / Math.max(1, sorted.length));
    sorted.forEach((t, i) => {
      const left = !closed && t.page < first && book.mode === 'double';
      const passedSingle = !closed && book.mode === 'single' && t.page < first;
      const d = document.createElement('button');
      d.className = 'tab' + (left ? ' left' : '') + (passedSingle ? ' gone' : '');
      d.style.setProperty('--tc', t.color || Tabs.COLORS[i % Tabs.COLORS.length]);
      d.style.top = (40 + i * step) + 'px';
      d.style.left = (left ? -38 : 2 * W - 10) + 'px';
      d.title = `${t.label || 'Sekme'} — sayfa ${t.page + 1}`;
      d.innerHTML = '<span></span>';
      d.firstChild.textContent = t.label || String(t.page + 1);
      d.onclick = (e) => { e.stopPropagation(); onGo(t.page); };
      layer.appendChild(d);
    });
  },
};

/* ---------- içindekiler (kapak içi kâğıdında) ---------- */
function makeTocEndpaper(title, toc, onGo) {
  const el = makeEndpaper(title);
  if (!toc || !toc.length) return el;
  el.classList.add('with-toc');
  const box = document.createElement('div'); box.className = 'ep-toc';
  box.innerHTML = '<h3>İçindekiler</h3>';
  const max = 15;
  toc.slice(0, max).forEach((t) => {
    const a = document.createElement('button');
    a.className = 'toc-link l' + Math.min(3, t.level || 1);
    a.innerHTML = '<span class="tt"></span><span class="dots"></span><span class="pg"></span>';
    a.querySelector('.tt').textContent = t.text; a.querySelector('.pg').textContent = t.page + 1;
    a.onclick = (e) => { e.stopPropagation(); onGo(t.page); };
    box.appendChild(a);
  });
  if (toc.length > max) { const m = document.createElement('div'); m.className = 'toc-more'; m.textContent = `… ve ${toc.length - max} başlık daha`; box.appendChild(m); }
  el.appendChild(box);
  return el;
}
function tocFromPages(pages) {
  const out = [];
  pages.forEach((html, p) => {
    if (!/<h[1-3]/i.test(html)) return;
    const t = document.createElement('template'); t.innerHTML = html;
    t.content.querySelectorAll('h1,h2,h3').forEach((h) => {
      const text = h.textContent.replace(/\s+/g, ' ').trim();
      const w = h.querySelector('.w');
      if (text && !h.classList.contains('p-cont')) out.push({ level: +h.tagName[1], text: text.length > 70 ? text.slice(0, 67) + '…' : text, page: p, g: w ? +w.dataset.g : null });
    });
  });
  return out;
}

/* ---------- küçük resim şeridi ---------- */
function setupThumbs(strip, count, makeThumb, onGo) {
  strip.replaceChildren();
  const io = 'IntersectionObserver' in window ? new IntersectionObserver((ents) => {
    for (const en of ents) if (en.isIntersecting && !en.target._done) { en.target._done = true; makeThumb(+en.target.dataset.p, en.target.querySelector('.th-page')); }
  }, { root: strip, rootMargin: '300px' }) : null;
  for (let i = 0; i < count; i++) {
    const b = document.createElement('button'); b.className = 'thumb'; b.dataset.p = i;
    b.innerHTML = `<div class="th-page"></div><span>${i + 1}</span>`;
    b.onclick = () => onGo(i);
    strip.appendChild(b);
    if (io) io.observe(b); else { b._done = true; makeThumb(i, b.querySelector('.th-page')); }
  }
  return {
    mark(vis) {
      strip.querySelectorAll('.thumb.on').forEach((t) => t.classList.remove('on'));
      vis.forEach((p) => { const t = strip.children[p]; if (t) t.classList.add('on'); });
      const t = strip.children[vis[0]];
      if (t && strip.offsetParent) { const r = t.offsetLeft - strip.clientWidth / 2 + t.offsetWidth; strip.scrollTo({ left: r, behavior: 'smooth' }); }
    },
  };
}
// akış sayfasının küçük kopyası (ölçeklenmiş)
function flowThumb(html, vars, W, H, box, extraClass) {
  const s = 116 / W;
  box.style.height = Math.round(H * s) + 'px';
  const pg = document.createElement('div'); pg.className = 'page mini ' + (extraClass || '');
  pg.style.width = W + 'px'; pg.style.height = H + 'px'; pg.style.transform = `scale(${s})`;
  const c = document.createElement('div'); c.className = 'page-content flow';
  for (const [k, v] of Object.entries(vars || {})) c.style.setProperty(k, v);
  c.innerHTML = html; pg.appendChild(c); box.appendChild(pg);
}

/* ---------- tahta modu: altyazı ve odak çubuğu ---------- */
const Focus = {
  init(stage) {
    this.stage = stage;
    this.band = document.createElement('div'); this.band.className = 'focus-band'; stage.appendChild(this.band);
    this.cap = document.createElement('div'); this.cap.className = 'caption'; document.body.appendChild(this.cap);
    this.on = { band: false, cap: false };
  },
  set(band, cap) { this.on = { band, cap }; if (!band) this.band.style.display = 'none'; if (!cap) this.cap.classList.remove('show'); },
  sentence(words) {
    this.words = words || [];
    if (!this.on.cap || !this.words.length) { this.cap.classList.remove('show'); return; }
    this.cap.replaceChildren(...this.words.map((w) => { const s = document.createElement('span'); s.textContent = w.t + ' '; s.dataset.g = w.g; return s; }));
    this.cap.classList.add('show');
  },
  word(g, span) {
    if (this.on.cap) this.cap.querySelectorAll('span').forEach((s) => s.classList.toggle('cur', +s.dataset.g === g));
    if (!this.on.band || !span || !span.isConnected) { this.band.style.display = 'none'; return; }
    const pg = span.closest('.page'); if (!pg) return;
    const sr = this.stage.getBoundingClientRect(), r = span.getBoundingClientRect(), pr = pg.getBoundingClientRect();
    const h = Math.max(r.height * 1.6, 24);
    Object.assign(this.band.style, { display: 'block', left: (pr.left - sr.left) + 'px', width: pr.width + 'px', top: (r.top - sr.top + r.height / 2 - h / 2) + 'px', height: h + 'px' });
  },
  clear() { this.band.style.display = 'none'; this.cap.classList.remove('show'); },
};

/* ---------- uyku zamanlayıcı ve ekranı karartma ---------- */
const Sleep = {
  init(reader, toast, statusEl) {
    this.reader = reader; this.toast = toast; this.statusEl = statusEl; this.end = 0;
    this.dim = document.createElement('div'); this.dim.className = 'dim-screen';
    this.dim.innerHTML = '<div><b>🌙 Dinleme modu</b><span>Okuma sürüyor. Ekranı açmak için dokun.</span><em></em></div>';
    this.dim.onclick = () => this.setDim(false);
    document.body.appendChild(this.dim);
    setInterval(() => this.tick(), 1000);
  },
  start(min) {
    this.end = min ? Date.now() + min * 60000 : 0;
    this.toast(min ? `Uyku zamanlayıcı: ${min} dakika sonra okuma durur.` : 'Uyku zamanlayıcı kapatıldı.');
    this.tick();
  },
  left() { return this.end ? Math.max(0, this.end - Date.now()) : 0; },
  tick() {
    const l = this.left();
    const txt = l ? `🌙 ${Math.floor(l / 60000)}:${String(Math.floor(l / 1000) % 60).padStart(2, '0')}` : '';
    const em = this.dim.querySelector('em'); if (em) em.textContent = txt;
    document.querySelectorAll('.sleep-left').forEach((e) => { e.textContent = txt; });
    if (this.end && l === 0) {
      this.end = 0;
      if (this.reader.state !== 'stopped') this.reader.pause();
      this.setDim(false);
      this.toast('Uyku zamanlayıcı: okuma durduruldu. İyi geceler! 🌙', 5000);
    }
  },
  setDim(on) { this.dim.classList.toggle('open', !!on); },
};

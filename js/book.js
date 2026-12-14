/* Yaprak — defter görünümü: kıvrılan kâğıt ve 3B yaprak çevirme, yakınlaştırma, kaydırma, dokunma hareketleri. */
'use strict';
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOut = (t) => 1 - Math.pow(1 - t, 3);

function clipHalf(poly, M, n, sign) {
  const out = [];
  const f = (p) => sign * ((p.x - M.x) * n.x + (p.y - M.y) * n.y);
  for (let i = 0; i < poly.length; i++) {
    const A = poly[i], B = poly[(i + 1) % poly.length];
    const da = f(A), db = f(B);
    if (da >= 0) out.push(A);
    if ((da >= 0) !== (db >= 0)) { const t = da / (da - db); out.push({ x: A.x + t * (B.x - A.x), y: A.y + t * (B.y - A.y) }); }
  }
  return out;
}
const polyCss = (pts) => (pts.length < 3 ? 'polygon(0 0, 0 0, 0 0)' : `polygon(${pts.map((p) => `${p.x.toFixed(2)}px ${p.y.toFixed(2)}px`).join(',')})`);
function setBar(bar, M, n, side, width, bg) {
  const ang = Math.atan2(n.y, n.x); const D = 3000;
  bar.style.width = Math.max(1, width) + 'px'; bar.style.height = 2 * D + 'px';
  bar.style.transform = `translate(${M.x}px, ${M.y}px) rotate(${ang}rad) translate(${side > 0 ? 0 : -width}px, ${-D}px)`;
  bar.style.background = bg;
}

class Book {
  constructor(stage, cb) {
    this.stage = stage; this.cb = cb;
    this.camera = stage.querySelector('#camera'); this.shiftEl = stage.querySelector('#shift'); this.bookEl = stage.querySelector('#book');
    this.W = 600; this.H = 848; this.count = 0; this.cur = 0;
    this.mode = 'double'; this.layoutPref = 'auto';
    this.zoom = 1; this.pan = { x: 0, y: 0 }; this.fit = 1;
    this.style = 'curl'; this.view3d = false; this.tilt = 30; this.spin = 0; this.speed = 1;
    this.off = 0; this.special = {};
    this.cache = new Map(); this.flip = null; this.g = null; this.pointers = new Map(); this.pending = null;
    const mk = (cls, parent = this.bookEl) => { const d = document.createElement('div'); d.className = cls; parent.appendChild(d); return d; };
    this.ground = mk('ground'); this.board = mk('board'); this.thickL = mk('thick l'); this.thickR = mk('thick r');
    this.tabLayer = mk('tabs-layer');
    this.slotL = mk('slot left'); this.slotR = mk('slot right');
    this.underBox = mk('fbox under'); this.frontBox = mk('fbox front');
    this.flapWrap = mk('flap-wrap'); this.flapBox = mk('fbox flap', this.flapWrap);
    this.leafEl = mk('leaf'); this.faceF = mk('face front', this.leafEl); this.faceB = mk('face back', this.leafEl);
    this.underBox.style.transform = 'translateZ(.2px)'; this.frontBox.style.transform = 'translateZ(.4px)'; this.flapWrap.style.transform = 'translateZ(.8px)';
    this.fx = {};
    for (const k of ['under', 'front', 'flap']) { const f = document.createElement('div'); f.className = 'fx'; f.appendChild(document.createElement('i')); this.fx[k] = f; }
    this.shadeF = document.createElement('div'); this.shadeF.className = 'shade';
    this.shadeB = document.createElement('div'); this.shadeB.className = 'shade';
    this.hideFlipLayer();
    this.bind();
  }

  /* ---------- belge ve sayfalar ---------- */
  setDoc(doc, start = 0, cover = false) {
    this.cancelFlip();
    for (const el of this.cache.values()) el.remove();
    this.cache.clear(); this.special = {};
    this.off = cover && doc.pageCount ? 2 : 0;
    this.doc = doc; this.count = doc.pageCount + this.off; this.W = doc.W; this.H = doc.H;
    this.stage.style.setProperty('--page-w', this.W + 'px');
    this.stage.style.setProperty('--page-h', this.H + 'px');
    document.documentElement.style.setProperty('--page-h', this.H + 'px');
    this.zoom = 1; this.pan = { x: 0, y: 0 };
    this.chooseMode();
    this.cur = this.norm(start < 0 ? 0 : start + this.off); // -1: kapak kapalı başla
    this.noAnim();
    this.renderStatic();
    this.layout();
  }
  // ön kapak açık/kapalı (belge sayfası korunur)
  setCover(on) {
    if (!this.doc) return;
    const keep = this.shownPage(), atCover = this.off && this.cur < this.off;
    this.cancelFlip();
    this.off = on && this.doc.pageCount ? 2 : 0; this.special = {};
    this.count = this.doc.pageCount + this.off;
    this.cur = this.norm(atCover && on ? 0 : keep + this.off);
    this.renderStatic(); this.layout();
  }
  refreshSpecial() { this.special = {}; if (this.off && this.cur < this.off + 1 && !this.flip) this.renderStatic(); }
  page(ii) {
    if (ii < 0 || ii >= this.count) return null;
    if (ii < this.off) return this.special[ii] || (this.special[ii] = this.cb.createSpecial(ii));
    const i = ii - this.off;
    let el = this.cache.get(i);
    if (el) { this.cache.delete(i); this.cache.set(i, el); return el; }
    el = this.cb.createPage(i);
    this.cache.set(i, el);
    if (this.cache.size > 16) for (const [k, e] of this.cache) { if (!e.isConnected) { this.cache.delete(k); if (this.cache.size <= 16) break; } }
    return el;
  }
  blank() { const b = document.createElement('div'); b.className = 'page blank'; return b; }
  put(container, el, side, extra) {
    container.replaceChildren();
    if (el) { el.classList.toggle('is-left', side === 'left'); el.classList.toggle('is-right', side === 'right'); container.appendChild(el); }
    if (extra) container.appendChild(extra);
  }
  norm(p) {
    p = clamp(Math.round(p), 0, Math.max(0, this.count - 1));
    return this.mode === 'double' ? (p % 2 === 0 ? p : p + 1) : p;
  }
  vis() { return (this.mode === 'double' ? [this.cur - 1, this.cur] : [this.cur]).filter((i) => i >= 0 && i < this.count); }
  // dışarıya belge sayfa numaraları verilir (kapak sayılmaz)
  visible() { return this.vis().map((i) => i - this.off).filter((i) => i >= 0); }
  shownPage() { const v = this.visible(); return v.length ? v[0] : 0; }
  atCover() { return this.off > 0 && this.cur < this.off; }
  canNext() { return this.mode === 'double' ? this.cur + 1 < this.count : this.cur + 1 < this.count; }
  canPrev() { return this.mode === 'double' ? this.cur - 1 >= 0 : this.cur > 0; }
  renderStatic() {
    this.slotL.replaceChildren(); this.slotR.replaceChildren();
    if (this.mode === 'double') {
      const L = this.page(this.cur - 1), R = this.page(this.cur);
      if (L) this.put(this.slotL, L, 'left');
      if (R) this.put(this.slotR, R, 'right');
    } else {
      const R = this.page(this.cur);
      if (R) this.put(this.slotR, R, 'right');
    }
    this.updateShift(); this.updateThick();
    this.bookEl.classList.toggle('has-cover', this.off > 0);
    this.bookEl.classList.toggle('closed', this.off > 0 && this.cur === 0);
    this.bookEl.classList.toggle('single', this.mode === 'single');
    this.cb.onChange && this.cb.onChange(this.cur);
    // komşu sayfaları önceden hazırla
    clearTimeout(this._pre);
    this._pre = setTimeout(() => {
      const ahead = this.mode === 'double' ? [this.cur + 1, this.cur + 2, this.cur - 2, this.cur - 3] : [this.cur + 1, this.cur - 1];
      for (const i of ahead) this.page(i);
    }, 250);
  }
  updateShift() {
    let x = 0;
    if (this.mode === 'single') x = -this.W;
    else {
      const hasL = this.cur - 1 >= 0, hasR = this.cur < this.count;
      if (!hasL && hasR) x = -this.W / 2; else if (hasL && !hasR) x = this.W / 2;
    }
    this.shiftEl.style.transform = `translateX(${x}px)`;
  }
  updateThick() {
    const t = (n) => clamp(2 + n * 0.12, 2, 18) + 'px';
    const left = this.mode === 'double' ? Math.max(0, this.cur) : this.cur;
    this.thickL.style.height = t(left); this.thickR.style.height = t(this.count - this.cur);
    this.thickL.style.visibility = (this.mode === 'double' && this.cur - 1 >= 0) ? 'visible' : 'hidden';
    this.thickR.style.visibility = this.cur < this.count ? 'visible' : 'hidden';
  }
  noAnim() { this.stage.classList.add('no-anim'); requestAnimationFrame(() => requestAnimationFrame(() => this.stage.classList.remove('no-anim'))); }

  /* ---------- düzen, yakınlaştırma ---------- */
  chooseMode() {
    const sw = this.stage.clientWidth || innerWidth, sh = this.stage.clientHeight || innerHeight;
    let m = this.layoutPref;
    if (m === 'auto') {
      const fitD = Math.min(sw / (this.W * 2), sh / this.H), fitS = Math.min(sw / this.W, sh / this.H);
      m = sw >= 700 && fitD >= fitS * 0.62 ? 'double' : 'single';
    }
    this.mode = m;
  }
  setLayout(pref) {
    this.layoutPref = pref;
    const v = this.vis(); const keep = v.length ? v[v.length - 1] : 0;
    this.cancelFlip();
    this.chooseMode();
    this.cur = this.norm(keep);
    this.renderStatic(); this.layout();
  }
  layout() {
    const prevMode = this.mode;
    if (this.layoutPref === 'auto' && !this.flip) {
      this.chooseMode();
      if (prevMode !== this.mode) { const keep = prevMode === 'double' ? Math.max(0, this.cur - 1) : this.cur; this.cur = this.norm(keep); this.renderStatic(); }
    }
    const sw = this.stage.clientWidth, sh = this.stage.clientHeight;
    const vw = this.mode === 'double' ? this.W * 2 : this.W;
    const m = document.body.classList.contains('fs') ? 6 : sw < 600 ? 6 : 30;
    // deri kapak defterin kenarlarından taşar (sağda lastik bant, üst/alt pay): sığdırırken onu da hesaba kat
    const cov = this.off > 0 || this.view3d;
    const bx = cov ? 40 : 0, by = cov ? 28 : 0;
    this.fit = Math.max(0.05, Math.min((sw - 2 * m) / (vw + bx), (sh - 2 * m) / (this.H + by)));
    if (this.view3d) this.fit *= 0.86;
    this.applyBookTransform();
    this.applyCamera();
  }
  applyBookTransform() {
    this.stage.classList.toggle('view3d', this.view3d);
    this.bookEl.style.transformOrigin = `${this.W}px ${this.H / 2}px`;
    this.bookEl.style.transform = this.view3d ? `rotateX(${this.tilt}deg) rotateZ(${this.spin}deg)` : 'none';
  }
  applyCamera() {
    const sw = this.stage.clientWidth, sh = this.stage.clientHeight;
    const vw = this.mode === 'double' ? this.W * 2 : this.W;
    const S = this.fit * this.zoom;
    const lim = (size, view) => Math.max(0, (size * S - view) / 2 + view * 0.35);
    this.pan.x = clamp(this.pan.x, -lim(vw, sw), lim(vw, sw));
    this.pan.y = clamp(this.pan.y, -lim(this.H, sh), lim(this.H, sh));
    const tx = (sw - vw * S) / 2 + this.pan.x, ty = (sh - this.H * S) / 2 + this.pan.y;
    this.camera.style.transform = `translate(${tx}px, ${ty}px) scale(${S})`;
    this.cb.onZoom && this.cb.onZoom(this.zoom, S);
  }
  zoomAt(factor, cx, cy) {
    const sw = this.stage.clientWidth, sh = this.stage.clientHeight;
    if (cx == null) { cx = sw / 2; cy = sh / 2; }
    const vw = this.mode === 'double' ? this.W * 2 : this.W;
    const S = this.fit * this.zoom;
    const tx = (sw - vw * S) / 2 + this.pan.x, ty = (sh - this.H * S) / 2 + this.pan.y;
    const wx = (cx - tx) / S, wy = (cy - ty) / S;
    const z = clamp(this.zoom * factor, 0.35, 6);
    const S2 = this.fit * z;
    this.zoom = z;
    if (z <= 1.001) { this.pan.x *= 0.5; this.pan.y *= 0.5; if (z < 1.001 && Math.abs(this.pan.x) < 2) this.pan = { x: 0, y: 0 }; }
    else { this.pan.x = cx - wx * S2 - (sw - vw * S2) / 2; this.pan.y = cy - wy * S2 - (sh - this.H * S2) / 2; }
    this.applyCamera();
  }
  resetZoom() { this.zoom = 1; this.pan = { x: 0, y: 0 }; this.applyCamera(); }

  /* ---------- gezinme ---------- */
  next() { if (this.canNext()) this.goInt(this.mode === 'double' ? this.cur + 2 : this.cur + 1); }
  prev() { if (this.canPrev()) this.goInt(this.mode === 'double' ? this.cur - 2 : this.cur - 1); }
  goTo(p, animate = true) { return this.goInt(p + this.off, animate); }
  goInt(p, animate = true) {
    const t = this.norm(p);
    if (this.flip) {
      if (this.flip.peek && !this.g) { this.cancelFlip(); }
      else { this.pending = p; return; }
    }
    if (t === this.cur || this.count === 0) return;
    if (!animate || matchMedia('(prefers-reduced-motion: reduce)').matches) { this.cur = t; this.renderStatic(); return; }
    if (this.style === 'fade') { // okuma modu: e-mürekkep gibi anında geçiş + kısa yenilenme parlaması
      this.cur = t; this.renderStatic();
      this.stage.classList.remove('eink'); void this.stage.offsetWidth; this.stage.classList.add('eink');
      clearTimeout(this._einkT); this._einkT = setTimeout(() => this.stage.classList.remove('eink'), 260);
      this.cb.onFlipEnd && this.cb.onFlipEnd('fade');
      return;
    }
    this.startFlip(t > this.cur ? 1 : -1, t, 'auto');
    this.run(true);
  }

  /* ---------- çevirme ---------- */
  hideFlipLayer() {
    for (const el of [this.underBox, this.frontBox, this.flapWrap, this.leafEl]) el.style.display = 'none';
  }
  startFlip(dir, target, how, corner = 'bottom') {
    const W = this.W;
    let s, front, back, under, reverse = false;
    if (this.mode === 'double') {
      if (dir > 0) { s = 1; front = this.cur; back = target - 1; under = target; }
      else { s = -1; front = this.cur - 1; back = target; under = target - 1; }
    } else if (dir > 0) { s = 1; front = this.cur; back = -1; under = target; }
    else { s = 1; front = target; back = -1; under = this.cur; reverse = true; }
    const F = { s, dir, front, back, under, reverse, target, corner, how, style: this.style, peek: how === 'peek' };
    this.flip = F;
    if (this.mode === 'double') (s > 0 ? this.slotR : this.slotL).replaceChildren(); else this.slotR.replaceChildren();
    const sideFront = s > 0 ? 'right' : 'left', sideBack = s > 0 ? 'left' : 'right';
    const frontEl = this.page(front) || this.blank();
    const backEl = back >= 0 && back < this.count ? this.page(back) : this.blank();
    const underEl = under >= 0 && under < this.count ? this.page(under) : null;
    this.underBox.style.left = (s > 0 ? W : 0) + 'px';
    this.put(this.underBox, underEl, sideFront, this.fx.under);
    this.underBox.style.display = '';
    if (F.style === 'curl') {
      this.frontBox.style.left = (s > 0 ? W : 0) + 'px';
      this.put(this.frontBox, frontEl, sideFront, this.fx.front);
      this.put(this.flapBox, backEl, sideBack, this.fx.flap);
      this.frontBox.style.display = ''; this.flapWrap.style.display = '';
      const cy = corner === 'top' ? 0 : this.H;
      this.curl(reverse ? { x: -W, y: cy } : { x: W, y: cy });
    } else {
      this.leafEl.style.left = (s > 0 ? W : 0) + 'px';
      this.leafEl.style.transformOrigin = s > 0 ? '0 50%' : '100% 50%';
      this.put(this.faceF, frontEl, sideFront, this.shadeF);
      this.put(this.faceB, backEl, sideBack, this.shadeB);
      this.leafEl.style.display = '';
      this.leafTurn(reverse ? 180 : 0);
      F.P = { x: reverse ? -W : W, y: corner === 'top' ? 0 : this.H };
    }
    if (how !== 'peek') this.cb.onFlipStart && this.cb.onFlipStart();
  }
  clampP(P, cy) {
    const W = this.W, H = this.H;
    const near = { x: 0, y: cy }, far = { x: 0, y: cy ? 0 : H };
    let p = { x: P.x, y: P.y };
    let d = Math.hypot(p.x - near.x, p.y - near.y);
    if (d > W) p = { x: near.x + ((p.x - near.x) * W) / d, y: near.y + ((p.y - near.y) * W) / d };
    const D = Math.hypot(W, H);
    d = Math.hypot(p.x - far.x, p.y - far.y);
    if (d > D) p = { x: far.x + ((p.x - far.x) * D) / d, y: far.y + ((p.y - far.y) * D) / d };
    return p;
  }
  curl(Pin) {
    const F = this.flip, W = this.W, H = this.H, s = F.s;
    const cy = F.corner === 'top' ? 0 : H;
    const C = { x: W, y: cy };
    const P = this.clampP(Pin, cy);
    F.P = P;
    const dx = C.x - P.x, dy = C.y - P.y, len = Math.hypot(dx, dy);
    if (len < 0.6) {
      this.frontBox.style.clipPath = 'none'; this.flapBox.style.clipPath = polyCss([]);
      this.fx.under.firstChild.style.background = 'none'; return;
    }
    const n = { x: dx / len, y: dy / len }, M = { x: (C.x + P.x) / 2, y: (C.y + P.y) / 2 };
    const rect = [{ x: 0, y: 0 }, { x: W, y: 0 }, { x: W, y: H }, { x: 0, y: H }];
    const frontPoly = clipHalf(rect, M, n, -1), foldPoly = clipHalf(rect, M, n, 1);
    const fl = (p) => ({ x: s > 0 ? p.x : W - p.x, y: p.y });
    const bl = (p) => ({ x: s > 0 ? W - p.x : p.x, y: p.y });
    this.frontBox.style.clipPath = polyCss(frontPoly.map(fl));
    this.flapBox.style.clipPath = polyCss(foldPoly.map(bl));
    const refl = (X) => { const d = (X.x - M.x) * n.x + (X.y - M.y) * n.y; return { x: X.x - 2 * d * n.x, y: X.y - 2 * d * n.y }; };
    const T = (lx, ly) => { const u = s > 0 ? W - lx : lx; const Y = refl({ x: u, y: ly }); return { x: W + s * Y.x, y: Y.y }; };
    const o = T(0, 0), ax = T(1, 0), ay = T(0, 1);
    this.flapBox.style.transform = `matrix(${ax.x - o.x},${ax.y - o.y},${ay.x - o.x},${ay.y - o.y},${o.x},${o.y})`;
    // ışık ve gölge
    let depth = 0; for (const p of foldPoly) depth = Math.max(depth, (p.x - M.x) * n.x + (p.y - M.y) * n.y);
    const prog = clamp((W - P.x) / (2 * W), 0, 1);
    const k = Math.sin(Math.PI * clamp(prog * 1.1, 0, 1)) * 0.85 + 0.15 * (prog > 0.02 ? 1 : 0);
    const nf = s > 0 ? n : { x: -n.x, y: n.y }, nb = s > 0 ? { x: -n.x, y: n.y } : n;
    setBar(this.fx.under.firstChild, fl(M), nf, 1, Math.min(W * 0.55, depth * 0.8 + 30),
      `linear-gradient(to right, rgba(0,0,0,${(0.55 * k).toFixed(3)}), rgba(0,0,0,${(0.2 * k).toFixed(3)}) 25%, rgba(0,0,0,0))`);
    setBar(this.fx.flap.firstChild, bl(M), nb, 1, Math.max(4, depth),
      `linear-gradient(to right, rgba(0,0,0,.20), rgba(255,255,255,.28) 7%, rgba(255,255,255,.06) 28%, rgba(0,0,0,.05) 65%, rgba(0,0,0,${(0.10 + 0.12 * k).toFixed(3)}))`);
    setBar(this.fx.front.firstChild, fl(M), nf, -1, 70,
      `linear-gradient(to right, rgba(0,0,0,0), rgba(0,0,0,${(0.16 * k).toFixed(3)}))`);
  }
  leafTurn(theta) {
    const F = this.flip, s = F.s;
    F.theta = theta;
    const r = theta * Math.PI / 180;
    // kâğıt hafifçe bükülüyormuş gibi: dönerken kısa süre büyür ve kalkar
    const lift = Math.sin(r) * 18;
    this.leafEl.style.transform = `translateZ(${1 + lift}px) rotateY(${s > 0 ? -theta : theta}deg) skewY(${(s > 0 ? -1 : 1) * Math.sin(r) * 2.2}deg)`;
    const t = theta / 180;
    const dF = (0.08 + 0.5 * Math.sin(r * 0.5) * t).toFixed(3), dB = (0.5 * (1 - t) * Math.sin(r)).toFixed(3);
    this.shadeF.style.background = `linear-gradient(to ${s > 0 ? 'right' : 'left'}, rgba(0,0,0,${dF}), rgba(255,255,255,${(0.12 * Math.sin(r)).toFixed(3)}) 55%, rgba(0,0,0,${(dF * 0.6).toFixed(3)}))`;
    this.shadeB.style.background = `linear-gradient(to ${s > 0 ? 'left' : 'right'}, rgba(0,0,0,${dB}), rgba(255,255,255,${(0.1 * Math.sin(r)).toFixed(3)}) 50%, rgba(0,0,0,${(dB * 0.5).toFixed(3)}))`;
    const sh = Math.sin(r);
    const bar = this.fx.under.firstChild;
    bar.style.transform = 'none'; bar.style.width = '100%'; bar.style.height = '100%';
    bar.style.background = `linear-gradient(to ${s > 0 ? 'right' : 'left'}, rgba(0,0,0,${(0.45 * sh).toFixed(3)}), rgba(0,0,0,${(0.15 * sh).toFixed(3)}) ${Math.round(20 + 50 * Math.cos(r / 2))}%, rgba(0,0,0,0))`;
  }
  setP(P) {
    const F = this.flip;
    if (F.style === 'curl') this.curl(P);
    else { F.P = P; this.leafTurn(Math.acos(clamp(P.x / this.W, -1, 1)) * 180 / Math.PI); }
  }
  run(commit, fast) {
    const F = this.flip; if (!F) return;
    F.peek = false;
    const W = this.W, H = this.H;
    const flippedEnd = F.reverse ? !commit : commit;
    const cy = F.corner === 'top' ? 0 : H;
    const P0 = { ...F.P };
    const E = { x: flippedEnd ? -W : W, y: cy };
    const frac = clamp(Math.abs(E.x - P0.x) / (2 * W) + 0.15, 0.25, 1.1);
    const dur = ((F.how === 'auto' ? 820 : 520) * frac) / this.speed * (fast ? 0.5 : 1);
    const lift = (F.how === 'auto' ? H * 0.2 : H * 0.05) * (cy ? -1 : 1);
    const t0 = performance.now();
    const ease = F.how === 'auto' ? easeInOut : easeOut;
    if (F.anim) cancelAnimationFrame(F.anim);
    const step = (now) => {
      const t = clamp((now - t0) / dur, 0, 1), e = ease(t);
      const P = { x: P0.x + (E.x - P0.x) * e, y: P0.y + (E.y - P0.y) * e + Math.sin(Math.PI * e) * lift };
      if (F.style === 'curl') this.curl(P);
      else { F.P = P; const th0 = F.theta0 ?? F.theta; this.leafTurn(th0 + ((flippedEnd ? 180 : 0) - th0) * e); }
      if (t < 1) F.anim = requestAnimationFrame(step);
      else this.endFlip(commit);
    };
    F.theta0 = F.theta;
    F.anim = requestAnimationFrame(step);
  }
  endFlip(commit) {
    const F = this.flip; if (!F) return;
    if (F.anim) cancelAnimationFrame(F.anim);
    this.flip = null;
    this.hideFlipLayer();
    for (const b of [this.underBox, this.frontBox, this.flapBox, this.faceF, this.faceB]) b.replaceChildren();
    this.frontBox.style.clipPath = ''; this.flapBox.style.clipPath = ''; this.flapBox.style.transform = '';
    if (commit) this.cur = F.target;
    this.renderStatic();
    if (commit && F.how !== 'peek') this.cb.onFlipEnd && this.cb.onFlipEnd(F.how);
    if (this.pending != null) { const p = this.pending; this.pending = null; setTimeout(() => this.goInt(p), 30); }
  }
  cancelFlip() { if (this.flip) { this.pending = null; this.endFlip(false); } }

  /* ---------- işaretçi hareketleri ---------- */
  bind() {
    const st = this.stage;
    st.addEventListener('pointerdown', (e) => this.down(e));
    window.addEventListener('pointermove', (e) => this.move(e), { passive: false });
    window.addEventListener('pointerup', (e) => this.up(e));
    window.addEventListener('pointercancel', (e) => this.up(e, true));
    st.addEventListener('wheel', (e) => {
      e.preventDefault();
      const r = st.getBoundingClientRect();
      const dy = e.deltaMode === 1 ? e.deltaY * 30 : e.deltaY;
      this.zoomAt(Math.exp(-dy * (e.ctrlKey ? 0.01 : 0.0017)), e.clientX - r.left, e.clientY - r.top);
    }, { passive: false });
    st.addEventListener('contextmenu', (e) => e.preventDefault());
    st.addEventListener('pointerleave', () => { if (this.flip && this.flip.peek && !this.g) this.run(false, true); });
    st.addEventListener('auxclick', (e) => e.preventDefault());
  }
  toLocal(e) {
    const r = this.bookEl.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * this.W * 2, y: ((e.clientY - r.top) / r.height) * this.H, scale: r.width / (this.W * 2) };
  }
  edgeDir(L) {
    const W = this.W, band = W * 0.17;
    if (L.y < -40 || L.y > this.H + 40) return 0;
    if (this.mode === 'double') {
      if (L.x > 2 * W - band && L.x < 2 * W + 60 && this.canNext()) return 1;
      if (L.x < band && L.x > -60 && this.canPrev()) return -1;
    } else {
      if (L.x > 2 * W - band && L.x < 2 * W + 60 && this.canNext()) return 1;
      if (L.x < W + band && L.x > W - 60 && this.canPrev()) return -1;
    }
    return 0;
  }
  down(e) {
    if (e.button === 2 || this.locked) return;
    if (e.target.closest && e.target.closest('.nav-arrow, .tab, .toc-link, .focus-band')) return;
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.pointers.size === 2) {
      if (this.g && this.g.type === 'flip' && this.flip) this.run(false, true);
      if (this.g) clearTimeout(this.g.lp);
      const [a, b] = [...this.pointers.values()];
      this.g = { type: 'pinch', d: Math.hypot(a.x - b.x, a.y - b.y), m: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
      this.cb.onSelectCancel && this.cb.onSelectCancel();
      return;
    }
    if (this.pointers.size > 2) return;
    if (this.flip && !this.flip.peek) return; // animasyon sürerken
    try { this.stage.setPointerCapture(e.pointerId); } catch {}
    const L = this.toLocal(e);
    const word = e.target.closest ? e.target.closest('.w') : null;
    const g = { id: e.pointerId, x0: e.clientX, y0: e.clientY, t0: performance.now(), L, word, type: 'pending', touch: e.pointerType !== 'mouse', edge: this.edgeDir(L), pan0: { ...this.pan } };
    if (e.button === 1) { g.type = 'pan'; e.preventDefault(); this.stage.classList.add('panning'); }
    if (this.flip && this.flip.peek) { g.type = 'flip'; this.beginDrag(g, e, true); }
    if (g.touch && word && g.type === 'pending') {
      g.lp = setTimeout(() => {
        if (this.g === g && g.type === 'pending') { g.type = 'select'; navigator.vibrate && navigator.vibrate(12); this.cb.onSelectStart && this.cb.onSelectStart(word); }
      }, 430);
    }
    this.g = g;
  }
  beginDrag(g, e, fromPeek) {
    const L = g.L;
    if (this.style === 'fade') { g.type = 'swipe'; return; }
    if (!fromPeek) {
      const dir = g.dir;
      if ((dir > 0 && !this.canNext()) || (dir < 0 && !this.canPrev())) { g.type = 'none'; return; }
      const target = this.mode === 'double' ? this.cur + 2 * dir : this.cur + dir;
      this.startFlip(dir, this.norm(target), 'drag', L.y < this.H / 2 ? 'top' : 'bottom');
    } else { this.flip.how = 'drag'; g.fromPeek = true; }
    this.flip.peek = false;
    g.type = 'flip'; g.scale = L.scale || 1; g.P0 = { ...this.flip.P };
    g.x0 = e.clientX; g.y0 = e.clientY; g.vu = 0; g.lt = performance.now(); g.lu = this.flip.P.x;
  }
  move(e) {
    if (this.pointers.has(e.pointerId)) this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = this.g;
    if (g && g.type === 'pinch') {
      if (this.pointers.size < 2) return;
      const [a, b] = [...this.pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y), m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const r = this.stage.getBoundingClientRect();
      this.pan.x += m.x - g.m.x; this.pan.y += m.y - g.m.y;
      this.zoomAt(d / (g.d || d), m.x - r.left, m.y - r.top);
      g.d = d; g.m = m; e.preventDefault();
      return;
    }
    if (!g) {
      if (e.pointerType !== 'mouse' || this.locked) return;
      const inside = this.stage.contains(e.target) && !(e.target.closest && e.target.closest('.nav-arrow'));
      if (inside) this.hover(e); else if (this.flip && this.flip.peek && !this.flip.anim) this.run(false, true);
      return;
    }
    if (e.pointerId !== g.id) return;
    const dx = e.clientX - g.x0, dy = e.clientY - g.y0;
    if (g.type === 'pending') {
      if (Math.hypot(dx, dy) < 8) return;
      clearTimeout(g.lp);
      const zoomed = this.zoom > 1.05;
      if (g.edge && Math.abs(dx) >= Math.abs(dy) * 0.5) { g.dir = g.edge; this.beginDrag(g, e); }
      else if (!g.touch && g.word) { g.type = 'select'; this.cb.onSelectStart && this.cb.onSelectStart(g.word); }
      else if (zoomed || (!g.touch && Math.abs(dy) > Math.abs(dx))) { g.type = 'pan'; this.stage.classList.add('panning'); }
      else if (Math.abs(dx) > Math.abs(dy)) { g.dir = dx < 0 ? 1 : -1; this.beginDrag(g, e); }
      else g.type = 'none';
      if (g.type === 'flip') return;
    }
    if (g.type === 'flip' && this.flip) {
      const F = this.flip;
      const du = (F.s * (e.clientX - g.x0)) / g.scale, dv = (e.clientY - g.y0) / g.scale;
      const k = F.reverse ? 2.1 : (this.mode === 'double' ? 1.25 : 1.5);
      const P = { x: g.P0.x + du * k, y: g.P0.y + dv * 0.9 };
      this.setP(P);
      const now = performance.now(), dt = now - g.lt;
      if (dt > 0) { g.vu = 0.7 * g.vu + 0.3 * ((F.P.x - g.lu) / dt); g.lt = now; g.lu = F.P.x; }
      e.preventDefault();
    } else if (g.type === 'pan') {
      this.pan.x = g.pan0.x + dx; this.pan.y = g.pan0.y + dy; this.applyCamera();
    } else if (g.type === 'select') {
      const el = document.elementFromPoint(e.clientX, e.clientY);
      const w = el && el.closest ? el.closest('.w') : null;
      if (w) this.cb.onSelectMove && this.cb.onSelectMove(w);
      e.preventDefault();
    }
  }
  up(e, cancelled) {
    if (this.pointers.has(e.pointerId)) this.pointers.delete(e.pointerId);
    const g = this.g;
    if (!g) return;
    if (g.type === 'pinch') { if (this.pointers.size < 2) this.g = null; return; }
    if (e.pointerId !== g.id) return;
    clearTimeout(g.lp);
    this.stage.classList.remove('panning');
    this.g = null;
    if (g.type === 'pending' && !cancelled) {
      if (g.word) this.cb.onWordTap && this.cb.onWordTap(g.word, e);
      else if (g.edge) { g.edge > 0 ? this.next() : this.prev(); }
      else this.cb.onBlankTap && this.cb.onBlankTap(e);
    } else if (g.type === 'flip' && this.flip) {
      const F = this.flip, u = F.P.x, W = this.W;
      let commit;
      if (g.fromPeek && Math.hypot(e.clientX - g.x0, e.clientY - g.y0) < 8 && !cancelled) { F.how = 'auto'; this.cb.onFlipStart && this.cb.onFlipStart(); this.run(true); return; }
      if (cancelled) commit = false;
      else if (!F.reverse) commit = g.vu < -0.35 || (u < W * 0.3 && g.vu < 0.35);
      else commit = g.vu > 0.35 || (u > -W * 0.3 && g.vu > -0.35);
      this.run(commit);
    } else if (g.type === 'select') {
      this.cb.onSelectEnd && this.cb.onSelectEnd(e);
    } else if (g.type === 'swipe' && !cancelled) {
      const dx = e.clientX - g.x0;
      if (Math.abs(dx) > 40) { dx < 0 ? this.next() : this.prev(); }
    }
  }
  hover(e) {
    if (this.zoom > 1.6 || this.style === 'fade') return;
    const L = this.toLocal(e), W = this.W, H = this.H;
    const F = this.flip;
    if (F && !F.peek) return;
    const R = 95;
    let dir = 0, corner = null, cx = 0;
    const tryCorner = (x, d) => {
      for (const cy of [H, 0]) if (Math.hypot(L.x - x, L.y - cy) < R) { dir = d; corner = cy ? 'bottom' : 'top'; cx = x; return true; }
      return false;
    };
    if (this.canNext()) tryCorner(2 * W, 1);
    if (!dir && this.mode === 'double' && this.canPrev()) tryCorner(0, -1);
    if (!dir) { if (F && F.peek && !F.anim) this.run(false, true); return; }
    if (F && F.anim && F.peek) { cancelAnimationFrame(F.anim); F.anim = null; }
    if (F && (F.dir !== dir || F.corner !== corner)) { this.endFlip(false); }
    if (!this.flip) {
      const target = this.norm(this.mode === 'double' ? this.cur + 2 * dir : this.cur + dir);
      this.startFlip(dir, target, 'peek', corner);
    }
    const s = this.flip.s;
    const cy = corner === 'bottom' ? H : 0;
    let u = s * (L.x - W), v = L.y;
    // köşe hafifçe kalksın, en az 22 px kıvrılsın
    let ddx = u - W, ddy = v - cy; const d = Math.hypot(ddx, ddy);
    const want = clamp(d, 34, 90);
    if (d < 1) { ddx = -1; ddy = cy ? -1 : 1; }
    const nd = Math.hypot(ddx, ddy);
    this.setP({ x: W + (ddx / nd) * want, y: cy + (ddy / nd) * want });
    this.flip.peek = true;
  }
}

/* ---------- tam ekran ve ekran yönü ---------- */
function setupFullscreen(book, buttons) {
  const body = document.body;
  const isFs = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
  let pseudo = false, hideT = null;
  const icon = (on) => `<svg class="i"><use href="#${on ? 'i-unfull' : 'i-full'}"/></svg>`;
  const anyOpen = () => document.querySelector('.drawer.open, .popover.open, .modal.open');
  const api = {
    on: () => body.classList.contains('fs'),
    showBars() {
      body.classList.remove('bars-hidden'); clearTimeout(hideT);
      if (api.on()) hideT = setTimeout(() => { if (!anyOpen()) body.classList.add('bars-hidden'); }, 3000);
    },
    hideBars() { if (api.on() && !anyOpen()) { clearTimeout(hideT); body.classList.add('bars-hidden'); } },
    toggleBars() { if (body.classList.contains('bars-hidden')) api.showBars(); else api.hideBars(); },
    apply() {
      const on = isFs() || pseudo;
      body.classList.toggle('fs', on);
      if (!on) body.classList.remove('bars-hidden');
      buttons.forEach((b) => { b.classList.toggle('on', on); b.title = on ? 'Tam ekrandan çık (F)' : 'Tam ekran (F)'; b.innerHTML = icon(on); });
      api.showBars();
      setTimeout(() => book.layout(), 60); setTimeout(() => book.layout(), 450);
    },
    async toggle() {
      if (isFs()) { try { await (document.exitFullscreen || document.webkitExitFullscreen).call(document); } catch {} return; }
      if (pseudo) { pseudo = false; api.apply(); return; }
      const el = document.documentElement;
      const req = el.requestFullscreen || el.webkitRequestFullscreen;
      if (!req) { pseudo = true; api.apply(); return; } // iPhone: tarayıcı izin vermez, çubukları gizleyerek tam ekran
      try { await req.call(el, { navigationUI: 'hide' }); } catch { pseudo = true; api.apply(); }
    },
    lock(kind) {
      try {
        if (!screen.orientation || !screen.orientation.lock || !isFs() || !matchMedia('(pointer: coarse)').matches) return;
        if (kind === 'auto') screen.orientation.unlock(); else screen.orientation.lock(kind === 'double' ? 'landscape' : 'portrait').catch(() => {});
      } catch {}
    },
  };
  document.addEventListener('fullscreenchange', () => api.apply());
  document.addEventListener('webkitfullscreenchange', () => api.apply());
  document.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' && api.on() && (e.clientY < 80 || e.clientY > innerHeight - 100)) api.showBars(); });
  window.addEventListener('orientationchange', () => setTimeout(() => book.layout(), 350));
  buttons.forEach((b) => { b.onclick = () => api.toggle(); b.innerHTML = icon(false); });
  return api;
}


/* ---------- defter kapağı, iç kâğıt, kesim matı zemini (uygulama ve dışa aktarılan defter ortak) ---------- */
function makeCoverPage(title, sub) {
  const el = document.createElement('div');
  el.className = 'page cover-page';
  el.innerHTML = `<div class="cv-leather"></div><div class="cv-stitch"></div>
    <div class="cv-emblem"><svg viewBox="0 0 64 64"><path d="M14 18c8-3 13-2 18 2v28c-5-4-10-5-18-2zM50 18c-8-3-13-2-18 2v28c5-4 10-5 18-2z"/></svg></div>
    <div class="cv-title"></div><div class="cv-sub"></div><div class="cv-band"></div><div class="cv-spine"></div>`;
  el.querySelector('.cv-title').textContent = title || '';
  el.querySelector('.cv-sub').textContent = sub || 'YAPRAK · SESLİ DEFTER';
  el._spans = []; el._ready = Promise.resolve();
  return el;
}
function makeEndpaper(title) {
  const el = document.createElement('div');
  el.className = 'page endpaper';
  el.innerHTML = `<div class="ep-pattern"></div><div class="ep-label"><small>Bu defter</small><b></b><span>Yaprak ile hazırlandı</span></div>`;
  el.querySelector('b').textContent = title || '';
  el._spans = []; el._ready = Promise.resolve();
  return el;
}
function setupDesk(stage) {
  const desk = document.createElement('div'); desk.className = 'desk';
  const leaves = document.createElement('div'); leaves.className = 'leaves';
  // yaprak gölgeleri: kenarlarda, bulanık, hafifçe sallanır
  const L = (x, y, r, s, d) => `<g transform="translate(${x} ${y}) rotate(${r}) scale(${s})"><g class="sway" style="animation-delay:${d}s"><path d="M0 0 C 60 -40 160 -30 230 10 C 160 50 60 50 0 0 Z"/><path d="M40 60 C 90 20 170 40 220 90 C 150 110 80 100 40 60 Z"/><path d="M-30 -80 C 20 -120 110 -120 170 -80 C 110 -50 30 -50 -30 -80 Z"/></g></g>`;
  leaves.innerHTML = `<svg viewBox="0 0 1000 1000" preserveAspectRatio="none"><defs><filter id="lfblur" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="14"/></filter></defs>
    <g filter="url(#lfblur)" fill="#06240f">${L(-60, 120, 20, 1.3, 0)}${L(-40, 760, -30, 1.4, -3)}${L(860, 80, 160, 1.2, -1.5)}${L(900, 840, 200, 1.5, -4)}${L(420, -90, 95, 1.1, -2)}${L(560, 1060, -80, 1.2, -5)}</g></svg>`;
  stage.prepend(desk);
  stage.appendChild(leaves);
  const draw = () => {
    const w = stage.clientWidth, h = stage.clientHeight; if (!w || !h) return;
    const m = w < 600 ? 22 : 56, top = w < 600 ? 26 : 50, step = w < 600 ? 34 : 58, minor = step / 5;
    let s = `<svg width="${w}" height="${h}" xmlns="http://www.w3.org/2000/svg"><defs>
      <pattern id="dmin" width="${minor}" height="${minor}" patternUnits="userSpaceOnUse" x="${m}" y="${top}"><path d="M ${minor} 0 L 0 0 0 ${minor}" fill="none" stroke="rgba(255,255,255,.10)" stroke-width="1"/></pattern>
      <pattern id="dmaj" width="${step}" height="${step}" patternUnits="userSpaceOnUse" x="${m}" y="${top}"><path d="M ${step} 0 L 0 0 0 ${step}" fill="none" stroke="rgba(255,255,255,.28)" stroke-width="1.2"/></pattern></defs>
      <rect x="${m}" y="${top}" width="${w - 2 * m}" height="${h - 2 * top}" fill="url(#dmin)"/><rect x="${m}" y="${top}" width="${w - 2 * m}" height="${h - 2 * top}" fill="url(#dmaj)"/>
      <rect x="${m}" y="${top}" width="${w - 2 * m}" height="${h - 2 * top}" fill="none" stroke="rgba(255,255,255,.45)" stroke-width="1.5"/>`;
    const fs = w < 600 ? 9 : 11;
    for (let x = m + step, n = 1; x < w - m; x += step, n++) s += `<text x="${x}" y="${top - 10}" text-anchor="middle" font-size="${fs}" fill="rgba(255,255,255,.55)" font-family="sans-serif" font-weight="600">${n}</text><text x="${x}" y="${h - top + 18}" text-anchor="middle" font-size="${fs}" fill="rgba(255,255,255,.55)" font-family="sans-serif" font-weight="600">${n}</text>`;
    for (let y = top + step, n = 1; y < h - top; y += step, n++) s += `<text x="${m - 12}" y="${y + 4}" text-anchor="end" font-size="${fs}" fill="rgba(255,255,255,.55)" font-family="sans-serif" font-weight="600">${n}</text><text x="${w - m + 12}" y="${y + 4}" font-size="${fs}" fill="rgba(255,255,255,.55)" font-family="sans-serif" font-weight="600">${n}</text>`;
    for (let x = m; x <= w - m; x += minor) s += `<line x1="${x}" y1="${top}" x2="${x}" y2="${top + 5}" stroke="rgba(255,255,255,.45)"/><line x1="${x}" y1="${h - top}" x2="${x}" y2="${h - top - 5}" stroke="rgba(255,255,255,.45)"/>`;
    s += `<text x="${m}" y="${h - top + 34}" font-size="9" fill="rgba(255,255,255,.4)" font-family="sans-serif" font-weight="700" letter-spacing="1">YAPRAK · SESLİ DEFTER</text></svg>`;
    desk.innerHTML = s;
  };
  draw();
  let t; window.addEventListener('resize', () => { clearTimeout(t); t = setTimeout(draw, 150); });
  document.addEventListener('fullscreenchange', () => setTimeout(draw, 300));
  return { draw };
}

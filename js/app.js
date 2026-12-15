/* Yaprak — uygulama: kitaplık, okuyucu, notlar, arama, ayarlar. */
'use strict';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

const COVER_COLORS = ['#3f4ea3', '#7d2234', '#26262b', '#2f5d3e', '#6b4426', '#127c86', '#c05a86', '#b8862b'];
const THEMES = [
  { id: 'atolye', name: 'Kesim Matı', bg: 'linear-gradient(135deg,#4f9a68,#2c6a43)', paper: '#fbf9f2' },
  { id: 'klasik', name: 'Klasik Kütüphane', bg: 'linear-gradient(135deg,#6b4a2f,#24160c)', paper: '#fbf5e6' },
  { id: 'gece', name: 'Gece Okuması', bg: 'linear-gradient(135deg,#1d2742,#070912)', paper: '#23252d' },
  { id: 'okyanus', name: 'Okyanus', bg: 'linear-gradient(135deg,#0b4f6c,#36a7a0)', paper: '#f5fafb' },
  { id: 'orman', name: 'Orman', bg: 'linear-gradient(135deg,#3f6b3a,#13250f)', paper: '#f7f4e6' },
  { id: 'lavanta', name: 'Lavanta', bg: 'linear-gradient(135deg,#f6d5e8,#c3d7fb)', paper: '#fffdf8' },
];
const NOTE_COLORS = [
  { bg: 'rgba(255,196,0,.36)', line: '#e09b00' }, { bg: 'rgba(80,200,120,.33)', line: '#2f9e5b' },
  { bg: 'rgba(80,160,255,.32)', line: '#2f7de0' }, { bg: 'rgba(255,110,160,.32)', line: '#d9487c' }, { bg: 'rgba(160,110,255,.32)', line: '#7d4fe0' },
];
const FONTS = { serif: 'var(--font-serif)', sans: 'var(--font-sans)', round: 'var(--font-round)', hand: "'Caveat', 'Segoe Print', cursive", hand2: "'Patrick Hand', 'Segoe Print', cursive" };
const FONT_SCALE = { hand: 1.3, hand2: 1.08 };
const DEFAULTS = {
  board: false, focusBand: false, caption: false, ereader: false, wpm: 150, erGray: false,
  theme: 'atolye', paper: 'plain', cover: true, coverColor: '', volume: 1, sfx: 0.6, leaves: true,
  flipStyle: 'curl', flipSpeed: 1, sound: true, layout: 'auto', view3d: false, tilt: 30, spin: 0,
  fontFamily: 'serif', fontSize: 19, lineHeight: 1.6,
  ttsLang: 'auto', ttsEngine: 'ahenk', foreignVoice: 'piper', artColors: true, voiceTr: '', voiceEn: '', voiceDe: '', rate: 1, sentGap: 0.1, commaGap: 0.04, ahenkSteps: 0, follow: true,
};

/* ---------- kâğıt sesi (dosyasız, WebAudio ile üretilir) ---------- */
const Sound = {
  ctx: null, noise: null,
  play(kind, on) {
    if (!on) return;
    try {
      if (!this.ctx) {
        this.ctx = new (window.AudioContext || window.webkitAudioContext)();
        const len = this.ctx.sampleRate * 0.6; const b = this.ctx.createBuffer(1, len, this.ctx.sampleRate); const d = b.getChannelData(0);
        let last = 0; for (let i = 0; i < len; i++) { last = 0.82 * last + 0.18 * (Math.random() * 2 - 1); d[i] = last; }
        this.noise = b;
      }
      const c = this.ctx; if (c.state === 'suspended') c.resume();
      const src = c.createBufferSource(); src.buffer = this.noise;
      const f = c.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 0.9;
      const g = c.createGain(); const t = c.currentTime;
      const dur = kind === 'end' ? 0.09 : 0.42;
      f.frequency.setValueAtTime(kind === 'end' ? 1400 : 700, t); f.frequency.exponentialRampToValueAtTime(kind === 'end' ? 500 : 3200, t + dur);
      const vol = typeof on === 'number' ? on : 1;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, (kind === 'end' ? 0.5 : 0.35) * vol * 1.4), t + dur * 0.25); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(f); f.connect(g); g.connect(c.destination); src.start(t, Math.random() * 0.1); src.stop(t + dur + 0.05);
    } catch {}
  },
};

const App = {
  settings: { ...DEFAULTS },
  doc: null, meta: null, notes: [], tabs: [], ink: new Map(), toc: [], drawing: false, sel: null, readG: null, sentSpans: [], sentRange: null, userNavAt: 0,

  /* ======================= başlangıç ======================= */
  init() {
    try { Object.assign(this.settings, JSON.parse(localStorage.getItem('yaprak-settings') || '{}')); } catch {}
    if ((this.settings.v || 0) < 2) this.settings.ttsEngine = 'ahenk';
    if ((this.settings.v || 0) < 3) { this.settings.theme = 'atolye'; this.settings.cover = true; }
    if ((this.settings.v || 0) < 4 && this.settings.ahenkSteps === 16) this.settings.ahenkSteps = 0;
    if ((this.settings.v || 0) < 5 && this.settings.ttsLang === 'tr') this.settings.ttsLang = 'auto';
    this.settings.v = 5; this.save();
    this.reader = new Reader(this);
    this.book = new Book($('#stage'), {
      createPage: (i) => this.createPage(i),
      onChange: () => this.onPageChange(),
      onZoom: (z, S) => this.onZoom(z, S),
      onFlipStart: () => { Sound.play('start', this.settings.sound && this.settings.sfx); if (!this._followFlip) this.userNavAt = Date.now(); this._followFlip = false; this.closePopover(); },
      onFlipEnd: () => { Sound.play('end', this.settings.sound && this.settings.sfx); if (this.readG != null) Focus.word(this.readG, this.spanOf(this.readG)); },
      createSpecial: (ii) => (ii === 0 ? makeCoverPage(this.meta ? this.meta.name : '', 'YAPRAK · SESLİ DEFTER') : makeTocEndpaper(this.meta ? this.meta.name : '', this.toc, (p) => { this.userNavAt = Date.now(); this.book.goTo(p); })),
      onWordTap: (w, e) => this.onWordTap(w, e),
      onBlankTap: (e) => {
        const open = $('#popover').classList.contains('open'); this.closePopover(); this.clearSel();
        if (open) return;
        if (this.settings.ereader) {
          this.userNavAt = Date.now();
          if (e.clientX < innerWidth * 0.3) this.book.prev(); else if (e.clientX > innerWidth * 0.7) this.book.next(); else document.body.classList.toggle('er-bars');
          return;
        }
        if (this.settings.board) { this.userNavAt = Date.now(); if (e.clientX < innerWidth / 2) this.book.prev(); else this.book.next(); return; }
        if (this.fs) this.fs.toggleBars();
      },
      onSelectStart: (w) => this.selStart(w),
      onSelectMove: (w) => this.selMove(w),
      onSelectEnd: (e) => this.selEnd(e),
      onSelectCancel: () => this.clearSel(),
    });
    this.desk = setupDesk($('#stage'));
    this.applySettings(true);
    this.fs = setupFullscreen(this.book, [$('#btnFull'), $('#btnFullTop')]);
    this.buildSettingsUI();
    this.bindUI();
    this.setupBarPops();
    Focus.init($('#stage'));
    Sleep.init(this.reader, (m, ms) => this.toast(m, ms));
    Editor.bind();
    this.initDraw();
    this.initTools();
    $('#btnEreader').onclick = () => this.setEreader(!this.settings.ereader);
    $('#aaWpm').oninput = (e) => { this.settings.wpm = +e.target.value; $('#aaWpmV').textContent = this.settings.wpm + ' k/dk'; this.updateEr(); };
    $('#aaWpm').onchange = () => this.save();
    $('#aaArt').onchange = (e) => { this.settings.artColors = e.target.checked; this.save(); this.redecorateAll(); };
    $('#aaGray').onchange = (e) => { this.settings.erGray = e.target.checked; this.save(); document.body.classList.toggle('er-gray', this.settings.erGray); };
    document.body.classList.toggle('ereader', !!this.settings.ereader); document.body.classList.toggle('er-gray', !!this.settings.erGray);
    $('#btnEreader').classList.toggle('on', !!this.settings.ereader);
    this.reader.ahenk.on(() => this.renderAhenk());
    this.renderAhenk();
    if ('speechSynthesis' in window) { Voices.load(); this.fillVoices(); speechSynthesis.onvoiceschanged = () => { Voices.load(); this.fillVoices(); }; }
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    this.renderLibrary();
    const last = sessionStorage.getItem('yaprak-open');
    if (last) this.openDoc(last).catch(() => {});
  },
  save() { localStorage.setItem('yaprak-settings', JSON.stringify(this.settings)); },
  applySettings(first) {
    const s = this.settings;
    document.body.dataset.theme = s.theme;
    const meta = document.querySelector('meta[name=theme-color]');
    if (meta) meta.content = getComputedStyle(document.body).getPropertyValue('--cover').trim() || '#333';
    const b = this.book;
    b.style = s.ereader ? 'fade' : s.flipStyle; b.speed = s.flipSpeed; b.tilt = s.tilt; b.spin = s.spin;
    if (b.view3d !== s.view3d || first) { b.view3d = s.view3d; }
    if (b.layoutPref !== s.layout) { if (first) b.layoutPref = s.layout; else b.setLayout(s.layout); }
    if (this.doc) b.layout(); else b.applyBookTransform();
    $('#btn3d').classList.toggle('on', s.view3d);
    this.applyLook();
    this.updateLangBtn();
    this.updateLayoutBtn();
  },
  flowVars() {
    const s = this.settings;
    const size = Math.round(s.fontSize * (FONT_SCALE[s.fontFamily] || 1) * 10) / 10;
    return { '--flow-font': FONTS[s.fontFamily] || FONTS.serif, '--flow-size': size + 'px', '--flow-lh': String(s.lineHeight), '--rule-h': (Math.round(size * s.lineHeight * 100) / 100) + 'px', '--rule-top': '52px' };
  },
  paperClass(p) { return 'paper-' + (p || this.settings.paper || 'plain'); },
  // kâğıt çeşidi, kapak rengi, yaprak gölgeleri
  applyLook() {
    const s = this.settings, st = $('#stage');
    st.classList.remove('paper-plain', 'paper-lined', 'paper-grid', 'paper-dots');
    const lay = this.doc && this.doc.kind === 'flow' ? this.doc : null;
    st.classList.add(this.paperClass(lay && lay.paper ? lay.paper : s.paper));
    const v = lay ? lay.vars : this.flowVars();
    st.style.setProperty('--rule-h', v['--rule-h']); st.style.setProperty('--rule-top', v['--rule-top']);
    if (s.coverColor) document.body.style.setProperty('--cover-color', s.coverColor); else document.body.style.removeProperty('--cover-color');
    st.classList.toggle('leafs-on', !!s.leaves);
    st.classList.toggle('hand', /^hand/.test(s.fontFamily));
  },

  /* ======================= arayüz bağlantıları ======================= */
  bindUI() {
    $('#btnLibrary').onclick = () => this.showLibrary();
    $('#btnSettings').onclick = () => this.toggleDrawer('settings');
    $('#btnNotes').onclick = () => this.toggleDrawer('notes');
    $('#btnSearch').onclick = () => this.toggleDrawer('search');
    $('#btnExport').onclick = () => { if (this.meta) Exporter.open(this.meta); };
    $('#drawerClose').onclick = () => this.closeDrawer();
    $('#fileInput').onchange = (e) => { this.importFiles(Array.from(e.target.files)); e.target.value = ''; };
    $('#btnSample').onclick = () => this.addSample();
    $('#btnWrite').onclick = () => Editor.open();
    $('#btnEditDoc').onclick = () => { if (this.meta && this.meta.kind === 'flow') { this.saveProgress(true); Editor.open(this.meta.id); } };
    $('#libSearch').oninput = () => this.renderLibrary();
    const dz = $('#libraryView');
    dz.addEventListener('dragover', (e) => { e.preventDefault(); $('#dropZone').classList.add('over'); });
    dz.addEventListener('dragleave', (e) => { if (!dz.contains(e.relatedTarget)) $('#dropZone').classList.remove('over'); });
    dz.addEventListener('drop', (e) => { e.preventDefault(); $('#dropZone').classList.remove('over'); this.importFiles(Array.from(e.dataTransfer.files)); });
    // okuyucu çubuğu
    const nav = (f) => () => { this.userNavAt = Date.now(); f(); };
    $('#btnNext').onclick = nav(() => this.book.next()); $('#btnPrev').onclick = nav(() => this.book.prev());
    $('#navNext').onclick = nav(() => this.book.next()); $('#navPrev').onclick = nav(() => this.book.prev());
    $('#btnFirst').onclick = nav(() => this.book.goTo(0));
    $('#pageSlider').oninput = (e) => { $('#pageInput').value = e.target.value; };
    $('#pageSlider').onchange = (e) => { this.userNavAt = Date.now(); this.book.goTo(+e.target.value - 1); };
    $('#pageInput').onkeydown = (e) => { if (e.key === 'Enter') { const n = parseInt(e.target.value, 10); if (n) { this.userNavAt = Date.now(); this.book.goTo(n - 1); } e.target.blur(); } };
    $('#btnZoomIn').onclick = () => this.book.zoomAt(1.25);
    $('#btnZoomOut').onclick = () => this.book.zoomAt(0.8);
    $('#btnFit').onclick = () => this.book.resetZoom();
    $('#btnLayout').onclick = () => {
      const cur = this.book.mode;
      this.settings.layout = cur === 'double' ? 'single' : 'double'; this.save(); this.book.setLayout(this.settings.layout); this.updateLayoutBtn(); this.syncSettingsUI();
      this.fs.lock(this.settings.layout); this.toast(this.settings.layout === 'double' ? 'Yatay görünüm: çift sayfa' : 'Dikey görünüm: tek sayfa', 1800);
    };
    $('#btn3d').onclick = () => { this.settings.view3d = !this.settings.view3d; if (this.settings.view3d && this.settings.flipStyle === 'curl' && !this._styleChosen) this.settings.flipStyle = 'leaf'; this.save(); this.applySettings(); this.syncSettingsUI(); };
    $('#btnPlay').onclick = () => this.playPause();
    $('#btnStop').onclick = () => this.reader.stop();
    this.setupLangPop();
    // notlar / arama
    $('#notesFilter').oninput = () => this.renderNotes();
    $('#btnExportNotes').onclick = () => this.exportNotes();
    $('#btnDoSearch').onclick = () => this.search($('#searchInput').value);
    $('#searchInput').onkeydown = (e) => { if (e.key === 'Enter') this.search(e.target.value); };
    // not penceresi
    $('#noteCancel').onclick = () => this.closeModal();
    $('#noteSave').onclick = () => this.saveNote();
    $('#noteDelete').onclick = () => { if (this.editing && this.editing.id) this.deleteNote(this.editing.id); this.closeModal(); };
    $('#modal').onclick = (e) => { if (e.target.id === 'modal') this.closeModal(); };
    const cols = $('#noteColors');
    NOTE_COLORS.forEach((c, i) => { const b = document.createElement('button'); b.style.background = c.line; b.title = 'Renk ' + (i + 1); b.onclick = () => { this.editing.color = i; $$('button', cols).forEach((x, j) => x.classList.toggle('on', j === i)); }; cols.appendChild(b); });
    // genel
    document.addEventListener('pointerdown', (e) => { if (!e.target.closest('#popover') && !e.target.closest('#stage')) this.closePopover(); });
    window.addEventListener('resize', () => { clearTimeout(this._rs); this._rs = setTimeout(() => this.doc && this.book.layout(), 120); });
    document.addEventListener('keydown', (e) => this.onKey(e));
    window.addEventListener('beforeunload', () => this.saveProgress(true));
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.saveProgress(true); });
  },
  /* ======================= okuma modu (okuma tableti) ======================= */
  setEreader(on) {
    const s = this.settings;
    s.ereader = on; this.save();
    document.body.classList.toggle('ereader', on); document.body.classList.remove('er-bars');
    $('#btnEreader').classList.toggle('on', on);
    $('#btnEreader span').textContent = on ? 'Okuma modundan çık' : 'Okuma modu';
    if (on && s.board) this.setBoard(false);
    this.book.style = on ? 'fade' : s.flipStyle;
    if (this.doc) this.book.setCover(s.cover && !on);
    this.applyLook(); this.book.layout(); this.updateEr();
    if (on) this.toast('Okuma modu: sağ kenara dokun → ileri, sol kenara → geri, ortaya → menü.', 4000);
  },
  fmtMin(m) {
    if (m < 1) return "1 dk'dan az";
    m = Math.round(m);
    return m >= 60 ? `${Math.floor(m / 60)} sa ${m % 60} dk` : `${m} dk`;
  },
  async updateEr() {
    if (!this.settings.ereader || !this.doc) return;
    const doc = this.doc, wpm = this.settings.wpm || 150;
    const vis = this.book.visible(); const p = vis.length ? vis[0] : 0, pLast = vis.length ? vis[vis.length - 1] : 0;
    const ch = [...this.toc].reverse().find((t) => t.page < p) || this.toc.find((t) => t.page === p);
    $('#erTop .er-ch').textContent = ch ? ch.text : (this.meta ? this.meta.name : '');
    let pct, leftBook, leftCh;
    if (doc.kind === 'flow') {
      const g = doc.firstG(p), total = doc.total || 1;
      pct = Math.round((doc.firstG(Math.min(pLast + 1, doc.pageCount - 1)) / total) * 100);
      if (pLast >= doc.pageCount - 1) pct = 100;
      leftBook = (total - g) / wpm;
      const next = this.toc.find((t) => t.page > p);
      leftCh = ((next ? (next.g ?? doc.firstG(next.page)) : total) - g) / wpm;
    } else {
      pct = Math.round(((pLast + 1) / doc.pageCount) * 100);
      const avg = (this._avgPdfWords = this._avgPdfWords || 220);
      leftBook = ((doc.pageCount - p) * avg) / wpm;
      const next = this.toc.find((t) => t.page > p);
      leftCh = (((next ? next.page : doc.pageCount) - p) * avg) / wpm;
      doc.words(p).then((w) => { if (w.length > 20) this._avgPdfWords = Math.round(0.8 * (this._avgPdfWords || 220) + 0.2 * w.length); }).catch(() => {});
    }
    $('#erTop .er-pct').textContent = `%${pct}`;
    $('#erBottom .er-pos').textContent = vis.length > 1 ? `Sayfa ${p + 1}-${pLast + 1} / ${doc.pageCount}` : `Sayfa ${p + 1} / ${doc.pageCount}`;
    $('#erBottom .er-left').textContent = innerWidth < 560 ? `${ch ? 'Bölüm ' + this.fmtMin(leftCh) + ' · ' : ''}Kitap ${this.fmtMin(leftBook)}` : `${ch ? 'Bölümde ' + this.fmtMin(leftCh) + ' · ' : ''}Kitapta ${this.fmtMin(leftBook)} kaldı`;
    if (innerWidth < 560 && vis.length < 2) $('#erBottom .er-pos').textContent = `${p + 1} / ${doc.pageCount}`;
    $('#erProg i').style.width = pct + '%';
  },

  /* ======================= kalemle çizim ======================= */
  initDraw() {
    const PEN = ['#1f2937', '#1d4ed8', '#c0392b', '#15803d', '#7c3aed', '#ea580c'];
    const HL = ['#ffe066', '#8ef0a7', '#ff9ad5', '#8fd3ff', '#ffbe76'];
    this.dtool = 'pen'; this.dcolor = PEN[1]; this.dw = 4; this.dundo = [];
    const paint = () => {
      const list = this.dtool === 'hl' ? HL : PEN;
      if (!list.includes(this.dcolor)) this.dcolor = list[0];
      const box = $('#drawColors'); box.replaceChildren();
      for (const c of list) { const b = document.createElement('button'); b.style.background = c; b.className = c === this.dcolor ? 'on' : ''; b.onclick = () => { this.dcolor = c; paint(); }; box.appendChild(b); }
      $$('#drawBar [data-tool]').forEach((b) => b.classList.toggle('on', b.dataset.tool === this.dtool));
      $$('#drawBar [data-w]').forEach((b) => b.classList.toggle('on', +b.dataset.w === this.dw));
      $('#stage').classList.toggle('erasing', this.dtool === 'er');
    };
    $$('#drawBar [data-tool]').forEach((b) => { b.onclick = () => { this.dtool = b.dataset.tool; paint(); }; });
    $$('#drawBar [data-w]').forEach((b) => { b.onclick = () => { this.dw = +b.dataset.w; paint(); }; });
    $('#drawDone').onclick = () => this.toggleDraw(false);
    $('#drawUndo').onclick = () => {
      const u = this.dundo.pop(); if (!u) return;
      this.ink.set(u.p, u.before); this.saveInk(u.p); this.repaintInk(u.p);
    };
    $('#drawClear').onclick = () => {
      const vis = this.book.visible(); if (!vis.some((p) => (this.ink.get(p) || []).length)) return;
      if (!confirm('Görünen sayfalardaki çizimler silinsin mi?')) return;
      for (const p of vis) { this.dundo.push({ p, before: this.ink.get(p) || [] }); this.ink.set(p, []); this.saveInk(p); this.repaintInk(p); }
    };
    $('#btnPen').onclick = () => this.toggleDraw();
    paint();
    const st = $('#stage');
    const pt = (pg, e) => { const r = pg.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * this.doc.W, y: ((e.clientY - r.top) / r.height) * this.doc.H }; };
    const erase = (p, x, y) => {
      const arr = this.ink.get(p) || []; const hit = Ink.hit(arr, x, y, 12);
      if (!hit.length) return;
      this.dundo.push({ p, before: arr });
      this.ink.set(p, arr.filter((_, i) => !hit.includes(i))); this.repaintInk(p); this.saveInk(p);
    };
    st.addEventListener('pointerdown', (e) => {
      if (!this.drawing || e.button === 2) return;
      if (e.target.closest('#drawBar, .nav-arrow, .tab')) return;
      e.stopImmediatePropagation(); e.preventDefault();
      const pg = e.target.closest('.page');
      if (!pg || pg.dataset.index == null || !this.doc) return;
      try { st.setPointerCapture(e.pointerId); } catch {}
      const p = +pg.dataset.index, q = pt(pg, e);
      if (this.dtool === 'er') { this.dg = { p, pg, er: true, id: e.pointerId }; erase(p, q.x, q.y); return; }
      const sk = { t: this.dtool === 'hl' ? 'hl' : 'pen', c: this.dcolor, w: this.dtool === 'hl' ? this.dw * 4.5 : this.dw, p: [+q.x.toFixed(1), +q.y.toFixed(1)] };
      const el = Ink.strokeEl(sk); Ink.svgOf(pg, this.doc.W, this.doc.H).appendChild(el);
      this.dg = { p, pg, sk, el, id: e.pointerId };
    }, true);
    window.addEventListener('pointermove', (e) => {
      const g = this.dg; if (!g || e.pointerId !== g.id) return;
      const q = pt(g.pg, e);
      if (g.er) { erase(g.p, q.x, q.y); return; }
      const a = g.sk.p; if (Math.hypot(q.x - a[a.length - 2], q.y - a[a.length - 1]) < 1.5) return;
      a.push(+q.x.toFixed(1), +q.y.toFixed(1)); g.el.setAttribute('d', Ink.path(a));
    });
    const end = (e) => {
      const g = this.dg; if (!g || e.pointerId !== g.id) return;
      this.dg = null;
      if (g.er) return;
      const before = this.ink.get(g.p) || [];
      this.dundo.push({ p: g.p, before });
      this.ink.set(g.p, [...before, g.sk]); this.saveInk(g.p);
    };
    window.addEventListener('pointerup', end); window.addEventListener('pointercancel', end);
  },
  repaintInk(p) { const el = this.book.cache.get(p); if (el && this.doc) Ink.render(el, this.ink.get(p), this.doc.W, this.doc.H); },
  saveInk(p) {
    if (!this.meta) return;
    const id = this.meta.id; this._inkT = this._inkT || {};
    clearTimeout(this._inkT[p]);
    this._inkT[p] = setTimeout(() => DB.put('ink', { id: id + '|' + p, docId: id, page: p, strokes: this.ink.get(p) || [] }).catch(() => {}), 400);
  },
  toggleDraw(on) {
    const v = on ?? !this.drawing;
    if (v && !this.doc) return;
    this.drawing = v; this.book.locked = v;
    if (v) { this.book.cancelFlip(); this.closePopover(); this.clearSel(); if (this.book.zoom > 1.05) this.toast('İpucu: Yakınlaştırınca daha ince çizebilirsin.', 2500); else this.toast('Kalem açık: sayfanın üzerine çiz. Bitince "Bitti"ye bas.', 3000); }
    $('#drawBar').classList.toggle('open', v); $('#btnPen').classList.toggle('on', v); $('#stage').classList.toggle('drawing', v);
  },

  /* ======================= araçlar: sekme, içindekiler, küçük resimler, tahta ======================= */
  initTools() {
    $('#mTab').onclick = () => { $('#popMore').classList.remove('open'); this.addTab(); };
    $('#mToc').onclick = () => { $('#popMore').classList.remove('open'); this.toggleDrawer('toc', true); };
    $('#mThumbs').onclick = () => { $('#popMore').classList.remove('open'); this.toggleThumbs(); };
    $('#mPen').onclick = () => { $('#popMore').classList.remove('open'); this.toggleDraw(true); };
    $('#mAudio').onclick = () => { $('#popMore').classList.remove('open'); AudioBook.open(); };
    $('#mBoard').onchange = (e) => this.setBoard(e.target.checked);
    $('#mFocus').onchange = (e) => { this.settings.focusBand = e.target.checked; this.save(); this.applyBoard(); };
    $('#mCap').onchange = (e) => { this.settings.caption = e.target.checked; this.save(); this.applyBoard(); };
    $$('#sleepChips button').forEach((b) => { b.onclick = () => { Sleep.start(+b.dataset.m); $$('#sleepChips button').forEach((x) => x.classList.toggle('on', x === b)); }; });
    $('#btnDim').onclick = () => { $('#popVol').classList.remove('open'); Sleep.setDim(true); };
    this.applyBoard();
  },
  setBoard(on) {
    const s = this.settings;
    s.board = on; if (on) { s.focusBand = true; s.caption = true; }
    this.save(); this.applyBoard();
    if (on) { if (this.fs && !this.fs.on()) this.fs.toggle(); this.toast('Tahta modu: sayfanın sağına dokun → ileri, soluna dokun → geri.', 4000); }
  },
  applyBoard() {
    const s = this.settings;
    document.body.classList.toggle('tahta', !!s.board);
    Focus.set(!!s.focusBand, !!s.caption);
    if ($('#mBoard')) { $('#mBoard').checked = !!s.board; $('#mFocus').checked = !!s.focusBand; $('#mCap').checked = !!s.caption; }
    setTimeout(() => this.book.layout(), 50);
  },
  async addTab() {
    if (!this.doc) return;
    const p = this.book.shownPage();
    const label = prompt('Sekmenin adı (kısa):', `Sayfa ${p + 1}`);
    if (label === null) return;
    const t = { id: uid(), docId: this.meta.id, page: p, label: label.trim().slice(0, 14) || String(p + 1), color: Tabs.COLORS[this.tabs.length % Tabs.COLORS.length], created: Date.now() };
    await DB.put('tabs', t); this.tabs.push(t);
    this.renderTabs(); this.renderTabList(); this.toast('Sekme eklendi.');
  },
  renderTabs() {
    if (!this.doc) { this.book.tabLayer.replaceChildren(); return; }
    Tabs.render(this.book, this.book.tabLayer, this.tabs, (p) => { this.userNavAt = Date.now(); this.book.goTo(p); });
  },
  renderTabList() {
    const box = $('#tabsList'); if (!box) return; box.replaceChildren();
    if (!this.tabs.length) { box.innerHTML = '<p class="hint">Henüz sekme yok. Alttaki ⋯ düğmesinden "Bu sayfaya sekme ekle".</p>'; return; }
    for (const t of [...this.tabs].sort((a, b) => a.page - b.page)) {
      const d = document.createElement('div'); d.className = 'note-item'; d.style.setProperty('--nc', t.color);
      d.innerHTML = `<div class="tx"></div><div class="ft"><span>Sayfa ${t.page + 1}</span><button data-a="go" title="Git"><svg class="i"><use href="#i-go"/></svg></button><button data-a="ren" title="Adını değiştir"><svg class="i"><use href="#i-edit"/></svg></button><button data-a="del" title="Sil"><svg class="i"><use href="#i-trash"/></svg></button></div>`;
      $('.tx', d).textContent = '🏷 ' + t.label;
      d.onclick = async (e) => {
        const a = (e.target.closest('[data-a]') || {}).dataset?.a || 'go';
        if (a === 'del') { await DB.del('tabs', t.id); this.tabs = this.tabs.filter((x) => x.id !== t.id); }
        else if (a === 'ren') { const n = prompt('Sekmenin adı:', t.label); if (n === null) return; t.label = n.trim().slice(0, 14) || t.label; await DB.put('tabs', t); }
        else { this.userNavAt = Date.now(); this.book.goTo(t.page); if (innerWidth < 600) this.closeDrawer(); return; }
        this.renderTabs(); this.renderTabList();
      };
      box.appendChild(d);
    }
  },
  renderToc() {
    const box = $('#tocList'); if (!box) return; box.replaceChildren();
    if (!this.toc.length) { box.innerHTML = `<p class="hint">${this.doc && this.doc.kind === 'pdf' ? 'Bu PDF\'te içindekiler bilgisi yok.' : 'Belgede başlık bulunamadı. Kendi defterinde "Başlık 1/2/3" kullanırsan içindekiler kendiliğinden oluşur.'}</p>`; return; }
    for (const t of this.toc) {
      const b = document.createElement('button'); b.className = 'toc-row l' + Math.min(3, t.level || 1);
      b.innerHTML = '<span></span><b></b>'; b.firstChild.textContent = t.text; b.lastChild.textContent = t.page + 1;
      b.onclick = () => { this.userNavAt = Date.now(); this.book.goTo(t.page); if (innerWidth < 600) this.closeDrawer(); };
      box.appendChild(b);
    }
  },
  toggleThumbs() {
    const strip = $('#thumbs');
    const open = !strip.classList.contains('open');
    strip.classList.toggle('open', open);
    if (open && this.doc && this._thumbsFor !== this.doc) {
      this._thumbsFor = this.doc;
      const doc = this.doc;
      this.thumbCtl = setupThumbs(strip, doc.pageCount, (i, box) => {
        if (doc.kind === 'pdf') doc.thumbInto(i, box).catch(() => {});
        else flowThumb(doc.pages[i], doc.vars, doc.W, doc.H, box, this.paperClass(doc.paper));
      }, (i) => { this.userNavAt = Date.now(); this.book.goTo(i); });
    }
    if (open && this.thumbCtl) setTimeout(() => this.thumbCtl.mark(this.book.visible()), 50);
  },

  /* ======================= ses ve Aa panelleri ======================= */
  setupBarPops() {
    const s = this.settings;
    const pops = { btnVol: $('#popVol'), btnAa: $('#popAa'), btnMore: $('#popMore') };
    const place = (btn, pop) => {
      const r = btn.getBoundingClientRect();
      pop.style.left = Math.max(8, Math.min(innerWidth - pop.offsetWidth - 8, r.left + r.width / 2 - pop.offsetWidth / 2)) + 'px';
    };
    for (const [id, pop] of Object.entries(pops)) {
      $('#' + id).onclick = (e) => {
        e.stopPropagation();
        const open = !pop.classList.contains('open');
        Object.values(pops).forEach((p) => p.classList.remove('open'));
        if (open) { this.syncPops(); pop.classList.add('open'); place($('#' + id), pop); if (this.fs) this.fs.showBars(); }
      };
    }
    document.addEventListener('pointerdown', (e) => { if (!e.target.closest('.bar-pop') && !e.target.closest('#btnVol,#btnAa,#btnMore')) Object.values(pops).forEach((p) => p.classList.remove('open')); });
    // ses
    $('#volRange').oninput = (e) => { s.volume = +e.target.value; $('#volVal').textContent = Math.round(s.volume * 100) + '%'; this.reader.setVolume(s.volume); $('#btnVol').classList.toggle('muted', s.volume === 0); };
    $('#volRange').onchange = () => { this.save(); if (this.reader.state === 'playing' && this.reader.engine === 'web') { const g = this.reader.lastG; this.reader.start(g ?? 0, this.reader.endG); } };
    $('#sfxRange').oninput = (e) => { s.sfx = +e.target.value; s.sound = s.sfx > 0; $('#sfxVal').textContent = Math.round(s.sfx * 100) + '%'; };
    $('#sfxRange').onchange = () => { this.save(); Sound.play('end', s.sfx); this.syncSettingsUI(); };
    // yazı boyutu
    const size = (d) => {
      if (this.doc && this.doc.kind === 'pdf') { this.book.zoomAt(d > 0 ? 1.15 : 1 / 1.15); return; }
      s.fontSize = clamp(s.fontSize + d, 12, 40); $('#aaSize').textContent = s.fontSize; this.save(); this.syncSettingsUI();
      clearTimeout(this._rl); this._rl = setTimeout(() => this.relayout(), 450);
    };
    $('#aaMinus').onclick = () => size(-1); $('#aaPlus').onclick = () => size(1);
    $$('#aaFont button').forEach((b) => { b.onclick = () => { s.fontFamily = b.dataset.v; this.save(); this.syncPops(); this.syncSettingsUI(); this.relayout(); }; });
    $$('#aaPaper button').forEach((b) => { b.onclick = () => { this.setPaper(b.dataset.v); }; });
    $('#aaCover').onchange = (e) => this.setCover(e.target.checked);
    $('#aaLeaves').onchange = (e) => { s.leaves = e.target.checked; this.save(); this.applyLook(); this.syncSettingsUI(); };
    $('#aa3d').onchange = (e) => { s.view3d = e.target.checked; if (s.view3d && !this._styleChosen) s.flipStyle = 'leaf'; this.save(); this.applySettings(); this.syncSettingsUI(); };
    this.buildSwatches($('#aaColors')); this.buildSwatches($('#setColors'));
  },
  buildSwatches(box) {
    box.replaceChildren();
    const cur = this.settings.coverColor;
    for (const c of COVER_COLORS) {
      const b = document.createElement('button'); b.style.background = c; b.title = c; b.dataset.c = c;
      b.onclick = () => this.setCoverColor(c); box.appendChild(b);
    }
    const inp = document.createElement('input'); inp.type = 'color'; inp.title = 'İstediğin renk';
    inp.value = cur || '#3f4ea3';
    inp.oninput = () => this.setCoverColor(inp.value, true);
    box.appendChild(inp);
  },
  setCoverColor(c, live) {
    this.settings.coverColor = c; this.save(); this.applyLook();
    for (const box of [$('#aaColors'), $('#setColors')]) {
      $$('button', box).forEach((b) => b.classList.toggle('on', b.dataset.c === c));
      if (!live) { const i = $('input', box); if (i) i.value = c; }
    }
  },
  setCover(on) {
    this.settings.cover = on; this.save();
    if (this.doc && !this.settings.ereader) this.book.setCover(on);
    this.syncPops(); this.syncSettingsUI();
  },
  async setPaper(p) {
    const s = this.settings, before = s.paper;
    s.paper = p; this.save(); this.syncPops(); this.syncSettingsUI();
    const ruled = (x) => x === 'lined' || x === 'grid';
    if (this.doc && this.doc.kind === 'flow' && ruled(before) !== ruled(p)) await this.relayout();
    else { if (this.doc && this.doc.kind === 'flow') this.doc.paper = p; this.applyLook(); }
    if (this.doc && this.doc.kind === 'pdf') this.toast('Sayfa çeşidi TXT ve DOCX belgelerinde görünür.', 2500);
  },
  syncPops() {
    const s = this.settings;
    $('#aaWpm').value = s.wpm; $('#aaWpmV').textContent = s.wpm + ' k/dk'; $('#aaGray').checked = !!s.erGray; $('#aaArt').checked = s.artColors !== false;
    $('#volRange').value = s.volume; $('#volVal').textContent = Math.round(s.volume * 100) + '%';
    $('#sfxRange').value = s.sound ? s.sfx : 0; $('#sfxVal').textContent = Math.round((s.sound ? s.sfx : 0) * 100) + '%';
    $('#aaSize').textContent = this.doc && this.doc.kind === 'pdf' ? Math.round(this.book.zoom * 100) + '%' : s.fontSize;
    $$('#aaFont button').forEach((b) => b.classList.toggle('on', b.dataset.v === s.fontFamily));
    $$('#aaPaper button').forEach((b) => b.classList.toggle('on', b.dataset.v === s.paper));
    $('#aaCover').checked = !!s.cover; $('#aaLeaves').checked = !!s.leaves; $('#aa3d').checked = !!s.view3d;
    $('#aaLeavesRow').style.display = s.theme === 'atolye' ? '' : 'none';
    for (const box of [$('#aaColors'), $('#setColors')]) $$('button', box).forEach((b) => b.classList.toggle('on', b.dataset.c === s.coverColor));
  },
  onKey(e) {
    const tag = (e.target.tagName || '').toLowerCase();
    if (e.key === 'Escape') { if (this.settings.ereader && this.doc) { if (document.body.classList.contains('er-bars')) document.body.classList.remove('er-bars'); else this.setEreader(false); } if (this.drawing) this.toggleDraw(false); Sleep.setDim(false); $('#exportModal').classList.remove('open'); this.closePopover(); this.closeModal(); this.closeDrawer(); this.clearSel(); return; }
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f' && this.doc) { e.preventDefault(); this.toggleDrawer('search', true); setTimeout(() => $('#searchInput').focus(), 50); return; }
    if (!this.doc || !$('#readerView').classList.contains('active') || $('#modal').classList.contains('open')) return;
    const k = e.key;
    if (k === 'ArrowRight' || k === 'PageDown') { e.preventDefault(); this.userNavAt = Date.now(); this.book.next(); }
    else if (k === 'ArrowLeft' || k === 'PageUp') { e.preventDefault(); this.userNavAt = Date.now(); this.book.prev(); }
    else if (k === 'Home') this.book.goTo(0);
    else if (k === 'End') this.book.goTo(this.doc.pageCount - 1);
    else if (k === ' ') { e.preventDefault(); this.playPause(); }
    else if (k === '+' || k === '=') this.book.zoomAt(1.2);
    else if (k === '-' || k === '_') this.book.zoomAt(1 / 1.2);
    else if (k === '0') this.book.resetZoom();
    else if (k === 'f' || k === 'F') this.fs.toggle();
    else if (k === 'k' || k === 'K') this.toggleDraw();
  },
  toast(msg, ms = 3200) {
    const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg; $('#toasts').appendChild(t);
    setTimeout(() => { t.style.transition = 'opacity .4s'; t.style.opacity = '0'; setTimeout(() => t.remove(), 450); }, ms);
  },
  busy(on, text, frac) {
    $('#busy').classList.toggle('open', !!on);
    if (text != null) $('#busyText').textContent = text;
    $('#busyBar').style.width = frac != null ? Math.round(frac * 100) + '%' : '0';
  },

  /* ======================= kitaplık ======================= */
  async renderLibrary() {
    const q = ($('#libSearch').value || '').toLocaleLowerCase('tr');
    const docs = (await DB.all('docs')).sort((a, b) => (b.opened || b.added) - (a.opened || a.added));
    const grid = $('#libGrid'); grid.replaceChildren();
    const list = docs.filter((d) => !q || d.name.toLocaleLowerCase('tr').includes(q));
    $('#libEmpty').classList.toggle('hidden', docs.length > 0);
    for (const d of list) {
      const c = document.createElement('div'); c.className = 'book-card'; c.tabIndex = 0;
      const pct = d.pageCount ? Math.round(((d.lastPage || 0) + 1) / d.pageCount * 100) : 0;
      c.innerHTML = `<div class="cover"><span class="badge">${Importer.esc((d.ext || d.kind).toUpperCase())}</span>${d.pageCount ? `<div class="prog"><i style="width:${pct}%"></i></div>` : ''}</div>
        <div class="card-actions">${d.kind === 'flow' ? '<button data-a="edit" title="Düzenle"><svg class="i"><use href="#i-pen"/></svg></button>' : ''}<button data-a="export" title="Flipbook olarak dışa aktar"><svg class="i"><use href="#i-down"/></svg></button><button data-a="rename" title="Adını değiştir"><svg class="i"><use href="#i-edit"/></svg></button><button data-a="del" title="Sil"><svg class="i"><use href="#i-trash"/></svg></button></div>
        <h3></h3><div class="meta">${d.pageCount ? `${d.pageCount} sayfa · %${pct}` : 'Henüz açılmadı'}</div>`;
      $('.cover', c).style.backgroundImage = `url("${d.cover}")`;
      $('h3', c).textContent = d.name;
      c.onclick = (e) => {
        const a = e.target.closest('[data-a]');
        if (a && a.dataset.a === 'export') { e.stopPropagation(); Exporter.open(d); return; }
        if (a && a.dataset.a === 'edit') { e.stopPropagation(); Editor.open(d.id); return; }
        if (a && a.dataset.a === 'del') { e.stopPropagation(); this.deleteDoc(d); return; }
        if (a && a.dataset.a === 'rename') { e.stopPropagation(); const n = prompt('Yeni ad:', d.name); if (n && n.trim()) { d.name = n.trim(); DB.put('docs', d).then(() => this.renderLibrary()); } return; }
        this.openDoc(d.id);
      };
      c.onkeydown = (e) => { if (e.key === 'Enter') this.openDoc(d.id); };
      grid.appendChild(c);
    }
    if (navigator.storage && navigator.storage.estimate) navigator.storage.estimate().then((est) => { $('#storageInfo').textContent = `Kullanılan alan: ${(est.usage / 1048576).toFixed(1)} MB`; }).catch(() => {});
  },
  async importFiles(files) {
    files = files.filter((f) => Importer.kindOf(f.name));
    if (!files.length) { this.toast('Desteklenen dosya: TXT, MD, PDF, DOCX, PNG, JPG'); return; }
    let lastId = null, ok = 0;
    for (let k = 0; k < files.length; k++) {
      const f = files[k];
      this.busy(true, `Ekleniyor (${k + 1}/${files.length}): ${f.name}`, k / files.length);
      try {
        const res = await Importer.importFile(f);
        const id = uid(); const ext = (f.name.split('.').pop() || '').toLowerCase();
        const meta = { id, name: f.name.replace(/\.[^.]+$/, ''), ext, kind: res.kind, size: f.size, added: Date.now(), opened: 0, lastPage: 0, pageCount: 0 };
        if (res.kind === 'pdf') {
          const pd = await PdfDoc.open(meta, res.data);
          meta.pageCount = pd.pageCount; meta.cover = await pd.thumbnail(); pd.destroy();
          await DB.put('files', { id, data: res.data });
        } else {
          meta.cover = makeCover(meta.name, ext);
          await DB.put('files', { id, html: res.html });
        }
        await DB.put('docs', meta);
        lastId = id; ok++;
      } catch (e) { console.error(e); this.toast(`${f.name} eklenemedi: ${e.message || e}`, 6000); }
    }
    this.busy(false);
    await this.renderLibrary();
    if (ok) this.toast(`${ok} belge kitaplığa eklendi.`);
    if (ok === 1 && files.length === 1) this.openDoc(lastId);
  },
  async addSample() {
    const id = uid();
    await DB.put('files', { id, html: Importer.sampleHtml() });
    await DB.put('docs', { id, name: 'Yaprak Tanıtım Defteri', ext: 'örnek', kind: 'flow', size: 0, added: Date.now(), opened: 0, lastPage: 0, pageCount: 0, cover: makeCover('Yaprak Tanıtım Defteri', 'örnek') });
    await this.renderLibrary();
    this.openDoc(id);
  },
  async deleteDoc(d) {
    if (!confirm(`"${d.name}" silinsin mi? Notları da silinir.`)) return;
    await DB.del('docs', d.id); await DB.del('files', d.id); await DB.delRange('pages', d.id + '|', d.id + '|￿');
    for (const n of await DB.byIndex('notes', 'docId', d.id)) await DB.del('notes', n.id);
    for (const n of await DB.byIndex('ink', 'docId', d.id)) await DB.del('ink', n.id);
    for (const n of await DB.byIndex('tabs', 'docId', d.id)) await DB.del('tabs', n.id);
    this.renderLibrary(); this.toast('Belge silindi.');
  },
  showLibrary() {
    this.reader.stop();
    this.saveProgress(true);
    this.closeDrawer(); this.closePopover();
    if (this.doc) { this.doc.destroy(); this.doc = null; this.book.setDoc({ pageCount: 0, W: 600, H: 848, words: async () => [] }, 0); }
    this.meta = null; sessionStorage.removeItem('yaprak-open');
    $$('.view').forEach((v) => v.classList.remove('active')); $('#libraryView').classList.add('active');
    this.toggleDraw(false); $('#thumbs').classList.remove('open');
    $$('.reader-only').forEach((b) => b.classList.add('hidden'));
    document.body.classList.add('lib-open');
    $('#docTitle').textContent = '';
    this.renderLibrary();
  },

  /* ======================= belge açma ======================= */
  async openDoc(id) {
    const meta = await DB.get('docs', id);
    const file = await DB.get('files', id);
    if (!meta || !file) { sessionStorage.removeItem('yaprak-open'); return; }
    this.reader.stop();
    if (this.doc) this.doc.destroy();
    $$('.view').forEach((v) => v.classList.remove('active')); $('#readerView').classList.add('active');
    $$('.reader-only').forEach((b) => b.classList.remove('hidden'));
    document.body.classList.remove('lib-open');
    $$('.flow-only').forEach((b) => b.classList.toggle('hidden', meta.kind === 'pdf'));
    requestAnimationFrame(() => this.desk && this.desk.draw());
    $('#docTitle').textContent = meta.name;
    this.busy(true, 'Belge açılıyor…');
    try {
      let doc;
      if (meta.kind === 'pdf') {
        doc = await PdfDoc.open(meta, file.data);
        const st = $('#stage');
        doc.quality = clamp((devicePixelRatio || 1) * Math.min(st.clientWidth / (doc.W * 2), st.clientHeight / doc.H) * 1.1, 1, 3);
      } else { const lay = await this.getLayout(meta, file.html); doc = new FlowDoc(meta, lay); doc.paper = lay.paper; }
      this.doc = doc; this.meta = meta;
      meta.pageCount = doc.pageCount; meta.opened = Date.now();
      DB.put('docs', meta);
      this.notes = (await DB.byIndex('notes', 'docId', id)).sort((a, b) => a.g0 - b.g0);
      this.tabs = await DB.byIndex('tabs', 'docId', id);
      this.ink = new Map((await DB.byIndex('ink', 'docId', id)).map((r) => [r.page, r.strokes]));
      this.toc = doc.kind === 'flow' ? tocFromPages(doc.pages) : [];
      this._thumbsFor = null; $('#thumbs').classList.remove('open');
      if (doc.kind === 'pdf') doc.outline().then((t) => { if (this.doc === doc) { this.toc = t; this.book.refreshSpecial(); this.renderToc(); } });
      this.readG = null; this.sentRange = null; this.sentSpans = [];
      $('#pageSlider').max = doc.pageCount; $('#pageTotal').textContent = doc.pageCount;
      this.applyLook();
      this.book.setDoc(doc, meta.lastPage ? Math.min(meta.lastPage, doc.pageCount - 1) : (this.settings.ereader ? 0 : -1), this.settings.cover && !this.settings.ereader);
      sessionStorage.setItem('yaprak-open', id);
      // Türkçe okuma için Ahenk'i arka planda hazırla (ilk ▶'de beklemeyesin)
      const ah = this.reader.ahenk;
      if (this.langMode() !== 'de' && this.langMode() !== 'en' && this.settings.ttsEngine === 'ahenk' && ah.state === 'idle') setTimeout(() => ah.init().catch(() => {}), 1200);
      this._autoLangs = null; this.updateLangBtn(); setTimeout(() => this.scanLangs().then(() => {
        // Almanca/İngilizce varsa ilgili sesi de arkada hazırla
        if (this.langMode() === 'auto' && this.settings.ttsEngine === 'ahenk' && this.settings.foreignVoice !== 'web' && this._autoLangs) this._autoLangs.filter((l) => l !== 'tr').forEach((l) => setTimeout(() => this.reader.piper.voice(l).catch(() => {}), 2500));
      }), 600);
      this.renderNotes(); this.renderToc(); this.renderTabs();
      $('#searchList').replaceChildren(); $('#searchInfo').textContent = '';
    } catch (e) {
      console.error(e); this.toast('Belge açılamadı: ' + (e.message || e), 6000); this.showLibrary();
    } finally { this.busy(false); }
  },
  layoutKey(id) { const s = this.settings; const ruled = s.paper === 'lined' || s.paper === 'grid' ? 'ruled' : 'free'; return `${id}|${s.fontFamily}|${s.fontSize}|${s.lineHeight}|${ruled}|v2`; },
  async getLayout(meta, html) {
    const key = this.layoutKey(meta.id);
    const cached = await DB.get('pages', key);
    if (cached) { cached.paper = this.settings.paper; return cached; }
    this.busy(true, 'Sayfalar diziliyor…', 0);
    const vars = this.flowVars();
    const fam = this.settings.fontFamily;
    if (/^hand/.test(fam) && document.fonts) { try { await document.fonts.load(`20px ${fam === 'hand' ? 'Caveat' : '"Patrick Hand"'}`, 'Ağçşİı'); } catch {} }
    const paper = this.settings.paper;
    const lay = await Paginator.run(html, { vars, hostClass: this.paperClass(paper) + (/^hand/.test(fam) ? ' hand' : '') }, (f, n) => this.busy(true, `Sayfalar diziliyor… (${n} sayfa)`, f));
    lay.vars = vars; lay.paper = paper;
    try { await DB.delRange('pages', meta.id + '|', meta.id + '|￿'); await DB.put('pages', { key, ...lay }); } catch (e) { console.warn(e); }
    return lay;
  },
  async relayout() {
    if (!this.doc || this.doc.kind !== 'flow') return;
    const g = this.doc.firstG(this.book.shownPage()), wasCover = this.book.atCover();
    const file = await DB.get('files', this.meta.id);
    this.reader.stop();
    const lay = await this.getLayout(this.meta, file.html);
    this.busy(false);
    this.doc = new FlowDoc(this.meta, lay); this.doc.paper = lay.paper;
    this.toc = tocFromPages(this.doc.pages); this._thumbsFor = null; this.renderToc();
    $('#pageSlider').max = this.doc.pageCount; $('#pageTotal').textContent = this.doc.pageCount;
    this.applyLook();
    this.book.setDoc(this.doc, wasCover ? -1 : this.doc.pageOf(g), this.settings.cover && !this.settings.ereader);
    this.meta.pageCount = this.doc.pageCount; DB.put('docs', this.meta);
  },
  saveProgress(now) {
    if (!this.meta || !this.doc) return;
    clearTimeout(this._sp);
    const f = () => { if (!this.meta) return; this.meta.lastPage = this.book.shownPage(); DB.put('docs', this.meta).catch(() => {}); };
    if (now) f(); else this._sp = setTimeout(f, 800);
  },

  /* ======================= sayfalar ======================= */
  createPage(i) {
    const el = this.doc.createPage(i);
    el._ready.then(() => this.decorate(el));
    return el;
  },
  spansIn(el, g0, g1) {
    const sp = el._spans || []; if (!sp.length) return [];
    let lo = 0, hi = sp.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (+sp[m].dataset.g < g0) lo = m + 1; else hi = m; }
    const out = []; for (let k = lo; k < sp.length && +sp[k].dataset.g <= g1; k++) out.push(sp[k]);
    return out;
  },
  spanOf(g) {
    if (!this.doc) return null;
    const el = this.book.cache.get(this.doc.pageOf(g));
    return el ? this.spansIn(el, g, g)[0] || null : null;
  },
  decorate(el) {
    if (el.dataset.index != null && this.doc) Ink.render(el, this.ink.get(+el.dataset.index), this.doc.W, this.doc.H);
    // notlar
    for (const s of el.querySelectorAll('.w.noted')) { s.classList.remove('noted', 'note-end'); s.style.removeProperty('--note-c'); s.style.removeProperty('--note-line'); s.removeAttribute('title'); }
    for (const n of this.notes) {
      const sp = this.spansIn(el, n.g0, n.g1);
      const c = NOTE_COLORS[n.color || 0] || NOTE_COLORS[0];
      sp.forEach((s, k) => {
        s.classList.add('noted'); s.style.setProperty('--note-c', c.bg); s.style.setProperty('--note-line', c.line);
        if (n.text) s.title = n.text;
        if (k === sp.length - 1 && +s.dataset.g === n.g1 && n.text) s.classList.add('note-end');
      });
    }
    // okuma vurgusu
    if (this.sentRange) for (const s of this.spansIn(el, this.sentRange[0], this.sentRange[1])) { s.classList.add('reading-sent'); this.sentSpans.push(s); }
    if (this.readG != null) { const s = this.spansIn(el, this.readG, this.readG)[0]; if (s) { s.classList.add('reading'); this._readSpan = s; } }
    if (this.found) for (const s of el._spans || []) if (this.matches(s.textContent)) s.classList.add('found');
    this.colorArticles(el);
  },
  // Almanca artikelleri ve isimleri renklendir: der mavi, die kırmızı, das yeşil
  colorArticles(el) {
    const spans = el._spans || el.querySelectorAll('.w');
    for (const s of el.querySelectorAll('.w.art-m, .w.art-f, .w.art-n, .w.art-p')) s.classList.remove('art-m', 'art-f', 'art-n', 'art-p');
    if (this.settings.artColors === false) return;
    const langs = this.langOpts().langs;
    if (!langs.includes('de') && this.langMode() !== 'de') return;
    const list = Array.from(spans);
    const AR = { der: 'm', die: 'f', das: 'n', dem: 'm', den: 'm', des: 'm', ein: 'm', eine: 'f', einen: 'm', einem: 'm', einer: 'f', eines: 'm' };
    const sz = Sozluk.ready('de') ? Sozluk.map('de') : null;
    if (!sz && !this._szReq) { this._szReq = true; Sozluk.load('de').then(() => this.redecorateAll()).catch(() => {}); }
    for (let i = 0; i < list.length - 1; i++) {
      const a = list[i].textContent.replace(/[^\p{L}]/gu, '');
      const art = AR[a.toLowerCase()]; if (!art) continue;
      // artikelden sonra (araya en çok 2 sıfat girebilir) büyük harfle başlayan isim
      let j = i + 1, noun = null;
      for (; j < Math.min(list.length, i + 4); j++) { const t = list[j].textContent; if (/^\p{Lu}/u.test(t) && /\p{Ll}/u.test(t)) { noun = list[j]; break; } if (!/^\p{Ll}+[\p{L}]*[,]?$/u.test(t)) break; }
      if (!noun) continue;
      const nw = noun.textContent.replace(/[^\p{L}]/gu, '');
      let g = '';
      if (sz) { const e = sz.m.get(nw) || sz.m.get(nw.replace(/(en|n|e|es|s|er)$/, '')); if (e && e.g && e.g !== 'p') g = e.g; }
      const al = a.toLowerCase();
      if (!g) {
        if (al === 'das' || al === 'ein' && false) g = 'n';
        else if (al === 'der' && /^(der)$/.test(al)) g = 'm';
        else if (al === 'die') g = 'f';
        else continue;   // ein/den/dem gibi belirsiz: sözlük yoksa renk verme
      }
      // artikel cinsiyetle uyuşmuyorsa (ör. "die" çoğul, "der" -e hâli) yalnız ismi renklendir
      const artOk = (al === 'der' && g === 'm') || (al === 'die' && g === 'f') || (al === 'das' && g === 'n');
      if (artOk) list[i].classList.add('art-' + g);
      noun.classList.add('art-' + g);
    }
  },
  redecorateAll() { for (const el of this.book.cache.values()) el._ready.then(() => this.decorate(el)); },
  onPageChange() {
    if (!this.doc) return;
    const vis = this.book.visible();
    const first = vis[0] ?? 0, last = vis[vis.length - 1] ?? 0;
    $('#pageInput').value = vis.length > 1 ? `${first + 1}-${last + 1}` : first + 1;
    $('#pageSlider').value = first + 1;
    const cn = this.book.canNext(), cp = this.book.canPrev();
    $('#btnNext').disabled = !cn; $('#navNext').disabled = !cn; $('#btnPrev').disabled = !cp; $('#navPrev').disabled = !cp; $('#btnFirst').disabled = !cp;
    this.updateLayoutBtn();
    this.saveProgress();
    this.renderTabs();
    this.updateEr();
    if (this.thumbCtl && $('#thumbs').classList.contains('open')) this.thumbCtl.mark(vis);
    // görünen PDF sayfasında metin yoksa bilgi ver
    clearTimeout(this._nt);
    this._nt = setTimeout(() => {
      for (const p of vis) { const el = this.book.cache.get(p); if (el && el.dataset.notext && !el._warned) { el._warned = true; this.toast(`Sayfa ${p + 1} resim olarak taranmış; bu sayfada seslendirilecek metin yok.`, 4000); } }
    }, 1500);
  },
  onZoom(z, S) {
    $('#zoomVal').textContent = Math.round(z * 100) + '%';
    if (this.doc && this.doc.kind === 'pdf') {
      clearTimeout(this._zq);
      this._zq = setTimeout(() => { this.doc && this.doc.setQuality && this.doc.setQuality(clamp((devicePixelRatio || 1) * S * 1.1, 1, 4), this.book.cache); }, 280);
    }
  },
  updateLayoutBtn() {
    const b = $('#btnLayout'); if (!b) return;
    const dbl = this.book.mode === 'double';
    // düğme, basınca geçilecek görünümü gösterir
    b.innerHTML = dbl ? '<svg class="i"><use href="#i-page"/></svg><span>Dikey</span>' : '<svg class="i"><use href="#i-book"/></svg><span>Yatay</span>';
    b.title = dbl ? 'Dikey görünüme geç (tek sayfa)' : 'Yatay görünüme geç (çift sayfa)';
  },


  /* ======================= seslendirme ======================= */
  setLang(l) {
    if (this.meta) { this.meta.ttsLang = l; DB.put('docs', this.meta).catch(() => {}); }
    this.settings.ttsLang = l; this.save(); this.updateLangBtn(); this.syncLangPop(); this.syncSettingsUI && this.syncSettingsUI();
    if (this.reader.state !== 'stopped') { const g = this.reader.lastG; this.reader.start(g ?? 0, this.reader.endG, { keepLimit: true }); }
  },
  /* ======================= çok dilli okuma ======================= */
  /* ---------- dokun–çevir ---------- */
  async popTranslate(info, pop) {
    const box = $('#popTr', pop); if (!box) return;
    let lang;
    try { lang = this.langMarkAt(info.g0) || (this.langMode() !== 'auto' ? this.langMode() : await this.reader_langOf(info.g0)); } catch { lang = 'tr'; }
    if (lang !== 'de' && lang !== 'en') return;
    if (!pop.classList.contains('open') && !pop.isConnected) return;
    const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const rg = info.range ? { a: info.g0, b: info.g1 } : await this.segmentRange(info.g0);
    const arr = (await this.doc.words(this.doc.pageOf(rg.a))).filter((w) => w.g >= rg.a && w.g <= rg.b);
    const sentence = arr.map((w) => w.t).join(' ');
    const srcText = info.range ? info.text : sentence;
    const langName = lang === 'de' ? 'Almanca' : 'İngilizce';
    box.classList.remove('hidden');
    let wordHtml = '';
    let entry = null;
    if (!info.range) {
      const all = await this.doc.words(this.doc.pageOf(info.g0));
      const i = all.findIndex((w) => w.g === info.g0);
      const prev = i > 0 ? all[i - 1].t : '';
      entry = await Sozluk.lookup(info.text, lang, prev);
      if (entry) {
        const v = { w: entry.w, lang, g: entry.g, guess: entry.guess };
        const inBook = Kelime.has(entry.w, lang);
        wordHtml = `<div class="ptr-word">${Kelime.wordHtml(v)}<button class="ptr-btn" data-t="say" title="Dinle">🔊</button><button class="ptr-btn ptr-add ${inBook ? 'done' : ''}" data-t="add">${inBook ? '✓ Defterde' : '＋ Kelime defterine'}</button></div>
          <div class="ptr-mean">${entry.t.length ? esc(entry.t.slice(0, 4).join('; ')) : '<i>Sözlükte bulunamadı</i>'}</div>`;
      }
    }
    const canApi = Ceviri.supported();
    box.innerHTML = `<div class="ptr-lbl">${langName} → Türkçe</div>${wordHtml}
      <div class="ptr-sent"><button class="ptr-btn" data-t="sent">${canApi ? (info.range ? 'Seçimi çevir' : 'Cümleyi çevir') : (info.range ? 'Seçimi çevir (internet)' : 'Cümleyi çevir (internet)')}</button><div class="ptr-out" id="ptrOut"></div></div>`;
    box.onclick = async (ev) => {
      ev.stopPropagation();
      const b = ev.target.closest('.ptr-btn'); if (!b) return;
      if (b.dataset.t === 'say') this.reader.speakSample((entry && lang === 'de' && entry.g && /^\p{Lu}/u.test(entry.w) ? Sozluk.ART[entry.g] + ' ' : '') + (entry ? entry.w : info.text), lang);
      else if (b.dataset.t === 'add') {
        if (b.classList.contains('done')) { Kelime.open('liste'); this.closePopover(); return; }
        await Kelime.add({ w: entry.w, lang, g: lang === 'de' && /^\p{Lu}/u.test(entry.w) ? entry.g : '', guess: entry.guess, t: entry.t.slice(0, 3).join('; '), ex: sentence.length < 160 ? sentence : '', docId: this.meta && this.meta.id });
        b.classList.add('done'); b.textContent = '✓ Defterde';
        this.toast(`"${entry.w}" kelime defterine eklendi.`);
      } else if (b.dataset.t === 'sent') {
        const out = $('#ptrOut', box);
        if (!canApi) { window.open(Ceviri.webLink(srcText, lang), '_blank', 'noopener'); return; }
        out.textContent = 'Çevriliyor…';
        try { out.textContent = await Ceviri.translate(srcText, lang, (m) => { out.textContent = m; }); }
        catch (e) { out.innerHTML = 'Bu tarayıcıda cihazda çeviri yok. '; const a = document.createElement('a'); a.href = Ceviri.webLink(srcText, lang); a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'Google Çeviri\'de aç'; out.appendChild(a); }
      }
    };
  },
  async reader_langOf(g) {
    try { const rg = await this.segmentRange(g); const arr = (await this.doc.words(this.doc.pageOf(g))).filter((w) => w.g >= rg.a && w.g <= rg.b); return LangSeg.split(arr, this.langOpts())[0].lang; } catch { return 'tr'; }
  },
  langMode() { return (this.meta && this.meta.ttsLang) || this.settings.ttsLang || 'auto'; },
  langOpts() {
    const m = this.meta || {};
    return { mode: this.langMode(), langs: m.langs || this._autoLangs || ['tr', 'de', 'en'], main: 'tr', mark: (g) => this.langMarkAt(g) };
  },
  langMarkAt(g) {
    const ms = this.meta && this.meta.langMarks; if (!ms || !ms.length) return null;
    for (let i = ms.length - 1; i >= 0; i--) if (g >= ms[i].a && g <= ms[i].b) return ms[i].l;
    return null;
  },
  async setLangMark(a, b, l) {
    if (!this.meta) return;
    const ms = (this.meta.langMarks || []).filter((m) => m.b < a || m.a > b);
    if (l !== 'auto') ms.push({ a, b, l });
    this.meta.langMarks = ms; await DB.put('docs', this.meta);
    if (this.reader.state !== 'stopped' && this.reader.lastG != null && this.reader.lastG >= a - 400) this.reader.start(this.reader.lastG, this.reader.endG, { keepLimit: true });
  },
  // kelimenin bulunduğu parça (cümle ya da "kelime – anlam" kısmı)
  async segmentRange(g) {
    const arr = await this.doc.words(this.doc.pageOf(g));
    let i = arr.findIndex((w) => w.g === g); if (i < 0) return { a: g, b: g };
    const end = (w) => /[.!?…;:=]["'”’»)\]]*$|^[–—=\-]+$|[–—]$/.test(w.t) || w.end;
    let a = i, b = i;
    while (a > 0 && !end(arr[a - 1])) a--;
    while (b < arr.length - 1 && !end(arr[b])) b++;
    return { a: arr[a].g, b: arr[b].g };
  },
  // defterde hangi diller var? (ilk sayfalara bakarak, arka planda)
  async scanLangs() {
    const doc = this.doc, id = this.meta && this.meta.id; if (!doc || !id) return;
    this._autoLangs = null;
    const cnt = { tr: 0, de: 0, en: 0 }; let n = 0;
    for (let p = 0; p < doc.pageCount && n < 5000; p++) {
      let ws; try { ws = await doc.words(p); } catch { break; }
      if (!this.meta || this.meta.id !== id) return;
      if (!ws.length) continue;
      LangSeg.split(ws, { langs: ['tr', 'de', 'en'], main: 'tr' }).forEach((r) => { cnt[r.lang] += r.words.length; });
      n += ws.length;
      if (p % 4 === 3) await new Promise((r) => setTimeout(r, 0));
    }
    if (!n) return;
    const found = Object.keys(cnt).filter((l) => cnt[l] >= Math.max(2, n * 0.02));
    found.push('tr');   // Türkçe her zaman aday (notlar çoğunlukla Türkçe açıklamalı)
    this._autoLangs = ['tr', 'de', 'en'].filter((l) => found.includes(l));
    this.syncLangPop();
  },
  updateLangBtn() {
    const l = $('#langLbl'); if (!l) return;
    const m = this.langMode();
    l.textContent = { auto: 'Oto', tr: 'TR', de: 'DE', en: 'EN' }[m] || 'Oto';
    $('#btnLang').title = 'Okuma dili: ' + ({ auto: 'otomatik (karışık metin)', tr: 'Türkçe', de: 'Almanca', en: 'İngilizce' }[m]);
  },
  setupLangPop() {
    const pop = $('#popLang'), btn = $('#btnLang');
    btn.onclick = (e) => {
      e.stopPropagation();
      const open = !pop.classList.contains('open');
      $$('.bar-pop').forEach((p) => p.classList.remove('open'));
      if (open) { this.syncLangPop(); pop.classList.add('open'); const r = btn.getBoundingClientRect(); pop.style.left = Math.max(8, Math.min(innerWidth - pop.offsetWidth - 8, r.left + r.width / 2 - pop.offsetWidth / 2)) + 'px'; if (this.fs) this.fs.showBars(); }
    };
    document.addEventListener('pointerdown', (e) => { if (!e.target.closest('#popLang') && !e.target.closest('#btnLang')) pop.classList.remove('open'); });
    $$('#langChips button').forEach((b) => { b.onclick = () => this.setLang(b.dataset.l); });
    $$('#docLangChips button').forEach((b) => {
      b.onclick = async () => {
        if (!this.meta) return;
        const cur = new Set(this.langOpts().langs);
        if (cur.has(b.dataset.l)) { if (cur.size > 1) cur.delete(b.dataset.l); } else cur.add(b.dataset.l);
        this.meta.langs = ['tr', 'de', 'en'].filter((l) => cur.has(l)); await DB.put('docs', this.meta); this.syncLangPop();
      };
    });
    $('#docLangAuto').onclick = async () => { if (!this.meta) return; delete this.meta.langs; await DB.put('docs', this.meta); this.syncLangPop(); };
    $$('#fvChips button').forEach((b) => { b.onclick = () => { this.settings.foreignVoice = b.dataset.v; this.save(); this.syncLangPop(); if (this.reader.state !== 'stopped') this.reader.start(this.reader.lastG ?? 0, this.reader.endG, { keepLimit: true }); }; });
    $('#tryDe').onclick = () => this.reader.speakSample('Hallo! Ich lese deine deutschen Texte vor. Das ist sehr praktisch.', 'de');
    $('#tryEn').onclick = () => this.reader.speakSample('Hello! I will read your English notes aloud, word by word.', 'en');
    this.reader.piper.on(() => this.syncLangPop());
  },
  syncLangPop() {
    const pop = $('#popLang'); if (!pop) return;
    const m = this.langMode(), o = this.langOpts();
    $$('#langChips button').forEach((b) => b.classList.toggle('on', b.dataset.l === m));
    $$('#docLangChips button').forEach((b) => b.classList.toggle('on', o.langs.includes(b.dataset.l)));
    $('#docLangAuto').classList.toggle('on', !(this.meta && this.meta.langs));
    $('#docLangRow').classList.toggle('dim', m !== 'auto');
    $$('#fvChips button').forEach((b) => b.classList.toggle('on', b.dataset.v === (this.settings.foreignVoice || 'piper')));
    const pp = this.reader.piper, st = (l) => pp.voices[l] ? '✓ hazır' : pp.loading[l] ? (pp.msg || 'yükleniyor…') : pp.failed[l] ? '✗ açılamadı (cihaz sesi kullanılır)' : 'ilk kullanımda bir kez iner (~13 MB)';
    $('#piperSt').innerHTML = this.settings.foreignVoice === 'web' ? 'Cihazın kendi Almanca/İngilizce sesi kullanılır.' : `<b>Deutsch</b> (Thorsten): ${st('de')}<br><b>English</b> (LJ): ${st('en')}`;
    $('#langHint').textContent = m === 'auto' ? 'Türkçe kısımlar Ahenk, Almanca ve İngilizce kısımlar kendi sesiyle okunur. Yanlış dilde okunan yere dokunup düzeltebilirsin.' : 'Bütün defter bu dilde okunur.';
    this.updateLangBtn();
  },
  playPause() {
    if (!this.doc) return;
    const r = this.reader;
    if (r.state === 'playing' || r.state === 'loading') r.pause();
    else if (r.state === 'paused') r.resume();
    else {
      const vis = this.book.visible();
      const g = this.lastTapG != null && vis.includes(this.doc.pageOf(this.lastTapG)) ? this.lastTapG : this.doc.firstG(vis[0] ?? 0);
      r.start(g);
    }
  },
  onReaderState(state, msg) {
    const b = $('#btnPlay');
    const playing = state === 'playing' || state === 'loading';
    b.innerHTML = `<svg class="i"><use href="#${playing ? 'i-pause' : 'i-play'}"/></svg>`;
    b.title = playing ? 'Duraklat (Boşluk)' : 'Sesli oku (Boşluk)';
    $('#ttsStatus').textContent = state === 'stopped' ? '' : state === 'paused' ? 'Duraklatıldı' : msg || '';
  },
  highlightWord(g) {
    if (this._readSpan) this._readSpan.classList.remove('reading');
    this.readG = g;
    const s = this.spanOf(g);
    if (s) { s.classList.add('reading'); this._readSpan = s; }
    Focus.word(g, s);
    if (this.settings.follow && Date.now() - this.userNavAt > 5000) {
      const p = this.doc.pageOf(g);
      if (!this.book.visible().includes(p) && (!this.book.flip || (this.book.flip.peek && !this.book.g))) { this._followFlip = true; this.book.goTo(p); }
    }
  },
  markSentence(words) {
    for (const s of this.sentSpans) s.classList.remove('reading-sent');
    this.sentSpans = [];
    if (!words || !words.length) { this.sentRange = null; return; }
    this.sentRange = [words[0].g, words[words.length - 1].g];
    Focus.sentence(words);
    const pages = new Set(words.map((w) => this.doc.pageOf(w.g)));
    for (const p of pages) { const el = this.book.cache.get(p); if (el) for (const s of this.spansIn(el, this.sentRange[0], this.sentRange[1])) { s.classList.add('reading-sent'); this.sentSpans.push(s); } }
  },
  clearReading() {
    this.markSentence(null); Focus.clear();
    if (this._readSpan) this._readSpan.classList.remove('reading');
    this._readSpan = null; this.readG = null;
  },

  /* ======================= kelime menüsü ve seçim ======================= */
  wordsBetween(a, b) {
    const g0 = Math.min(+a.dataset.g, +b.dataset.g), g1 = Math.max(+a.dataset.g, +b.dataset.g);
    const el = a.closest('.page');
    return { g0, g1, spans: el && el._spans ? this.spansIn(el, g0, g1) : [a] };
  },
  selStart(w) { this.closePopover(); this.clearSel(); this.sel = { a: w, b: w, spans: [w] }; w.classList.add('sel'); },
  selMove(w) {
    if (!this.sel || w.closest('.page') !== this.sel.a.closest('.page')) return;
    this.sel.b = w;
    for (const s of this.sel.spans) s.classList.remove('sel');
    this.sel.spans = this.wordsBetween(this.sel.a, w).spans;
    for (const s of this.sel.spans) s.classList.add('sel');
  },
  selEnd(e) {
    if (!this.sel) return;
    if (this.sel.a === this.sel.b) { const w = this.sel.a; this.clearSel(); this.onWordTap(w, e); return; }
    const { g0, g1, spans } = this.wordsBetween(this.sel.a, this.sel.b);
    const text = spans.map((s) => s.textContent).join(' ');
    this.openPopover(e, { g0, g1, text, range: true });
  },
  clearSel() { if (this.sel) for (const s of this.sel.spans) s.classList.remove('sel'); this.sel = null; },
  noteAt(g) { return this.notes.find((n) => g >= n.g0 && g <= n.g1); },
  onWordTap(w, e) {
    const g = +w.dataset.g;
    this.lastTapG = g;
    this.openPopover(e, { g0: g, g1: g, text: w.textContent, range: false });
  },
  // okuma sınırı: 'none' | 'page' | 'chapter' | dakika
  async readLimit(g0, dur) {
    const doc = this.doc;
    if (dur === 'page') { const w = await doc.words(doc.pageOf(g0)); return { endG: w.length ? w[w.length - 1].g : null }; }
    if (dur === 'chapter') {
      const next = this.toc.find((t) => (t.g != null ? t.g > g0 : t.page > doc.pageOf(g0)));
      if (!next) return { endG: null };
      return { endG: (next.g != null ? next.g : doc.firstG(next.page)) - 1 };
    }
    if (+dur > 0) return { endG: null, minutes: +dur };
    return { endG: null };
  },
  openPopover(e, info) {
    const pop = $('#popover');
    const note = info.range ? null : this.noteAt(info.g0);
    const short = info.text.length > 60 ? info.text.slice(0, 57) + '…' : info.text;
    const reading = this.reader.state !== 'stopped';
    this.popDur = this.popDur || 'none';
    const rates = [0.75, 0.9, 1, 1.15, 1.3, 1.5];
    const cgaps = [[0, 'Yok'], [0.04, 'Çok kısa'], [0.15, 'Kısa'], [0.5, 'Doğal']];
    const gaps = [[0, 'Yok'], [0.1, 'Çok kısa'], [0.3, 'Kısa'], [0.6, 'Normal']];
    const durs = [['none', 'Sınırsız'], ['page', 'Bu sayfa'], ['chapter', 'Bu bölüm'], ['5', '5 dk'], ['10', '10 dk'], ['15', '15 dk'], ['30', '30 dk']];
    const items = [];
    if (!info.range) items.push(['say', 'Bu kelimeyi seslendir', 'i-vol']);
    if (note) { items.push(['edit', 'Notu düzenle', 'i-edit']); items.push(['del', 'Notu sil', 'i-trash']); }
    else items.push(['note', info.range ? 'Seçime not ekle' : 'Not ekle', 'i-note']);
    if (info.range) items.push(['copy', 'Kopyala', 'i-copy']);
    pop.innerHTML = `<div class="ptitle"></div>${note && note.text ? '<div class="pnote"></div>' : ''}
      <div class="pop-tr hidden" id="popTr"></div>
      <div class="pop-play"><button data-a="play" class="pp-play"><svg class="i"><use href="#i-play"/></svg>${info.range ? 'Seçimi oku' : 'Buradan oku'}</button><button data-a="stop" class="pp-stop" ${reading ? '' : 'disabled'}><svg class="i"><use href="#i-stop"/></svg>Durdur</button></div>
      ${info.range ? '' : `<div class="pop-lbl">Süre</div><div class="pop-chips">${durs.map(([v, t]) => `<button data-a="dur" data-v="${v}" class="${v === this.popDur ? 'on' : ''}">${t}</button>`).join('')}</div>`}
      <details class="pop-more" ${this._popMoreOpen ? 'open' : ''}><summary>Okuma ayarları ve dil</summary>
      <div class="pop-lbl">Okuma hızı</div><div class="pop-chips">${rates.map((r) => `<button data-a="rate" data-v="${r}" class="${Math.abs(r - this.settings.rate) < 0.01 ? 'on' : ''}">${r}×</button>`).join('')}</div>
      <div class="pop-lbl">Cümle arası bekleme</div><div class="pop-chips">${gaps.map(([v, t]) => `<button data-a="gap" data-v="${v}" class="${Math.abs(v - (this.settings.sentGap ?? 0.1)) < 0.01 ? 'on' : ''}">${t}</button>`).join('')}</div>
      <div class="pop-lbl">Virgül sonrası bekleme</div><div class="pop-chips">${cgaps.map(([v, t]) => `<button data-a="cgap" data-v="${v}" class="${Math.abs(v - (this.settings.commaGap ?? 0.04)) < 0.01 ? 'on' : ''}">${t}</button>`).join('')}</div>
      <div class="pop-lbl">${info.range ? 'Seçimin dili' : 'Bu kısmın dili'} <span class="pop-lang-now"></span></div><div class="pop-chips">${[['auto', 'Oto'], ['tr', 'Türkçe'], ['de', 'Deutsch'], ['en', 'English']].map(([v, t]) => `<button data-a="lmark" data-v="${v}" class="${(this.langMarkAt(info.g0) || 'auto') === v ? 'on' : ''}">${t}</button>`).join('')}</div>
      </details>
      <div class="pop-sep"></div>` +
      items.map(([a, t, i]) => `<button data-a="${a}"><svg class="i"><use href="#${i}"/></svg>${t}</button>`).join('');
    $('.ptitle', pop).textContent = '“' + short + '”';
    $('.pop-more', pop).ontoggle = (e) => { this._popMoreOpen = e.target.open; };
    this.popTranslate(info, pop);
    if (note && note.text) $('.pnote', pop).textContent = note.text;
    pop.onclick = async (ev) => {
      const b = ev.target.closest('button'); if (!b || b.disabled) return;
      const a = b.dataset.a;
      if (a === 'lmark') {
        const rg = info.range ? { a: info.g0, b: info.g1 } : await this.segmentRange(info.g0);
        await this.setLangMark(rg.a, rg.b, b.dataset.v);
        $$('[data-a=lmark]', pop).forEach((x) => x.classList.toggle('on', x === b));
        this.toast(b.dataset.v === 'auto' ? 'Bu kısmın dili yeniden otomatik algılanacak.' : `Bu kısım ${({ tr: 'Türkçe', de: 'Almanca', en: 'İngilizce' })[b.dataset.v]} okunacak.`);
        return;
      }
      if (a === 'dur') { this.popDur = b.dataset.v; $$('[data-a=dur]', pop).forEach((x) => x.classList.toggle('on', x === b)); return; }
      if (a === 'cgap') { this.settings.commaGap = +b.dataset.v; this.save(); $$('[data-a=cgap]', pop).forEach((x) => x.classList.toggle('on', x === b)); return; }
      if (a === 'gap') { this.settings.sentGap = +b.dataset.v; this.save(); $$('[data-a=gap]', pop).forEach((x) => x.classList.toggle('on', x === b)); return; }
      if (a === 'rate') {
        this.settings.rate = +b.dataset.v; this.save(); this.syncSettingsUI();
        $$('[data-a=rate]', pop).forEach((x) => x.classList.toggle('on', x === b));
        if (this.reader.state === 'playing' && this.reader.engine === 'web') this.reader.start(this.reader.lastG ?? info.g0, this.reader.endG, { keepLimit: true });
        return;
      }
      this.closePopover();
      if (a === 'play') {
        this.clearSel();
        const lim = info.range ? { endG: info.g1 } : await this.readLimit(info.g0, this.popDur);
        this.reader.start(info.g0, lim.endG, { minutes: lim.minutes });
        if (lim.minutes) this.toast(`${lim.minutes} dakika okuyacağım.`); else if (this.popDur === 'page') this.toast('Bu sayfanın sonuna kadar okuyacağım.'); else if (this.popDur === 'chapter') this.toast('Bu bölümün sonuna kadar okuyacağım.');
      }
      else if (a === 'stop') this.reader.stop();
      else if (a === 'say') this.reader.speakSample(info.text.replace(/[^\p{L}\p{N}'’-]/gu, ''), this.langMarkAt(info.g0) || (this.langMode() !== 'auto' ? this.langMode() : (await this.reader_langOf(info.g0))));
      else if (a === 'note') { this.clearSel(); this.openNote({ g0: info.g0, g1: info.g1, quote: info.text, color: 0, text: '' }); }
      else if (a === 'edit') this.openNote({ ...note });
      else if (a === 'del') { if (confirm('Bu not silinsin mi?')) this.deleteNote(note.id); }
      else if (a === 'copy') { navigator.clipboard && navigator.clipboard.writeText(info.text).then(() => this.toast('Kopyalandı.')).catch(() => {}); this.clearSel(); }
    };
    pop.classList.add('open');
    const r = pop.getBoundingClientRect();
    let x = (e.clientX ?? innerWidth / 2) + 10, y = (e.clientY ?? innerHeight / 2) + 12;
    if (x + r.width > innerWidth - 8) x = innerWidth - r.width - 8;
    if (y + r.height > innerHeight - 8) y = Math.max(60, (e.clientY ?? 0) - r.height - 12);
    if (y + r.height > innerHeight - 8) y = Math.max(60, innerHeight - r.height - 8);
    pop.style.left = Math.max(8, x) + 'px'; pop.style.top = Math.max(60, y) + 'px';
  },
  closePopover() { $('#popover').classList.remove('open'); },

  /* ======================= notlar (ekle / güncelle / sil) ======================= */
  openNote(n) {
    this.editing = n;
    $('#noteTitle').textContent = n.id ? 'Notu düzenle' : 'Not ekle';
    $('#noteQuote').textContent = '“' + (n.quote || '') + '”';
    $('#noteText').value = n.text || '';
    $('#noteDelete').classList.toggle('hidden', !n.id);
    $$('#noteColors button').forEach((b, i) => b.classList.toggle('on', i === (n.color || 0)));
    $('#modal').classList.add('open');
    setTimeout(() => $('#noteText').focus(), 60);
  },
  closeModal() { $('#modal').classList.remove('open'); this.editing = null; },
  async saveNote() {
    const n = this.editing; if (!n || !this.meta) return;
    n.text = $('#noteText').value.trim();
    const now = Date.now();
    if (!n.id) { n.id = uid(); n.docId = this.meta.id; n.created = now; }
    n.updated = now;
    await DB.put('notes', n);
    const i = this.notes.findIndex((x) => x.id === n.id);
    if (i >= 0) this.notes[i] = n; else this.notes.push(n);
    this.notes.sort((a, b) => a.g0 - b.g0);
    this.closeModal(); this.redecorateAll(); this.renderNotes();
    this.toast(i >= 0 ? 'Not güncellendi.' : 'Not eklendi.');
  },
  async deleteNote(id) {
    await DB.del('notes', id);
    this.notes = this.notes.filter((n) => n.id !== id);
    this.redecorateAll(); this.renderNotes(); this.toast('Not silindi.');
  },
  renderNotes() {
    const box = $('#notesList'); if (!box) return;
    box.replaceChildren();
    if (!this.doc) return;
    const q = ($('#notesFilter').value || '').toLocaleLowerCase('tr');
    const list = this.notes.filter((n) => !q || (n.text + ' ' + n.quote).toLocaleLowerCase('tr').includes(q));
    if (!list.length) { box.innerHTML = `<p class="hint">${this.notes.length ? 'Aramaya uyan not yok.' : 'Bu belgede henüz not yok.'}</p>`; return; }
    for (const n of list) {
      const d = document.createElement('div'); d.className = 'note-item';
      d.style.setProperty('--nc', (NOTE_COLORS[n.color || 0] || NOTE_COLORS[0]).line);
      d.innerHTML = `<div class="ex"></div>${n.text ? '<div class="tx"></div>' : ''}<div class="ft"><span>Sayfa ${this.doc.pageOf(n.g0) + 1} · ${new Date(n.updated || n.created).toLocaleDateString('tr-TR')}</span>
        <button data-a="go" title="Git"><svg class="i"><use href="#i-go"/></svg></button><button data-a="edit" title="Düzenle"><svg class="i"><use href="#i-edit"/></svg></button><button data-a="del" title="Sil"><svg class="i"><use href="#i-trash"/></svg></button></div>`;
      $('.ex', d).textContent = '“' + (n.quote.length > 120 ? n.quote.slice(0, 117) + '…' : n.quote) + '”';
      if (n.text) $('.tx', d).textContent = n.text;
      d.onclick = (e) => {
        const a = (e.target.closest('[data-a]') || {}).dataset?.a || 'go';
        if (a === 'del') { if (confirm('Bu not silinsin mi?')) this.deleteNote(n.id); }
        else if (a === 'edit') this.openNote({ ...n });
        else this.jumpTo(n.g0, n.g1);
      };
      box.appendChild(d);
    }
  },
  jumpTo(g0, g1 = g0) {
    const p = this.doc.pageOf(g0);
    this.userNavAt = Date.now();
    if (innerWidth < 600) this.closeDrawer();
    this.book.goTo(p);
    const flash = () => { const el = this.book.cache.get(p); if (!el) return; el._ready.then(() => this.spansIn(el, g0, g1).forEach((s) => { s.classList.remove('flash'); void s.offsetWidth; s.classList.add('flash'); })); };
    setTimeout(flash, this.book.flip ? 1000 : 50);
  },
  exportNotes() {
    if (!this.notes.length) { this.toast('Dışa aktarılacak not yok.'); return; }
    const lines = [`Yaprak notları — ${this.meta.name}`, `Tarih: ${new Date().toLocaleString('tr-TR')}`, ''];
    for (const n of this.notes) { lines.push(`[Sayfa ${this.doc.pageOf(n.g0) + 1}] “${n.quote}”`); if (n.text) lines.push('Not: ' + n.text); lines.push(''); }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' }));
    a.download = `${this.meta.name} - notlar.txt`; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  },

  /* ======================= arama ======================= */
  matches(t) {
    if (!this.found) return false;
    const w = t.toLocaleLowerCase('tr');
    return this.found.some((q) => q.length > 1 && w.includes(q));
  },
  async search(q) {
    q = (q || '').trim();
    const list = $('#searchList'); list.replaceChildren();
    this.found = null; for (const el of this.book.cache.values()) el.querySelectorAll('.w.found').forEach((s) => s.classList.remove('found'));
    if (!q || !this.doc) { $('#searchInfo').textContent = ''; return; }
    const ql = q.toLocaleLowerCase('tr');
    const token = ++this._searchTok || (this._searchTok = 1);
    let n = 0;
    for (let p = 0; p < this.doc.pageCount; p++) {
      if (token !== this._searchTok) return;
      if (p % 10 === 0) $('#searchInfo').textContent = `Aranıyor… sayfa ${p + 1}/${this.doc.pageCount}`;
      const text = await this.doc.pageText(p); const low = text.toLocaleLowerCase('tr');
      let i = low.indexOf(ql);
      while (i >= 0 && n < 300) {
        n++;
        const a = Math.max(0, i - 40), b = Math.min(text.length, i + ql.length + 50);
        const d = document.createElement('div'); d.className = 'found-item';
        d.innerHTML = `<small>Sayfa ${p + 1}</small>`;
        d.append((a > 0 ? '…' : '') + text.slice(a, i));
        const bb = document.createElement('b'); bb.textContent = text.slice(i, i + ql.length); d.append(bb);
        d.append(text.slice(i + ql.length, b) + (b < text.length ? '…' : ''));
        const pp = p;
        d.onclick = () => { this.userNavAt = Date.now(); if (innerWidth < 600) this.closeDrawer(); this.book.goTo(pp); };
        list.appendChild(d);
        i = low.indexOf(ql, i + ql.length);
      }
    }
    this.found = ql.split(/\s+/).filter(Boolean);
    this.redecorateAll();
    $('#searchInfo').textContent = n ? `${n}${n >= 300 ? '+' : ''} sonuç bulundu.` : 'Sonuç bulunamadı.';
  },

  /* ======================= çekmece ve ayarlar ======================= */
  toggleDrawer(which, force) {
    const d = $('#drawer');
    const same = d.classList.contains('open') && this.drawerPanel === which;
    if (same && !force) { this.closeDrawer(); return; }
    this.drawerPanel = which;
    $$('.panel').forEach((p) => p.classList.remove('active'));
    $('#panel' + which[0].toUpperCase() + which.slice(1)).classList.add('active');
    $('#drawerTitle').textContent = { settings: 'Ayarlar', notes: 'Notlar ve sekmeler', search: 'Belgede ara', toc: 'İçindekiler' }[which];
    d.classList.add('open'); d.setAttribute('aria-hidden', 'false');
    $$('#btnSettings,#btnNotes,#btnSearch').forEach((b) => b.classList.remove('on'));
    const tb = $('#btn' + which[0].toUpperCase() + which.slice(1)); if (tb) tb.classList.add('on');
    if (which === 'notes') { this.renderNotes(); this.renderTabList(); }
    if (which === 'toc') this.renderToc();
    if (which === 'settings') this.syncSettingsUI();
  },
  closeDrawer() { $('#drawer').classList.remove('open'); $('#drawer').setAttribute('aria-hidden', 'true'); $$('#btnSettings,#btnNotes,#btnSearch').forEach((b) => b.classList.remove('on')); },
  buildSettingsUI() {
    const tl = $('#themeList');
    for (const t of THEMES) {
      const b = document.createElement('button'); b.className = 'theme-card'; b.dataset.v = t.id;
      b.innerHTML = `<div class="sw" style="background:${t.bg}"><i style="background:${t.paper}"></i></div><b>${t.name}</b>`;
      b.onclick = () => { this.settings.theme = t.id; this.save(); this.applySettings(); this.syncSettingsUI(); this.syncPops(); this.desk && this.desk.draw(); };
      tl.appendChild(b);
    }
    const seg = (id, key, after) => $$(`#${id} button`).forEach((b) => { b.onclick = () => { this.settings[key] = b.dataset.v; this.save(); after && after(b.dataset.v); this.applySettings(); this.syncSettingsUI(); }; });
    seg('segLang', 'ttsLang', (v) => this.setLang(v));
    seg('segEngine', 'ttsEngine');
    seg('segFlip', 'flipStyle', () => { this._styleChosen = true; });
    seg('segLayout', 'layout', (v) => { this.book.setLayout(v); this.fs.lock(v); });
    const range = (id, key, fmt, after) => {
      const el = $('#' + id);
      el.oninput = () => { this.settings[key] = +el.value; $('#' + id + 'Val').textContent = fmt(+el.value); after && after(true); };
      el.onchange = () => { this.save(); after && after(false); };
    };
    range('rate', 'rate', (v) => v.toFixed(2) + '×');
    range('flipSpeed', 'flipSpeed', (v) => v.toFixed(1) + '×', () => this.applySettings());
    range('tilt', 'tilt', (v) => v + '°', () => this.applySettings());
    range('spin', 'spin', (v) => v + '°', () => this.applySettings());
    const relay = (live) => { if (!live) { clearTimeout(this._rl); this._rl = setTimeout(() => this.relayout(), 250); } };
    range('fontSize', 'fontSize', (v) => v + ' px', relay);
    range('lineHeight', 'lineHeight', (v) => v.toFixed(2), relay);
    $('#fontFamily').onchange = (e) => { this.settings.fontFamily = e.target.value; this.save(); this.relayout(); };
    $('#sound').onchange = (e) => { this.settings.sound = e.target.checked; if (e.target.checked && !this.settings.sfx) this.settings.sfx = 0.6; this.save(); };
    $('#paperSel').onchange = (e) => this.setPaper(e.target.value);
    $('#coverOn').onchange = (e) => this.setCover(e.target.checked);
    $('#leavesOn').onchange = (e) => { this.settings.leaves = e.target.checked; this.save(); this.applyLook(); this.syncPops(); };
    $('#follow').onchange = (e) => { this.settings.follow = e.target.checked; this.save(); };
    $('#view3d').onchange = (e) => { this.settings.view3d = e.target.checked; if (e.target.checked && !this._styleChosen) this.settings.flipStyle = 'leaf'; this.save(); this.applySettings(); this.syncSettingsUI(); };
    $('#voiceTr').onchange = (e) => { this.settings.voiceTr = e.target.value; this.save(); };
    $('#voiceEn').onchange = (e) => { this.settings.voiceEn = e.target.value; this.save(); };
    $('#ahenkSteps').onchange = (e) => { this.settings.ahenkSteps = +e.target.value; this.save(); };
    $('#btnAhenkLoad').onclick = () => this.reader.ahenk.init().catch((e) => this.toast(e.message || 'Ahenk açılamadı', 6000));
    $('#btnAhenkTest').onclick = () => this.reader.speakSample('Merhaba! Belgelerini bu sesle okuyacağım. Okunan kelime sarı renkle işaretlenir.', 'tr');
    $('#voiceDe').onchange = (e) => { this.settings.voiceDe = e.target.value; this.save(); };
    $$('#segFv button').forEach((b) => { b.onclick = () => { this.settings.foreignVoice = b.dataset.v; this.save(); this.syncSettingsUI(); this.syncLangPop(); }; });
    this.syncSettingsUI();
  },
  syncSettingsUI() {
    const s = this.settings;
    $$('.theme-card').forEach((b) => b.classList.toggle('on', b.dataset.v === s.theme));
    const segOn = (id, v) => $$(`#${id} button`).forEach((b) => b.classList.toggle('on', b.dataset.v === v));
    segOn('segLang', s.ttsLang); segOn('segFv', s.foreignVoice || 'piper'); segOn('segEngine', s.ttsEngine); segOn('segFlip', s.flipStyle); segOn('segLayout', s.layout);
    const setR = (id, v, f) => { $('#' + id).value = v; $('#' + id + 'Val').textContent = f(+v); };
    setR('rate', s.rate, (v) => v.toFixed(2) + '×'); setR('flipSpeed', s.flipSpeed, (v) => v.toFixed(1) + '×');
    setR('tilt', s.tilt, (v) => v + '°'); setR('spin', s.spin, (v) => v + '°');
    setR('fontSize', s.fontSize, (v) => v + ' px'); setR('lineHeight', s.lineHeight, (v) => v.toFixed(2));
    $('#fontFamily').value = s.fontFamily; $('#paperSel').value = s.paper; $('#coverOn').checked = !!s.cover; $('#leavesOn').checked = !!s.leaves; $('#sound').checked = s.sound; $('#follow').checked = s.follow; $('#view3d').checked = s.view3d;
    $('#ahenkSteps').value = String(s.ahenkSteps);
    $('#ahenkBox').style.opacity = s.ttsEngine === 'ahenk' ? '1' : '.55';
  },
  fillVoices() {
    const fill = (sel, lang, cur) => {
      const list = Voices.forLang(lang);
      sel.replaceChildren();
      if (!list.length) { const o = document.createElement('option'); o.value = ''; o.textContent = 'Bu cihazda ses bulunamadı'; sel.appendChild(o); return; }
      for (const v of list) { const o = document.createElement('option'); o.value = v.name; o.textContent = `${v.name}${Voices.score(v) >= 25 ? ' ★' : ''}`; sel.appendChild(o); }
      sel.value = cur && list.some((v) => v.name === cur) ? cur : list[0].name;
    };
    fill($('#voiceTr'), 'tr', this.settings.voiceTr);
    fill($('#voiceEn'), 'en', this.settings.voiceEn);
    fill($('#voiceDe'), 'de', this.settings.voiceDe);
  },
  renderAhenk() {
    const a = this.reader.ahenk;
    const dot = $('#ahenkDot');
    dot.className = 'dot ' + ({ ready: 'ok', loading: 'busy', error: 'err' }[a.state] || '');
    $('#ahenkState').textContent = a.usable ? a.msg : 'Bu tarayıcı Ahenk motorunu desteklemiyor';
    $('#ahenkBar').style.width = Math.round((a.progress || 0) * 100) + '%';
    $('#btnAhenkLoad').disabled = !a.usable || a.state === 'loading' || a.state === 'ready';
    $('#btnAhenkLoad').classList.toggle('hidden', a.state === 'ready');
    $('#ahenkHint').innerHTML = 'Ahenk Cep, açık kaynak Türkçe ses modelidir (Özgür Güler · CC BY 4.0). Model uygulamanın içinde; tamamen bu cihazda, internetsiz çalışır. İlk okumada birkaç saniye hazırlanır.';
    const st = $('#ttsStatus');
    if (st && a.state === 'loading' && this.langMode() !== 'de' && this.langMode() !== 'en') st.textContent = a.msg;
  },
};

window.addEventListener('DOMContentLoaded', () => App.init());

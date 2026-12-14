/* Yaprak Flipbook — dışa aktarılan tek dosyalık defterin çalışma kodu (Yaprak tarafından gömülür). */
'use strict';
(function () {
  const D = window.YAPRAK_DATA;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const THEMES = ['atolye', 'klasik', 'gece', 'okyanus', 'orman', 'lavanta'];
  const THEME_NAMES = { atolye: 'Kesim Matı', klasik: 'Klasik', gece: 'Gece', okyanus: 'Okyanus', orman: 'Orman', lavanta: 'Lavanta' };
  const KEY = 'yaprak-flipbook-' + (D.id || 'x');
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch {}
  if (saved.ahenkSteps === 16) delete saved.ahenkSteps;
  const settings = Object.assign({
    board: false, theme: 'atolye', volume: 1, sfx: 0.6, leaves: true, coverColor: '', flipStyle: 'curl', flipSpeed: 1, sound: true, view3d: false, tilt: 30, spin: 0, layout: 'auto',
    ttsLang: 'auto', ttsEngine: 'web', foreignVoice: 'web', voiceTr: '', voiceEn: '', rate: 1, follow: true, ahenkSteps: 0, sentGap: 0.1, commaGap: 0.04, lastPage: 0,
  }, D.settings || {}, saved);
  settings.ttsEngine = D.ahenk ? 'ahenk' : 'web';
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch {} };

  const Sound = {
    ctx: null, noise: null,
    play(kind) {
      if (!settings.sound) return;
      try {
        if (!this.ctx) {
          this.ctx = new (window.AudioContext || window.webkitAudioContext)();
          const len = this.ctx.sampleRate * 0.6; const b = this.ctx.createBuffer(1, len, this.ctx.sampleRate); const d = b.getChannelData(0);
          let l = 0; for (let i = 0; i < len; i++) { l = 0.82 * l + 0.18 * (Math.random() * 2 - 1); d[i] = l; }
          this.noise = b;
        }
        const c = this.ctx; if (c.state === 'suspended') c.resume();
        const src = c.createBufferSource(); src.buffer = this.noise;
        const f = c.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 0.9;
        const g = c.createGain(); const t = c.currentTime; const dur = kind === 'end' ? 0.09 : 0.42;
        f.frequency.setValueAtTime(kind === 'end' ? 1400 : 700, t); f.frequency.exponentialRampToValueAtTime(kind === 'end' ? 500 : 3200, t + dur);
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, (kind === 'end' ? 0.5 : 0.35) * (settings.sfx ?? 0.6) * 1.4), t + dur * 0.25); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        src.connect(f); f.connect(g); g.connect(c.destination); src.start(t); src.stop(t + dur + 0.05);
      } catch {}
    },
  };

  const words = new Map();
  const doc = {
    kind: D.kind, W: D.W, H: D.H, pageCount: D.pages.length,
    pageOf(g) { const s = D.starts; let lo = 0, hi = s.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (s[m] <= g) lo = m; else hi = m - 1; } return lo; },
    firstG(p) { return D.starts[p] || 0; },
    createPage(i) {
      const el = document.createElement('div');
      el.className = 'page'; el.dataset.index = i;
      if (D.kind === 'pdf') { el.classList.add('pdf'); el.innerHTML = D.pages[i]; }
      else {
        el.innerHTML = `<div class="page-num">${i + 1}</div>`;
        const c = document.createElement('div'); c.className = 'page-content flow';
        for (const [k, v] of Object.entries(D.vars || {})) c.style.setProperty(k, v);
        c.innerHTML = D.pages[i]; el.appendChild(c);
      }
      el._spans = $$('.w', el);
      el._ready = Promise.resolve();
      App.decorate(el);
      return el;
    },
    async words(p) {
      if (words.has(p)) return words.get(p);
      const t = document.createElement('template'); t.innerHTML = D.pages[p] || '';
      const sp = $$('.w', t.content);
      const B = 'p,h1,h2,h3,h4,h5,h6,li,td,th,figcaption,blockquote';
      const arr = sp.map((s, k) => ({ g: +s.dataset.g, t: s.textContent, end: !sp[k + 1] ? false : (s.closest(B) !== sp[k + 1].closest(B) && !!s.closest(B)) }));
      words.set(p, arr); return arr;
    },
  };

  const App = {
    settings, doc, notes: D.notes || [], readG: null, sentRange: null, sentSpans: [], userNavAt: 0,
    toast(msg, ms = 3000) { const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg; $('#toasts').appendChild(t); setTimeout(() => t.remove(), ms); },
    spansIn(el, g0, g1) {
      const sp = el._spans || []; let lo = 0, hi = sp.length;
      while (lo < hi) { const m = (lo + hi) >> 1; if (+sp[m].dataset.g < g0) lo = m + 1; else hi = m; }
      const out = []; for (let k = lo; k < sp.length && +sp[k].dataset.g <= g1; k++) out.push(sp[k]); return out;
    },
    decorate(el) {
      if (el.dataset.index != null && D.ink) Ink.render(el, D.ink[el.dataset.index], D.W, D.H);
      for (const n of this.notes) {
        const sp = this.spansIn(el, n.g0, n.g1);
        sp.forEach((s, k) => {
          s.classList.add('noted'); s.style.setProperty('--note-c', n.bg); s.style.setProperty('--note-line', n.line);
          if (n.text) { s.title = n.text; if (k === sp.length - 1) s.classList.add('note-end'); }
        });
      }
      if (this.sentRange) for (const s of this.spansIn(el, this.sentRange[0], this.sentRange[1])) { s.classList.add('reading-sent'); this.sentSpans.push(s); }
      if (this.readG != null) { const s = this.spansIn(el, this.readG, this.readG)[0]; if (s) { s.classList.add('reading'); this._rs = s; } }
    },
    spanOf(g) { const el = book.cache.get(doc.pageOf(g)); return el ? this.spansIn(el, g, g)[0] : null; },
    highlightWord(g) {
      if (this._rs) this._rs.classList.remove('reading');
      this.readG = g; const s = this.spanOf(g); if (s) { s.classList.add('reading'); this._rs = s; }
      Focus.word(g, s);
      if (settings.follow && Date.now() - this.userNavAt > 5000) {
        const p = doc.pageOf(g);
        if (!book.visible().includes(p) && (!book.flip || (book.flip.peek && !book.g))) { this._ff = true; book.goTo(p); }
      }
    },
    markSentence(ws) {
      for (const s of this.sentSpans) s.classList.remove('reading-sent'); this.sentSpans = [];
      if (!ws || !ws.length) { this.sentRange = null; return; }
      this.sentRange = [ws[0].g, ws[ws.length - 1].g];
      Focus.sentence(ws);
      for (const p of new Set(ws.map((w) => doc.pageOf(w.g)))) { const el = book.cache.get(p); if (el) for (const s of this.spansIn(el, this.sentRange[0], this.sentRange[1])) { s.classList.add('reading-sent'); this.sentSpans.push(s); } }
    },
    clearReading() { this.markSentence(null); Focus.clear(); if (this._rs) this._rs.classList.remove('reading'); this._rs = null; this.readG = null; },
    onReaderState(state, msg) {
      const on = state === 'playing' || state === 'loading';
      $('#btnPlay').innerHTML = `<svg class="i"><use href="#${on ? 'i-pause' : 'i-play'}"/></svg>`;
      $('#ttsStatus').textContent = state === 'paused' ? 'Duraklatıldı' : state === 'stopped' ? '' : msg || '';
    },
  };
  App.langOpts = () => ({ mode: settings.ttsLang || 'auto', langs: D.langs || ['tr', 'de', 'en'], main: 'tr', mark: (g) => { const ms = D.langMarks || []; for (let i = ms.length - 1; i >= 0; i--) if (g >= ms[i].a && g <= ms[i].b) return ms[i].l; return null; } });
  window.App = App;

  // tema ve görünüm
  function apply() {
    document.body.dataset.theme = settings.theme;
    const st = $('#stage');
    st.classList.add('paper-' + (D.paper || 'plain'));
    if (D.vars) { st.style.setProperty('--rule-h', D.vars['--rule-h'] || '30px'); st.style.setProperty('--rule-top', D.vars['--rule-top'] || '52px'); }
    st.classList.toggle('leafs-on', settings.leaves !== false);
    st.classList.toggle('hand', /^hand/.test(settings.fontFamily || ''));
    if (settings.coverColor) document.body.style.setProperty('--cover-color', settings.coverColor);
    book.style = settings.flipStyle; book.speed = settings.flipSpeed; book.tilt = settings.tilt; book.spin = settings.spin; book.view3d = settings.view3d;
    book.layout();
    $('#btn3d').classList.toggle('on', settings.view3d);
    $('#btnFlip').querySelector('span').textContent = settings.flipStyle === 'curl' ? 'Kıvrılma' : '3B Yaprak';
    $('#btnTheme').querySelector('span').textContent = THEME_NAMES[settings.theme];
    $$('.lang-toggle button').forEach((b) => b.classList.toggle('on', b.dataset.l === (settings.ttsLang || 'auto')));
    $('#btnSound').classList.toggle('on', settings.sound);
    const dbl = book.mode === 'double';
    $('#btnLayout').innerHTML = dbl ? '<svg class="i"><use href="#i-page"/></svg><span>Dikey</span>' : '<svg class="i"><use href="#i-book"/></svg><span>Yatay</span>';
    $('#btnLayout').title = dbl ? 'Dikey görünüme geç (tek sayfa)' : 'Yatay görünüme geç (çift sayfa)';
    save();
  }

  const desk = setupDesk($('#stage'));
  Focus.init($('#stage'));
  const book = new Book($('#stage'), {
    createPage: (i) => doc.createPage(i),
    onChange: () => {
      const v = book.visible(); const a = v[0] ?? 0, b = v[v.length - 1] ?? 0;
      $('#pageInput').value = v.length > 1 ? `${a + 1}-${b + 1}` : a + 1; $('#pageSlider').value = a + 1;
      $('#btnNext').disabled = $('#navNext').disabled = !book.canNext(); $('#btnPrev').disabled = $('#navPrev').disabled = !book.canPrev();
      settings.lastPage = a; save();
      Tabs.render(book, book.tabLayer, D.tabs || [], (p) => { App.userNavAt = Date.now(); book.goTo(p); });
    },
    onZoom: (z) => { $('#zoomVal').textContent = Math.round(z * 100) + '%'; },
    onFlipStart: () => { Sound.play('start'); if (!App._ff) App.userNavAt = Date.now(); App._ff = false; closePop(); },
    onFlipEnd: () => { Sound.play('end'); if (App.readG != null) Focus.word(App.readG, App.spanOf(App.readG)); },
    createSpecial: (ii) => (ii === 0 ? makeCoverPage(D.title, 'YAPRAK · SESLİ DEFTER') : makeTocEndpaper(D.title, D.toc || [], (p) => { App.userNavAt = Date.now(); book.goTo(p); })),
    onWordTap: (w, e) => openPop(w, e),
    onBlankTap: (e) => {
      const o = $('#popover').classList.contains('open'); closePop(); if (o) return;
      if (settings.board) { App.userNavAt = Date.now(); if (e.clientX < innerWidth / 2) book.prev(); else book.next(); return; }
      if (fs) fs.toggleBars();
    },
  });
  let fs = null;
  fs = setupFullscreen(book, [$('#btnFull'), $('#btnFullTop')]);
  const applyBoard = () => { document.body.classList.toggle('tahta', !!settings.board); Focus.set(!!settings.board, !!settings.board); $('#btnBoard').classList.toggle('on', !!settings.board); setTimeout(() => book.layout(), 50); save(); };
  $('#btnBoard').onclick = () => { settings.board = !settings.board; applyBoard(); if (settings.board && !fs.on()) fs.toggle(); };
  applyBoard();
  const reader = new Reader(App);
  App.reader = reader;
  book.layoutPref = settings.layout;
  book.style = settings.flipStyle; book.view3d = settings.view3d;
  book.setDoc(doc, settings.lastPage ? Math.min(settings.lastPage, doc.pageCount - 1) : -1, !!D.cover);
  $('#pageSlider').max = doc.pageCount; $('#pageTotal').textContent = doc.pageCount;
  document.title = D.title + ' — Yaprak Flipbook';
  $('#docTitle').textContent = D.title;
  apply();
  if ('speechSynthesis' in window) { Voices.load(); speechSynthesis.onvoiceschanged = () => Voices.load(); }
  if (D.ahenk) {
    reader.ahenk.on((a) => { if (a.state === 'loading' && settings.ttsLang !== 'en' && settings.ttsLang !== 'de') $('#ttsStatus').textContent = a.msg; });
    setTimeout(() => { if (settings.ttsLang !== 'en' && settings.ttsLang !== 'de' && reader.ahenk.state === 'idle') reader.ahenk.init().catch(() => {}); }, 1500);
  }

  function closePop() { $('#popover').classList.remove('open'); }
  function openPop(w, e) {
    const g = +w.dataset.g; App.lastTapG = g;
    const note = App.notes.find((n) => g >= n.g0 && g <= n.g1);
    const pop = $('#popover');
    pop.innerHTML = `<div class="ptitle"></div>${note && note.text ? '<div class="pnote"></div>' : ''}<div class="pop-play"><button data-a="play" class="pp-play"><svg class="i"><use href="#i-play"/></svg>Buradan oku</button><button data-a="stop" class="pp-stop" ${reader.state !== 'stopped' ? '' : 'disabled'}><svg class="i"><use href="#i-stop"/></svg>Durdur</button></div><button data-a="say"><svg class="i"><use href="#i-vol"/></svg>Bu kelimeyi seslendir</button>`;
    $('.ptitle', pop).textContent = '“' + w.textContent + '”';
    if (note && note.text) $('.pnote', pop).textContent = '📝 ' + note.text;
    pop.onclick = (ev) => {
      const b = ev.target.closest('button'); if (!b) return; closePop();
      if (b.dataset.a === 'play') reader.start(g);
      else if (b.dataset.a === 'stop') reader.stop();
      else reader.speakSample(w.textContent.replace(/[^\p{L}\p{N}'’-]/gu, ''), App.langOpts().mark(+w.dataset.g) || settings.ttsLang);
    };
    pop.classList.add('open');
    const r = pop.getBoundingClientRect();
    let x = e.clientX + 10, y = e.clientY + 12;
    if (x + r.width > innerWidth - 8) x = innerWidth - r.width - 8;
    if (y + r.height > innerHeight - 8) y = Math.max(8, e.clientY - r.height - 12);
    pop.style.left = Math.max(8, x) + 'px'; pop.style.top = Math.max(60, y) + 'px';
  }

  const nav = (f) => () => { App.userNavAt = Date.now(); f(); };
  $('#btnNext').onclick = $('#navNext').onclick = nav(() => book.next());
  $('#btnPrev').onclick = $('#navPrev').onclick = nav(() => book.prev());
  $('#btnFirst').onclick = nav(() => book.goTo(0));
  $('#pageSlider').oninput = (e) => { $('#pageInput').value = e.target.value; };
  $('#pageSlider').onchange = (e) => { App.userNavAt = Date.now(); book.goTo(+e.target.value - 1); };
  $('#pageInput').onkeydown = (e) => { if (e.key === 'Enter') { const n = parseInt(e.target.value, 10); if (n) book.goTo(n - 1); e.target.blur(); } };
  $('#btnZoomIn').onclick = () => book.zoomAt(1.25); $('#btnZoomOut').onclick = () => book.zoomAt(0.8); $('#btnFit').onclick = () => book.resetZoom();
  $('#btnLayout').onclick = () => { settings.layout = book.mode === 'double' ? 'single' : 'double'; book.setLayout(settings.layout); fs.lock(settings.layout); apply(); };
  $('#btn3d').onclick = () => { settings.view3d = !settings.view3d; if (settings.view3d) settings.flipStyle = 'leaf'; apply(); };
  $('#btnFlip').onclick = () => { settings.flipStyle = settings.flipStyle === 'curl' ? 'leaf' : 'curl'; apply(); };
  $('#btnTheme').onclick = () => { settings.theme = THEMES[(THEMES.indexOf(settings.theme) + 1) % THEMES.length]; apply(); desk.draw(); };
  // ses düzeyi
  const pv = $('#popVol');
  $('#btnVol').onclick = (e) => { e.stopPropagation(); pv.classList.toggle('open'); const r = $('#btnVol').getBoundingClientRect(); pv.style.left = Math.max(8, Math.min(innerWidth - pv.offsetWidth - 8, r.left + r.width / 2 - pv.offsetWidth / 2)) + 'px';
    $('#volRange').value = settings.volume; $('#volVal').textContent = Math.round(settings.volume * 100) + '%'; $('#sfxRange').value = settings.sound ? settings.sfx : 0; $('#sfxVal').textContent = Math.round((settings.sound ? settings.sfx : 0) * 100) + '%'; };
  document.addEventListener('pointerdown', (e) => { if (!e.target.closest('#popVol') && !e.target.closest('#btnVol')) pv.classList.remove('open'); });
  $('#volRange').oninput = (e) => { settings.volume = +e.target.value; $('#volVal').textContent = Math.round(settings.volume * 100) + '%'; reader.setVolume(settings.volume); save(); };
  $('#sfxRange').oninput = (e) => { settings.sfx = +e.target.value; settings.sound = settings.sfx > 0; $('#sfxVal').textContent = Math.round(settings.sfx * 100) + '%'; save(); };
  $('#sfxRange').onchange = () => { apply(); Sound.play('end'); };
  $('#btnSound').onclick = () => { settings.sound = !settings.sound; apply(); };
  $$('.lang-toggle button').forEach((b) => { b.onclick = () => { settings.ttsLang = b.dataset.l; apply(); if (reader.state !== 'stopped') reader.start(reader.lastG ?? 0); }; });
  const playPause = () => {
    if (reader.state === 'playing' || reader.state === 'loading') reader.pause();
    else if (reader.state === 'paused') reader.resume();
    else { const v = book.visible(); const g = App.lastTapG != null && v.includes(doc.pageOf(App.lastTapG)) ? App.lastTapG : doc.firstG(v[0] ?? 0); reader.start(g); }
  };
  $('#btnPlay').onclick = playPause;
  $('#btnStop').onclick = () => reader.stop();
  document.addEventListener('pointerdown', (e) => { if (!e.target.closest('#popover') && !e.target.closest('#stage')) closePop(); });
  window.addEventListener('resize', () => { clearTimeout(window._rs); window._rs = setTimeout(() => { book.layout(); apply(); }, 120); });
  document.addEventListener('keydown', (e) => {
    if (/input|textarea|select/i.test(e.target.tagName)) return;
    const k = e.key;
    if (k === 'ArrowRight' || k === 'PageDown') { e.preventDefault(); App.userNavAt = Date.now(); book.next(); }
    else if (k === 'ArrowLeft' || k === 'PageUp') { e.preventDefault(); App.userNavAt = Date.now(); book.prev(); }
    else if (k === ' ') { e.preventDefault(); playPause(); }
    else if (k === '+' || k === '=') book.zoomAt(1.2);
    else if (k === '-') book.zoomAt(1 / 1.2);
    else if (k === '0') book.resetZoom();
    else if (k === 'Escape') closePop();
    else if (k === 'f' || k === 'F') fs.toggle();
  });
})();

/* Yaprak — seslendirme: Ahenk Cep (Türkçe, cihazda) + tarayıcı sesleri (Türkçe/İngilizce), kelime kelime vurgu. */
'use strict';
const AHENK_HF = 'https://huggingface.co/ozgurguler/ahenk-cep-tr/resolve/main/onnx/';

function deviceInfo() {
  const nav = navigator, ua = nav.userAgent || '';
  const touch = (nav.maxTouchPoints || 0) > 1, coarse = matchMedia('(pointer: coarse)').matches;
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && touch);
  const mobile = ios || !!(nav.userAgentData && nav.userAgentData.mobile) || /Android|Mobi/i.test(ua) || (touch && coarse);
  return { ios, mobile, webkit: ios || /Apple/.test(nav.vendor || '') };
}

class AhenkClient {
  constructor() { this.state = 'idle'; this.msg = 'Ahenk hazır değil — ilk okumada kendiliğinden yüklenir'; this.progress = 0; this.listeners = new Set(); this.reqs = new Map(); this.id = 1; this.q = Promise.resolve(); this.ready = null; }
  get usable() { return 'Worker' in window && typeof WebAssembly === 'object'; }
  get fileMode() { return location.protocol === 'file:'; }
  on(f) { this.listeners.add(f); }
  emit() { this.listeners.forEach((f) => f(this)); }
  async modelBase() {
    try { const r = await fetch('models/ahenk-cep.json', { cache: 'no-cache' }); if (r.ok) { await r.json(); return new URL('models/', location.href).href; } } catch {}
    return AHENK_HF;
  }
  // worker'dan gelen mesajlar (iki yol için ortak)
  attach(w, resolve, reject, maxThreads) {
    this.w = w;
    w.onmessage = ({ data }) => {
      if (data.type === 'status') {
        if (data.stage === 'download' && data.total) {
          this.progress = data.loaded / data.total;
          this.msg = `Ses modeli ${this.local ? 'yükleniyor' : 'indiriliyor'}: %${Math.round(this.progress * 100)} (${(data.total / 1048576).toFixed(0)} MB)`;
        } else if (data.stage === 'sessions') { this.msg = 'Ses modeli açılıyor…'; this.progress = Math.max(this.progress, 0.9); }
        else if (data.stage === 'front-ready') this.msg = 'Metin motoru hazır…';
        this.emit();
      } else if (data.type === 'ready' || data.type === 'backend') {
        this.state = 'ready'; this.info = data.info; this.progress = 1;
        this.msg = `Hazır · ${data.info.threads} iş parçacığı${data.info.fromCache ? ' · önbellekten' : ''}${this.local ? ' · yerel model' : ''}`;
        this.emit(); resolve();
      } else if (data.type === 'audio') {
        const r = this.reqs.get(data.id); if (r) { this.reqs.delete(data.id); r.res(data); }
      } else if (data.type === 'error') {
        if (data.stage === 'init') {
          w.terminate(); this.w = null;
          if (data.threads > 1 && !maxThreads && !this.fileMode) { this.ready = null; this.init(1).then(resolve, reject); return; }
          this.state = 'error';
          this.msg = data.kind === 'network' ? 'Ses modeli indirilemedi. İnternet bağlantısını ya da models/ klasörünü kontrol et.' : 'Ahenk açılamadı: ' + (data.message || data.kind);
          this.emit(); this.ready = null; reject(new Error(this.msg));
        } else {
          const r = this.reqs.get(data.id); if (r) { this.reqs.delete(data.id); r.rej(new Error(data.message || 'Seslendirme hatası')); }
          if (data.broken) { this.state = 'error'; this.ready = null; try { w.terminate(); } catch {} this.emit(); }
        }
      }
    };
    w.onerror = (e) => { this.state = 'error'; this.msg = 'Ahenk motoru yüklenemedi.'; this.emit(); this.ready = null; reject(e); };
  }
  init(maxThreads = 0) {
    if (this.ready) return this.ready;
    if (!this.usable) return Promise.reject(new Error('Bu tarayıcı Ahenk motorunu desteklemiyor.'));
    this.state = 'loading'; this.msg = 'Ahenk başlatılıyor…'; this.progress = 0; this.emit();
    this.ready = new Promise((resolve, reject) => {
      if (this.fileMode) { this.initFile(resolve, reject); return; }
      this.modelBase().then((base) => {
        this.local = !base.startsWith('https://huggingface');
        let w;
        try { w = new Worker(new URL('ahenk/worker.js', location.href), { type: 'module' }); }
        catch (e) { this.state = 'error'; this.msg = 'Tarayıcı Ahenk motorunu başlatamadı.'; this.emit(); reject(e); return; }
        this.attach(w, resolve, reject, maxThreads);
        w.postMessage({ type: 'init', modelBase: base, pyBase: new URL('ahenk/py/', location.href).href, variant: 'f16', ep: 'wasm', device: deviceInfo(), maxThreads, front: 'js' });
      });
    });
    this.ready.catch(() => {});
    return this.ready;
  }
  // index.html çift tıklanarak açıldığında: model ve motor <script> ile gömülü dosyalardan gelir
  async initFile(resolve, reject) {
    const load = (src) => new Promise((res, rej) => { const sc = document.createElement('script'); sc.src = src; sc.onload = res; sc.onerror = () => rej(new Error(src + ' bulunamadı')); document.head.appendChild(sc); });
    const b64 = async (str) => {
      try { return new Uint8Array(await (await fetch('data:application/octet-stream;base64,' + str)).arrayBuffer()); }
      catch { const bin = atob(str); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; }
    };
    const gunzip = async (u8) => new Response(new Blob([u8]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    const step = (p, m) => { this.progress = p; this.msg = m; this.emit(); };
    try {
      if (!('DecompressionStream' in window)) throw new Error('Bu tarayıcı çok eski; Chrome, Edge ya da güncel Firefox kullanın.');
      this.local = true;
      step(0.05, 'Ses motoru yükleniyor…');
      if (!window.AHENK_WORKER_SRC) await load('ahenk/yerel-motor.js');
      if (!window.AHENK_WASM_GZ) await load('lib/ort/ort-wasm.gz.js');
      step(0.2, 'Ses modeli yükleniyor… (%20)');
      if (!window.AHENK_MANIFEST) await load('models/m-manifest.js');
      const M = window.AHENK_MANIFEST, models = {};
      const graphs = ['text', 'cond', 'step', 'decoder'];
      for (let i = 0; i < graphs.length; i++) {
        const f = M.files[graphs[i]].f16.file;
        if (!(window.AHENK_PARTS && window.AHENK_PARTS[f])) await load(`models/m-${graphs[i]}.js`);
        models[f] = await gunzip(await b64(window.AHENK_PARTS[f]));
        step(0.25 + 0.15 * (i + 1), `Ses modeli hazırlanıyor… (%${Math.round((0.25 + 0.15 * (i + 1)) * 100)})`);
      }
      const wasm = await gunzip(await b64(window.AHENK_WASM_GZ));
      const src = window.AHENK_WORKER_SRC;
      delete window.AHENK_WASM_GZ; delete window.AHENK_PARTS;
      step(0.9, 'Ses modeli açılıyor…');
      const w = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
      this.attach(w, resolve, reject, 1);
      w.postMessage({ type: 'init', manifest: M, models, wasm }, [wasm, ...Object.values(models)]);
    } catch (e) {
      console.error(e);
      this.state = 'error'; this.msg = 'Ahenk açılamadı: ' + (e.message || e); this.emit(); this.ready = null; reject(new Error(this.msg));
    }
  }
  say(text, { steps = 16, speed = 1 } = {}) {
    const run = async () => {
      await this.init();
      const id = this.id++, st = typeof steps === 'function' ? steps() : steps, t = performance.now();
      return new Promise((res, rej) => { this.reqs.set(id, { res, rej }); this.w.postMessage({ type: 'say', id, text, style: 'neutral', steps: st, speed, seed: 0 }); })
        .then((d) => { if (d && typeof d === 'object') { d.ms = performance.now() - t; d.steps = st; } return d; });
    };
    const p = this.q.then(run, run);
    this.q = p.catch(() => {});
    return p;
  }
}

const Voices = {
  list: [],
  load() {
    if (!('speechSynthesis' in window)) return [];
    this.list = speechSynthesis.getVoices();
    return this.list;
  },
  score(v) {
    const n = v.name;
    let s = 0;
    if (/natural|neural|online/i.test(n)) s += 50;
    if (/google/i.test(n)) s += 25;
    if (/premium|enhanced|siri/i.test(n)) s += 30;
    if (/microsoft/i.test(n)) s += 8;
    if (v.localService === false) s += 5;
    if (/espeak|compact/i.test(n)) s -= 30;
    return s;
  },
  forLang(lang) {
    return this.list.filter((v) => v.lang && v.lang.toLowerCase().replace('_', '-').startsWith(lang)).sort((a, b) => this.score(b) - this.score(a));
  },
  pick(lang, name) {
    const l = this.forLang(lang);
    return l.find((v) => v.name === name) || l[0] || null;
  },
};

class Reader {
  constructor(app) {
    this.app = app; this.ahenk = new AhenkClient();
    this.state = 'stopped'; this.session = 0; this.lastG = null; this.engine = 'web';
  }
  get s() { return this.app.settings; }
  out() {
    if (!this.gain) { this.gain = this.ctx.createGain(); this.gain.connect(this.ctx.destination); }
    this.gain.gain.value = this.s.volume ?? 1;
    return this.gain;
  }
  setVolume(v) { if (this.gain) this.gain.gain.value = v; }
  setState(state, msg = '') { this.state = state; this.app.onReaderState(state, msg); }
  pickEngine() {
    if (this.s.ttsLang === 'en') return 'web';
    if (this._forceWeb) { this._forceWeb = false; return 'web'; }
    return this.s.ttsEngine === 'ahenk' && this.ahenk.usable && this.ahenk.state !== 'error' ? 'ahenk' : 'web';
  }
  // opts.minutes: bu kadar dakika sonra cümle bitince dur
  async start(g, endG = null, opts = {}) {
    this.stop(true);
    const sess = ++this.session;
    clearTimeout(this._limitT); this._timeUp = false;
    if (opts.minutes) { this._limitEnd = Date.now() + opts.minutes * 60000; this._limitT = setTimeout(() => { this._timeUp = true; }, opts.minutes * 60000); }
    else if (!opts.keepLimit) this._limitEnd = 0;
    const doc = this.app.doc; if (!doc) return;
    this.cur = { p: doc.pageOf(g), i: null, g };
    this.endG = endG; this.lastG = g;
    this.engine = this.pickEngine();
    if (this.engine === 'web' && !('speechSynthesis' in window)) { this.app.toast('Bu tarayıcı sesli okumayı desteklemiyor.'); return; }
    this.setState('playing', this.engine === 'ahenk' ? 'Ahenk' : 'Tarayıcı sesi');
    if (this.engine === 'ahenk') {
      if (this.ahenk.state !== 'ready') {
        this.setState('loading', this.ahenk.msg || 'Ahenk hazırlanıyor…');
        try { await this.ahenk.init(); } catch (e) {
          if (sess !== this.session) return;
          this.app.toast('Ahenk açılamadı, tarayıcı sesiyle devam ediliyor. ' + (e.message || ''), 6000);
          this.engine = 'web';
        }
        if (sess !== this.session) return;
        this.setState('playing', this.engine === 'ahenk' ? 'Ahenk' : 'Tarayıcı sesi');
      }
    }
    if (this.engine === 'ahenk') this.loopAhenk(sess); else this.loopWeb(sess);
  }
  pause() {
    if (this.state !== 'playing' && this.state !== 'loading') return;
    if (this.engine === 'ahenk' && this.ctx && this.state === 'playing') { this.ctx.suspend(); this.setState('paused'); return; }
    const g = this.lastG;
    this.stop(true);
    this.lastG = g; this.setState('paused');
  }
  resume() {
    if (this.state !== 'paused') return;
    if (this.engine === 'ahenk' && this.ctx && this.ctx.state === 'suspended') { this.ctx.resume(); this.setState('playing', 'Ahenk'); return; }
    this.start(this.lastG ?? 0, this.endG, { keepLimit: true });
  }
  stop(silent) {
    this.session++;
    if (!silent) { clearTimeout(this._limitT); this._limitEnd = 0; this._timeUp = false; }
    if ('speechSynthesis' in window) speechSynthesis.cancel();
    if (this.src) { try { this.src.onended = null; this.src.stop(); } catch {} this.src = null; }
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
    cancelAnimationFrame(this.raf); clearTimeout(this.timer);
    if (!silent) { this.lastG = null; this.app.clearReading(); }
    this.setState('stopped');
  }
  finish(msg) { this.session++; this.lastG = null; clearTimeout(this._limitT); this._limitEnd = 0; this._timeUp = false; this.app.clearReading(); this.setState('stopped'); this.app.toast(msg || 'Okuma bitti.'); }
  timeLeft() { return this._limitEnd ? Math.max(0, this._limitEnd - Date.now()) : 0; }

  async nextChunk(maxChars) {
    const doc = this.app.doc; const words = []; let chars = 0;
    const mk = () => ({ words, text: words.map((w) => w.t).join(' ') });
    while (this.cur.p < doc.pageCount) {
      const p = this.cur.p;
      const arr = await doc.words(p);
      let i = this.cur.i;
      if (i == null) { i = arr.findIndex((w) => w.g >= this.cur.g); if (i < 0) i = arr.length; }
      for (; i < arr.length; i++) {
        const w = arr[i];
        if (this.endG != null && w.g > this.endG) { this.cur = { p: doc.pageCount, i: 0 }; return words.length ? mk() : null; }
        words.push(w); chars += w.t.length + 1;
        const sentEnd = /[.!?…:;]["'”’»)\]]*$/.test(w.t) || w.end;
        // virgülde de böl: modelin virgüldeki uzun duraklaması kırpılır, yerine kısa bekleme gelir
        if ((sentEnd && chars > 14) || chars > maxChars || (w.end && words.length > 0)) { this.cur = { p, i: i + 1 }; return mk(); }
      }
      this.cur = { p: p + 1, i: 0 };
      if (words.length && chars > maxChars * 0.5) return mk();
    }
    return words.length ? mk() : null;
  }
  hl(w) { if (!w) return; this.lastG = w.g; this.app.highlightWord(w.g); }

  /* --- tarayıcı sesi --- */
  async loopWeb(sess) {
    const lang = this.s.ttsLang;
    const voice = Voices.pick(lang, lang === 'en' ? this.s.voiceEn : this.s.voiceTr);
    if (!voice) this.app.toast(lang === 'en' ? 'Bu cihazda İngilizce ses bulunamadı; varsayılan ses kullanılıyor.' : 'Bu cihazda Türkçe tarayıcı sesi yok; Ahenk motorunu seçebilirsin.', 5000);
    while (sess === this.session) {
      if (this._timeUp) { this.finish('Seçtiğin süre doldu, okuma durdu.'); return; }
      const ch = await this.nextChunk(220);
      if (sess !== this.session) return;
      if (!ch) { this.finish(); return; }
      this.app.markSentence(ch.words);
      await this.speakWeb(ch, sess, voice, lang);
    }
  }
  speakWeb(ch, sess, voice, lang) {
    return new Promise((res) => {
      const u = new SpeechSynthesisUtterance(ch.text);
      u.lang = voice ? voice.lang : lang === 'en' ? 'en-US' : 'tr-TR';
      if (voice) u.voice = voice;
      u.rate = this.s.rate; u.pitch = 1; u.volume = this.s.volume ?? 1;
      const starts = []; let c = 0;
      for (const w of ch.words) { starts.push(c); c += w.t.length + 1; }
      const at = (ci) => { let lo = 0, hi = starts.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (starts[m] <= ci) lo = m; else hi = m - 1; } return lo; };
      let got = false;
      const est = (t0) => {
        if (got || sess !== this.session) return;
        const cps = 13.5 * this.s.rate;
        this.hl(ch.words[at(((performance.now() - t0) / 1000) * cps)]);
        this.timer = setTimeout(() => est(t0), 90);
      };
      u.onstart = () => { this.hl(ch.words[0]); const t0 = performance.now(); this.timer = setTimeout(() => { if (!got) est(t0); }, 400); };
      u.onboundary = (e) => { if (e.name && e.name !== 'word') return; got = true; clearTimeout(this.timer); if (sess === this.session) this.hl(ch.words[at(e.charIndex)]); };
      const done = () => { clearTimeout(this.timer); res(); };
      u.onend = done; u.onerror = done;
      this.utt = u;
      speechSynthesis.speak(u);
      // bazı tarayıcılar onend göndermez: güvenlik zamanlayıcısı
      const guard = setInterval(() => { if (sess !== this.session || (!speechSynthesis.speaking && !speechSynthesis.pending)) { clearInterval(guard); setTimeout(done, 50); } }, 1000);
    });
  }

  /* --- Ahenk --- */
  // Ahenk kalite adımı: 0 = otomatik (cihazın hızına göre 4–16 arası ayarlanır)
  ahenkStepsNow() {
    const want = Number(this.s.ahenkSteps) || 0;
    if (want) return want;
    if (!this._autoSteps) this._autoSteps = 12;
    return this._autoSteps;
  }
  adaptSteps(d) {
    if (Number(this.s.ahenkSteps) || !d || !d.ms || !d.audio) return;
    const dur = d.audio.length / d.sampleRate; if (dur < 0.4) return;
    const rtf = d.ms / 1000 / dur;                      // 1'den büyükse seslendirme konuşmadan yavaş
    this._rtf = this._rtf ? this._rtf * 0.5 + rtf * 0.5 : rtf;
    const ladder = [4, 6, 8, 10, 12, 16];
    let i = ladder.indexOf(this._autoSteps); if (i < 0) i = 4;
    if (this._rtf > 0.9 && i > 0) {
      const ni = this._rtf > 1.6 ? Math.max(0, i - 2) : i - 1;
      this._autoSteps = ladder[ni]; this._rtf *= ladder[ni] / ladder[i];
      if (!this._toldSlow) { this._toldSlow = true; this.app.toast('Bu cihazda Ahenk biraz yavaş; beklemeler olmasın diye ses kalitesi otomatik ayarlandı.', 4500); }
    } else if (this._rtf < 0.45 && i < ladder.length - 1) {
      this._autoSteps = ladder[i + 1]; this._rtf *= ladder[i + 1] / ladder[i];
    }
  }
  async loopAhenk(sess) {
    if (!this.ctx) this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (this.ctx.state === 'suspended') await this.ctx.resume();
    const speed = clamp(this.s.rate, 0.7, 1.4);
    const synth = (ch) => this.ahenk.say(ch.text, { steps: () => this.ahenkStepsNow(), speed }).then((d) => { this.adaptSteps(d); return { ch, d }; });
    // birkaç cümleyi önceden hazırla: sıradaki cümle okunurken arkadakiler seslendirilir
    const LOOK = 3, q = []; let ended = false;
    const fill = async () => {
      while (!ended && q.length < LOOK && sess === this.session) {
        const c = await this.nextChunk(260);
        if (sess !== this.session) return;
        if (!c) { ended = true; break; }
        const pr = synth(c); pr.catch(() => {}); q.push({ ch: c, pr });
      }
    };
    await fill();
    if (sess !== this.session) return;
    if (!q.length) { this.finish(); return; }
    while (sess === this.session && q.length) {
      const { ch, pr } = q.shift();
      this.app.markSentence(ch.words); this.hl(ch.words[0]);
      this.setState(this.state === 'paused' ? 'paused' : 'playing', 'Ahenk seslendiriyor…');
      let r;
      try { r = await pr; } catch (e) {
        if (sess !== this.session) return;
        this.app.toast('Ahenk hata verdi, tarayıcı sesine geçiliyor.', 5000);
        this._forceWeb = true; const g = ch.words[0].g; this.start(g, this.endG); return;
      }
      if (sess !== this.session) return;
      fill();
      this.setState(this.state === 'paused' ? 'paused' : 'playing', 'Ahenk');
      await this.play(r, sess);
      if (sess !== this.session) return;
      if (this._timeUp) { this.finish('Seçtiğin süre doldu, okuma durdu.'); return; }
      await fill();
      if (sess !== this.session) return;
      if (!q.length) { this.finish(); return; }
      const gap = /[.!?…]["'”’»)\]]*$/.test(ch.text) ? Math.max(0, Number(this.s.sentGap ?? 0.1)) : 0.04;
      if (gap > 0.01) await new Promise((r2) => setTimeout(r2, gap * 1000 / speed));
    }
  }
  // cümle içindeki uzun sessizlikleri (virgül, iki nokta vb.) kısalt
  squeeze(a, sr, maxSil) {
    const fr = Math.max(1, Math.round(sr * 0.01)), n = Math.floor(a.length / fr), keep = Math.max(1, Math.round(maxSil / 0.01));
    const sil = new Uint8Array(n);
    for (let f = 0; f < n; f++) { let m = 0; for (let k = f * fr, e = k + fr; k < e; k++) { const v = a[k] < 0 ? -a[k] : a[k]; if (v > m) m = v; } sil[f] = m < 0.012 ? 1 : 0; }
    const out = new Float32Array(a.length); let o = 0, f = 0;
    while (f < n) {
      if (!sil[f]) { out.set(a.subarray(f * fr, f * fr + fr), o); o += fr; f++; continue; }
      let e = f; while (e < n && sil[e]) e++;
      const len = e - f;
      if (len <= keep || f === 0 || e === n) { out.set(a.subarray(f * fr, e * fr), o); o += (e - f) * fr; }
      else { const h = Math.floor(keep / 2); out.set(a.subarray(f * fr, (f + h) * fr), o); o += h * fr; out.set(a.subarray((e - (keep - h)) * fr, e * fr), o); o += (keep - h) * fr; }
      f = e;
    }
    out.set(a.subarray(n * fr), o); o += a.length - n * fr;
    return out.subarray(0, o);
  }
  play({ ch, d }, sess) {
    return new Promise((res) => {
      const ctx = this.ctx, sr = d.sampleRate, cg = Number(this.s.commaGap ?? 0.04);
      const a = cg < 0.3 ? this.squeeze(d.audio, sr, cg + 0.1) : d.audio;
      const buf = ctx.createBuffer(1, a.length, sr); buf.copyToChannel(a, 0);
      const src = ctx.createBufferSource(); src.buffer = buf; src.connect(this.out());
      let s0 = 0, s1 = a.length - 1; const thr = 0.015;
      while (s0 < a.length && Math.abs(a[s0]) < thr) s0++;
      while (s1 > s0 && Math.abs(a[s1]) < thr) s1--;
      const t0 = s0 / sr, t1 = Math.max(t0 + 0.1, s1 / sr);
      const wts = ch.words.map((w) => Math.max(1, w.t.replace(/[^\p{L}\p{N}]/gu, '').length) * (/\d/.test(w.t) ? 1.8 : 1) + (/[,;:]$/.test(w.t) ? 3 : 0) + (/[.!?…]$/.test(w.t) ? 4 : 0) + 1.2);
      const tot = wts.reduce((x, y) => x + y, 0);
      const times = []; let acc = 0; for (const w of wts) { times.push(t0 + ((t1 - t0) * acc) / tot); acc += w; }
      this.app.markSentence(ch.words);
      // modelin cümle başı/sonu sessizliğini çalma: yalnızca konuşulan kısım (+ kısa nefes payı)
      const off = Math.max(0, t0 - 0.03), dur = Math.min(a.length / sr, t1 + 0.07) - off;
      const start = ctx.currentTime + 0.01;
      src.start(start, off, dur);
      this.src = src;
      let last = -1;
      const tick = () => {
        if (sess !== this.session) return;
        const t = ctx.currentTime - start + off;
        let i = last < 0 ? 0 : last; while (i + 1 < times.length && times[i + 1] <= t) i++;
        if (i !== last) { last = i; this.hl(ch.words[i]); }
        this.raf = requestAnimationFrame(tick);
      };
      tick();
      src.onended = () => { cancelAnimationFrame(this.raf); if (this.src === src) this.src = null; res(); };
    });
  }

  async speakSample(text, lang) {
    if (lang === 'tr' && this.s.ttsEngine === 'ahenk' && this.ahenk.usable) {
      try {
        const d = await this.ahenk.say(text, { steps: Number(this.s.ahenkSteps) || 16, speed: clamp(this.s.rate, 0.7, 1.4) });
        if (!this.ctx) this.ctx = new (window.AudioContext || window.webkitAudioContext)();
        await this.ctx.resume();
        const buf = this.ctx.createBuffer(1, d.audio.length, d.sampleRate); buf.copyToChannel(d.audio, 0);
        const s = this.ctx.createBufferSource(); s.buffer = buf; s.connect(this.out()); s.start();
        return;
      } catch (e) { this.app.toast('Ahenk: ' + (e.message || 'hata')); }
    }
    if (!('speechSynthesis' in window)) return;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    const v = Voices.pick(lang, lang === 'en' ? this.s.voiceEn : this.s.voiceTr);
    if (v) u.voice = v; u.lang = v ? v.lang : lang === 'en' ? 'en-US' : 'tr-TR'; u.rate = this.s.rate; u.volume = this.s.volume ?? 1;
    speechSynthesis.speak(u);
  }
}

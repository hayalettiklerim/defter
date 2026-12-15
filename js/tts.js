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
        const f = M.files[graphs[i]].f16.file, n = M.files[graphs[i]].f16.jsParts || 1;
        let str;
        if (n === 1) { if (!(window.AHENK_PARTS && window.AHENK_PARTS[f])) await load(`models/m-${graphs[i]}.js`); str = window.AHENK_PARTS[f]; }
        else {   // büyük dosyalar GitHub'a rahat yüklensin diye parçalı (≤ 4 MB)
          const ps = [];
          for (let k = 1; k <= n; k++) { if (!(window.AHENK_PARTS && window.AHENK_PARTS[`${f}#${k}`])) await load(`models/m-${graphs[i]}-${k}.js`); ps.push(window.AHENK_PARTS[`${f}#${k}`]); }
          str = ps.join('');
        }
        models[f] = await gunzip(await b64(str));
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

/* ---------- Piper: Almanca / İngilizce sinir ağı sesleri (rhasspy/piper, MIT) — cihazda, internetsiz ---------- */
const _scriptOnce = {};
function loadScriptOnce(src, test) {
  if (test && test()) return Promise.resolve();
  if (_scriptOnce[src]) return _scriptOnce[src];
  _scriptOnce[src] = new Promise((res, rej) => {
    const sc = document.createElement('script'); sc.src = src; sc.async = true;
    sc.onload = () => { delete _scriptOnce[src]; res(); };
    sc.onerror = () => { delete _scriptOnce[src]; rej(new Error(src + ' bulunamadı')); };
    document.head.appendChild(sc);
  });
  return _scriptOnce[src];
}
const _b64u8 = async (str) => {
  try { return new Uint8Array(await (await fetch('data:application/octet-stream;base64,' + str)).arrayBuffer()); }
  catch { const bin = atob(str); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; }
};
const _gunzip = async (u8) => new Response(new Blob([u8]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
class PiperClient {
  constructor() { this.state = 'idle'; this.msg = ''; this.voices = {}; this.loading = {}; this.reqs = new Map(); this.id = 1; this.q = Promise.resolve(); this.subs = []; this.failed = {}; }
  get usable() { return typeof Worker !== 'undefined' && 'DecompressionStream' in window && typeof WebAssembly === 'object'; }
  on(f) { this.subs.push(f); }
  emit() { this.subs.forEach((f) => { try { f(this); } catch {} }); }
  has(lang) { return !!(window.PIPER_MANIFEST ? window.PIPER_MANIFEST[lang] : ['de', 'en'].includes(lang)); }
  ready(lang) { return !!this.voices[lang]; }
  _call(msg, transfer) {
    return new Promise((res, rej) => { const id = this.id++; this.reqs.set(id, { res, rej }); this.w.postMessage({ ...msg, id }, transfer || []); });
  }
  init() {
    if (this._init) return this._init;
    this._init = (async () => {
      if (!this.usable) throw new Error('Bu tarayıcı Almanca/İngilizce sinir ağı sesini desteklemiyor.');
      this.state = 'loading'; this.msg = 'Almanca/İngilizce ses motoru yükleniyor…'; this.emit();
      await loadScriptOnce('lib/piper/piper-motor.js', () => window.PIPER_WORKER_SRC);
      await loadScriptOnce('lib/piper/fonem.js', () => window.PIPER_PHON);
      await loadScriptOnce('models/piper-manifest.js', () => window.PIPER_MANIFEST);
      await loadScriptOnce('lib/ort/ort-wasm.gz.js', () => window.AHENK_WASM_GZ || window.PIPER_ORT_WASM);
      if (window.AHENK_WASM_GZ) window.PIPER_ORT_WASM = window.AHENK_WASM_GZ;
      const wasm = await _gunzip(await _b64u8(window.PIPER_ORT_WASM));
      const phonWasm = await _gunzip(await _b64u8(window.PIPER_PHON.wasm));
      const phonDataBuf = await _gunzip(await _b64u8(window.PIPER_PHON.data));
      this.w = new Worker(URL.createObjectURL(new Blob([window.PIPER_WORKER_SRC], { type: 'text/javascript' })));
      await new Promise((res, rej) => {
        this.w.onmessage = ({ data }) => {
          if (data.type === 'ready') { res(); return; }
          if (data.type === 'voice') { const r = this.reqs.get(data.id); if (r) { this.reqs.delete(data.id); r.res(); } return; }
          const r = this.reqs.get(data.id);
          if (data.type === 'audio' && r) { this.reqs.delete(data.id); r.res({ audio: data.audio, sampleRate: data.sampleRate }); }
          else if (data.type === 'error') { if (r) { this.reqs.delete(data.id); r.rej(new Error(data.message)); } else rej(new Error(data.message)); }
        };
        this.w.onerror = (e) => rej(new Error(e.message || 'Piper işçisi açılamadı'));
        this.w.postMessage({ type: 'init', wasm, phonWasm, phonDataBuf }, [wasm, phonWasm, phonDataBuf]);
      });
      this.state = 'ready'; this.msg = ''; this.emit();
    })();
    this._init.catch((e) => { this.state = 'error'; this.msg = e.message; this._init = null; this.emit(); });
    return this._init;
  }
  voice(lang) {
    if (this.voices[lang]) return Promise.resolve();
    if (this.loading[lang]) return this.loading[lang];
    this.loading[lang] = (async () => {
      await this.init();
      const M = window.PIPER_MANIFEST[lang]; if (!M) throw new Error('Bu dil için ses yok: ' + lang);
      const label = lang === 'de' ? 'Almanca' : 'İngilizce';
      if (location.protocol === 'file:') throw new Error('doğal ' + label + ' ses yalnızca Yaprak sunucudan açıldığında (GitHub Pages ya da baslat) çalışır');
      this.msg = `${label} ses yükleniyor…`; this.emit();
      const files = M.files || [M.file], chunks = []; let got = 0;
      for (let k = 0; k < files.length; k++) {   // ≤ 4 MB parçalar (GitHub'a kolay yükleme)
        const r = await fetch(files[k]);
        if (!r.ok) throw new Error(label + ' ses dosyası bulunamadı (' + files[k] + ')');
        const b = new Uint8Array(await r.arrayBuffer()); chunks.push(b); got += b.length;
        this.msg = `${label} ses yükleniyor… %${Math.round((k + 1) / files.length * 100)}`; this.emit();
      }
      const u8 = new Uint8Array(got); let off = 0; for (const c of chunks) { u8.set(c, off); off += c.length; }
      this.msg = `${label} ses açılıyor…`; this.emit();
      const model = u8[0] === 0x1f && u8[1] === 0x8b ? await _gunzip(u8) : u8.buffer;   // sunucu zaten açtıysa
      await this._call({ type: 'voice', lang, model, cfg: { sample_rate: M.sample_rate, inference: M.inference, espeak: M.espeak } }, [model]);
      this.voices[lang] = true; this.msg = ''; this.emit();
    })();
    this.loading[lang].catch((e) => { this.failed[lang] = e.message; }).finally(() => { delete this.loading[lang]; });
    return this.loading[lang];
  }
  say(text, { lang = 'en', speed = 1 } = {}) {
    const run = async () => {
      await this.voice(lang);
      const t = performance.now();
      const d = await this._call({ type: 'say', lang, text, speed });
      d.ms = performance.now() - t; d.lang = lang;
      return d;
    };
    const p = this.q.then(run, run);
    this.q = p.catch(() => {});
    return p;
  }
}

/* ---------- Dil algılama: Türkçe / Almanca / İngilizce karışık metin ---------- */
const LangSeg = (() => {
  const W = (s) => new Set(s.split(/\s+/).filter(Boolean));
  const TR = W(`ve bir bu da de ile için çok daha en ama gibi olarak olan sonra kadar ne var yok değil ben sen o biz siz onlar şu her ise mi mı mu mü ki diye nasıl neden niçin nerede ne zaman hangi kim kendi bütün tüm bazı hiç hem ya veya fakat ancak çünkü eğer şimdi bugün yarın dün evet hayır lütfen teşekkür teşekkürler merhaba günaydın iyi kötü büyük küçük yeni eski güzel önce sonra burada orada şey zaman gün yıl adam kadın çocuk ev okul kitap su yemek gitmek gelmek yapmak etmek olmak demek anlamı anlamına türkçe almanca ingilizce kelime kelimeler cümle örnek not notlar ders konu fiil isim sıfat zamir çoğul tekil anlam soru cevap cevabı dikkat yani göre bile artık hep sadece yine böyle şöyle öyle onun bunun benim senin bizim sizin onların bana sana ona beni seni onu`);
  const DE = W(`der die das den dem des ein eine einen einem einer eines und oder aber ist sind war waren bin bist hat haben habe hast wird werden wurde ich du er sie es wir ihr mich dich sich mir dir ihm ihn uns euch nicht kein keine keinen auch noch schon nur sehr mit von zu zum zur für auf aus bei nach über unter vor hinter neben zwischen durch gegen ohne um wie was wer wo wann warum wohin woher welche welcher welches dass weil wenn als ob so dann denn doch ja nein bitte danke hallo tschüss guten tag morgen abend nacht heute gestern gut schlecht groß klein neu alt schön hier dort jetzt immer nie oft viel viele wenig mehr man kann können muss müssen will wollen soll sollen darf dürfen mag möchte gehen kommen machen sagen sehen geben nehmen essen trinken wohnen heißen heiße heißt spielen lernen arbeiten haus schule buch wasser mann frau kind kinder hund katze freund freundin mutter vater stadt land zeit jahr woche straße auto deutsch deutschland sprechen spricht`);
  const EN = W(`the a an and or but is are was were be been being am i you he she it we they me him her us them my your his its our their this that these those what who where when why how which there here not no yes do does did done have has had will would can could should shall may might must of to in on at by for with from about into over under after before between through without up down out off again very also only just too more most some any all each every one two first new old good great little big other same such than then so if because as while until please thank thanks hello hi bye go goes going went come came make made say said see saw get got take took know think want like look use find give tell work call try ask need feel become leave put mean keep let begin seem help talk turn start show hear play run move live believe hold bring happen write provide sit stand lose pay meet include continue set learn change lead understand watch follow stop create speak read allow add spend grow open walk win offer remember love consider appear buy wait serve die send expect build stay fall cut reach kill remain people time year day way man woman child world school life hand part place case week company system program question government number night point home water room mother area money story fact month lot right study book eye job word business issue side kind head house service friend father power hour game line end member law car city community name president team minute idea kid body information back parent face others level office door health person art war history party result morning reason research girl guy moment air teacher force education apple dog cat english`);
  const TR_SUF = /(lar|ler|lık|lik|luk|lük|dır|dir|dur|dür|tır|tir|tur|tür|yor|mak|mek|ları|leri|sın|sin|sun|sün|ım|im|um|üm|ımız|imiz|ında|inde|ından|inden|daki|deki|nın|nin|nun|nün|yla|yle|ca|ce|ça|çe|dan|den|tan|ten|acak|ecek|mış|miş|muş|müş|dı|di|du|dü|tı|ti|tu|tü)$/;
  const DE_PAT = /(sch|ung$|heit$|keit$|lich$|chen$|tz|ck|ß|ä|^ge.+t$|^ver|^be[a-zäöü]{3,}|^zu|ie|ei|eu|äu|pf|^sp|^st[a-zäöü]|en$|er$|zt$)/;
  const EN_PAT = /(th|wh|^w|ing$|tion$|ness$|ly$|ou|ea|ee|oo|ght|y$|ck|^kn|qu|w[aeiou]|'s$|n't$|'re$|'ll$|'ve$|ed$)/;
  // sık kelime + harf üçlüsü modeli (js/dil-veri.js); yoksa yalnızca kurallar
  let M = null;
  function model() {
    if (M || !window.YAPRAK_DIL) return M;
    M = {};
    for (const l in window.YAPRAK_DIL) {
      const d = window.YAPRAK_DIL[l], words = new Map();
      for (const z in d.w) d.w[z].split(' ').forEach((w) => words.set(w, +z));
      M[l] = { words, tri: d.t, floor: d.f };
    }
    return M;
  }
  const lowTr = (x) => x.replace(/I/g, 'ı').replace(/İ/g, 'i').toLowerCase();
  // tek kelime puanı: {tr, de, en} (yüksek = o dile daha uygun)
  function score(raw) {
    const core = raw.replace(/^[^\p{L}']+|[^\p{L}']+$/gu, '');
    if (!core || !/\p{L}/u.test(core)) return null;
    const wTr = lowTr(core), wl = core.toLowerCase();
    const s = { tr: 0, de: 0, en: 0 };
    const md = model();
    if (md) {
      for (const l of ['tr', 'de', 'en']) {
        const m = md[l]; if (!m) continue;
        const w = l === 'tr' ? wTr : wl;
        const x = '^' + w + '$'; let ll = 0, n = 0;
        for (let i = 0; i < x.length - 2; i++) { const v = m.tri[x.slice(i, i + 3)]; ll += v != null ? v : m.floor; n++; }
        s[l] += (n ? ll / n : m.floor) * 0.9;
        const z = m.words.get(w);
        if (z) s[l] += 2.2 + z * 0.35;
      }
      // ortak ölçek: en iyiye göre
      const mx = Math.max(s.tr, s.de, s.en); for (const k in s) s[k] -= mx;
    } else {
      if (TR.has(wTr)) s.tr += 3; if (DE.has(wl)) s.de += 3; if (EN.has(wl)) s.en += 3;
      if (wTr.length > 3 && TR_SUF.test(wTr)) s.tr += 1;
      if (DE_PAT.test(wl)) s.de += 0.8; if (EN_PAT.test(wl)) s.en += 0.8;
    }
    // harfler: kesin işaretler
    if (/[ışğ]/.test(wTr) || /[İı]/.test(core)) s.tr += 4;
    if (/ç/.test(wl)) s.tr += 2;
    if (/[äß]/.test(wl)) s.de += 4;
    if (/[öü]/.test(wl)) s.en -= 3;
    if (/[âîû]/.test(wl)) s.tr += 1;
    if (/[qwx]/.test(wl)) s.tr -= 2.5;
    if (/'(s|t|re|ll|ve|d|m)$/.test(wl)) s.en += 2;
    return s;
  }
  // metni dil parçalarına ayır: noktalama/çizgi/eşittir/parantez sınırlarında karar ver
  const SEP_AFTER = /([.!?…;:=]|[–—-]{1,2}|[,)\]»”"’])$/;
  function split(words, opt) {
    const langs = opt.langs && opt.langs.length ? opt.langs : ['tr', 'de', 'en'];
    const main = opt.main || langs[0];
    if (opt.mode && opt.mode !== 'auto') return [{ lang: opt.mode, words }];
    if (langs.length === 1) return [{ lang: langs[0], words }];
    // 1) parçalar
    const segs = []; let cur = [];
    words.forEach((w) => {
      if (/^[–—=:\-→>|/]+$/.test(w.t)) { cur.push(w); segs.push(cur); cur = []; return; }   // "Hund – köpek": çizgi önceki parçaya
      if (/^[(\[«“"]/.test(w.t) && cur.length) { segs.push(cur); cur = []; }
      cur.push(w);
      if (SEP_AFTER.test(w.t) && !/^\d+[.,]$/.test(w.t)) { segs.push(cur); cur = []; }
    });
    if (cur.length) segs.push(cur);
    // 2) her parçanın dili (elle işaretlenen önce)
    let prev = opt.prev || null;
    const out = segs.map((seg, segIdx) => {
      const forced = opt.mark && opt.mark(seg[0].g);
      if (forced) { prev = forced; return { lang: forced, words: seg }; }
      const tot = { tr: 0, de: 0, en: 0 }; let n = 0;
      seg.forEach((w) => { const s = score(w.t); if (s) { n++; for (const k in tot) tot[k] += s[k]; } });
      // "yabancı – Türkçe" sözlük satırı: ayraçtan sonraki parça büyük olasılıkla ana dil (Türkçe)
      const gloss = segIdx > 0 && /[–—=:\-→>(]$|^[(]/.test(segs[segIdx - 1][segs[segIdx - 1].length - 1].t + (seg[0].t[0] === '(' ? '(' : ''));
      let best = null, bv = -1e9, second = -1e9;
      langs.forEach((l) => { const v = tot[l] + (l === prev && !gloss ? 0.8 : 0) + (l === main ? (gloss ? 2.5 : 0.3) : 0); if (v > bv) { second = bv; bv = v; best = l; } else if (v > second) second = v; });
      if (!n) best = gloss ? main : (prev || main);
      else if (!gloss && bv - second < 0.6 && prev && langs.includes(prev)) best = prev;   // kararsızsa önceki dille devam
      prev = best;
      return { lang: best, words: seg };
    });
    // 3) aynı dildeki komşu parçaları birleştir
    const runs = [];
    out.forEach((r) => { const last = runs[runs.length - 1]; if (last && last.lang === r.lang) last.words = last.words.concat(r.words); else runs.push({ lang: r.lang, words: r.words.slice() }); });
    return runs;
  }
  function detect(text, langs) {
    const words = text.split(/\s+/).filter(Boolean).map((t, i) => ({ t, g: i }));
    const r = split(words, { langs: langs || ['tr', 'de', 'en'] });
    const cnt = {}; r.forEach((x) => { cnt[x.lang] = (cnt[x.lang] || 0) + x.words.length; });
    return Object.entries(cnt).sort((a, b) => b[1] - a[1])[0]?.[0] || 'tr';
  }
  // sese gidecek metin: tek başına duran "=", "–", "→" gibi işaretler okunmasın
  function speakText(words) { return words.map((w) => w.t).filter((t) => /[\p{L}\p{N}]/u.test(t)).join(' ').replace(/\s*[=→]\s*/g, ' ').trim() || words.map((w) => w.t).join(' '); }
  return { split, score, detect, speakText };
})();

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
    this.app = app; this.ahenk = new AhenkClient(); this.piper = new PiperClient();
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
    if (this._forceWeb) { this._forceWeb = false; return 'web'; }
    const m = this.langOpts().mode;
    if (this.s.ttsEngine !== 'ahenk') return 'web';
    if (m === 'de' || m === 'en') return this.piperOn() ? 'ahenk' : 'web';
    return (this.ahenk.usable && this.ahenk.state !== 'error') || this.piperOn() ? 'ahenk' : 'web';
  }
  // okuma dili seçenekleri: mode 'auto' | 'tr' | 'de' | 'en', langs: defterde olabilecek diller, mark: elle işaret
  langOpts() {
    if (this.app.langOpts) return this.app.langOpts();
    const l = this.s.ttsLang || 'auto';
    return { mode: l, langs: ['tr', 'de', 'en'], main: 'tr' };
  }
  piperOn() { return this.s.foreignVoice !== 'web' && this.piper.usable; }
  runsOf(ch) {
    const o = this.langOpts();
    const runs = LangSeg.split(ch.words, { ...o, prev: this._prevLang });
    if (runs.length) this._prevLang = runs[runs.length - 1].lang;
    return runs.map((r) => ({ words: r.words, text: LangSeg.speakText(r.words), lang: r.lang }));
  }
  webVoice(lang) {
    if (!this._wv) this._wv = {};
    if (!(lang in this._wv)) this._wv[lang] = Voices.pick(lang, lang === 'en' ? this.s.voiceEn : lang === 'de' ? this.s.voiceDe : this.s.voiceTr);
    return this._wv[lang];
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
    this.engine = this.pickEngine(); this._wv = null; this._prevLang = null;
    const mode = this.langOpts().mode;
    if (this.engine === 'web' && !('speechSynthesis' in window)) { this.app.toast('Bu tarayıcı sesli okumayı desteklemiyor.'); return; }
    this.setState('playing', this.engine === 'ahenk' ? 'Ahenk' : 'Tarayıcı sesi');
    if (this.engine === 'ahenk' && mode !== 'de' && mode !== 'en' && this.ahenk.usable && this.ahenk.state !== 'error') {
      if (this.ahenk.state !== 'ready') {
        this.setState('loading', this.ahenk.msg || 'Ahenk hazırlanıyor…');
        try { await this.ahenk.init(); } catch (e) {
          if (sess !== this.session) return;
          this.app.toast('Ahenk açılamadı, Türkçe kısımlar tarayıcı sesiyle okunacak. ' + (e.message || ''), 6000);
          if (!this.piperOn()) this.engine = 'web';
        }
        if (sess !== this.session) return;
        this.setState('playing', this.engine === 'ahenk' ? 'Ahenk' : 'Tarayıcı sesi');
      }
    }
    if (this.engine === 'ahenk') this.loopAhenk(sess); else this.loopWeb(sess);
  }
  pause() {
    if (this.state !== 'playing' && this.state !== 'loading') return;
    if (this.engine === 'ahenk' && this.ctx && this.state === 'playing') { this.ctx.suspend(); try { speechSynthesis.pause(); } catch {} this.setState('paused'); return; }
    const g = this.lastG;
    this.stop(true);
    this.lastG = g; this.setState('paused');
  }
  resume() {
    if (this.state !== 'paused') return;
    if (this.engine === 'ahenk' && this.ctx && this.ctx.state === 'suspended') { this.ctx.resume(); try { speechSynthesis.resume(); } catch {} this.setState('playing', 'Ahenk'); return; }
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
    while (sess === this.session) {
      if (this._timeUp) { this.finish('Seçtiğin süre doldu, okuma durdu.'); return; }
      const ch = await this.nextChunk(220);
      if (sess !== this.session) return;
      if (!ch) { this.finish(); return; }
      this.app.markSentence(ch.words);
      for (const r of this.runsOf(ch)) {
        if (sess !== this.session) return;
        await this.speakWeb(r, sess, this.webVoice(r.lang), r.lang);
      }
    }
  }
  noVoiceWarn(lang) {
    if (!this._warned) this._warned = {};
    if (this._warned[lang]) return; this._warned[lang] = true;
    const n = { tr: 'Türkçe', de: 'Almanca', en: 'İngilizce' }[lang] || lang;
    this.app.toast(`Bu cihazda ${n} tarayıcı sesi bulunamadı; varsayılan ses kullanılıyor.`, 5000);
  }
  speakWeb(ch, sess, voice, lang) {
    return new Promise((res) => {
      const u = new SpeechSynthesisUtterance(ch.text);
      if (!voice) this.noVoiceWarn(lang);
      u.lang = voice ? voice.lang : ({ en: 'en-US', de: 'de-DE' }[lang] || 'tr-TR');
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
  // bir dil parçasını sese çevir: Türkçe → Ahenk, Almanca/İngilizce → Piper; olmazsa tarayıcı sesi
  synthRun(ch, speed) {
    const web = Promise.resolve({ kind: 'web' });
    if (ch.lang === 'tr') {
      if (!this.ahenk.usable || this.ahenk.state === 'error') return web;
      return this.ahenk.say(ch.text, { steps: () => this.ahenkStepsNow(), speed }).then((d) => { this.adaptSteps(d); return { kind: 'audio', d }; }, () => ({ kind: 'web' }));
    }
    if (!this.piperOn() || this.piper.failed[ch.lang] || !this.piper.has(ch.lang)) return web;
    return this.piper.say(ch.text, { lang: ch.lang, speed }).then((d) => ({ kind: 'audio', d }), (e) => {
      if (!this._piperWarned) { this._piperWarned = true; this.app.toast(`${ch.lang === 'de' ? 'Almanca' : 'İngilizce'} ses açılamadı, cihazın sesiyle okunacak. ${e.message || ''}`, 6000); }
      this.piper.failed[ch.lang] = e.message || 'hata';
      return { kind: 'web' };
    });
  }
  async loopAhenk(sess) {
    if (!this.ctx) this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (this.ctx.state === 'suspended') await this.ctx.resume();
    const speed = clamp(this.s.rate, 0.7, 1.4);
    // birkaç cümleyi önceden hazırla: sıradaki okunurken arkadakiler seslendirilir
    const LOOK = 3, q = []; let ended = false;
    const fill = async () => {
      while (!ended && q.length < LOOK && sess === this.session) {
        const c = await this.nextChunk(260);
        if (sess !== this.session) return;
        if (!c) { ended = true; break; }
        const runs = this.runsOf(c);
        runs.forEach((r, k) => { r.last = k === runs.length - 1; const pr = this.synthRun(r, speed); pr.catch(() => {}); q.push({ ch: r, pr }); });
      }
    };
    await fill();
    if (sess !== this.session) return;
    if (!q.length) { this.finish(); return; }
    const lname = { tr: 'Ahenk', de: 'Almanca ses', en: 'İngilizce ses' };
    while (sess === this.session && q.length) {
      const { ch, pr } = q.shift();
      this.app.markSentence(ch.words); this.hl(ch.words[0]);
      let waitT = null;
      if (ch.lang !== 'tr' && this.piperOn() && !this.piper.ready(ch.lang)) {
        const upd = () => { if (this.state !== 'paused') this.setState('loading', this.piper.msg || 'Ses hazırlanıyor…'); };
        upd(); waitT = setInterval(upd, 400);
      } else this.setState(this.state === 'paused' ? 'paused' : 'playing', lname[ch.lang] + ' seslendiriyor…');
      const r = await pr; clearInterval(waitT);
      if (sess !== this.session) return;
      fill();
      this.setState(this.state === 'paused' ? 'paused' : 'playing', r.kind === 'web' ? 'Tarayıcı sesi' : lname[ch.lang]);
      if (r.kind === 'web') await this.speakWeb(ch, sess, this.webVoice(ch.lang), ch.lang);
      else await this.play({ ch, d: r.d }, sess);
      if (sess !== this.session) return;
      if (this._timeUp) { this.finish('Seçtiğin süre doldu, okuma durdu.'); return; }
      await fill();
      if (sess !== this.session) return;
      if (!q.length) { this.finish(); return; }
      const gap = /[.!?…]["'”’»)\]]*$/.test(ch.text) ? Math.max(0, Number(this.s.sentGap ?? 0.1)) : (Number(this.s.commaGap ?? 0.04) >= 0.3 ? 0.05 : Math.max(0.03, Number(this.s.commaGap ?? 0.04)));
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
    if (!lang || lang === 'auto') lang = LangSeg.detect(text, this.langOpts().langs);
    const playBuf = async (d) => {
      if (!this.ctx) this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      await this.ctx.resume();
      const buf = this.ctx.createBuffer(1, d.audio.length, d.sampleRate); buf.copyToChannel(d.audio, 0);
      const s = this.ctx.createBufferSource(); s.buffer = buf; s.connect(this.out()); s.start();
      this._sample = s;
    };
    if (this.s.ttsEngine === 'ahenk') {
      try {
        if (lang === 'tr' && this.ahenk.usable) { await playBuf(await this.ahenk.say(text, { steps: this.ahenkStepsNow(), speed: clamp(this.s.rate, 0.7, 1.4) })); return; }
        if ((lang === 'de' || lang === 'en') && this.piperOn()) {
          if (!this.piper.ready(lang) && !(this._toldPrep || (this._toldPrep = {}))[lang] && (this._toldPrep[lang] = true)) this.app.toast(`${lang === 'de' ? 'Almanca' : 'İngilizce'} ses ilk kez hazırlanıyor (bir kez, ~13 MB)…`, 4000);
          await playBuf(await this.piper.say(text, { lang, speed: clamp(this.s.rate, 0.7, 1.4) })); return;
        }
      } catch (e) { this.app.toast('Ses: ' + (e.message || 'hata')); }
    }
    if (!('speechSynthesis' in window)) return;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    const v = this.webVoice(lang);
    if (v) u.voice = v; u.lang = v ? v.lang : ({ en: 'en-US', de: 'de-DE' }[lang] || 'tr-TR'); u.rate = this.s.rate; u.volume = this.s.volume ?? 1;
    speechSynthesis.speak(u);
  }

}

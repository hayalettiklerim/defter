/* Yaprak — belgeyi sayfa çevirmeli, sesli, tek dosyalık bir "flipbook" (HTML) olarak dışa aktarır. */
'use strict';
const Exporter = (() => {
  const safe = (s) => s.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');

  function viewerBody(sprite) {
    return `${sprite}
<header class="topbar">
  <div class="brand"><span class="logo"><svg class="i"><use href="#i-book"/></svg></span>Yaprak <small>Flipbook</small></div>
  <div id="docTitle" class="doc-title"></div>
  <div class="tb-right">
    <button id="btnTheme" class="tb-btn" title="Tema değiştir">🎨<span>Klasik</span></button>
    <button id="btnFlip" class="tb-btn" title="Çevirme efekti">📄<span>Kıvrılma</span></button>
    <button id="btnSound" class="tb-btn" title="Kâğıt sesi"><svg class="i"><use href="#i-vol"/></svg></button>
    <button id="btnBoard" class="tb-btn" title="Akıllı tahta modu (dev düğmeler, altyazı, odak çubuğu)"><svg class="i"><use href="#i-board"/></svg><span>Tahta</span></button>
    <button id="btnFullTop" class="tb-btn" title="Tam ekran (F)"></button>
  </div>
</header>
<main>
  <section id="readerView" class="view active">
    <div id="stage" class="stage">
      <div id="camera"><div id="shift"><div id="book"></div></div></div>
      <button id="navPrev" class="nav-arrow prev" title="Önceki sayfa">‹</button>
      <button id="navNext" class="nav-arrow next" title="Sonraki sayfa">›</button>
    </div>
    <div class="reader-bar">
      <div class="rb-group navg">
        <button id="btnFirst" class="icon-btn" title="İlk sayfa"><svg class="i"><use href="#i-first"/></svg></button>
        <button id="btnPrev" class="icon-btn" title="Önceki"><svg class="i"><use href="#i-prev"/></svg></button>
        <input id="pageSlider" type="range" min="1" max="1" value="1" aria-label="Sayfa">
        <button id="btnNext" class="icon-btn" title="Sonraki"><svg class="i"><use href="#i-next"/></svg></button>
        <div class="page-ind"><input id="pageInput" type="text" inputmode="numeric"><span>/ <b id="pageTotal">1</b></span></div>
      </div>
      <div class="rb-sep"></div>
      <div class="rb-group">
        <button id="btnPlay" class="icon-btn play-btn" title="Sesli oku"><svg class="i"><use href="#i-play"/></svg></button>
        <button id="btnStop" class="icon-btn" title="Durdur"><svg class="i"><use href="#i-stop"/></svg></button>
        <div class="lang-toggle" title="Okuma dili (Oto: karışık metinde her kısım kendi dilinde)"><button data-l="auto" class="on">Oto</button><button data-l="tr">TR</button><button data-l="de">DE</button><button data-l="en">EN</button></div>
        <button id="btnVol" class="icon-btn vol-btn" title="Ses düzeyi"><svg class="i"><use href="#i-vol"/></svg></button>
        <span id="ttsStatus" class="tts-status"></span>
      </div>
      <div class="rb-sep"></div>
      <div class="rb-group">
        <button id="btnZoomOut" class="icon-btn" title="Uzaklaştır"><svg class="i"><use href="#i-zout"/></svg></button>
        <span id="zoomVal" class="zoom-val">100%</span>
        <button id="btnZoomIn" class="icon-btn" title="Yakınlaştır"><svg class="i"><use href="#i-zin"/></svg></button>
        <button id="btnFit" class="icon-btn" title="Sayfayı ekrana sığdır"><svg class="i"><use href="#i-fit"/></svg></button>
        <button id="btnLayout" class="icon-btn orient-btn" title="Yatay / dikey görünüm"></button>
        <button id="btn3d" class="icon-btn" title="3 boyutlu görünüm"><svg class="i"><use href="#i-cube"/></svg></button>
        <button id="btnFull" class="icon-btn" title="Tam ekran (F)"></button>
      </div>
    </div>
  </section>
</main>
<div id="popover" class="popover"></div>
<div id="popVol" class="bar-pop"><h4>Okuma sesi</h4><div class="vol-row"><svg class="i"><use href="#i-vol"/></svg><input id="volRange" type="range" min="0" max="1" step="0.05"><b id="volVal">100%</b></div>
<h4>Kâğıt sesi</h4><div class="vol-row"><span style="font-size:18px">📄</span><input id="sfxRange" type="range" min="0" max="1" step="0.05"><b id="sfxVal">60%</b></div></div>
<div id="toasts"></div>`;
  }

  async function collect(meta, opts, progress) {
    const file = await DB.get('files', meta.id);
    if (meta.kind === 'pdf') {
      const pd = await PdfDoc.open(meta, file.data);
      pd.quality = opts.quality;
      const pages = [], starts = [];
      try {
        for (let i = 0; i < pd.pageCount; i++) {
          progress(i / pd.pageCount, `Sayfa ${i + 1}/${pd.pageCount} hazırlanıyor…`);
          const el = pd.createPage(i);
          await el._ready;
          const wrap = el.querySelector('.pdf-wrap');
          const img = el._canvas ? el._canvas.toDataURL('image/jpeg', opts.jpeg) : '';
          const tl = el.querySelector('.text-layer');
          pages.push(`<div class="pdf-wrap" style="${wrap ? wrap.getAttribute('style') : ''}"><img src="${img}" alt=""><div class="text-layer">${tl ? tl.innerHTML : ''}</div></div>`);
          starts.push(i * PDF_G);
          if (el._canvas) { el._canvas.width = 0; el._canvas.height = 0; }
        }
        var toc = await pd.outline();
      } finally { pd.destroy(); }
      return { kind: 'pdf', W: pd.W, H: pd.H, pages, starts, vars: {}, toc };
    }
    const lay = await App.getLayout(meta, file.html);
    return { kind: 'flow', W: 600, H: 848, pages: lay.pages, starts: lay.starts, vars: lay.vars || App.flowVars(), paper: App.settings.paper, toc: tocFromPages(lay.pages) };
  }

  // Ahenk dosyalarını (file:// ya da http) Blob olarak getirir
  async function ahenkFiles() {
    const list = [
      ['ahenk/yerel-motor.js', () => window.AHENK_WORKER_SRC && 'window.AHENK_WORKER_SRC=' + JSON.stringify(window.AHENK_WORKER_SRC) + ';\n'],
      ['lib/ort/ort-wasm.gz.js', () => window.AHENK_WASM_GZ && 'window.AHENK_WASM_GZ="' + window.AHENK_WASM_GZ + '";\n'],
      ['models/m-manifest.js', () => window.AHENK_MANIFEST && 'window.AHENK_MANIFEST=' + JSON.stringify(window.AHENK_MANIFEST) + ';\n'],
    ];
    if (!window.AHENK_MANIFEST) await new Promise((res, rej) => { const sc = document.createElement('script'); sc.src = 'models/m-manifest.js'; sc.onload = res; sc.onerror = () => rej(new Error('models/m-manifest.js bulunamadı')); document.head.appendChild(sc); });
    for (const g of ['text', 'cond', 'step', 'decoder']) {
      const F = window.AHENK_MANIFEST.files[g].f16, n = F.jsParts || 1;
      for (let k = 1; k <= n; k++) {
        const key = n === 1 ? F.file : `${F.file}#${k}`;
        list.push([n === 1 ? `models/m-${g}.js` : `models/m-${g}-${k}.js`, () => window.AHENK_PARTS && window.AHENK_PARTS[key] && `(window.AHENK_PARTS=window.AHENK_PARTS||{})["${key}"]="${window.AHENK_PARTS[key]}";\n`]);
      }
    }
    const out = [];
    for (const [path, ser] of list) {
      let blob = null;
      if (location.protocol !== 'file:') { try { const r = await fetch(path); if (r.ok) blob = await r.blob(); } catch {} }
      if (!blob) {
        let txt = ser();
        if (!txt) {
          await new Promise((res, rej) => { const sc = document.createElement('script'); sc.src = path + '?x=' + Date.now(); sc.onload = res; sc.onerror = () => rej(new Error(path + ' bulunamadı')); document.head.appendChild(sc); });
          txt = ser();
        }
        if (!txt) throw new Error(path + ' okunamadı');
        blob = new Blob([txt], { type: 'text/javascript' });
      }
      out.push([path, blob]);
    }
    if (App.reader.ahenk.state === 'ready') { delete window.AHENK_WASM_GZ; delete window.AHENK_PARTS; }
    return out;
  }

  function b64ToBytes(b64) { const bin = atob(b64); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; }

  // başlatıcı.exe + [ad uzunluğu][ad][veri uzunluğu][veri]... + "YAPRAKFB" ek uzunluğu dosya sayısı
  function buildExe(files) {
    if (!window.YAPRAK_EXE_STUB) throw new Error('Windows başlatıcısı (js/exe-stub.js) bulunamadı.');
    const enc = new TextEncoder();
    const parts = [b64ToBytes(window.YAPRAK_EXE_STUB)];
    let total = 0;
    for (const [name, blob] of files) {
      const nm = enc.encode(name);
      const head = new DataView(new ArrayBuffer(4 + nm.length + 4));
      head.setUint32(0, nm.length, true); new Uint8Array(head.buffer, 4, nm.length).set(nm); head.setUint32(4 + nm.length, blob.size, true);
      parts.push(head.buffer, blob);
      total += head.byteLength + blob.size;
    }
    const foot = new DataView(new ArrayBuffer(16));
    enc.encode('YAPRAKFB').forEach((c, i) => foot.setUint8(i, c));
    foot.setUint32(8, total, true); foot.setUint32(12, files.length, true);
    parts.push(foot.buffer);
    return new Blob(parts, { type: 'application/vnd.microsoft.portable-executable' });
  }

  /* ---------- Pardus / Debian paketi (.deb): ar( debian-binary, control.tar.gz, data.tar.gz ) ---------- */
  const enc = new TextEncoder();
  const oct = (n, len) => n.toString(8).padStart(len, '0');
  function slugify(t) {
    const m = { ç: 'c', ğ: 'g', ı: 'i', i: 'i', ö: 'o', ş: 's', ü: 'u', â: 'a', î: 'i', û: 'u' };
    const s = t.toLocaleLowerCase('tr').replace(/[çğıiöşüâîû]/g, (c) => m[c] || c).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
    return s || 'defter';
  }
  function tarBlob(entries, mtime) {
    const parts = [];
    for (const e of entries) {
      const size = e.dir ? 0 : (e.data.size ?? e.data.length);
      const h = new Uint8Array(512);
      const put = (str, off, len) => h.set(enc.encode(str).subarray(0, len), off);
      let name = e.name, prefix = '';
      if (enc.encode(name).length > 99) { const i = name.lastIndexOf('/', 150); prefix = name.slice(0, i); name = name.slice(i + 1); }
      put(name, 0, 100); put(oct(e.mode || (e.dir ? 0o755 : 0o644), 7) + '\0', 100, 8); put(oct(0, 7) + '\0', 108, 8); put(oct(0, 7) + '\0', 116, 8);
      put(oct(size, 11) + '\0', 124, 12); put(oct(mtime, 11) + '\0', 136, 12); put('        ', 148, 8);
      h[156] = e.dir ? 53 : 48; put('ustar\0', 257, 6); put('00', 263, 2); put('root', 265, 32); put('root', 297, 32); put(prefix, 345, 155);
      let sum = 0; for (const b of h) sum += b;
      put(oct(sum, 6) + '\0 ', 148, 8);
      parts.push(h);
      if (!e.dir) { parts.push(e.data); const pad = (512 - (size % 512)) % 512; if (pad) parts.push(new Uint8Array(pad)); }
    }
    parts.push(new Uint8Array(1024));
    return new Blob(parts);
  }
  async function gz(blob) {
    if (!('CompressionStream' in window)) return { blob, ext: '' };
    return { blob: await new Response(blob.stream().pipeThrough(new CompressionStream('gzip'))).blob(), ext: '.gz' };
  }
  function arBlob(members, mtime) {
    const parts = ['!<arch>\n'];
    const f = (v, n) => String(v).padEnd(n, ' ').slice(0, n);
    for (const m of members) {
      const size = m.blob.size;
      parts.push(f(m.name, 16) + f(mtime, 12) + f(0, 6) + f(0, 6) + f(100644, 8) + f(size, 10) + '`\n', m.blob);
      if (size % 2) parts.push('\n');
    }
    return new Blob(parts, { type: 'application/vnd.debian.binary-package' });
  }
  function iconPng() {
    const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'); const k = 4;
    x.fillStyle = '#e0a04a'; x.beginPath(); x.roundRect ? x.roundRect(0, 0, 256, 256, 56) : x.rect(0, 0, 256, 256); x.fill();
    x.fillStyle = '#fff8ea'; x.strokeStyle = '#2a1708'; x.lineWidth = 10; x.lineJoin = 'round';
    const leaf = (s) => { x.beginPath(); x.moveTo(128, 80); x.quadraticCurveTo(128 + s * 40, 52, 128 + s * 72, 66); x.lineTo(128 + s * 72, 190); x.quadraticCurveTo(128 + s * 40, 176, 128, 196); x.closePath(); x.fill(); x.stroke(); };
    leaf(-1); leaf(1);
    return new Promise((r) => c.toBlob(r, 'image/png'));
  }
  async function buildDeb(files, title) {
    const slug = slugify(title), pkg = 'yaprak-' + slug, dir = `opt/yaprak-defter/${slug}`;
    const now = new Date(), mtime = Math.floor(now / 1000);
    const ver = `1.${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}.${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}`;
    const desktop = `[Desktop Entry]\nType=Application\nName=${title}\nName[tr]=${title}\nComment=Yaprak sesli defter (sayfa çevirmeli, sesli okuma)\nExec=xdg-open /${dir}/index.html\nIcon=/${dir}/ikon.png\nTerminal=false\nCategories=Education;Office;\nStartupNotify=true\n`;
    const icon = await iconPng();
    const dirs = new Set(['./', './opt/', './opt/yaprak-defter/', `./${dir}/`, './usr/', './usr/share/', './usr/share/applications/']);
    for (const [name] of files) { const parts = name.split('/'); for (let i = 1; i < parts.length; i++) dirs.add(`./${dir}/${parts.slice(0, i).join('/')}/`); }
    const data = [...[...dirs].sort().map((d) => ({ name: d, dir: true })),
      ...files.map(([name, blob]) => ({ name: `./${dir}/${name}`, data: blob })),
      { name: `./${dir}/ikon.png`, data: icon },
      { name: `./usr/share/applications/${pkg}.desktop`, data: new Blob([desktop]) }];
    const kb = Math.ceil(data.reduce((n, e) => n + (e.dir ? 0 : e.data.size ?? e.data.length), 0) / 1024);
    const control = `Package: ${pkg}\nVersion: ${ver}\nSection: education\nPriority: optional\nArchitecture: all\nMaintainer: Yaprak Sesli Defter <yaprak@localhost>\nInstalled-Size: ${kb}\nDescription: ${title.replace(/\n/g, ' ')} - Yaprak sesli defter\n Sayfa cevirmeli, sesli okumali defter. Yaprak ile hazirlandi.\n Kurulduktan sonra uygulama menusunde "${title.replace(/\n/g, ' ')}" adiyla bulunur.\n`;
    const ctl = await gz(tarBlob([{ name: './', dir: true }, { name: './control', data: new Blob([control]) }], mtime));
    const dat = await gz(tarBlob(data, mtime));
    const blob = arBlob([{ name: 'debian-binary', blob: new Blob(['2.0\n']) }, { name: 'control.tar' + ctl.ext, blob: ctl.blob }, { name: 'data.tar' + dat.ext, blob: dat.blob }], mtime);
    return { blob, name: `${pkg}_${ver}_all.deb` };
  }

  async function run(meta, opts) {
    const A = window.YAPRAK_ASSETS;
    if (!A) throw new Error('Dışa aktarma dosyası (js/export-assets.js) bulunamadı.');
    const progress = (f, t) => App.busy(true, t, f);
    progress(0, 'Flipbook hazırlanıyor…');
    const data = await collect(meta, opts, progress);
    progress(0.95, 'Dosya oluşturuluyor…');
    let notes = [];
    if (opts.notes) {
      notes = (await DB.byIndex('notes', 'docId', meta.id)).map((n) => {
        const c = NOTE_COLORS[n.color || 0] || NOTE_COLORS[0];
        return { g0: n.g0, g1: n.g1, text: n.text || '', bg: c.bg, line: c.line };
      });
    }
    const withAhenk = (opts.format === 'exe' || opts.format === 'deb') && opts.ahenk;
    let ink = {}, tabs = [];
    if (opts.notes) {
      for (const r of await DB.byIndex('ink', 'docId', meta.id)) if (r.strokes && r.strokes.length) ink[r.page] = r.strokes;
      tabs = (await DB.byIndex('tabs', 'docId', meta.id)).map((t) => ({ page: t.page, label: t.label, color: t.color }));
    }
    const payload = {
      id: meta.id, title: meta.name, ...data, notes, ink, tabs, ahenk: withAhenk, langs: meta.langs || App._autoLangs || null, langMarks: meta.langMarks || [],
      cover: !!App.settings.cover,
      settings: { coverColor: App.settings.coverColor, leaves: App.settings.leaves, volume: App.settings.volume, sfx: App.settings.sfx, fontFamily: App.settings.fontFamily, theme: App.settings.theme, flipStyle: App.settings.flipStyle, view3d: App.settings.view3d, tilt: App.settings.tilt, spin: App.settings.spin, ttsLang: App.langMode ? App.langMode() : App.settings.ttsLang, rate: App.settings.rate, sound: App.settings.sound, ahenkSteps: App.settings.ahenkSteps },
    };
    const sprite = document.querySelector('body > svg').outerHTML;
    const html = `<!doctype html>
<html lang="tr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover">
<meta name="generator" content="Yaprak — Sesli Defter Okuyucu">
<title>${Importer.esc(meta.name)} — Yaprak Flipbook</title>
<link rel="icon" href="${document.querySelector('link[rel=icon]').getAttribute('href')}">
<style>${A.css}</style>
</head>
<body data-theme="${App.settings.theme}">
${viewerBody(sprite)}
<script>window.YAPRAK_DATA = ${safe(JSON.stringify(payload))};</script>
<script>${safe(A.book)}</script>
<script>${safe(A.shared)}</script>
<script>${safe(A.dil || '')}</script>
<script>${safe(A.tts)}</script>
<script>${safe(A.runtime)}</script>
</body>
</html>`;
    const htmlBlob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const base = meta.name.replace(/[\\/:*?"<>|#&'()]/g, ' ').replace(/\s+/g, ' ').trim() || 'Flipbook';
    let out, fname;
    if (opts.format === 'exe' || opts.format === 'deb') {
      const files = [['index.html', htmlBlob]];
      if (withAhenk) { progress(0.97, 'Ahenk sesi ekleniyor…'); files.push(...(await ahenkFiles())); }
      if (opts.format === 'exe') { out = buildExe(files); fname = `${base}.exe`; }
      else { progress(0.98, 'Pardus paketi hazırlanıyor…'); const r = await buildDeb(files, meta.name); out = r.blob; fname = r.name; }
    } else { out = htmlBlob; fname = `${base} - flipbook.html`; }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(out);
    a.download = fname;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 8000);
    App.busy(false);
    return out.size;
  }

  function open(meta) {
    const m = document.getElementById('exportModal');
    m.querySelector('#exName').textContent = meta.name;
    m.querySelector('#exPdfRow').classList.toggle('hidden', meta.kind !== 'pdf');
    let format = 'html';
    const hint = () => {
      m.querySelector('#exAhenkRow').classList.toggle('hidden', format === 'html');
      m.querySelector('#exHint').innerHTML = format === 'deb'
        ? '<b>Pardus / Linux paketi (.deb)</b> iner. Pardus\'ta (ETAP tahtalar dahil) dosyaya çift tıkla → <b>Paket Yükleyici</b> açılır → Kur. Defter, uygulama menüsünde kendi simgesiyle görünür ve tarayıcıda sayfa çevirmeli açılır. İnternet gerekmez. Kurulum için yönetici şifresi istenebilir.'
        : format === 'exe'
        ? 'Çift tıklayınca açılan bir Windows programı (.exe) iner. Yaprak kurulu olmayan bilgisayarlarda da defter, sayfa çevirmeli olarak tarayıcıda açılır. İnternet gerekmez.<br><b>İlk açılışta</b> Windows “bilgisayarınızı korudu” uyarısı verebilir: <b>Ek bilgi → Yine de çalıştır</b>.'
        : 'Tek bir HTML dosyası iner. Her tarayıcıda açılır; GitHub\'a, okul sitesine, Drive\'a yükleyebilir ya da WhatsApp ve e-postayla gönderebilirsin. İnternet gerekmez. Sesli okuma cihazın kendi sesleriyle yapılır.';
    };
    m.querySelectorAll('#exFormat button').forEach((b) => { b.onclick = () => { format = b.dataset.v; m.querySelectorAll('#exFormat button').forEach((x) => x.classList.toggle('on', x === b)); hint(); }; b.classList.toggle('on', b.dataset.v === format); });
    hint();
    m.classList.add('open');
    m.querySelector('#exGo').onclick = async () => {
      m.classList.remove('open');
      const q = m.querySelector('#exQuality').value;
      const opts = { format, ahenk: m.querySelector('#exAhenk').checked, notes: m.querySelector('#exNotes').checked, quality: q === 'high' ? 2.2 : q === 'low' ? 1.1 : 1.6, jpeg: q === 'high' ? 0.88 : 0.8 };
      try {
        const size = await run(meta, opts);
        App.toast(format === 'deb' ? `Pardus paketi indirildi (${(size / 1048576).toFixed(1)} MB). Pardus'ta çift tıklayıp kurabilirsin.` : format === 'exe' ? `Windows programı indirildi (${(size / 1048576).toFixed(1)} MB). Çift tıklayınca defter açılır.` : `Flipbook indirildi (${(size / 1048576).toFixed(1)} MB). Dosyayı herhangi bir tarayıcıda açabilir, internete yükleyebilirsin.`, 7000);
      } catch (e) { console.error(e); App.busy(false); App.toast('Dışa aktarılamadı: ' + (e.message || e), 6000); }
    };
    m.querySelector('#exCancel').onclick = () => m.classList.remove('open');
    m.onclick = (e) => { if (e.target === m) m.classList.remove('open'); };
  }

  return { open, run };
})();

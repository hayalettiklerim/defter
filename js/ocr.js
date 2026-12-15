/* Yaprak — Fotoğraftan metin (OCR)
   Kitap/defter sayfasının fotoğrafını Tesseract.js (Apache-2.0) ile yazıya çevirir, deftere ekler.
   Tamamen cihazda çalışır; dosyadan (file://) açıldığında da: çekirdek, işçi ve dil verisi
   JS dosyalarına gömülüdür (araclar/ocr-gom.py), gerektiğinde yüklenir. */
'use strict';
const OCR = (() => {
  const $o = (q) => document.querySelector(q);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  let items = [];          // {id, file, url, rot}
  let worker = null, workerLangs = '', cancel = false, opts = {}, speaking = false;

  /* ---------- kaynakları yükle ---------- */
  const loaded = {};
  function loadScript(src) {
    if (loaded[src]) return loaded[src];
    loaded[src] = new Promise((res, rej) => {
      const s = document.createElement('script'); s.src = src; s.async = true;
      s.onload = res; s.onerror = () => { delete loaded[src]; rej(new Error(src + ' yüklenemedi')); };
      document.head.appendChild(s);
    });
    return loaded[src];
  }
  const b64u8 = (b) => { const s = atob(b), a = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a; };
  const gunzipText = (u8) => new Response(new Blob([u8]).stream().pipeThrough(new DecompressionStream('gzip'))).text();

  async function getWorker(langs, prog) {
    if (worker && workerLangs === langs) return worker;
    if (worker) { try { await worker.terminate(); } catch {} worker = null; }
    prog('OCR motoru yükleniyor…', 0.02);
    await Promise.all([loadScript('lib/ocr/tesseract.min.js'), loadScript('lib/ocr/ocr-worker.js'), loadScript('lib/ocr/ocr-core.js')]);
    const list = langs.split('+');
    prog('Dil verisi yükleniyor…', 0.06);
    await Promise.all(list.map((l) => loadScript(`models/ocr-${l}.js`)));
    const coreText = await gunzipText(b64u8(window.YAPRAK_OCR_CORE_GZ));
    // çekirdek işçinin içine gömülür (file:// açılışta ayrı blob yüklenemez)
    const data = {}; list.forEach((l) => { data[l] = window.YAPRAK_OCR_LANG[l]; });
    // işçi, dil verisini ağdan değil buradan alsın (internetsiz ve file:// için)
    const prelude = 'self.__YL=' + JSON.stringify(data) + ';(function(){var F=self.fetch&&self.fetch.bind(self);self.fetch=function(u,o){var s=String(u&&u.url||u),m=s.match(/([a-z_]+)\\.traineddata(\\.gz)?$/);' +
      'if(m&&self.__YL[m[1]]){var b=atob(self.__YL[m[1]]),a=new Uint8Array(b.length);for(var i=0;i<b.length;i++)a[i]=b.charCodeAt(i);return Promise.resolve(new Response(a));}return F(u,o);};})();\n';
    const workerURL = URL.createObjectURL(new Blob([prelude, coreText, '\n;self.TesseractCore=TesseractCore;\n', window.YAPRAK_OCR_WORKER], { type: 'application/javascript' }));
    prog('OCR motoru başlatılıyor…', 0.1);
    worker = await Tesseract.createWorker(langs, 1, {
      workerPath: workerURL, corePath: 'gomulu/tesseract-core.js', langPath: 'yaprak-ocr', workerBlobURL: false, gzip: true, cacheMethod: 'none',
      logger: (m) => { if (m && m.status === 'recognizing text' && opts.onRec) opts.onRec(m.progress || 0); },
    });
    workerLangs = langs;
    return worker;
  }

  /* ---------- fotoğrafı hazırla: döndür, boyutla, gri + kontrast ---------- */
  async function prepare(it) {
    // kırpılmış / döndürülmüş fotoğraf (Tarayici), sonra OCR için gri + kontrast
    const bmp = await Tarayici.process(it, { maxSide: 2600, filter: 'belge' });   // gölge giderilmiş, net
    it = { ...it, rot: 0 };   // döndürme Tarayici'de yapıldı
    const w0 = bmp.width, h0 = bmp.height;
    const long = Math.max(w0, h0);
    const k = long > 2600 ? 2600 / long : long < 1300 ? Math.min(2, 1300 / long) : 1;
    const w = Math.round(w0 * k), h = Math.round(h0 * k);
    const r = ((it.rot % 360) + 360) % 360, side = r === 90 || r === 270;
    const c = document.createElement('canvas'); c.width = side ? h : w; c.height = side ? w : h;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.translate(c.width / 2, c.height / 2); g.rotate(r * Math.PI / 180);
    g.imageSmoothingQuality = 'high'; g.drawImage(bmp, -w / 2, -h / 2, w, h);
    g.setTransform(1, 0, 0, 1, 0, 0);
    // gri ton + %1–%99 aralığına kontrast germe (gölge/soluk baskıyı düzeltir)
    const im = g.getImageData(0, 0, c.width, c.height), d = im.data, hist = new Uint32Array(256), n = d.length / 4;
    for (let i = 0; i < d.length; i += 4) { const y = (d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114) | 0; d[i] = y; hist[y]++; }
    let lo = 0, hi = 255, acc = 0;
    for (; lo < 255; lo++) { acc += hist[lo]; if (acc > n * 0.01) break; }
    acc = 0; for (; hi > 0; hi--) { acc += hist[hi]; if (acc > n * 0.01) break; }
    if (hi - lo < 40) { lo = 0; hi = 255; }
    const lut = new Uint8ClampedArray(256); for (let v = 0; v < 256; v++) lut[v] = (v - lo) * 255 / (hi - lo);
    for (let i = 0; i < d.length; i += 4) { const y = lut[d[i]]; d[i] = d[i + 1] = d[i + 2] = y; }
    g.putImageData(im, 0, 0);
    return c;
  }

  /* ---------- sonucu HTML'ye çevir ---------- */
  function toHtml(data, confLimit = 62) {
    const out = [];
    const all = [];
    (data.blocks || []).forEach((b) => {
      const ls = [];
      (b.paragraphs || []).forEach((p) => (p.lines || []).forEach((l) => { const ws = (l.words || []).filter((w) => w.text.trim()); if (ws.length) ls.push({ l, ws }); }));
      if (ls.length) all.push(ls);
    });
    const hs = []; all.forEach((ls) => ls.forEach(({ l }) => hs.push(l.bbox.y1 - l.bbox.y0)));
    hs.sort((a, b) => a - b);
    const medH = hs.length ? hs[hs.length >> 1] : 20;
    for (const ls of all) {
      // satır aralıklarına ve satır sonlarına bakarak paragrafları yeniden kur
      const gaps = []; for (let i = 1; i < ls.length; i++) gaps.push(ls[i].l.bbox.y0 - ls[i - 1].l.bbox.y1);
      const sg = [...gaps].sort((a, b) => a - b), medGap = sg.length ? sg[sg.length >> 1] : medH * 0.5;
      const right = Math.max(...ls.map((x) => x.l.bbox.x1)), left = Math.min(...ls.map((x) => x.l.bbox.x0)), width = right - left || 1;
      const paras = []; let cur = [];
      ls.forEach((x, i) => {
        if (i) {
          const gap = gaps[i - 1], prev = ls[i - 1];
          const prevText = prev.l.text.trim();
          const big = gap > Math.max(medGap * 1.7, medGap + medH * 0.45);
          const shortEnd = (prev.l.bbox.x1 - left) < width * 0.72 && /[.!?:…"”»]$/.test(prevText);
          const indent = (x.l.bbox.x0 - left) > medH * 1.2 && (prev.l.bbox.x0 - left) < medH * 0.6;
          const hPrev = prev.l.bbox.y1 - prev.l.bbox.y0, hCur = x.l.bbox.y1 - x.l.bbox.y0;
          const sizeJump = hPrev > hCur * 1.3 || hCur > hPrev * 1.3;
          if (big || shortEnd || indent || sizeJump) { paras.push(cur); cur = []; }
        }
        cur.push(x);
      });
      if (cur.length) paras.push(cur);
      for (const lines of paras) {
        const parts = []; let joinNext = false;
        lines.forEach(({ ws }, li) => {
          ws.forEach((w, wi) => {
            let t = w.text, hyph = false;
            if (wi === ws.length - 1 && li < lines.length - 1 && /[A-Za-zÇĞİÖŞÜçğıöşüâîû][-¬]$/.test(t)) {   // "yıl-" + "dızdır" → "yıldızdır"
              const nx = lines[li + 1].ws[0];
              if (nx && /^[a-zçğıöşüâîû]/.test(nx.text)) { t = t.slice(0, -1); hyph = true; }
            }
            const low = w.confidence < confLimit && /[\p{L}\p{N}]/u.test(t);
            const html = low ? `<span class="ocr-low" title="Emin olunamadı (%${Math.round(w.confidence)})">${esc(t)}</span>` : esc(t);
            parts.push((parts.length && !joinNext ? ' ' : '') + html);
            joinNext = hyph;
          });
        });
        const plain = lines.map((x) => x.ws.map((w) => w.text).join(' ')).join(' ').trim();
        // gölge, kenar, leke gibi yazı olmayan parçaları at
        const allW = lines.flatMap((x) => x.ws);
        const avg = allW.reduce((a, w) => a + w.confidence, 0) / allW.length;
        const letters = (plain.match(/\p{L}/gu) || []).length, nonsp = plain.replace(/\s/g, '').length || 1;
        if (avg < 45 || letters / nonsp < 0.5 || !allW.some((w) => w.confidence >= 60 && /\p{L}{2}/u.test(w.text))) continue;
        const h = lines[0].l.bbox.y1 - lines[0].l.bbox.y0, words = plain.split(/\s+/).length;
        const heading = lines.length <= 2 && words <= 9 && !/[.,;:]$/.test(plain) &&
          (h > medH * 1.3 || (plain === plain.toLocaleUpperCase('tr') && /\p{Lu}{3}/u.test(plain) && words <= 6));
        out.push(heading ? `<h2>${parts.join('')}</h2>` : `<p>${parts.join('')}</p>`);
      }
    }
    return out.join('\n');
  }
  // anlamlı yazı oranı: yan/ters çekilmiş fotoğrafı yakalamak için
  function quality(data) {
    const ws = []; (data.blocks || []).forEach((b) => (b.paragraphs || []).forEach((p) => (p.lines || []).forEach((l) => (l.words || []).forEach((w) => ws.push(w)))));
    if (!ws.length) return 0;
    let good = 0, tot = 0;
    ws.forEach((w) => { const n = w.text.length; tot += n; if (w.confidence >= 70 && /\p{L}{2}/u.test(w.text)) good += n; });
    return tot ? good / tot : 0;
  }

  /* ---------- arayüz ---------- */
  function step(n) { [1, 2, 3, 4].forEach((i) => $o('#ocrStep' + i).classList.toggle('on', i === n)); if (n !== 4) $o('#ocrHeadT').textContent = '📷 Fotoğraftan metin ve PDF'; }
  function renderList() {
    const box = $o('#ocrList');
    $o('#ocrGo').disabled = !items.length; $o('#ocrPdf').disabled = !items.length;
    if (!items.length) { box.innerHTML = '<div class="ocr-empty">Henüz fotoğraf yok. Birden çok sayfa ekleyebilirsin; sırayla deftere girer.</div>'; return; }
    box.innerHTML = items.map((it, i) => `<div class="ocr-item" data-i="${i}">
      <div class="ocr-th" data-a="crop" title="Kırp">${it.thumb ? `<img src="${it.thumb}" alt="">` : `<img src="${it.url}" style="transform:rotate(${it.rot}deg)" alt="">`}${it.crop ? '<span class="ocr-cropped">✂ kırpıldı</span>' : ''}</div>
      <div class="ocr-it-b"><b>Sayfa ${i + 1}</b>
        <div class="ocr-it-a"><button data-a="crop" title="Kırp / istediğin yeri seç">✂</button><button data-a="rot" title="Sağa çevir">⟳</button><button data-a="up" title="Yukarı" ${i ? '' : 'disabled'}>↑</button><button data-a="down" title="Aşağı" ${i < items.length - 1 ? '' : 'disabled'}>↓</button><button data-a="del" class="danger" title="Çıkar">✕</button></div></div></div>`).join('');
  }
  function addFiles(files) {
    for (const f of files) {
      if (!/^image\//.test(f.type) && !/\.(jpe?g|png|webp|heic|bmp|gif)$/i.test(f.name)) continue;
      const it = { id: Math.random().toString(36).slice(2), file: f, url: URL.createObjectURL(f), rot: 0 };
      items.push(it);
      autoCrop(it);
    }
    renderList();
  }
  // sayfanın kenarlarını kendisi bulmayı dene (açık renkli kâğıt); bulursa kırpar, kullanıcı ✂ ile düzeltebilir
  async function autoCrop(it) {
    try {
      const base = await Tarayici.oriented(it, 900);
      const q = Tarayici.autoQuad(base);
      if (q) {
        const area = Math.abs((q[0][0] * q[1][1] - q[1][0] * q[0][1]) + (q[1][0] * q[2][1] - q[2][0] * q[1][1]) + (q[2][0] * q[3][1] - q[3][0] * q[2][1]) + (q[3][0] * q[0][1] - q[0][0] * q[3][1])) / 2;
        if (area > 0.25 && area < 0.93) it.crop = q;
      }
      it.thumb = await Tarayici.thumb(it);
      renderList();
    } catch {}
  }
  async function refreshThumb(it) { it.thumb = null; renderList(); try { it.thumb = await Tarayici.thumb(it); } catch {} renderList(); }
  /* ---------- PDF ---------- */
  let pdfOpt = { filter: 'belge', size: 'a4', margin: true, quality: 'normal' }, pdfBlob = null, pdfKey = '';
  const pdfName = () => (($o('#pdfName').value || 'Belge').trim().replace(/[\\/:*?"<>|#&']+/g, ' ').replace(/\s+/g, ' ').trim() || 'Belge');
  function openPdf() {
    if (!items.length) return;
    step(4); $o('#ocrHeadT').textContent = '📄 Fotoğraflardan PDF';
    if (!$o('#pdfName').value) $o('#pdfName').value = 'Belge ' + new Date().toLocaleDateString('tr-TR').replace(/\./g, '-');
    syncPdfUI(); pdfPreview();
  }
  function syncPdfUI() {
    $o('#pdfFilter').querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.v === pdfOpt.filter));
    $o('#pdfSize').querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.v === pdfOpt.size));
    $o('#pdfQ').querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.v === pdfOpt.quality));
    $o('#pdfMargin').checked = pdfOpt.margin;
    $o('#pdfInfo').textContent = `${items.length} sayfa`;
  }
  let prevTok = 0;
  async function pdfPreview() {
    const tok = ++prevTok, box = $o('#pdfPrev');
    box.innerHTML = items.map((it, i) => `<div class="pdf-pg ${pdfOpt.size === 'a4' ? 'a4' : ''}"><div class="pdf-pg-in" id="pp${i}"><span>…</span></div><i>${i + 1}</i></div>`).join('');
    for (let i = 0; i < items.length; i++) {
      if (tok !== prevTok) return;
      try { const u = await Tarayici.thumb(items[i], pdfOpt.filter); if (tok !== prevTok) return; const el = $o('#pp' + i); if (el) el.innerHTML = `<img src="${u}" alt="">`; } catch {}
    }
  }
  async function buildPdf() {
    const key = JSON.stringify([pdfOpt, items.map((it) => [it.id, it.rot, it.crop])]);
    if (pdfBlob && key === pdfKey) return pdfBlob;
    const info = $o('#pdfInfo'), acts = $o('#ocrStep4').querySelectorAll('.pdf-acts button');
    acts.forEach((b) => (b.disabled = true));
    try {
      pdfBlob = await Tarayici.makePdf(items, { ...pdfOpt, title: pdfName() }, (i, n) => { info.textContent = `PDF hazırlanıyor… sayfa ${i + 1} / ${n}`; });
      pdfKey = key;
      info.textContent = `${items.length} sayfa · ${(pdfBlob.size / 1048576).toFixed(pdfBlob.size > 1048576 * 10 ? 0 : 1)} MB`;
      return pdfBlob;
    } finally { acts.forEach((b) => (b.disabled = false)); }
  }
  function open(o = {}) {
    opts = { ...o };
    cancel = false; stopSpeak();
    if (!o.keep) { items.forEach((it) => URL.revokeObjectURL(it.url)); items = []; }
    renderList(); step(1);
    $o('#ocrToEditor').textContent = opts.toEditor ? 'Düzenleyiciye ekle' : 'Düzenleyicide aç';
    $o('#ocrSave').classList.toggle('hidden', !!opts.toEditor);
    $o('#ocrModal').classList.add('open');
    if (o.files && o.files.length) addFiles(o.files);
  }
  function close() {
    cancel = true; stopSpeak();
    $o('#ocrModal').classList.remove('open');
  }

  async function run() {
    if (!items.length) return;
    cancel = false; step(2);
    const langs = $o('#ocrLang').value;
    const prog = (t, f) => { $o('#ocrProgT').textContent = t; $o('#ocrProgB').style.width = Math.round(Math.max(0, Math.min(1, f)) * 100) + '%'; };
    let html = '';
    const keepImg = $o('#ocrKeepImg').checked;
    try {
      const w = await getWorker(langs, prog);
      for (let i = 0; i < items.length; i++) {
        if (cancel) return;
        const base = 0.12 + 0.88 * i / items.length, span = 0.88 / items.length;
        prog(`Sayfa ${i + 1} / ${items.length} hazırlanıyor…`, base);
        const c = await prepare(items[i]);
        const pv = $o('#ocrPrev'), pg = pv.getContext('2d'); const sc = Math.min(1, 520 / c.width, 300 / c.height);
        pv.width = Math.round(c.width * sc); pv.height = Math.round(c.height * sc); pg.drawImage(c, 0, 0, pv.width, pv.height);
        opts.onRec = (f) => prog(`Sayfa ${i + 1} / ${items.length} okunuyor… %${Math.round(f * 100)}`, base + span * f);
        let { data } = await w.recognize(c, { rotateAuto: true }, { text: true, blocks: true });
        if (cancel) return;
        // yazı çok bozuk çıktıysa fotoğraf yan ya da ters çekilmiş olabilir: diğer yönleri dene, en iyisini al
        let q = quality(data);
        if (q < 0.6 && !items[i].crop) {
          const r0 = items[i].rot; let bestRot = r0;
          for (const add of [90, 270, 180]) {
            if (cancel) return;
            prog(`Sayfa ${i + 1} / ${items.length}: fotoğrafın yönü deneniyor…`, base + span * 0.5);
            items[i].rot = (r0 + add) % 360;
            const r2 = (await w.recognize(await prepare(items[i]), { rotateAuto: true }, { text: true, blocks: true })).data;
            const q2 = quality(r2);
            if (q2 > q + 0.1) { q = q2; data = r2; bestRot = items[i].rot; }
            if (q > 0.8) break;
          }
          if (items[i].rot !== bestRot || bestRot !== r0) items[i].thumb = null;
          items[i].rot = bestRot;   // en iyi yön fotoğraf listesinde de kalır
          renderList();
        }
        let ph = toHtml(data);
        if (!ph.trim()) ph = '<p><i>(Bu sayfada yazı bulunamadı.)</i></p>';
        if (keepImg) {
          const small = await Tarayici.process(items[i], { maxSide: 1100, filter: 'renk' });
          ph = `<figure class="img"><img src="${small.toDataURL('image/jpeg', 0.82)}" data-rot="0" style="width:70%" alt="Sayfa ${i + 1} fotoğrafı"></figure>\n` + ph;
        }
        html += (items.length > 1 ? (i ? '\n<hr class="ocr-sep" data-sayfa="' + (i + 1) + '">\n' : '') : '') + ph;
      }
      opts.onRec = null;
      prog('Tamam', 1);
      $o('#ocrOut').innerHTML = html;
      const first = $o('#ocrOut').querySelector('h2, p');
      const t0 = first ? first.textContent.trim().replace(/\s+/g, ' ').slice(0, 40) : '';
      $o('#ocrTitle').value = opts.title || (t0 && first.tagName === 'H2' ? t0 : 'Fotoğraftan defter ' + new Date().toLocaleDateString('tr-TR'));
      step(3);
    } catch (e) {
      console.error(e);
      if (!cancel) { App.toast('Metne çevrilemedi: ' + (e.message || e), 7000); step(1); }
    }
  }
  function cleanOut() {
    const c = $o('#ocrOut').cloneNode(true);
    c.querySelectorAll('span.ocr-low').forEach((s) => s.replaceWith(document.createTextNode(s.textContent)));
    c.querySelectorAll('hr.ocr-sep').forEach((h) => h.replaceWith(document.createElement('hr')));
    c.normalize();
    return c.innerHTML;
  }
  async function save() {
    const name = ($o('#ocrTitle').value || 'Fotoğraftan defter').trim();
    let body = cleanOut();
    if (!/<h[12]/i.test(body.slice(0, 400))) body = `<h1>${esc(name)}</h1>\n` + body;
    const id = uid();
    await DB.put('files', { id, html: body });
    await DB.put('docs', { id, name, ext: 'fotoğraf', kind: 'flow', size: body.length, added: Date.now(), opened: 0, lastPage: 0, pageCount: 0, cover: makeCover(name, 'fotoğraf') });
    close();
    await App.renderLibrary();
    App.toast('Fotoğraftaki metin deftere dönüştü. Okumak için ▶ düğmesine bas.', 5000);
    App.openDoc(id);
  }
  function toEditor() {
    const body = cleanOut();
    close();
    if (opts.toEditor && typeof Editor !== 'undefined' && Editor.isOpen()) Editor.insert(body + '<p><br></p>');
    else Editor.open(null, { title: ($o('#ocrTitle').value || 'Fotoğraftan defter').trim(), html: body });
  }
  function stopSpeak() {
    speaking = false;
    try { if (App.reader.ctx) App.reader.ctx.suspend().then(() => App.reader.ctx.resume()); } catch {}
    try { speechSynthesis.cancel(); } catch {}
    const b = $o('#ocrListen'); if (b) b.textContent = '🔊 Dinle';
  }
  async function listen() {
    if (speaking) { stopSpeak(); return; }
    const sel = getSelection();
    let t = (sel && $o('#ocrOut').contains(sel.anchorNode) ? sel.toString() : '').trim();
    if (!t) t = $o('#ocrOut').innerText.trim();
    t = t.replace(/\s+/g, ' ').slice(0, 320);
    const cut = t.search(/[.!?…][^.!?…]*$/); if (t.length >= 320 && cut > 80) t = t.slice(0, cut + 1);
    if (!t) return;
    speaking = true; $o('#ocrListen').textContent = '⏹ Durdur';
    try { await App.reader.speakSample(t, $o('#ocrLang').value === 'eng' ? 'en' : 'tr'); } catch {}
    setTimeout(() => { if (speaking) { speaking = false; $o('#ocrListen').textContent = '🔊 Dinle'; } }, Math.max(3000, t.length * 75));
  }

  function bind() {
    $o('#btnOcr').onclick = () => open();
    $o('#ocrX').onclick = close;
    $o('#ocrModal').addEventListener('click', (e) => { if (e.target.id === 'ocrModal' && !$o('#ocrStep2').classList.contains('on')) close(); });
    const onPick = (e) => { addFiles([...e.target.files]); e.target.value = ''; };
    $o('#ocrCam').onchange = onPick; $o('#ocrGal').onchange = onPick;
    $o('#ocrList').addEventListener('click', (e) => {
      const b = e.target.closest('[data-a]'); if (!b) return;
      const i = +b.closest('.ocr-item').dataset.i, a = b.dataset.a;
      if (a === 'crop') { Tarayici.openCrop(items[i], () => refreshThumb(items[i])); return; }
      if (a === 'rot') { items[i].rot = (items[i].rot + 90) % 360; items[i].crop = null; refreshThumb(items[i]); return; }
      else if (a === 'up' && i > 0) [items[i - 1], items[i]] = [items[i], items[i - 1]];
      else if (a === 'down' && i < items.length - 1) [items[i + 1], items[i]] = [items[i], items[i + 1]];
      else if (a === 'del') { URL.revokeObjectURL(items[i].url); items.splice(i, 1); }
      renderList();
    });
    const card = $o('.ocr-card');
    card.addEventListener('dragover', (e) => { if ($o('#ocrStep1').classList.contains('on')) { e.preventDefault(); card.classList.add('drag'); } });
    card.addEventListener('dragleave', () => card.classList.remove('drag'));
    card.addEventListener('drop', (e) => { card.classList.remove('drag'); if (!$o('#ocrStep1').classList.contains('on')) return; e.preventDefault(); e.stopPropagation(); addFiles([...e.dataTransfer.files]); });
    $o('#ocrGo').onclick = run;
    $o('#ocrPdf').onclick = openPdf;
    $o('#pdfBack').onclick = () => step(1);
    $o('#pdfFilter').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; pdfOpt.filter = b.dataset.v; syncPdfUI(); pdfPreview(); });
    $o('#pdfSize').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; pdfOpt.size = b.dataset.v; syncPdfUI(); pdfPreview(); });
    $o('#pdfQ').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; pdfOpt.quality = b.dataset.v; syncPdfUI(); });
    $o('#pdfMargin').onchange = (e) => { pdfOpt.margin = e.target.checked; };
    $o('#pdfDl').onclick = async () => { const bl = await buildPdf(); Tarayici.download(bl, pdfName() + '.pdf'); App.toast('PDF indirildi: ' + pdfName() + '.pdf'); };
    $o('#pdfShare').onclick = async () => {
      const bl = await buildPdf(); const r = await Tarayici.share(bl, pdfName() + '.pdf', pdfName());
      if (r === 'downloaded') App.toast('Bu tarayıcı doğrudan göndermeyi desteklemiyor; PDF indirildi, oradan gönderebilirsin.', 6000);
    };
    $o('#pdfLib').onclick = async () => {
      const bl = await buildPdf(); const f = new File([bl], pdfName() + '.pdf', { type: 'application/pdf' });
      close(); await App.importFiles([f]);
    };
    $o('#ocrStop').onclick = () => { cancel = true; if (worker) { worker.terminate().catch(() => {}); worker = null; workerLangs = ''; } step(1); };
    $o('#ocrBack').onclick = () => { stopSpeak(); step(1); };
    $o('#ocrSave').onclick = save;
    $o('#ocrToEditor').onclick = toEditor;
    $o('#ocrListen').onclick = listen;
    $o('#ocrOut').addEventListener('input', (e) => { const s = e.target.closest && e.target.closest('span.ocr-low'); if (s) s.classList.add('fixed'); });
    $o('#ocrOut').addEventListener('click', (e) => { const s = e.target.closest('span.ocr-low'); if (s) s.classList.add('fixed'); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bind); else bind();
  return { open, close, toHtml };
})();

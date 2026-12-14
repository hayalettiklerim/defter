/* Yaprak — "Kendi defterini yaz" düzenleyicisi: yazı, resim (boyut, döndürme), tablo ve grafik. */
'use strict';
const Editor = (() => {
  let docId = null, area = null, selImg = null, editChart = null, dirty = false;
  const $e = (s) => document.querySelector(s);

  function cmd(c, v) { area.focus(); document.execCommand(c, false, v ?? null); dirty = true; }
  function insertHtml(html) {
    area.focus();
    const sel = getSelection();
    if (!sel.rangeCount || !area.contains(sel.anchorNode)) { const r = document.createRange(); r.selectNodeContents(area); r.collapse(false); sel.removeAllRanges(); sel.addRange(r); }
    document.execCommand('insertHTML', false, html);
    dirty = true;
  }

  /* ---------- resim ---------- */
  function readImage(file) {
    return new Promise((res, rej) => {
      const fr = new FileReader();
      fr.onload = () => {
        const img = new Image();
        img.onload = () => {
          const max = 1600, k = Math.min(1, max / Math.max(img.width, img.height));
          if (k === 1 && file.size < 900000) { res(fr.result); return; }
          const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          res(c.toDataURL(/png/.test(file.type) ? 'image/png' : 'image/jpeg', 0.88));
        };
        img.onerror = rej; img.src = fr.result;
      };
      fr.onerror = rej; fr.readAsDataURL(file);
    });
  }
  function rotateSrc(orig, deg) {
    return new Promise((res) => {
      const img = new Image();
      img.onload = () => {
        const r = (deg * Math.PI) / 180, cos = Math.abs(Math.cos(r)), sin = Math.abs(Math.sin(r));
        const w = Math.round(img.width * cos + img.height * sin), h = Math.round(img.width * sin + img.height * cos);
        const c = document.createElement('canvas'); c.width = w; c.height = h;
        const x = c.getContext('2d'); x.translate(w / 2, h / 2); x.rotate(r); x.drawImage(img, -img.width / 2, -img.height / 2);
        res(c.toDataURL(/^data:image\/png/.test(orig) || deg % 90 ? 'image/png' : 'image/jpeg', 0.9));
      };
      img.src = orig;
    });
  }
  function selectImg(img) {
    area.querySelectorAll('img.sel').forEach((i) => i.classList.remove('sel'));
    selImg = img;
    const bar = $e('#edImgBar');
    if (!img) { bar.classList.remove('open'); return; }
    img.classList.add('sel');
    bar.classList.add('open');
    $e('#edImgW').value = parseInt(img.style.width, 10) || 100; $e('#edImgWv').textContent = $e('#edImgW').value + '%';
    $e('#edImgR').value = +img.dataset.rot || 0; $e('#edImgRv').textContent = $e('#edImgR').value + '°';
  }
  async function setRot(deg) {
    if (!selImg) return;
    deg = ((deg % 360) + 540) % 360 - 180;
    selImg.dataset.rot = deg; $e('#edImgR').value = deg; $e('#edImgRv').textContent = deg + '°';
    if (!selImg.dataset.orig) selImg.dataset.orig = selImg.src;
    selImg.src = deg === 0 ? selImg.dataset.orig : await rotateSrc(selImg.dataset.orig, deg);
    dirty = true;
  }

  /* ---------- tablo ---------- */
  function tableHtml(r, c) {
    let h = '<table><thead><tr>' + Array.from({ length: c }, (_, i) => `<th>Başlık ${i + 1}</th>`).join('') + '</tr></thead><tbody>';
    for (let i = 0; i < r - 1; i++) h += '<tr>' + Array.from({ length: c }, () => '<td><br></td>').join('') + '</tr>';
    return h + '</tbody></table><p><br></p>';
  }
  function curCell() { const n = getSelection().anchorNode; const el = n && (n.nodeType === 1 ? n : n.parentElement); return el && area.contains(el) ? el.closest('td,th') : null; }
  function tableOp(op) {
    const cell = curCell(); if (!cell) { App.toast('Önce tabloda bir hücreye tıkla.'); return; }
    const tr = cell.parentElement, table = cell.closest('table'), idx = [...tr.children].indexOf(cell);
    if (op === 'row+') { const n = document.createElement('tr'); n.innerHTML = [...tr.children].map(() => '<td><br></td>').join(''); (tr.parentElement.tagName === 'THEAD' ? table.tBodies[0] || table.createTBody() : tr.parentElement).insertBefore(n, tr.parentElement.tagName === 'THEAD' ? (table.tBodies[0] || {}).firstChild : tr.nextSibling); }
    if (op === 'row-' && tr.parentElement.tagName !== 'THEAD') tr.remove();
    if (op === 'col+') table.querySelectorAll('tr').forEach((r) => { const c = document.createElement(r.parentElement.tagName === 'THEAD' ? 'th' : 'td'); c.innerHTML = '<br>'; r.insertBefore(c, r.children[idx + 1] || null); });
    if (op === 'col-' && tr.children.length > 1) table.querySelectorAll('tr').forEach((r) => r.children[idx] && r.children[idx].remove());
    if (op === 'del') table.remove();
    dirty = true;
  }

  /* ---------- grafik ---------- */
  function chartModal(data) {
    editChart = data ? data.fig : null;
    const d = data ? data.d : { type: 'bar', title: 'Grafik başlığı', cats: ['Ocak', 'Şubat', 'Mart', 'Nisan'], series: [{ name: 'Seri 1', vals: [12, 19, 8, 15] }, { name: 'Seri 2', vals: [7, 11, 14, 10] }] };
    $e('#chType').value = d.type; $e('#chTitle').value = d.title;
    const tb = $e('#chGrid');
    const build = (cats, series) => {
      let h = '<tr><th>Etiket</th>' + series.map((s, j) => `<th><input data-s="${j}" value="${Importer.esc(s.name)}"></th>`).join('') + '</tr>';
      cats.forEach((c, i) => { h += `<tr><td><input data-c="${i}" value="${Importer.esc(String(c))}"></td>` + series.map((s, j) => `<td><input data-v="${i},${j}" inputmode="decimal" value="${s.vals[i] ?? ''}"></td>`).join('') + '</tr>'; });
      tb.innerHTML = h; preview();
    };
    const read = () => {
      const series = [...tb.querySelectorAll('input[data-s]')].map((i) => ({ name: i.value, vals: [] }));
      const cats = [...tb.querySelectorAll('input[data-c]')].map((i) => i.value);
      tb.querySelectorAll('input[data-v]').forEach((i) => { const [r, c] = i.dataset.v.split(',').map(Number); series[c].vals[r] = i.value; });
      return { type: $e('#chType').value, title: $e('#chTitle').value, cats, series };
    };
    const preview = () => { const r = Importer.chartFromData(read()); $e('#chPreview').innerHTML = r.svg || '<p class="hint">Sayı girince grafik burada görünür.</p>'; };
    tb.oninput = preview; $e('#chType').onchange = preview; $e('#chTitle').oninput = preview;
    $e('#chAddRow').onclick = () => { const d = read(); d.cats.push('Yeni'); build(d.cats, d.series); };
    $e('#chDelRow').onclick = () => { const d = read(); if (d.cats.length > 1) { d.cats.pop(); d.series.forEach((s) => s.vals.pop()); } build(d.cats, d.series); };
    $e('#chAddSer').onclick = () => { const d = read(); if (d.series.length < 6) d.series.push({ name: 'Seri ' + (d.series.length + 1), vals: [] }); build(d.cats, d.series); };
    $e('#chDelSer').onclick = () => { const d = read(); if (d.series.length > 1) d.series.pop(); build(d.cats, d.series); };
    $e('#chOk').onclick = () => {
      const dd = read(); const r = Importer.chartFromData(dd);
      if (!r.svg) { App.toast('Grafik için en az bir sayı gir.'); return; }
      const html = `<figure class="chart" contenteditable="false" data-chart="${Importer.esc(JSON.stringify(dd))}">${r.svg}<figcaption>Grafik: ${Importer.esc(dd.title || '')}</figcaption></figure>`;
      if (editChart) { editChart.outerHTML = html; dirty = true; } else insertHtml(html + '<p><br></p>');
      $e('#chartModal').classList.remove('open');
    };
    $e('#chCancel').onclick = () => $e('#chartModal').classList.remove('open');
    build(d.cats, d.series);
    $e('#chartModal').classList.add('open');
  }

  /* ---------- aç / kaydet ---------- */
  async function open(id, preset) {
    docId = id || null; dirty = !!preset;
    area = $e('#edArea');
    let html = '<h1>Defterimin Başlığı</h1><p>Buraya yazmaya başla. Üstteki araçlarla başlık, liste, resim, tablo ve grafik ekleyebilirsin.</p>';
    let title = 'Yeni defterim';
    if (preset) { html = preset.html; title = preset.title || title; }
    else if (id) { const meta = await DB.get('docs', id); const f = await DB.get('files', id); if (f && f.html != null) { html = f.html; title = meta.name; } }
    area.innerHTML = html;
    area.querySelectorAll('figure.chart').forEach((f) => f.setAttribute('contenteditable', 'false'));
    $e('#edTitle').value = title;
    selectImg(null);
    App.reader.stop();
    document.querySelectorAll('.view').forEach((v) => v.classList.remove('active'));
    $e('#editorView').classList.add('active');
    document.querySelectorAll('.reader-only').forEach((b) => b.classList.add('hidden'));
    $e('#docTitle').textContent = 'Defter yazılıyor';
    document.body.classList.remove('lib-open');
    area.focus();
  }
  function cleanHtml() {
    const c = area.cloneNode(true);
    c.querySelectorAll('img.sel').forEach((i) => i.classList.remove('sel'));
    c.querySelectorAll('[contenteditable]').forEach((e) => e.removeAttribute('contenteditable'));
    c.querySelectorAll('img[data-orig]').forEach((i) => { if (!+i.dataset.rot) i.removeAttribute('data-orig'); });
    return c.innerHTML;
  }
  async function save(openAfter) {
    const name = ($e('#edTitle').value || 'Defterim').trim();
    const html = cleanHtml();
    const id = docId || uid();
    const meta = (docId && (await DB.get('docs', id))) || { id, ext: 'defter', kind: 'flow', size: 0, added: Date.now(), opened: 0, lastPage: 0, pageCount: 0 };
    meta.name = name; meta.size = html.length; meta.cover = makeCover(name, 'defter'); meta.kind = 'flow';
    await DB.put('files', { id, html });
    await DB.put('docs', meta);
    await DB.delRange('pages', id + '|', id + '|￿');
    docId = id; dirty = false;
    App.toast('Defter kaydedildi.');
    if (openAfter) App.openDoc(id); else App.renderLibrary();
  }
  function close() {
    if (dirty && !confirm('Kaydedilmemiş değişiklikler var. Çıkılsın mı?')) return;
    dirty = false; App.showLibrary();
  }

  function bind() {
    area = $e('#edArea');
    document.querySelectorAll('#edBar [data-cmd]').forEach((b) => { b.onmousedown = (e) => e.preventDefault(); b.onclick = () => cmd(b.dataset.cmd, b.dataset.val); });
    $e('#edBlock').onchange = (e) => { cmd('formatBlock', e.target.value); e.target.value = ''; };
    $e('#edColor').oninput = (e) => cmd('foreColor', e.target.value);
    $e('#edMark').oninput = (e) => cmd('hiliteColor', e.target.value);
    $e('#edImgBtn').onclick = () => $e('#edImgFile').click();
    $e('#edOcrBtn').onmousedown = (e) => e.preventDefault();
    $e('#edOcrBtn').onclick = () => {
      const sel = getSelection();
      savedRange = sel.rangeCount && area.contains(sel.anchorNode) ? sel.getRangeAt(0).cloneRange() : null;
      if (typeof OCR !== 'undefined') OCR.open({ toEditor: true });
    };
    $e('#edImgFile').onchange = async (e) => {
      for (const f of e.target.files) {
        try { const src = await readImage(f); insertHtml(`<figure class="img"><img src="${src}" data-rot="0" style="width:80%" alt=""></figure><p><br></p>`); }
        catch { App.toast('Resim okunamadı: ' + f.name); }
      }
      e.target.value = '';
    };
    $e('#edTableBtn').onclick = () => {
      const v = prompt('Tablo boyutu (satır x sütun):', '4x3'); if (!v) return;
      const m = /(\d+)\s*[x×*]\s*(\d+)/i.exec(v); if (!m) return;
      insertHtml(tableHtml(Math.min(40, Math.max(2, +m[1])), Math.min(10, Math.max(1, +m[2]))));
    };
    $e('#edChartBtn').onclick = () => chartModal(null);
    ['row+', 'row-', 'col+', 'col-', 'del'].forEach((op) => { const b = document.querySelector(`#edTblBar [data-op="${op}"]`); if (b) { b.onmousedown = (e) => e.preventDefault(); b.onclick = () => tableOp(op); } });
    area.addEventListener('click', (e) => {
      const img = e.target.closest('img'); selectImg(img && area.contains(img) ? img : null);
    });
    area.addEventListener('dblclick', (e) => {
      const fig = e.target.closest('figure.chart');
      if (fig && fig.dataset.chart) { try { chartModal({ fig, d: JSON.parse(fig.dataset.chart) }); } catch {} }
    });
    area.addEventListener('input', () => { dirty = true; });
    document.addEventListener('selectionchange', () => { const bar = $e('#edTblBar'); if (bar) bar.classList.toggle('open', !!(area && curCell())); });
    $e('#edImgW').oninput = (e) => { if (selImg) { selImg.style.width = e.target.value + '%'; $e('#edImgWv').textContent = e.target.value + '%'; dirty = true; } };
    $e('#edImgR').onchange = (e) => setRot(+e.target.value);
    $e('#edImgR').oninput = (e) => { $e('#edImgRv').textContent = e.target.value + '°'; };
    $e('#edRotL').onclick = () => setRot((+(selImg && selImg.dataset.rot) || 0) - 90);
    $e('#edRotR').onclick = () => setRot((+(selImg && selImg.dataset.rot) || 0) + 90);
    document.querySelectorAll('#edImgBar [data-al]').forEach((b) => { b.onclick = () => { if (!selImg) return; const f = selImg.closest('figure') || selImg; f.style.textAlign = b.dataset.al; dirty = true; }; });
    $e('#edImgDel').onclick = () => { if (!selImg) return; (selImg.closest('figure') || selImg).remove(); selectImg(null); dirty = true; };
    $e('#edSave').onclick = () => save(false);
    $e('#edOpen').onclick = () => save(true);
    $e('#edClose').onclick = close;
    area.addEventListener('paste', (e) => {
      const files = [...(e.clipboardData?.files || [])].filter((f) => f.type.startsWith('image/'));
      if (files.length) { e.preventDefault(); files.forEach(async (f) => insertHtml(`<figure class="img"><img src="${await readImage(f)}" data-rot="0" style="width:80%" alt=""></figure><p><br></p>`)); }
    });
  }
  let savedRange = null;
  function insertAtSaved(html) {
    area.focus();
    if (savedRange) { const sel = getSelection(); sel.removeAllRanges(); sel.addRange(savedRange); savedRange = null; }
    insertHtml(html);
  }
  return { open, bind, insert: insertAtSaved, isOpen: () => $e('#editorView').classList.contains('active') };
})();

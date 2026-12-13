/* Yaprak — belge içe aktarma: TXT/MD, DOCX (resim + grafik), PDF, resim */
'use strict';
const Importer = (() => {
  const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function kindOf(name) {
    const ext = (name.split('.').pop() || '').toLowerCase();
    if (ext === 'pdf') return 'pdf';
    if (ext === 'docx') return 'docx';
    if (['txt', 'md', 'text', 'csv', 'log'].includes(ext)) return 'txt';
    if (['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(ext)) return 'image';
    return null;
  }

  // UTF-8, UTF-16 ya da Türkçe Windows (1254) kodlamasını tanır
  function decodeText(buf) {
    const u8 = new Uint8Array(buf);
    if (u8[0] === 0xff && u8[1] === 0xfe) return new TextDecoder('utf-16le').decode(u8);
    if (u8[0] === 0xfe && u8[1] === 0xff) return new TextDecoder('utf-16be').decode(u8);
    try { return new TextDecoder('utf-8', { fatal: true }).decode(u8).replace(/^﻿/, ''); }
    catch { try { return new TextDecoder('windows-1254').decode(u8); } catch { return new TextDecoder('iso-8859-9').decode(u8); } }
  }

  function inlineMd(s) {
    return s.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/(^|[\s(])\*(?!\s)(.+?)\*(?=[\s).,;:!?]|$)/g, '$1<i>$2</i>')
      .replace(/`([^`]+)`/g, '<code>$1</code>');
  }

  function textToHtml(text, md) {
    text = text.replace(/\r\n?/g, '\n').replace(/\t/g, '    ');
    const lines = text.split('\n');
    let blocks = text.split(/\n[ \t]*\n+/).map((b) => b.replace(/^\n+|\n+$/g, '')).filter((b) => b.trim());
    // Paragraflar arasında boş satır yoksa her satır ayrı paragraftır
    const nonEmpty = lines.filter((l) => l.trim()).length;
    const lineMode = blocks.length < Math.max(2, nonEmpty / 6);
    if (lineMode) blocks = lines.filter((l) => l.trim());
    const out = [];
    for (const b of blocks) {
      const ls = b.split('\n');
      const h = md && /^(#{1,6})\s+(.+)$/.exec(b.trim());
      if (h && ls.length === 1) { const n = Math.min(4, h[1].length); out.push(`<h${n}>${inlineMd(esc(h[2]))}</h${n}>`); continue; }
      if (ls.every((l) => /^\s*[-*•]\s+/.test(l))) { out.push('<ul>' + ls.map((l) => `<li>${md ? inlineMd(esc(l.replace(/^\s*[-*•]\s+/, ''))) : esc(l.replace(/^\s*[-*•]\s+/, ''))}</li>`).join('') + '</ul>'); continue; }
      if (ls.every((l) => /^\s*\d+[.)]\s+/.test(l)) && ls.length > 1) { out.push('<ol>' + ls.map((l) => `<li>${esc(l.replace(/^\s*\d+[.)]\s+/, ''))}</li>`).join('') + '</ol>'); continue; }
      if (md && /^>\s?/.test(b)) { out.push(`<blockquote>${inlineMd(esc(b.replace(/^>\s?/gm, '')))}</blockquote>`); continue; }
      const t = ls.map((l) => (md ? inlineMd(esc(l.trim())) : esc(l.trim()))).join('<br>');
      // Kısa, noktasız, tamamı büyük harfli satırlar başlık sayılır
      const plain = b.trim();
      if (ls.length === 1 && plain.length < 70 && plain === plain.toLocaleUpperCase('tr') && /\p{L}{3}/u.test(plain) && !/[.,;]$/.test(plain)) { out.push(`<h3>${t}</h3>`); continue; }
      out.push(`<p>${t}</p>`);
    }
    return out.join('\n');
  }

  /* ---------- DOCX grafikleri → SVG ---------- */
  const PALETTE = ['#3b7dd8', '#e07b39', '#3fa66a', '#c94a6a', '#8c62d1', '#d4a72c', '#2aa3a8', '#7a7f8c'];
  const byTag = (el, name) => Array.from(el.getElementsByTagNameNS('*', name));
  const first = (el, name) => el.getElementsByTagNameNS('*', name)[0] || null;
  function readPts(el) {
    if (!el) return [];
    const pts = byTag(el, 'pt');
    const out = [];
    for (const p of pts) { const v = first(p, 'v'); out[Number(p.getAttribute('idx')) || out.length] = v ? v.textContent : ''; }
    return out;
  }
  function niceTicks(min, max, n = 5) {
    if (min === max) { max = min + 1; }
    const span = max - min; const step0 = Math.pow(10, Math.floor(Math.log10(span / n)));
    const err = (n * step0) / span; let step = step0;
    if (err <= 0.15) step = step0 * 10; else if (err <= 0.35) step = step0 * 5; else if (err <= 0.75) step = step0 * 2;
    const lo = Math.floor(min / step) * step; const hi = Math.ceil(max / step) * step;
    const ticks = []; for (let v = lo; v <= hi + step / 2; v += step) ticks.push(+v.toFixed(10));
    return ticks;
  }
  const fmtNum = (v) => (Math.abs(v) >= 1000 ? v.toLocaleString('tr-TR') : String(+v.toFixed(2)).replace('.', ','));

  function chartToSvg(xml) {
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    const kinds = ['barChart', 'bar3DChart', 'lineChart', 'line3DChart', 'areaChart', 'area3DChart', 'pieChart', 'pie3DChart', 'doughnutChart', 'scatterChart'];
    let plot = null, kind = '';
    for (const k of kinds) { const e = first(doc, k); if (e) { plot = e; kind = k; break; } }
    const titleEl = first(doc, 'title');
    const title = titleEl ? byTag(titleEl, 't').map((t) => t.textContent).join('') : '';
    if (!plot) return { svg: '', title };
    const sers = byTag(plot, 'ser').map((s) => {
      const tx = first(s, 'tx');
      const name = tx ? (first(tx, 'v') || first(tx, 't') || { textContent: '' }).textContent : '';
      const cats = readPts(first(s, 'cat') || first(s, 'xVal'));
      const vals = readPts(first(s, 'val') || first(s, 'yVal')).map((v) => parseFloat(v));
      return { name, cats, vals };
    }).filter((s) => s.vals.length);
    if (!sers.length) return { svg: '', title };
    const horiz = /bar/.test(kind) && first(plot, 'barDir')?.getAttribute('val') === 'bar';
    return renderChart(kind, title, sers, horiz);
  }

  // kind: barChart | lineChart | areaChart | pieChart | doughnutChart | scatterChart ; sers: [{name, cats, vals}]
  function renderChart(kind, title, sers, horiz) {
    const W = 560, H = 330, F = 'font-family="Segoe UI,Roboto,Arial,sans-serif"';
    let body = '';
    const legend = (items) => {
      let x = 20, s = '';
      items.forEach((it, i) => { s += `<rect x="${x}" y="${H - 18}" width="11" height="11" rx="2" fill="${PALETTE[i % 8]}"/><text x="${x + 15}" y="${H - 8}" font-size="11" ${F} fill="#333">${esc(String(it).slice(0, 22))}</text>`; x += 26 + Math.min(22, String(it).length) * 6.4; });
      return s;
    };
    if (/pie|doughnut/.test(kind)) {
      const s = sers[0]; const total = s.vals.reduce((a, b) => a + (b > 0 ? b : 0), 0) || 1;
      const cx = 170, cy = 165, r = 120, hole = kind === 'doughnutChart' ? 58 : 0;
      let a0 = -Math.PI / 2;
      s.vals.forEach((v, i) => {
        if (!(v > 0)) return; const a1 = a0 + (v / total) * Math.PI * 2; const big = a1 - a0 > Math.PI ? 1 : 0;
        const p = (a, rr) => `${(cx + rr * Math.cos(a)).toFixed(1)},${(cy + rr * Math.sin(a)).toFixed(1)}`;
        body += hole ? `<path d="M${p(a0, r)} A${r},${r} 0 ${big} 1 ${p(a1, r)} L${p(a1, hole)} A${hole},${hole} 0 ${big} 0 ${p(a0, hole)} Z" fill="${PALETTE[i % 8]}" stroke="#fff" stroke-width="2"/>`
          : `<path d="M${cx},${cy} L${p(a0, r)} A${r},${r} 0 ${big} 1 ${p(a1, r)} Z" fill="${PALETTE[i % 8]}" stroke="#fff" stroke-width="2"/>`;
        const am = (a0 + a1) / 2; const pct = Math.round((v / total) * 100);
        if (pct >= 4) body += `<text x="${(cx + (r * 0.68 + hole * 0.3) * Math.cos(am)).toFixed(1)}" y="${(cy + (r * 0.68 + hole * 0.3) * Math.sin(am) + 4).toFixed(1)}" text-anchor="middle" font-size="12" font-weight="700" ${F} fill="#fff">%${pct}</text>`;
        a0 = a1;
      });
      let ly = 50;
      s.vals.forEach((v, i) => { body += `<rect x="325" y="${ly}" width="13" height="13" rx="3" fill="${PALETTE[i % 8]}"/><text x="345" y="${ly + 11}" font-size="12.5" ${F} fill="#333">${esc(String(s.cats[i] ?? i + 1).slice(0, 26))} — ${fmtNum(v)}</text>`; ly += 22; });
    } else {
      const n = Math.max(...sers.map((s) => s.vals.length));
      const cats = sers[0].cats.length ? sers[0].cats : Array.from({ length: n }, (_, i) => String(i + 1));
      const all = sers.flatMap((s) => s.vals.filter((v) => isFinite(v)));
      const ticks = niceTicks(Math.min(0, ...all), Math.max(0, ...all));
      const lo = ticks[0], hi = ticks[ticks.length - 1];
      const L = horiz ? 110 : 54, R = 16, T = 16, B = 62;
      const pw = W - L - R, ph = H - T - B;
      const sx = (v) => L + ((v - lo) / (hi - lo)) * pw, sy = (v) => T + ph - ((v - lo) / (hi - lo)) * ph;
      for (const t of ticks) {
        body += horiz ? `<line x1="${sx(t)}" y1="${T}" x2="${sx(t)}" y2="${T + ph}" stroke="#ddd"/><text x="${sx(t)}" y="${T + ph + 15}" text-anchor="middle" font-size="11" ${F} fill="#555">${fmtNum(t)}</text>`
          : `<line x1="${L}" y1="${sy(t)}" x2="${L + pw}" y2="${sy(t)}" stroke="#ddd"/><text x="${L - 6}" y="${sy(t) + 4}" text-anchor="end" font-size="11" ${F} fill="#555">${fmtNum(t)}</text>`;
      }
      const band = (horiz ? ph : pw) / n;
      if (/bar/.test(kind)) {
        const gw = band * 0.72, bw = gw / sers.length;
        sers.forEach((s, si) => s.vals.forEach((v, i) => {
          if (!isFinite(v)) return;
          if (horiz) { const y = T + i * band + (band - gw) / 2 + si * bw; const x0 = sx(Math.max(lo, 0)); body += `<rect x="${Math.min(x0, sx(v))}" y="${y}" width="${Math.abs(sx(v) - x0)}" height="${bw - 1}" rx="2" fill="${PALETTE[si % 8]}"/>`; }
          else { const x = L + i * band + (band - gw) / 2 + si * bw; const y0 = sy(Math.max(lo, 0)); body += `<rect x="${x}" y="${Math.min(y0, sy(v))}" width="${bw - 1}" height="${Math.abs(y0 - sy(v))}" rx="2" fill="${PALETTE[si % 8]}"/>`; }
        }));
      } else {
        sers.forEach((s, si) => {
          const pts = s.vals.map((v, i) => [L + i * band + band / 2, sy(isFinite(v) ? v : 0)]);
          const path = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ');
          if (/area/.test(kind)) body += `<path d="${path} L${pts[pts.length - 1][0]},${sy(Math.max(lo, 0))} L${pts[0][0]},${sy(Math.max(lo, 0))} Z" fill="${PALETTE[si % 8]}" opacity=".35"/>`;
          if (kind !== 'scatterChart') body += `<path d="${path}" fill="none" stroke="${PALETTE[si % 8]}" stroke-width="2.6" stroke-linejoin="round"/>`;
          pts.forEach((p) => { body += `<circle cx="${p[0]}" cy="${p[1]}" r="3.6" fill="#fff" stroke="${PALETTE[si % 8]}" stroke-width="2"/>`; });
        });
      }
      cats.forEach((c, i) => {
        const label = esc(String(c ?? '').slice(0, horiz ? 16 : 12));
        body += horiz ? `<text x="${L - 6}" y="${T + i * band + band / 2 + 4}" text-anchor="end" font-size="11" ${F} fill="#444">${label}</text>`
          : `<text x="${L + i * band + band / 2}" y="${T + ph + 16}" text-anchor="middle" font-size="11" ${F} fill="#444">${label}</text>`;
      });
      body += `<line x1="${L}" y1="${T + ph}" x2="${L + pw}" y2="${T + ph}" stroke="#888"/>`;
      body += legend(sers.map((s, i) => s.name || `Seri ${i + 1}`));
    }
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(title || 'Grafik')}">${body}</svg>`;
    return { svg, title };
  }

  // Kendi defterinde girilen verilerle grafik: {type:'bar'|'hbar'|'line'|'area'|'pie'|'doughnut', title, cats:[], series:[{name, vals:[]}]}
  function chartFromData(d) {
    const kind = { bar: 'barChart', hbar: 'barChart', line: 'lineChart', area: 'areaChart', pie: 'pieChart', doughnut: 'doughnutChart' }[d.type] || 'barChart';
    const sers = (d.series || []).map((s) => ({ name: s.name, cats: d.cats || [], vals: (s.vals || []).map((v) => parseFloat(String(v).replace(',', '.'))) })).filter((s) => s.vals.some((v) => isFinite(v)));
    if (!sers.length) return { svg: '', title: d.title || '' };
    return renderChart(kind, d.title || '', sers, d.type === 'hbar');
  }

  async function docxToHtml(buf) {
    const charts = {};
    let input = buf;
    try {
      const zip = await JSZip.loadAsync(buf);
      const docF = zip.file('word/document.xml');
      const relF = zip.file('word/_rels/document.xml.rels');
      if (docF && relF) {
        let xml = await docF.async('string');
        if (/<\w+:chart\b/.test(xml)) {
          const rels = await relF.async('string');
          const relMap = {};
          for (const m of rels.matchAll(/<Relationship\b[^>]*>/g)) {
            const id = /\bId="([^"]+)"/.exec(m[0]); const tg = /\bTarget="([^"]+)"/.exec(m[0]);
            if (id && tg) relMap[id[1]] = tg[1];
          }
          let n = 0; const targets = {};
          xml = xml.replace(/<w:drawing>[\s\S]*?<\/w:drawing>/g, (m) => {
            const c = /<\w+:chart\b[^>]*\br:id="([^"]+)"/.exec(m);
            if (!c) return m;
            const key = `YAPRAKCHART${n++}`;
            targets[key] = relMap[c[1]];
            return `<w:t xml:space="preserve">⟦${key}⟧</w:t>`;
          });
          xml = xml.replace(/<mc:AlternateContent\b[^>]*>([\s\S]*?)<\/mc:AlternateContent>/g, (m, inner) => {
            const k = /⟦YAPRAKCHART\d+⟧/.exec(inner);
            return k ? `<w:t xml:space="preserve">${k[0]}</w:t>` : m;
          });
          for (const [key, tgt] of Object.entries(targets)) {
            if (!tgt) continue;
            const path = tgt.startsWith('/') ? tgt.slice(1) : 'word/' + tgt.replace(/^\.\//, '');
            const f = zip.file(path);
            if (f) charts[key] = chartToSvg(await f.async('string'));
          }
          zip.file('word/document.xml', xml);
          input = await zip.generateAsync({ type: 'arraybuffer' });
        }
      }
    } catch (e) { console.warn('Grafik ön işleme atlandı:', e); }

    const res = await mammoth.convertToHtml({ arrayBuffer: input }, {
      styleMap: ["p[style-name='Title'] => h1:fresh", "p[style-name='Subtitle'] => h2:fresh", "p[style-name='Başlık'] => h1:fresh", "p[style-name='Quote'] => blockquote:fresh"],
    });
    const holder = document.createElement('div');
    holder.innerHTML = res.value;
    // grafik yer tutucularını SVG ile değiştir
    const walker = document.createTreeWalker(holder, NodeFilter.SHOW_TEXT);
    const hits = [];
    while (walker.nextNode()) if (walker.currentNode.data.includes('⟦YAPRAKCHART')) hits.push(walker.currentNode);
    for (const t of hits) {
      const parts = t.data.split(/(⟦YAPRAKCHART\d+⟧)/);
      const frag = document.createDocumentFragment();
      for (const p of parts) {
        const k = /^⟦(YAPRAKCHART\d+)⟧$/.exec(p);
        if (!k) { if (p) frag.appendChild(document.createTextNode(p)); continue; }
        const ch = charts[k[1]];
        if (!ch || !ch.svg) continue;
        const fig = document.createElement('figure'); fig.className = 'chart';
        fig.innerHTML = ch.svg + `<figcaption>Grafik${ch.title ? ': ' + esc(ch.title) : ''}</figcaption>`;
        frag.appendChild(fig);
      }
      const block = t.parentNode.closest ? t.parentNode.closest('p') : null;
      if (block && block.textContent.replace(/⟦YAPRAKCHART\d+⟧/g, '').trim() === '' && frag.querySelector) {
        block.replaceWith(frag);
      } else t.replaceWith(frag);
    }
    // boş paragrafları at
    holder.querySelectorAll('p').forEach((p) => { if (!p.textContent.trim() && !p.querySelector('img,svg')) p.remove(); });
    return holder.innerHTML;
  }

  function readFile(file) {
    if (file.arrayBuffer) return file.arrayBuffer();
    return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsArrayBuffer(file); });
  }
  function toDataUrl(file) {
    return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(file); });
  }

  // -> { kind: 'pdf', data: ArrayBuffer } | { kind: 'flow', html }
  async function importFile(file) {
    const k = kindOf(file.name);
    if (!k) throw new Error('Bu dosya türü desteklenmiyor: ' + file.name);
    if (k === 'pdf') return { kind: 'pdf', data: await readFile(file) };
    if (k === 'docx') return { kind: 'flow', html: await docxToHtml(await readFile(file)) };
    if (k === 'image') return { kind: 'flow', html: `<h2>${esc(file.name.replace(/\.[^.]+$/, ''))}</h2><figure><img src="${await toDataUrl(file)}" alt=""></figure>` };
    const text = decodeText(await readFile(file));
    return { kind: 'flow', html: textToHtml(text, /\.md$/i.test(file.name)) };
  }

  function sampleHtml() {
    const chart = chartToSvg(`<c:chartSpace xmlns:c="c" xmlns:a="a"><c:chart><c:title><a:t>Haftalık okuma süresi (dakika)</a:t></c:title><c:plotArea><c:barChart><c:barDir val="col"/>
      <c:ser><c:tx><c:v>Bu hafta</c:v></c:tx><c:cat><c:pt idx="0"><c:v>Pzt</c:v></c:pt><c:pt idx="1"><c:v>Sal</c:v></c:pt><c:pt idx="2"><c:v>Çar</c:v></c:pt><c:pt idx="3"><c:v>Per</c:v></c:pt><c:pt idx="4"><c:v>Cum</c:v></c:pt></c:cat>
      <c:val><c:pt idx="0"><c:v>20</c:v></c:pt><c:pt idx="1"><c:v>35</c:v></c:pt><c:pt idx="2"><c:v>25</c:v></c:pt><c:pt idx="3"><c:v>40</c:v></c:pt><c:pt idx="4"><c:v>30</c:v></c:pt></c:val></c:ser>
      <c:ser><c:tx><c:v>Geçen hafta</c:v></c:tx><c:val><c:pt idx="0"><c:v>15</c:v></c:pt><c:pt idx="1"><c:v>20</c:v></c:pt><c:pt idx="2"><c:v>30</c:v></c:pt><c:pt idx="3"><c:v>22</c:v></c:pt><c:pt idx="4"><c:v>28</c:v></c:pt></c:val></c:ser>
      </c:barChart></c:plotArea></c:chart></c:chartSpace>`);
    const paras = [
      'Bu defter, Yaprak uygulamasını tanımak için hazırlandı. Sayfayı çevirmek için sağ alt köşeden tutup sola doğru sürükleyebilir, klavyedeki ok tuşlarını kullanabilir ya da alttaki düğmelere basabilirsin.',
      'Herhangi bir kelimeye dokunduğunda küçük bir menü açılır. Buradan o kelimeden başlayarak sesli okutabilir ya da kelimeye not ekleyebilirsin. Okunan kelime sarı renkle vurgulanır, okunan cümlenin arka planı da açık sarıya boyanır.',
      'Fare tekerleğiyle yaklaşıp uzaklaşabilirsin. Telefonda ve tablette iki parmakla yakınlaştırma çalışır. Yakınlaştırdığında sayfayı sürükleyerek gezebilirsin.',
    ];
    const long = 'Kitap okumak, zihnimizi besleyen en güzel alışkanlıklardan biridir. Her sayfa bizi yeni bir dünyaya götürür; yeni kelimeler öğreniriz, farklı insanların düşüncelerini tanırız ve hayal gücümüzü geliştiririz. Okurken not almak ise öğrendiklerimizi kalıcı hale getirir. Önemli bir cümlenin yanına kısa bir not yazmak, daha sonra o bilgiye dönmeyi kolaylaştırır. ';
    return `<h1>Yaprak'a Hoş Geldin</h1>
<p>${paras[0]}</p><p>${paras[1]}</p>
<h2>Neler yapabilirsin?</h2>
<ul><li>TXT, PDF ve DOCX belgelerini ekleyip defter gibi okuyabilirsin.</li><li>Belgelerin bu cihazda saklanır; Kitaplık'tan istediğine dönersin.</li><li>Türkçe ve İngilizce sesli okuma yapabilirsin.</li><li>Kelimelere not ekleyip notlarını düzenleyebilir, silebilirsin.</li><li>Beş farklı tema ve 3 boyutlu görünüm arasından seçim yapabilirsin.</li></ul>
<p>${paras[2]}</p>
<h2>Grafikler de görünür</h2>
<p>Word belgelerindeki resimler ve grafikler sayfaya yerleştirilir. Aşağıdaki grafik bir örnektir:</p>
<figure class="chart">${chart.svg}<figcaption>Grafik: ${chart.title}</figcaption></figure>
<h2>Bir tablo</h2>
<table><thead><tr><th>Biçim</th><th>Ne görünür?</th><th>Seslendirme</th></tr></thead><tbody><tr><td>TXT</td><td>Metin, başlıklar, listeler</td><td>Evet</td></tr><tr><td>DOCX</td><td>Metin, resim, tablo, grafik</td><td>Evet</td></tr><tr><td>PDF</td><td>Sayfanın birebir görüntüsü</td><td>Metni olan sayfalarda evet</td></tr></tbody></table>
<h2>Okuma üzerine</h2>
${Array.from({ length: 7 }, () => `<p>${long}${long}</p>`).join('\n')}
<h2>English Section</h2>
<p>You can also listen to English text. Switch the language button at the bottom from TR to EN, then tap any word and choose “Read from here”. The current word is highlighted in yellow while it is being read aloud.</p>
<p>Reading every day builds vocabulary, improves focus, and makes learning easier. Try adding a note to this sentence!</p>
<h2>Son söz</h2>
<p>Keyifli okumalar! Bu sayfanın sonuna geldin. Kitaplığa dönmek için sol üstteki Kitaplık düğmesine bas.</p>`;
  }

  return { kindOf, importFile, textToHtml, chartToSvg, chartFromData, sampleHtml, esc };
})();

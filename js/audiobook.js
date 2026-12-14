/* Yaprak — Sesli kitap üretici: Ahenk ile MP3 / WAV (bölüm işaretli) ve sayfa çevirmeli video (MP4 / WebM). */
'use strict';
const AudioBook = (() => {
  const SR = 48000;
  const $a = (s) => document.querySelector(s);
  let busy = false, cancelled = false;

  /* ---------- arka plan sesleri (dosyasız, burada üretilir) ---------- */
  function makeMusic(kind) {
    if (kind === 'none') return null;
    const len = SR * 16, buf = new Float32Array(len);
    if (kind === 'pad') {
      const chords = [[220, 261.63, 329.63], [174.61, 220, 261.63], [261.63, 329.63, 392], [196, 246.94, 293.66]];
      for (let c = 0; c < 4; c++) {
        const s0 = c * 4 * SR, n = 4 * SR;
        for (let i = 0; i < n; i++) {
          const t = i / SR, env = Math.min(1, t / 1.2) * Math.min(1, (4 - t) / 1.2);
          let v = 0;
          for (const f of chords[c]) v += Math.sin(2 * Math.PI * f * t + 0.3 * Math.sin(2 * Math.PI * 0.2 * t)) + 0.18 * Math.sin(4 * Math.PI * f * t);
          buf[(s0 + i) % len] += (v / 4) * env * 0.6;
        }
      }
      // yumuşatma (alçak geçiren)
      let y = 0; for (let k = 0; k < 2; k++) for (let i = 0; i < len; i++) { y += 0.08 * (buf[i] - y); buf[i] = y; }
    } else {
      // yağmur: kahverengi gürültü + rastgele damlalar, ses başı/sonu yumuşak birleşir
      let y = 0;
      for (let i = 0; i < len; i++) { y = 0.97 * y + 0.03 * (Math.random() * 2 - 1); buf[i] = y * 3; }
      for (let d = 0; d < 900; d++) { const at = Math.floor(Math.random() * (len - 800)), a = Math.random() * 0.25; for (let k = 0; k < 600; k++) buf[at + k] += a * Math.exp(-k / 70) * (Math.random() * 2 - 1); }
      const x = SR; for (let i = 0; i < x; i++) { const w = i / x; buf[i] = buf[i] * w + buf[len - x + i] * (1 - w); }
    }
    let m = 0; for (let i = 0; i < len; i++) m = Math.max(m, Math.abs(buf[i]));
    for (let i = 0; i < len; i++) buf[i] /= m || 1;
    return buf;
  }

  /* ---------- MP3 bölüm etiketleri (ID3v2.3 CHAP / CTOC) ---------- */
  function id3(title, artist, chapters, track) {
    const frames = [];
    const be32 = (n) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
    const utf16 = (str) => { const a = [1, 0xff, 0xfe]; for (const ch of str) { const c = ch.charCodeAt(0); a.push(c & 255, c >> 8); } return a; };
    const frame = (id, data) => [...id].map((c) => c.charCodeAt(0)).concat(be32(data.length), [0, 0], data);
    frames.push(frame('TIT2', utf16(title)), frame('TPE1', utf16(artist)), frame('TALB', utf16(title)), frame('TCON', utf16('Sesli kitap')));
    if (track) frames.push(frame('TRCK', [0, ...[...String(track)].map((c) => c.charCodeAt(0))]));
    if (chapters && chapters.length > 1) {
      const ids = chapters.map((_, i) => `ch${i}`);
      const toc = [...'toc'].map((c) => c.charCodeAt(0)).concat([0, 3, ids.length]);
      for (const id of ids) toc.push(...[...id].map((c) => c.charCodeAt(0)), 0);
      toc.push(...frame('TIT2', utf16('İçindekiler')));
      frames.push(frame('CTOC', toc));
      chapters.forEach((c, i) => {
        const d = [...ids[i]].map((x) => x.charCodeAt(0)).concat([0], be32(Math.round(c.start * 1000)), be32(Math.round(c.end * 1000)), be32(0xffffffff), be32(0xffffffff), frame('TIT2', utf16(c.title)));
        frames.push(frame('CHAP', d));
      });
    }
    const body = frames.flat();
    const size = body.length;
    const head = [73, 68, 51, 3, 0, 0, (size >> 21) & 127, (size >> 14) & 127, (size >> 7) & 127, size & 127];
    return new Uint8Array(head.concat(body));
  }
  function wav(int16Chunks, total) {
    const h = new DataView(new ArrayBuffer(44));
    const w = (o, s) => [...s].forEach((c, i) => h.setUint8(o + i, c.charCodeAt(0)));
    w(0, 'RIFF'); h.setUint32(4, 36 + total * 2, true); w(8, 'WAVEfmt '); h.setUint32(16, 16, true); h.setUint16(20, 1, true); h.setUint16(22, 1, true);
    h.setUint32(24, SR, true); h.setUint32(28, SR * 2, true); h.setUint16(32, 2, true); h.setUint16(34, 16, true); w(36, 'data'); h.setUint32(40, total * 2, true);
    return new Blob([h.buffer, ...int16Chunks], { type: 'audio/wav' });
  }

  /* ---------- metni bölümlere ve cümlelere ayır ---------- */
  async function chaptersFor(opts) {
    const doc = App.doc, toc = App.toc || [];
    const startOf = (t) => (t.g != null ? t.g : doc.firstG(t.page));
    const lastG = async () => { const w = await doc.words(doc.pageCount - 1); return w.length ? w[w.length - 1].g : doc.firstG(doc.pageCount - 1); };
    if (opts.scope === 'pages') {
      const a = Math.max(1, opts.from) - 1, b = Math.min(doc.pageCount, Math.max(opts.from, opts.to)) - 1;
      const wb = await doc.words(b);
      return [{ title: `${App.meta.name} (sayfa ${a + 1}–${b + 1})`, g0: doc.firstG(a), g1: wb.length ? wb[wb.length - 1].g : doc.firstG(b) }];
    }
    const end = await lastG();
    if (!toc.length) return [{ title: App.meta.name, g0: 0, g1: end }];
    const all = toc.map((t, i) => ({ title: t.text, g0: i === 0 ? 0 : startOf(t), g1: i + 1 < toc.length ? startOf(toc[i + 1]) - 1 : end }));
    // ilk başlıktan önceki metin ilk bölüme dahil
    if (opts.scope === 'chapters') return all.filter((_, i) => opts.picked.includes(i));
    return all;
  }
  async function wordsIn(g0, g1) {
    const doc = App.doc, out = [];
    for (let p = doc.pageOf(g0); p < doc.pageCount && p <= doc.pageOf(g1); p++) for (const w of await doc.words(p)) if (w.g >= g0 && w.g <= g1) out.push(w);
    return out;
  }
  function chunks(words) {
    const out = []; let cur = [], chars = 0;
    for (const w of words) {
      cur.push(w); chars += w.t.length + 1;
      const sent = /[.!?…:;]["'”’»)\]]*$/.test(w.t);
      const comma = !sent && !w.end && /,["'”’»)\]]*$/.test(w.t) && chars > 10;
      if ((sent && chars > 14) || comma || chars > 260 || w.end) { out.push({ words: cur, para: !!w.end, comma, head: !!(w.end && w.br && cur.length < 14) }); cur = []; chars = 0; }
    }
    if (cur.length) out.push({ words: cur, para: true });
    return out.map((c) => ({ ...c, text: c.words.map((w) => w.t).join(' ') }));
  }

  /* ---------- sayfa görüntüleri (video için) ---------- */
  function cssVars() {
    const st = $a('#stage'); const cs = getComputedStyle(st);
    const names = ['--paper', '--paper-edge', '--ink', '--ink-soft', '--accent', '--hl', '--hl-sent', '--cover', '--cover-color', '--font-serif', '--font-sans', '--font-round', '--paper-noise', '--rule-h', '--rule-top', '--rule-c', '--rule-d', '--paper-lines'];
    return names.map((n) => `${n}:${cs.getPropertyValue(n).trim()}`).filter((x) => !/:$/.test(x)).join(';');
  }
  const xmlEsc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  async function pageImage(p, side, k) {
    const doc = App.doc, W = doc.W, H = doc.H;
    const el = doc.createPage(p);
    el.classList.add(side === 'left' ? 'is-left' : 'is-right');
    await el._ready;
    App.decorate(el); // notlar ve çizimler de görünsün
    el.querySelectorAll('.reading,.reading-sent,.sel,.found').forEach((s) => s.classList.remove('reading', 'reading-sent', 'sel', 'found'));
    const host = document.createElement('div');
    host.className = $a('#stage').className.replace(/\b(drawing|erasing|eink|panning|no-anim)\b/g, '');
    host.style.cssText = `position:fixed;left:-30000px;top:0;width:${W}px;height:${H}px;--page-w:${W}px;--page-h:${H}px;`;
    host.appendChild(el); document.body.appendChild(host);
    const hr = host.getBoundingClientRect();
    const rects = new Map();
    for (const s of el.querySelectorAll('.w')) { const r = s.getBoundingClientRect(); if (r.width) rects.set(+s.dataset.g, [r.left - hr.left, r.top - hr.top, r.width, r.height]); }
    const c = document.createElement('canvas'); c.width = Math.round(W * k); c.height = Math.round(H * k);
    const ctx = c.getContext('2d');
    if (doc.kind === 'pdf') {
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
      if (el._canvas) { const b = el._box; ctx.drawImage(el._canvas, b.x * k, b.y * k, b.w * k, b.h * k); }
      const ink = el.querySelector('svg.ink');
      if (ink) await drawSvg(ctx, new XMLSerializer().serializeToString(ink).replace('<svg', `<svg width="${W}" height="${H}"`), c.width, c.height);
    } else {
      await rasterFlow(ctx, el, hr, k, W, H);
    }
    host.remove();
    return { canvas: c, rects };
  }
  // Akış sayfasını tuvale çizer (yazılar kelime kelime, resimler, tablolar, grafikler, çizgili kâğıt, notlar, çizimler)
  async function rasterFlow(ctx, el, hr, k, W, H) {
    const st = getComputedStyle(el);
    ctx.save(); ctx.scale(k, k);
    ctx.fillStyle = st.backgroundColor || '#fbf9f2'; ctx.fillRect(0, 0, W, H);
    // kâğıt çizgileri
    const sc = getComputedStyle($a('#stage'));
    const rh = parseFloat(sc.getPropertyValue('--rule-h')) || 30, rt = parseFloat(sc.getPropertyValue('--rule-top')) || 52;
    const ruleC = sc.getPropertyValue('--rule-c').trim() || 'rgba(80,120,190,.28)', dotC = sc.getPropertyValue('--rule-d').trim() || 'rgba(60,70,90,.35)';
    const stc = $a('#stage').classList;
    if (stc.contains('paper-lined')) { ctx.fillStyle = ruleC; for (let y = rt + rh - 1; y < H; y += rh) ctx.fillRect(0, y, W, 1); ctx.fillStyle = 'rgba(220,70,70,.45)'; ctx.fillRect(40, 0, 1.5, H); }
    else if (stc.contains('paper-grid')) { ctx.fillStyle = ruleC; for (let y = rt - 1; y < H; y += rh / 2) ctx.fillRect(0, y, W, 1); for (let x = rh / 2 - 1; x < W; x += rh / 2) ctx.fillRect(x, 0, 1, H); }
    else if (stc.contains('paper-dots')) { ctx.fillStyle = dotC; for (let y = rt + rh / 4; y < H; y += rh / 2) for (let x = rh / 4; x < W; x += rh / 2) { ctx.beginPath(); ctx.arc(x, y, 1.3, 0, 7); ctx.fill(); } }
    const R = (e) => { const r = e.getBoundingClientRect(); return [r.left - hr.left, r.top - hr.top, r.width, r.height]; };
    // kutular: arka plan ve kenarlıklar (tablo, grafik çerçevesi, alıntı, başlık çizgisi, not vurgusu)
    for (const e of el.querySelectorAll('.page-content *')) {
      if (e.closest('svg')) continue;
      const cs = getComputedStyle(e); const [x, y, w, h] = R(e); if (!w || !h) continue;
      const bg = cs.backgroundColor;
      if (bg && bg !== 'transparent' && !/rgba\(.*,\s*0\)$/.test(bg)) { ctx.fillStyle = bg; ctx.fillRect(x, y, w, h); }
      for (const [side, dx, dy, dw, dh] of [['Top', 0, 0, 1, 0], ['Bottom', 0, 1, 1, 0], ['Left', 0, 0, 0, 1], ['Right', 1, 0, 0, 1]]) {
        const bw = parseFloat(cs['border' + side + 'Width']); if (!bw || cs['border' + side + 'Style'] === 'none') continue;
        ctx.fillStyle = cs['border' + side + 'Color'];
        ctx.fillRect(x + dx * (w - bw), y + dy * (h - bw), dw ? w : bw, dh ? h : bw);
      }
    }
    // resimler ve grafikler
    for (const im of el.querySelectorAll('img')) { const [x, y, w, h] = R(im); if (w && im.complete) { try { ctx.drawImage(im, x, y, w, h); } catch {} } }
    for (const sv of el.querySelectorAll('.page-content svg')) { const [x, y, w, h] = R(sv); if (!w) continue; let src = new XMLSerializer().serializeToString(sv); if (!/xmlns=/.test(src)) src = src.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"'); src = src.replace('<svg', `<svg width="${w}" height="${h}"`); await drawSvgAt(ctx, src, x, y, w, h); }
    // liste işaretleri
    for (const li of el.querySelectorAll('li')) {
      if (li.classList.contains('li-cont')) continue;
      const first = li.querySelector('.w'); if (!first) continue;
      const cs = getComputedStyle(first); const [fx, fy, , fh] = R(first); const [lx] = R(li);
      const ol = li.parentElement.tagName === 'OL';
      const n = ol ? (parseInt(li.parentElement.getAttribute('start') || '1', 10) + [...li.parentElement.children].indexOf(li)) + '.' : '•';
      ctx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`; ctx.fillStyle = cs.color; ctx.textBaseline = 'middle'; ctx.textAlign = 'right';
      ctx.fillText(n, lx - 6, fy + fh / 2);
    }
    // kelimeler
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    let lastFont = '';
    for (const s of el.querySelectorAll('.w')) {
      if (s.closest('svg')) continue;
      const [x, y, w, h] = R(s); if (!w) continue;
      const cs = getComputedStyle(s);
      const font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
      if (font !== lastFont) { ctx.font = font; lastFont = font; }
      const m = ctx.measureText(s.textContent);
      const asc = m.fontBoundingBoxAscent ?? parseFloat(cs.fontSize) * 0.8, desc = m.fontBoundingBoxDescent ?? parseFloat(cs.fontSize) * 0.2;
      ctx.fillStyle = cs.color;
      ctx.fillText(s.textContent, x, y + (h - (asc + desc)) / 2 + asc);
      if (cs.textDecorationLine && cs.textDecorationLine.includes('underline')) ctx.fillRect(x, y + h - 2, w, 1);
    }
    // sayfa numarası
    const pn = el.querySelector('.page-num');
    if (pn && pn.textContent) { const cs = getComputedStyle(pn); const r = document.createRange(); r.selectNodeContents(pn); const rr = r.getBoundingClientRect(); ctx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`; ctx.fillStyle = cs.color; ctx.textBaseline = 'top'; ctx.fillText(pn.textContent, rr.left - hr.left, rr.top - hr.top); }
    // kalemle çizimler
    const ink = el.querySelector(':scope > svg.ink');
    if (ink && ink.childNodes.length) await drawSvgAt(ctx, new XMLSerializer().serializeToString(ink).replace('<svg', `<svg width="${W}" height="${H}"`), 0, 0, W, H);
    ctx.restore();
  }
  function drawSvgAt(ctx, svg, x, y, w, h) {
    return new Promise((res) => {
      const img = new Image();
      const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
      img.onload = () => { try { ctx.drawImage(img, x, y, w, h); } catch (e) { console.warn(e); } URL.revokeObjectURL(url); res(); };
      img.onerror = () => { URL.revokeObjectURL(url); res(); };
      img.src = url;
    });
  }
  function drawSvg(ctx, svg, w, h) {
    return new Promise((res) => {
      const img = new Image();
      const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
      img.onload = () => { try { ctx.drawImage(img, 0, 0, w, h); } catch (e) { console.warn(e); } URL.revokeObjectURL(url); res(); };
      img.onerror = () => { URL.revokeObjectURL(url); res(); };
      img.src = url;
    });
  }

  /* ---------- seslendirme ---------- */
  // çok dilli: her parçayı dil kısımlarına ayır (Türkçe → Ahenk, Almanca/İngilizce → Piper)
  function langParts(parts) {
    const out = [], R = App.reader;
    let prev = null;
    for (const p of parts) {
      const runs = LangSeg.split(p.words, { ...R.langOpts(), prev });
      if (runs.length) prev = runs[runs.length - 1].lang;
      runs.forEach((r, k) => {
        const last = k === runs.length - 1;
        out.push({ words: r.words, text: LangSeg.speakText(r.words), lang: r.lang, para: last && p.para, head: last && p.head, comma: last ? p.comma : false, inner: !last });
      });
    }
    return out;
  }
  // 22 050 Hz → 48 000 Hz (Piper sesleri)
  function resample(a, from) {
    if (from === SR) return a;
    const k = from / SR, n = Math.floor(a.length / k), o = new Float32Array(n);
    for (let i = 0; i < n; i++) { const x = i * k, j = x | 0, f = x - j; const y0 = a[j - 1] ?? a[j], y1 = a[j], y2 = a[j + 1] ?? y1, y3 = a[j + 2] ?? y2; o[i] = y1 + 0.5 * f * (y2 - y0 + f * (2 * y0 - 5 * y1 + 4 * y2 - y3 + f * (3 * (y1 - y2) + y3 - y0))); }
    return o;
  }
  async function synthesize(chs, opts, onProg) {
    const ah = App.reader.ahenk, pp = App.reader.piper;
    const all = []; for (const ch of chs) ch.parts = langParts(chunks(await wordsIn(ch.g0, ch.g1))), all.push(...ch.parts);
    const need = new Set(all.map((p) => p.lang));
    const usePiper = App.settings.foreignVoice !== 'web' && pp.usable;
    if (need.has('tr') && ah.state !== 'ready') { onProg(0, 'Ahenk ses modeli hazırlanıyor…'); await ah.init(); }
    for (const l of ['de', 'en']) {
      if (!need.has(l)) continue;
      if (!usePiper) { App.toast(`${l === 'de' ? 'Almanca' : 'İngilizce'} kısımlar için "Yaprak sesi" kapalı; dosyaya cihaz sesi kaydedilemediğinden bu kısımlar Ahenk ile okunacak.`, 7000); continue; }
      onProg(0, `${l === 'de' ? 'Almanca' : 'İngilizce'} ses hazırlanıyor…`);
      try { await pp.voice(l); } catch (e) { App.toast(`${l === 'de' ? 'Almanca' : 'İngilizce'} ses açılamadı: ${e.message}`, 6000); }
    }
    if (!need.has('tr') && ah.state !== 'ready' && all.some((p) => p.lang !== 'tr' && !(usePiper && pp.ready(p.lang)))) await ah.init();
    const total = all.reduce((n, c) => n + c.text.length, 0) || 1;
    let done = 0; const t0 = performance.now();
    const music = makeMusic(opts.music);
    const out = { chapters: [], timeline: [], samples: 0, int16: [], mp3: [] };
    const enc = opts.format === 'mp3' || opts.format === 'zip' ? new lamejs.Mp3Encoder(1, SR, 96) : null;
    let chEnc = enc, chParts = [];
    const push = (f32) => {
      const n = f32.length, i16 = new Int16Array(n);
      for (let i = 0; i < n; i++) {
        let v = f32[i];
        if (music) v += music[(out.samples + i) % music.length] * opts.musicVol;
        i16[i] = Math.max(-32768, Math.min(32767, Math.round(v * 32767)));
      }
      if (chEnc) { for (let i = 0; i < n; i += 1152 * 20) { const b = chEnc.encodeBuffer(i16.subarray(i, Math.min(n, i + 1152 * 20))); if (b.length) chParts.push(new Uint8Array(b)); } }
      if (opts.format === 'wav' || opts.format === 'video') out.int16.push(i16);
      out.samples += n;
    };
    const silence = (sec) => { if (sec > 0) push(new Float32Array(Math.round(sec * SR))); };
    for (let ci = 0; ci < chs.length; ci++) {
      const ch = chs[ci];
      const start = out.samples / SR;
      if (opts.format === 'zip') { chEnc = new lamejs.Mp3Encoder(1, SR, 96); chParts = []; }
      if (ci === 0) silence(0.6);
      for (const part of ch.parts) {
        if (cancelled) throw new Error('İptal edildi');
        let d;
        if (part.lang !== 'tr' && usePiper && pp.ready(part.lang)) d = await pp.say(part.text, { lang: part.lang, speed: opts.speed });
        else d = await ah.say(part.text, { steps: opts.steps, speed: opts.speed });
        const a = resample(d.audio, d.sampleRate || SR);
        // kelime zamanları (yaklaşık, sesin dolu kısmına orantılı)
        let s0 = 0, s1 = a.length - 1; while (s0 < a.length && Math.abs(a[s0]) < 0.015) s0++; while (s1 > s0 && Math.abs(a[s1]) < 0.015) s1--;
        const c0 = Math.max(0, s0 - Math.round(0.03 * SR)), c1 = Math.min(a.length, s1 + Math.round(0.07 * SR));
        const base = out.samples / SR, t0w = base + (s0 - c0) / SR, t1w = base + (Math.max(s0 + 1, s1) - c0) / SR;
        const wts = part.words.map((w) => Math.max(1, w.t.replace(/[^\p{L}\p{N}]/gu, '').length) * (/\d/.test(w.t) ? 1.8 : 1) + (/[,;:]$/.test(w.t) ? 3 : 0) + (/[.!?…]$/.test(w.t) ? 4 : 0) + 1.2);
        const tot = wts.reduce((x, y) => x + y, 0); let acc = 0;
        part.words.forEach((w, i) => { out.timeline.push({ g: w.g, t: t0w + ((t1w - t0w) * acc) / tot, s0: part.words[0].g, s1: part.words[part.words.length - 1].g }); acc += wts[i]; });
        push(a.subarray(c0, c1));
        silence(part.head ? opts.paraPause * 1.4 : part.para ? opts.paraPause : part.inner ? (/[.!?…]["'”’»)\]]*$/.test(part.text) ? opts.sentPause : 0.06) : part.comma ? opts.commaPause : opts.sentPause);
        done += part.text.length;
        const el = (performance.now() - t0) / 1000, rem = (el / done) * (total - done);
        onProg(done / total, `Seslendiriliyor: ${Math.round((done / total) * 100)}% · ${ci + 1}/${chs.length}. bölüm · kalan ~${App.fmtMin(rem / 60)}`);
      }
      silence(1.2);
      const end = out.samples / SR;
      out.chapters.push({ title: ch.title, start, end });
      if (opts.format === 'zip') { const f = chEnc.flush(); if (f.length) chParts.push(new Uint8Array(f)); ch.mp3 = chParts; }
    }
    if (opts.format === 'mp3') { const f = enc.flush(); if (f.length) chParts.push(new Uint8Array(f)); out.mp3 = chParts; }
    return out;
  }

  /* ---------- video ---------- */
  async function makeVideo(res, chs, opts, onProg) {
    const doc = App.doc, W = doc.W, H = doc.H;
    const VW = opts.res === 1080 ? 1920 : 1280, VH = opts.res === 1080 ? 1080 : 720, FPS = 20;
    const dbl = opts.layout === 'double';
    const ph = Math.round(VH * 0.86), k = ph / H, pw = Math.round(W * k);
    const bookW = dbl ? pw * 2 : pw, bx = Math.round((VW - bookW) / 2), by = Math.round((VH - ph) / 2);
    // kodlayıcı seçimi
    const tryV = async (codec) => { try { return (await VideoEncoder.isConfigSupported({ codec, width: VW, height: VH, bitrate: 2_500_000, framerate: FPS })).supported; } catch { return false; } };
    const tryA = async (codec) => { try { return (await AudioEncoder.isConfigSupported({ codec, sampleRate: SR, numberOfChannels: 1, bitrate: 96000 })).supported; } catch { return false; } };
    if (!('VideoEncoder' in window)) throw new Error('Bu tarayıcı video üretemiyor. Chrome ya da Edge kullan.');
    let vCodec = null, aCodec = null, kind = 'mp4';
    for (const c of ['avc1.640028', 'avc1.4d0028', 'avc1.42001f']) if (await tryV(c)) { vCodec = c; break; }
    if (vCodec && await tryA('mp4a.40.2')) aCodec = 'aac';
    else if (vCodec && await tryA('opus')) aCodec = 'opus';
    if (!vCodec || !aCodec) {
      kind = 'webm';
      for (const c of ['vp09.00.10.08', 'vp8']) if (await tryV(c)) { vCodec = c; break; }
      aCodec = 'opus';
      if (!vCodec || !(await tryA('opus'))) throw new Error('Bu tarayıcıda video kodlayıcı bulunamadı.');
    }
    let muxer;
    if (kind === 'mp4') muxer = new Mp4Muxer.Muxer({ target: new Mp4Muxer.ArrayBufferTarget(), video: { codec: 'avc', width: VW, height: VH }, audio: { codec: aCodec, sampleRate: SR, numberOfChannels: 1 }, fastStart: 'in-memory', firstTimestampBehavior: 'offset' });
    else muxer = new WebMMuxer.Muxer({ target: new WebMMuxer.ArrayBufferTarget(), video: { codec: vCodec.startsWith('vp09') ? 'V_VP9' : 'V_VP8', width: VW, height: VH }, audio: { codec: 'A_OPUS', sampleRate: SR, numberOfChannels: 1 }, firstTimestampBehavior: 'offset' });
    let err = null;
    const ve = new VideoEncoder({ output: (c, m) => muxer.addVideoChunk(c, m), error: (e) => { err = e; } });
    ve.configure({ codec: vCodec, width: VW, height: VH, bitrate: opts.res === 1080 ? 4_000_000 : 2_500_000, framerate: FPS });
    const ae = new AudioEncoder({ output: (c, m) => muxer.addAudioChunk(c, m), error: (e) => { err = e; } });
    ae.configure({ codec: aCodec === 'aac' ? 'mp4a.40.2' : 'opus', sampleRate: SR, numberOfChannels: 1, bitrate: 96000 });

    // ses parçalarını tek diziden 1 sn'lik bloklar hâlinde ver
    const pcm = res.int16; let ci = 0, co = 0, aPos = 0;
    const feedAudio = (untilSample) => {
      while (aPos < untilSample && ci < pcm.length) {
        const n = Math.min(SR, untilSample - aPos);
        const f = new Float32Array(n); let k2 = 0;
        while (k2 < n && ci < pcm.length) { const ch = pcm[ci]; const take = Math.min(n - k2, ch.length - co); for (let i = 0; i < take; i++) f[k2 + i] = ch[co + i] / 32768; k2 += take; co += take; if (co >= ch.length) { ci++; co = 0; } }
        const ad = new AudioData({ format: 'f32-planar', sampleRate: SR, numberOfFrames: k2, numberOfChannels: 1, timestamp: Math.round((aPos / SR) * 1e6), data: f.subarray(0, k2) });
        ae.encode(ad); ad.close(); aPos += k2;
      }
    };

    // sahne
    const cv = document.createElement('canvas'); cv.width = VW; cv.height = VH; const x = cv.getContext('2d');
    const bg = document.createElement('canvas'); bg.width = VW; bg.height = VH; const bgx = bg.getContext('2d');
    const gr = bgx.createRadialGradient(VW * 0.4, VH * 0.35, 50, VW / 2, VH / 2, VW * 0.8); gr.addColorStop(0, '#4f9a68'); gr.addColorStop(1, '#2a6540');
    bgx.fillStyle = gr; bgx.fillRect(0, 0, VW, VH);
    bgx.strokeStyle = 'rgba(255,255,255,.09)'; bgx.lineWidth = 1;
    for (let gx = 0; gx < VW; gx += VW / 64) { bgx.beginPath(); bgx.moveTo(gx, 0); bgx.lineTo(gx, VH); bgx.stroke(); }
    for (let gy = 0; gy < VH; gy += VW / 64) { bgx.beginPath(); bgx.moveTo(0, gy); bgx.lineTo(VW, gy); bgx.stroke(); }
    const cover = getComputedStyle(document.body).getPropertyValue('--cover-color').trim() || getComputedStyle(document.body).getPropertyValue('--cover').trim() || '#3f4ea3';
    bgx.shadowColor = 'rgba(0,0,0,.45)'; bgx.shadowBlur = 40; bgx.shadowOffsetY = 18;
    bgx.fillStyle = cover; bgx.fillRect(bx - 12, by - 10, bookW + 24, ph + 20);
    bgx.shadowColor = 'transparent';

    // sayfa görüntüleri (önbellek)
    const cache = new Map();
    const img = async (p, side) => {
      const key = p + side; if (cache.has(key)) return cache.get(key);
      if (p < 0 || p >= doc.pageCount) return null;
      const r = await pageImage(p, side, k);
      cache.set(key, r); if (cache.size > 8) cache.delete(cache.keys().next().value);
      return r;
    };
    const spreadOf = (p) => (dbl ? [p % 2 === 0 ? p - 1 : p, p % 2 === 0 ? p : p + 1].map((q, i) => (i === 0 ? q : q)) : [p]);
    const spreadKey = (p) => (dbl ? Math.floor((p + 1) / 2) : p);
    const drawPage = (r, px, side, hl) => {
      if (!r) return;
      x.drawImage(r.canvas, px, by);
      if (hl) {
        x.save(); x.globalCompositeOperation = 'multiply';
        for (const [g, rc] of r.rects) {
          if (g === hl.g) { x.fillStyle = 'rgba(255,214,0,.85)'; x.fillRect(px + rc[0] * k - 2, by + rc[1] * k - 1, rc[2] * k + 4, rc[3] * k + 2); }
          else if (g >= hl.s0 && g <= hl.s1) { x.fillStyle = 'rgba(255,228,92,.35)'; x.fillRect(px + rc[0] * k, by + rc[1] * k, rc[2] * k, rc[3] * k); }
        }
        x.restore();
      }
      x.save(); const gg = x.createLinearGradient(side === 'left' ? px + pw : px, 0, side === 'left' ? px + pw - 40 : px + 40, 0); gg.addColorStop(0, 'rgba(0,0,0,.18)'); gg.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = gg; x.fillRect(px, by, pw, ph); x.restore();
    };
    const pagesOfSpread = (p) => (dbl ? (p % 2 === 0 ? [p - 1, p] : [p, p + 1]) : [p]);
    const tl = res.timeline;
    const titleSec = 3;
    const dur = res.samples / SR;
    const frames = Math.ceil((dur + titleSec) * FPS);
    let ti = 0, lastSpread = null, flipStart = -1, prevPages = null;
    feedAudio(0);
    // başlık için sessizlik: ses, başlık kartından sonra başlar
    const offsetUs = Math.round(titleSec * 1e6);
    const feedAudioOffset = (sec) => {
      const target = Math.max(0, Math.floor((sec - titleSec) * SR));
      if (target > aPos) {
        // AudioData zaman damgasını başlık kadar kaydırmak için yeniden kodla
        while (aPos < target && ci < pcm.length) {
          const n = Math.min(SR, target - aPos); const f = new Float32Array(n); let k2 = 0;
          while (k2 < n && ci < pcm.length) { const ch = pcm[ci]; const take = Math.min(n - k2, ch.length - co); for (let i = 0; i < take; i++) f[k2 + i] = ch[co + i] / 32768; k2 += take; co += take; if (co >= ch.length) { ci++; co = 0; } }
          const ad = new AudioData({ format: 'f32-planar', sampleRate: SR, numberOfFrames: k2, numberOfChannels: 1, timestamp: offsetUs + Math.round((aPos / SR) * 1e6), data: f.subarray(0, k2) });
          ae.encode(ad); ad.close(); aPos += k2;
        }
      }
    };
    // başlık kartı için baştaki sessiz ses
    { const n = titleSec * SR; for (let s = 0; s < n; s += SR) { const f = new Float32Array(Math.min(SR, n - s)); const ad = new AudioData({ format: 'f32-planar', sampleRate: SR, numberOfFrames: f.length, numberOfChannels: 1, timestamp: Math.round((s / SR) * 1e6), data: f }); ae.encode(ad); ad.close(); } }
    for (let fi = 0; fi < frames; fi++) {
      if (cancelled) throw new Error('İptal edildi');
      if (err) throw err;
      const t = fi / FPS;
      x.drawImage(bg, 0, 0);
      if (t < titleSec) {
        x.fillStyle = cover; x.fillRect(bx - 12, by - 10, bookW + 24, ph + 20);
        x.fillStyle = 'rgba(255,255,255,.9)'; x.textAlign = 'center';
        x.font = `700 ${Math.round(VH * 0.07)}px Georgia, serif`; x.fillText(App.meta.name.slice(0, 40), VW / 2, VH * 0.46);
        x.font = `600 ${Math.round(VH * 0.03)}px sans-serif`; x.fillStyle = 'rgba(255,255,255,.7)';
        x.fillText(chs.length === 1 ? chs[0].title.slice(0, 60) : `${chs.length} bölüm`, VW / 2, VH * 0.55);
        x.fillText('Ahenk ile seslendirildi · Yaprak', VW / 2, VH * 0.86);
      } else {
        const at = t - titleSec;
        while (ti + 1 < tl.length && tl[ti + 1].t <= at) ti++;
        const cur = tl[ti] || tl[0];
        const p = doc.pageOf(cur.g);
        const sk = spreadKey(p);
        if (lastSpread !== null && sk !== lastSpread && flipStart < 0) { flipStart = t; }
        const pages = pagesOfSpread(p);
        const hl = { g: cur.g, s0: cur.s0, s1: cur.s1 };
        const flipDur = 0.7;
        if (flipStart >= 0 && t - flipStart < flipDur && prevPages) {
          // sayfa çevirme: eski sayfa kapanırken yenisi açılır
          const e = (t - flipStart) / flipDur, ease = e < 0.5 ? 2 * e * e : 1 - Math.pow(-2 * e + 2, 2) / 2;
          if (dbl) {
            const [nl, nr] = await Promise.all([img(pages[0], 'left'), img(pages[1], 'right')]);
            const [ol, or] = await Promise.all([img(prevPages[0], 'left'), img(prevPages[1], 'right')]);
            drawPage(ol, bx, 'left'); drawPage(nr, bx + pw, 'right');
            const ang = Math.PI * ease, w = Math.abs(Math.cos(ang)) * pw;
            const sh = Math.sin(ang) * 0.35;
            if (ang < Math.PI / 2) { if (or) { x.drawImage(or.canvas, bx + pw, by, w, ph); x.fillStyle = `rgba(0,0,0,${sh})`; x.fillRect(bx + pw, by, w, ph); } }
            else if (nl) { x.drawImage(nl.canvas, bx + pw - w, by, w, ph); x.fillStyle = `rgba(0,0,0,${sh})`; x.fillRect(bx + pw - w, by, w, ph); }
          } else {
            const [n1] = await Promise.all([img(pages[0], 'right')]); const [o1] = await Promise.all([img(prevPages[0], 'right')]);
            drawPage(n1, bx, 'right');
            const w = (1 - ease) * pw; if (o1 && w > 1) { x.drawImage(o1.canvas, bx, by, w, ph); x.fillStyle = `rgba(0,0,0,${0.3 * ease})`; x.fillRect(bx, by, w, ph); }
          }
        } else {
          if (flipStart >= 0) { flipStart = -1; }
          if (dbl) { const [l, r] = await Promise.all([img(pages[0], 'left'), img(pages[1], 'right')]); drawPage(l, bx, 'left', hl); drawPage(r, bx + pw, 'right', hl); }
          else drawPage(await img(pages[0], 'right'), bx, 'right', hl);
          prevPages = pages; lastSpread = sk;
        }
        feedAudioOffset(t + 1);
      }
      const vf = new VideoFrame(cv, { timestamp: Math.round(t * 1e6), duration: Math.round(1e6 / FPS) });
      ve.encode(vf, { keyFrame: fi % (FPS * 3) === 0 }); vf.close();
      while (ve.encodeQueueSize > 8) await new Promise((r) => setTimeout(r, 5));
      if (fi % 20 === 0) { onProg(fi / frames, `Video hazırlanıyor: ${Math.round((fi / frames) * 100)}%`); await new Promise((r) => setTimeout(r, 0)); }
    }
    feedAudioOffset(dur + titleSec + 2);
    await ve.flush(); await ae.flush();
    muxer.finalize();
    return { blob: new Blob([muxer.target.buffer], { type: kind === 'mp4' ? 'video/mp4' : 'video/webm' }), ext: kind, aCodec };
  }

  /* ---------- pencere ---------- */
  function open() {
    if (!App.doc) return;
    if (busy) { $a('#abModal').classList.add('open'); return; }
    const m = $a('#abModal');
    const list = $a('#abChapters'); list.replaceChildren();
    (App.toc || []).forEach((t, i) => {
      const l = document.createElement('label'); l.className = 'ab-ch l' + Math.min(3, t.level || 1);
      l.innerHTML = `<input type="checkbox" value="${i}" checked> <span></span> <small>s. ${t.page + 1}</small>`;
      l.querySelector('span').textContent = t.text; list.appendChild(l);
    });
    $a('#abScopeCh').disabled = !(App.toc || []).length;
    $a('#abFrom').value = 1; $a('#abTo').value = Math.min(App.doc.pageCount, 3); $a('#abTo').max = $a('#abFrom').max = App.doc.pageCount;
    $a('#abSpeed').value = App.settings.rate; $a('#abSpeedV').textContent = (+App.settings.rate).toFixed(2) + '×';
    const sync = () => {
      const sc = $a('input[name=abScope]:checked').value;
      $a('#abChapters').style.display = sc === 'chapters' ? '' : 'none';
      $a('#abPages').style.display = sc === 'pages' ? '' : 'none';
      const f = $a('#abFormat').value;
      $a('#abVideoOpts').style.display = f === 'video' ? '' : 'none';
      $a('#abHint').textContent = f === 'video' ? 'Video, sayfaları kendiliğinden çevirir ve okunan kelimeyi sarı gösterir. Uzun belgelerde önce birkaç sayfayla dene.'
        : f === 'zip' ? 'Her bölüm ayrı bir MP3 dosyası olur; hepsi tek bir zip içinde iner.'
          : f === 'wav' ? 'WAV en yüksek kalitedir ama dosya büyük olur (dakikası ~5,5 MB).'
            : 'Tek MP3 dosyası; bölümler dosyanın içinde işaretlidir (podcast uygulamalarında bölüm listesi görünür).';
    };
    m.querySelectorAll('input[name=abScope]').forEach((r) => { r.onchange = sync; });
    $a('#abFormat').onchange = sync;
    $a('#abSpeed').oninput = (e) => { $a('#abSpeedV').textContent = (+e.target.value).toFixed(2) + '×'; };
    $a('#abSent').oninput = (e) => { $a('#abSentV').textContent = (+e.target.value).toFixed(2) + ' sn'; };
    $a('#abComma').oninput = (e) => { $a('#abCommaV').textContent = (+e.target.value).toFixed(2) + ' sn'; };
    $a('#abPara').oninput = (e) => { $a('#abParaV').textContent = (+e.target.value).toFixed(1) + ' sn'; };
    $a('#abMusicVol').oninput = (e) => { $a('#abMusicVolV').textContent = Math.round(e.target.value * 100) + '%'; };
    $a('#abCancel').onclick = () => { if (busy) { cancelled = true; } else m.classList.remove('open'); };
    $a('#abGo').onclick = go;
    $a('#abProg').style.display = 'none'; $a('#abGo').disabled = false; $a('#abCancel').textContent = 'Kapat';
    sync();
    m.classList.add('open');
  }
  async function go() {
    const opts = {
      scope: document.querySelector('input[name=abScope]:checked').value,
      picked: [...document.querySelectorAll('#abChapters input:checked')].map((i) => +i.value),
      from: +$a('#abFrom').value, to: +$a('#abTo').value,
      format: $a('#abFormat').value, steps: +$a('#abSteps').value, speed: +$a('#abSpeed').value,
      sentPause: +$a('#abSent').value, commaPause: +$a('#abComma').value, paraPause: +$a('#abPara').value,
      music: $a('#abMusic').value, musicVol: +$a('#abMusicVol').value * 0.25,
      res: +$a('#abRes').value, layout: $a('#abLayout').value,
    };
    if (opts.scope === 'chapters' && !opts.picked.length) { App.toast('En az bir bölüm seç.'); return; }
    busy = true; cancelled = false;
    $a('#abGo').disabled = true; $a('#abCancel').textContent = 'İptal';
    $a('#abProg').style.display = '';
    const prog = (f, t) => { $a('#abBar').style.width = Math.round(f * 100) + '%'; $a('#abStat').textContent = t; };
    App.reader.stop();
    try {
      const chs = await chaptersFor(opts);
      if (!chs.length) throw new Error('Seslendirilecek metin bulunamadı.');
      const res = await synthesize(chs, opts, prog);
      const name = App.meta.name.replace(/[\\/:*?"<>|#&'()]/g, ' ').replace(/\s+/g, ' ').trim() || 'Sesli kitap';
      let blob, fname;
      if (opts.format === 'mp3') { blob = new Blob([id3(App.meta.name, 'Ahenk · Yaprak', res.chapters), ...res.mp3], { type: 'audio/mpeg' }); fname = `${name}.mp3`; }
      else if (opts.format === 'wav') { blob = wav(res.int16, res.samples); fname = `${name}.wav`; }
      else if (opts.format === 'zip') {
        const zip = new JSZip();
        chs.forEach((c, i) => { const t = c.title.replace(/[\\/:*?"<>|#&'()]/g, ' ').trim().slice(0, 50) || 'Bölüm'; zip.file(`${String(i + 1).padStart(2, '0')} - ${t}.mp3`, new Blob([id3(c.title, App.meta.name, null, i + 1), ...c.mp3])); });
        prog(1, 'Zip hazırlanıyor…'); blob = await zip.generateAsync({ type: 'blob' }); fname = `${name} - sesli kitap.zip`;
      } else {
        const v = await makeVideo(res, chs, opts, prog); blob = v.blob; fname = `${name}.${v.ext}`;
        if (v.ext === 'webm') App.toast('Bu tarayıcı MP4 üretemedi; video WebM olarak kaydedildi (Chrome, VLC ve Android oynatır).', 7000);
      }
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = fname; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      prog(1, `Hazır: ${fname} (${(blob.size / 1048576).toFixed(1)} MB, ${App.fmtMin(res.samples / SR / 60)})`);
      App.toast('Sesli kitap indirildi.', 4000);
    } catch (e) {
      console.error(e);
      prog(0, (cancelled ? 'İptal edildi.' : 'Hata: ' + (e.message || e)));
    } finally {
      busy = false; cancelled = false;
      $a('#abGo').disabled = false; $a('#abCancel').textContent = 'Kapat';
    }
  }
  return { open, _test: { chunks, makeMusic, id3, pageImage } };
})();

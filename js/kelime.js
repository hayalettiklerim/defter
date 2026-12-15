/* Yaprak — Dokun–çevir + Kelime defteri (akıllı tekrar, renkli artikeller)
   Sözlükler: FreeDict deu-tur / eng-tur (GPL), cihazda, internetsiz (models/sozluk-*.js).
   Cümle çevirisi: Chrome/Edge masaüstündeki yerleşik Translator API (cihazda); yoksa Google Çeviri bağlantısı. */
'use strict';

/* ---------------- Sözlük ---------------- */
const Sozluk = (() => {
  const maps = {}, loading = {};
  function load(lang) {
    if (maps[lang]) return Promise.resolve(maps[lang]);
    if (loading[lang]) return loading[lang];
    loading[lang] = new Promise((res, rej) => {
      const build = () => {
        const raw = window.YAPRAK_SOZLUK && window.YAPRAK_SOZLUK[lang];
        if (!raw) { rej(new Error('Sözlük bulunamadı')); return; }
        const m = new Map(), low = new Map();
        for (const line of raw.split('\n')) {
          const [w, g, t] = line.split('\t'); if (!w) continue;
          const e = { w, g: g || '', t: t ? t.split('; ') : [] };
          if (!m.has(w)) m.set(w, e);
          const lw = w.toLowerCase(); if (!low.has(lw)) low.set(lw, e);
        }
        delete window.YAPRAK_SOZLUK[lang];
        maps[lang] = { m, low }; res(maps[lang]);
      };
      if (window.YAPRAK_SOZLUK && window.YAPRAK_SOZLUK[lang]) { build(); return; }
      const sc = document.createElement('script'); sc.src = `models/sozluk-${lang}.js`;
      sc.onload = build; sc.onerror = () => { delete loading[lang]; rej(new Error('models/sozluk-' + lang + '.js bulunamadı')); };
      document.head.appendChild(sc);
    });
    return loading[lang];
  }
  const EN_IRR = { went: 'go', gone: 'go', goes: 'go', was: 'be', were: 'be', is: 'be', are: 'be', am: 'be', been: 'be', had: 'have', has: 'have', did: 'do', does: 'do', done: 'do', made: 'make', said: 'say', saw: 'see', seen: 'see', took: 'take', taken: 'take', came: 'come', got: 'get', gotten: 'get', gave: 'give', given: 'give', knew: 'know', known: 'know', thought: 'think', told: 'tell', found: 'find', left: 'leave', felt: 'feel', brought: 'bring', began: 'begin', begun: 'begin', kept: 'keep', held: 'hold', wrote: 'write', written: 'write', stood: 'stand', heard: 'hear', meant: 'mean', met: 'meet', ran: 'run', paid: 'pay', sat: 'sit', spoke: 'speak', spoken: 'speak', lay: 'lie', led: 'lead', read: 'read', grew: 'grow', grown: 'grow', lost: 'lose', fell: 'fall', fallen: 'fall', sent: 'send', built: 'build', understood: 'understand', drew: 'draw', drawn: 'draw', broke: 'break', broken: 'break', spent: 'spend', cut: 'cut', rose: 'rise', drove: 'drive', driven: 'drive', bought: 'buy', wore: 'wear', worn: 'wear', chose: 'choose', chosen: 'choose', ate: 'eat', eaten: 'eat', drank: 'drink', drunk: 'drink', slept: 'sleep', taught: 'teach', caught: 'catch', flew: 'fly', flown: 'fly', sang: 'sing', sung: 'sing', swam: 'swim', won: 'win', forgot: 'forget', forgotten: 'forget', men: 'man', women: 'woman', children: 'child', feet: 'foot', teeth: 'tooth', mice: 'mouse', people: 'person', better: 'good', best: 'good', worse: 'bad', worst: 'bad' };
  const DE_IRR = { ist: 'sein', bin: 'sein', bist: 'sein', sind: 'sein', seid: 'sein', war: 'sein', waren: 'sein', warst: 'sein', gewesen: 'sein', hat: 'haben', hast: 'haben', habe: 'haben', hatte: 'haben', hatten: 'haben', gehabt: 'haben', wird: 'werden', wirst: 'werden', wurde: 'werden', wurden: 'werden', geworden: 'werden', kann: 'können', kannst: 'können', konnte: 'können', muss: 'müssen', musst: 'müssen', musste: 'müssen', will: 'wollen', willst: 'wollen', wollte: 'wollen', darf: 'dürfen', soll: 'sollen', mag: 'mögen', möchte: 'mögen', weiß: 'wissen', weißt: 'wissen', wusste: 'wissen', spricht: 'sprechen', sprichst: 'sprechen', sprach: 'sprechen', gesprochen: 'sprechen', isst: 'essen', aß: 'essen', gegessen: 'essen', gibt: 'geben', gab: 'geben', gegeben: 'geben', nimmt: 'nehmen', nahm: 'nehmen', genommen: 'nehmen', sieht: 'sehen', sah: 'sehen', gesehen: 'sehen', liest: 'lesen', las: 'lesen', gelesen: 'lesen', fährt: 'fahren', fuhr: 'fahren', gefahren: 'fahren', läuft: 'laufen', lief: 'laufen', gelaufen: 'laufen', schläft: 'schlafen', schlief: 'schlafen', ging: 'gehen', gegangen: 'gehen', kam: 'kommen', gekommen: 'kommen', trinkt: 'trinken', trank: 'trinken', getrunken: 'trinken', hilft: 'helfen', half: 'helfen', geholfen: 'helfen', trifft: 'treffen', traf: 'treffen', getroffen: 'treffen', heißt: 'heißen', hieß: 'heißen', geschrieben: 'schreiben', schrieb: 'schreiben', gefunden: 'finden', fand: 'finden', gedacht: 'denken', dachte: 'denken', gebracht: 'bringen', brachte: 'bringen', getan: 'tun', tat: 'tun', tut: 'tun', gewusst: 'wissen' };
  function candidates(word, lang) {
    const w = word.replace(/^[^\p{L}]+|[^\p{L}'’]+$/gu, '').replace(/’/g, "'");
    if (!w) return [];
    const lw = w.toLowerCase(), out = [w, lw];
    const add = (x) => { if (x && x.length > 1 && !out.includes(x)) out.push(x); };
    const cap = (x) => x.charAt(0).toUpperCase() + x.slice(1);
    if (lang === 'en') {
      const b = lw.replace(/'s$|s'$/, ''); add(b); if (EN_IRR[b]) add(EN_IRR[b]);
      if (/ies$/.test(b)) add(b.slice(0, -3) + 'y');
      if (/(ches|shes|sses|xes|zes|oes)$/.test(b)) add(b.slice(0, -2));
      if (/s$/.test(b) && !/ss$/.test(b)) add(b.slice(0, -1));
      if (/ied$/.test(b)) add(b.slice(0, -3) + 'y');
      if (/ed$/.test(b)) { add(b.slice(0, -2)); add(b.slice(0, -1)); if (/(.)\1ed$/.test(b)) add(b.slice(0, -3)); }
      if (/ing$/.test(b)) { add(b.slice(0, -3)); add(b.slice(0, -3) + 'e'); if (/(.)\1ing$/.test(b)) add(b.slice(0, -4)); }
      if (/ier$|iest$/.test(b)) add(b.replace(/ier$|iest$/, 'y'));
      if (/er$|est$/.test(b)) { add(b.replace(/er$|est$/, '')); add(b.replace(/r$|st$/, '')); }
      if (/ily$/.test(b)) add(b.slice(0, -3) + 'y');
      if (/ly$/.test(b)) add(b.slice(0, -2));
    } else {
      if (DE_IRR[lw]) add(DE_IRR[lw]);
      add(cap(lw));
      const nounEnd = ['n', 'en', 'e', 'es', 's', 'er', 'ern', 'nen'];
      for (const e of nounEnd) if (lw.endsWith(e) && lw.length - e.length > 2) { add(cap(lw.slice(0, -e.length))); }
      // fiil: geht/gehst/gehe/ging(t) → gehen; ge…t → …en
      const verb = [['st', 'en'], ['t', 'en'], ['e', 'en'], ['te', 'en'], ['ten', 'en'], ['test', 'en'], ['tet', 'en'], ['et', 'en'], ['est', 'en']];
      for (const [e, r] of verb) if (lw.endsWith(e) && lw.length - e.length > 1) add(lw.slice(0, -e.length) + r);
      let m = lw.match(/^ge(.+)t$/); if (m) add(m[1] + 'en');
      m = lw.match(/^(.+)ge(.+)t$/); if (m) add(m[1] + m[2] + 'en');
      if (/ä|ö|ü/.test(lw)) add(lw.replace('ä', 'a').replace('ö', 'o').replace('ü', 'u') + (/en$/.test(lw) ? '' : 'en'));
      // sıfat ekleri
      for (const e of ['e', 'en', 'er', 'es', 'em']) if (lw.endsWith(e) && lw.length - e.length > 2) add(lw.slice(0, -e.length));
      if (/umlaut/.test('')) add(lw);
    }
    return out;
  }
  // Almanca isim cinsiyeti için kurallar (sözlükte yoksa, "tahmini")
  function guessGender(noun) {
    const w = noun.toLowerCase();
    if (/(ung|heit|keit|schaft|tion|sion|tät|ität|ie|ik|ur|anz|enz|ei|in)$/.test(w)) return 'f';
    if (/(chen|lein|ment|um|tum|nis|ma|o)$/.test(w) || /^ge.+e$/.test(w)) return 'n';
    if (/(er|ling|ismus|ist|or|ant|ent|ig|eur|ich|ich)$/.test(w)) return 'm';
    if (/e$/.test(w)) return 'f';
    return '';
  }
  async function lookup(word, lang, prev) {
    let d; try { d = await load(lang); } catch { return null; }
    for (const c of candidates(word, lang)) {
      const e = d.m.get(c) || (lang === 'en' ? d.low.get(c.toLowerCase()) : null) || (lang === 'de' && !/^\p{Lu}/u.test(c) ? d.m.get(c) : null);
      if (e) return finish(e, word, lang, prev);
    }
    if (lang === 'de') { const e = d.low.get(word.toLowerCase().replace(/[^\p{L}]/gu, '')); if (e) return finish(e, word, lang, prev); }
    return { w: word.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, ''), g: lang === 'de' && /^\p{Lu}/u.test(word) ? artFrom(prev) || guessGender(word) : '', guess: true, t: [], none: true };
  }
  function artFrom(prev) {
    const p = (prev || '').toLowerCase().replace(/[^\p{L}]/gu, '');
    return p === 'das' ? 'n' : p === 'der' ? 'm' : p === 'die' ? 'f' : '';
  }
  function finish(e, word, lang, prev) {
    let g = e.g, guess = false;
    if (lang === 'de' && /^\p{Lu}/u.test(e.w) && !g) { g = artFrom(prev) || guessGender(e.w); guess = !!g; }
    return { w: e.w, g, guess, t: e.t.slice(0, 5) };
  }
  const ART = { m: 'der', f: 'die', n: 'das', p: 'die' };
  return { load, lookup, guessGender, ART, ready: (l) => !!maps[l], map: (l) => maps[l] };
})();

/* ---------------- Cümle çevirisi (Translator API) ---------------- */
const Ceviri = (() => {
  const tr = {};
  const supported = () => 'Translator' in self;
  async function translate(text, src, onState) {
    if (!supported()) throw new Error('unsupported');
    if (!tr[src]) {
      const o = { sourceLanguage: src, targetLanguage: 'tr' };
      const av = await Translator.availability(o);
      if (av === 'unavailable') throw new Error('unsupported');
      if (av !== 'available' && onState) onState('Çeviri dil paketi indiriliyor (bir kez)…');
      tr[src] = await Translator.create({ ...o, monitor(m) { m.addEventListener('downloadprogress', (e) => onState && onState(`Dil paketi indiriliyor… %${Math.round(e.loaded * 100)}`)); } });
    }
    return tr[src].translate(text);
  }
  const webLink = (text, src) => `https://translate.google.com/?sl=${src}&tl=tr&text=${encodeURIComponent(text)}&op=translate`;
  return { supported, translate, webLink };
})();

/* ---------------- Kelime defteri + akıllı tekrar ---------------- */
const Kelime = (() => {
  const $k = (q, r = document) => r.querySelector(q);
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const DAY = 86400000;
  const LN = { de: 'Almanca', en: 'İngilizce' };
  let list = [], tab = 'tekrar', filter = 'all', queue = [], cur = null, flipped = false, game = null;
  const key = (w, lang) => lang + ':' + w.toLowerCase();
  async function all() { try { list = await DB.all('vocab'); } catch { list = []; } return list; }
  const has = (w, lang) => list.some((v) => v.id === key(w, lang));
  function artHtml(v) {
    if (v.lang !== 'de' || !v.g) return '';
    return `<span class="art art-${v.g}">${Sozluk.ART[v.g]}</span> `;
  }
  function wordHtml(v) { return `${artHtml(v)}<span class="vw ${v.lang === 'de' && v.g ? 'art-' + v.g : ''}">${esc(v.w)}</span>${v.guess ? '<sup class="guess" title="Artikel tahmini; düzeltebilirsin">?</sup>' : ''}`; }
  async function add(o) {
    await all();
    const id = key(o.w, o.lang);
    const old = list.find((v) => v.id === id);
    const v = Object.assign(old || { id, added: Date.now(), due: Date.now(), ivl: 0, ease: 2.5, reps: 0, lapses: 0 }, {
      w: o.w, lang: o.lang, g: o.g ?? old?.g ?? '', guess: !!o.guess, t: o.t || old?.t || '', ex: o.ex || old?.ex || '', docId: o.docId || old?.docId || null,
    });
    await DB.put('vocab', v); await all(); updateBadge();
    return v;
  }
  async function remove(id) { await DB.del('vocab', id); await all(); updateBadge(); }
  const dueList = () => list.filter((v) => v.due <= Date.now()).sort((a, b) => a.due - b.due);
  function updateBadge() {
    const n = dueList().length;
    document.querySelectorAll('.vocab-badge').forEach((b) => { b.textContent = n > 99 ? '99+' : n; b.classList.toggle('hidden', !n); });
  }
  // SM-2 benzeri: 0 Tekrar, 1 Zor, 2 İyi, 3 Kolay
  function grade(v, q) {
    const now = Date.now();
    if (q === 0) { v.reps = 0; v.lapses++; v.ease = Math.max(1.3, v.ease - 0.2); v.ivl = 0; v.due = now + 60 * 1000; }
    else {
      if (v.reps === 0) v.ivl = q === 1 ? 0.5 : q === 2 ? 1 : 3;
      else if (v.reps === 1) v.ivl = q === 1 ? 1.5 : q === 2 ? 3 : 6;
      else v.ivl = Math.max(1, Math.round(v.ivl * (q === 1 ? 1.2 : q === 2 ? v.ease : v.ease * 1.35)));
      v.ease = Math.max(1.3, v.ease + (q === 1 ? -0.15 : q === 3 ? 0.15 : 0));
      v.reps++; v.due = now + v.ivl * DAY;
    }
    v.last = now;
    return DB.put('vocab', v);
  }
  const ivlText = (d) => d < 1 / 24 ? 'birazdan' : d < 1 ? Math.round(d * 24) + ' saat' : d < 30 ? Math.round(d) + ' gün' : Math.round(d / 30) + ' ay';
  function preview(v, q) {
    if (q === 0) return '1 dk';
    const ivl = v.reps === 0 ? (q === 1 ? 0.5 : q === 2 ? 1 : 3) : v.reps === 1 ? (q === 1 ? 1.5 : q === 2 ? 3 : 6) : Math.max(1, Math.round(v.ivl * (q === 1 ? 1.2 : q === 2 ? v.ease : v.ease * 1.35)));
    return ivlText(ivl);
  }
  function speak(v) { try { App.reader.speakSample((v.lang === 'de' && v.g ? Sozluk.ART[v.g] + ' ' : '') + v.w, v.lang); } catch {} }

  /* ----- görünüm ----- */
  async function open(startTab) {
    await all();
    tab = startTab || (dueList().length ? 'tekrar' : list.length ? 'liste' : 'liste');
    $k('#vocabView').classList.add('open');
    document.body.classList.add('vocab-open');
    render();
  }
  function close() { $k('#vocabView').classList.remove('open'); document.body.classList.remove('vocab-open'); cur = null; game = null; }
  function stats() {
    const due = dueList().length, learned = list.filter((v) => v.ivl >= 21).length;
    $k('#vcStats').innerHTML = `<b>${due}</b> tekrar bekliyor · <b>${list.length}</b> kelime · <b>${learned}</b> öğrenildi`;
  }
  function render() {
    stats();
    document.querySelectorAll('#vocabView .vc-tabs button').forEach((b) => b.classList.toggle('on', b.dataset.t === tab));
    const body = $k('#vcBody');
    if (tab === 'liste') renderList(body);
    else if (tab === 'tekrar') startReview(body);
    else if (tab === 'artikel') startGame(body);
  }
  function renderList(body) {
    const q = ($k('#vcSearch') && $k('#vcSearch').value || '').toLowerCase();
    let items = list.slice().sort((a, b) => b.added - a.added);
    if (filter !== 'all') items = items.filter((v) => v.lang === filter);
    if (q) items = items.filter((v) => (v.w + ' ' + v.t).toLowerCase().includes(q));
    body.innerHTML = `<div class="vc-tools"><input id="vcSearch" placeholder="Kelime ara…" value="${esc(q)}"><div class="chips vc-flt">${[['all', 'Hepsi'], ['de', 'Deutsch'], ['en', 'English']].map(([k, t]) => `<button data-f="${k}" class="${filter === k ? 'on' : ''}">${t}</button>`).join('')}</div><button id="vcNew" class="btn">＋ Kelime ekle</button></div>
      ${items.length ? '' : `<div class="vc-empty">${list.length ? 'Aramaya uyan kelime yok.' : 'Kelime defterin boş.<br>Okurken Almanca ya da İngilizce bir kelimeye dokun ve <b>＋ Kelime defterine</b> de; ya da buradan elle ekle.'}</div>`}
      <div class="vc-list">${items.map((v) => `<div class="vc-row" data-id="${esc(v.id)}">
        <button class="vc-say" title="Dinle">🔊</button>
        <div class="vc-main"><div class="vc-w">${wordHtml(v)} <span class="vc-lang">${v.lang.toUpperCase()}</span></div><div class="vc-t">${esc(v.t) || '<i>anlam yok — düzenle</i>'}</div>${v.ex ? `<div class="vc-ex">${esc(v.ex)}</div>` : ''}</div>
        <div class="vc-meta">${v.due <= Date.now() ? '<span class="due">bugün</span>' : ivlText((v.due - Date.now()) / DAY)}</div>
        <button class="vc-edit" title="Düzenle">✎</button><button class="vc-del" title="Sil">🗑</button></div>`).join('')}</div>`;
    const s = $k('#vcSearch'); s.oninput = () => { const pos = s.selectionStart; renderList(body); const n = $k('#vcSearch'); n.focus(); n.setSelectionRange(pos, pos); };
    body.querySelectorAll('.vc-flt button').forEach((b) => { b.onclick = () => { filter = b.dataset.f; renderList(body); }; });
    $k('#vcNew').onclick = () => editDialog(null);
    body.querySelectorAll('.vc-row').forEach((r) => {
      const v = list.find((x) => x.id === r.dataset.id);
      r.querySelector('.vc-say').onclick = () => speak(v);
      r.querySelector('.vc-edit').onclick = () => editDialog(v);
      r.querySelector('.vc-del').onclick = async () => { if (confirmDel(v)) { await remove(v.id); render(); } };
    });
  }
  const confirmDel = (v) => window.confirm(`"${v.w}" kelime defterinden silinsin mi?`);
  function editDialog(v) {
    const m = $k('#vocabEdit');
    const isNew = !v; v = v || { w: '', lang: 'de', g: '', t: '', ex: '' };
    m.querySelector('#veW').value = v.w; m.querySelector('#veT').value = v.t || ''; m.querySelector('#veEx').value = v.ex || '';
    m.querySelectorAll('#veLang button').forEach((b) => b.classList.toggle('on', b.dataset.v === v.lang));
    let g = v.g || '', lang = v.lang;
    const sync = () => {
      m.querySelectorAll('#veG button').forEach((b) => b.classList.toggle('on', b.dataset.v === g));
      m.querySelector('#veGRow').classList.toggle('hidden', lang !== 'de');
      m.querySelectorAll('#veLang button').forEach((b) => b.classList.toggle('on', b.dataset.v === lang));
    };
    m.querySelectorAll('#veG button').forEach((b) => { b.onclick = () => { g = b.dataset.v; sync(); }; });
    m.querySelectorAll('#veLang button').forEach((b) => { b.onclick = () => { lang = b.dataset.v; sync(); }; });
    m.querySelector('#veLook').onclick = async () => {
      const w = m.querySelector('#veW').value.trim(); if (!w) return;
      const r = await Sozluk.lookup(w, lang);
      if (r && !r.none) { m.querySelector('#veW').value = r.w; if (!m.querySelector('#veT').value) m.querySelector('#veT').value = r.t.slice(0, 3).join('; '); if (lang === 'de' && r.g) g = r.g; sync(); }
      else App.toast('Sözlükte bulunamadı; anlamı kendin yazabilirsin.');
    };
    sync();
    m.querySelector('#veSave').onclick = async () => {
      const w = m.querySelector('#veW').value.trim(); if (!w) return;
      if (!isNew && key(w, lang) !== v.id) await DB.del('vocab', v.id);
      await add({ w, lang, g: lang === 'de' ? g : '', guess: false, t: m.querySelector('#veT').value.trim(), ex: m.querySelector('#veEx').value.trim(), docId: v.docId });
      m.classList.remove('open'); render();
    };
    m.querySelector('#veCancel').onclick = () => m.classList.remove('open');
    m.classList.add('open');
    setTimeout(() => m.querySelector(isNew ? '#veW' : '#veT').focus(), 50);
  }
  /* ----- tekrar kartları ----- */
  function startReview(body) {
    queue = dueList();
    if (!queue.length) {
      const next = list.length ? Math.min(...list.map((v) => v.due)) : 0;
      body.innerHTML = `<div class="vc-empty big">${list.length ? `🎉 Bugünlük tekrar bitti!<br><small>Sıradaki tekrar: ${ivlText((next - Date.now()) / DAY)} sonra.</small><br><button class="btn" id="vcExtra">Yine de çalış (rastgele 10 kart)</button>` : 'Kelime defterin boş.<br><small>Okurken Almanca ya da İngilizce bir kelimeye dokun, <b>＋ Kelime defterine</b> de.</small>'}</div>`;
      const x = $k('#vcExtra'); if (x) x.onclick = () => { queue = list.slice().sort(() => Math.random() - 0.5).slice(0, 10); showCard(body); };
      return;
    }
    showCard(body);
  }
  function showCard(body) {
    cur = queue.shift(); flipped = false;
    if (!cur) { startReview(body); stats(); return; }
    const left = queue.length + 1;
    body.innerHTML = `<div class="vc-card-wrap"><div class="vc-left">${left} kart kaldı</div>
      <div class="vc-card art-bg-${cur.lang === 'de' ? cur.g || 'x' : 'x'}" id="vcCard" tabindex="0">
        <div class="vc-front"><div class="vc-lang">${LN[cur.lang] || ''}</div><div class="vc-big">${wordHtml(cur)}</div><button class="vc-say big" title="Dinle">🔊</button><div class="vc-hint">Anlamını düşün, sonra karta dokun</div></div>
        <div class="vc-back"><div class="vc-mean">${esc(cur.t) || '<i>anlam eklenmemiş</i>'}</div>${cur.ex ? `<div class="vc-ex">“${esc(cur.ex)}”</div>` : ''}</div>
      </div>
      <div class="vc-grades hidden">${[[0, 'Tekrar', 'again'], [1, 'Zor', 'hard'], [2, 'İyi', 'good'], [3, 'Kolay', 'easy']].map(([q, t, c]) => `<button data-q="${q}" class="g-${c}"><b>${t}</b><small>${preview(cur, q)}</small></button>`).join('')}</div>
      <button class="btn vc-show" id="vcShow">Cevabı göster</button></div>`;
    const flip = () => { if (flipped) return; flipped = true; $k('#vcCard').classList.add('flipped'); body.querySelector('.vc-grades').classList.remove('hidden'); $k('#vcShow').classList.add('hidden'); };
    $k('#vcCard').onclick = (e) => { if (e.target.closest('.vc-say')) { speak(cur); return; } flip(); };
    $k('#vcShow').onclick = flip;
    if (App.settings.vocabAutoSay !== false) setTimeout(() => speak(cur), 250);
    body.querySelectorAll('.vc-grades button').forEach((b) => {
      b.onclick = async () => {
        const q = +b.dataset.q; await grade(cur, q);
        if (q === 0) queue.push(cur);
        await all(); updateBadge(); stats(); showCard(body);
      };
    });
  }
  /* ----- artikel oyunu ----- */
  async function gamePool() {
    const pool = list.filter((v) => v.lang === 'de' && v.g && v.g !== 'p' && !v.guess).map((v) => ({ w: v.w, g: v.g, t: v.t }));
    try {
      const d = await Sozluk.load('de');
      const top = window.YAPRAK_DIL && window.YAPRAK_DIL.de && window.YAPRAK_DIL.de.w;
      if (top) {
        const seen = new Set(pool.map((p) => p.w));
        for (const z of ['9', '8', '7', '6', '5', '4']) for (const lw of (top[z] || '').split(' ')) {
          const e = d.low.get(lw); if (e && e.g && e.g !== 'p' && /^\p{Lu}/u.test(e.w) && !seen.has(e.w)) { seen.add(e.w); pool.push({ w: e.w, g: e.g, t: e.t.slice(0, 2).join('; '), extra: true }); }
          if (pool.length > 400) break;
        }
      }
    } catch {}
    return pool;
  }
  async function startGame(body) {
    const pool = await gamePool();
    if (pool.length < 4) { body.innerHTML = '<div class="vc-empty">Artikel oyunu için Almanca sözlük gerekli.</div>'; return; }
    const mine = pool.filter((p) => !p.extra), rest = pool.filter((p) => p.extra).sort(() => Math.random() - 0.5);
    const qs = mine.sort(() => Math.random() - 0.5).slice(0, 7).concat(rest).slice(0, 10).sort(() => Math.random() - 0.5);
    game = { qs, i: 0, ok: 0, wrong: [] };
    gameStep(body);
  }
  function gameStep(body) {
    const G = game; if (!G) return;
    if (G.i >= G.qs.length) {
      body.innerHTML = `<div class="vc-empty big">Sonuç: <b>${G.ok} / ${G.qs.length}</b> ${G.ok === G.qs.length ? '🏆' : G.ok >= 7 ? '👏' : '💪'}<br>${G.wrong.length ? `<div class="vc-wrong">${G.wrong.map((q) => `<span class="art art-${q.g}">${Sozluk.ART[q.g]}</span> ${esc(q.w)}`).join(' · ')}</div><button class="btn" id="gAddWrong">Yanlışları kelime defterine ekle</button>` : ''}<br><button class="btn primary" id="gAgain">Yeni oyun</button></div>`;
      $k('#gAgain').onclick = () => startGame(body);
      const aw = $k('#gAddWrong'); if (aw) aw.onclick = async () => { for (const q of G.wrong) await add({ w: q.w, lang: 'de', g: q.g, t: q.t }); App.toast(G.wrong.length + ' kelime eklendi.'); aw.disabled = true; };
      return;
    }
    const q = G.qs[G.i];
    body.innerHTML = `<div class="vc-game"><div class="vc-left">${G.i + 1} / ${G.qs.length} · ✓ ${G.ok}</div>
      <div class="vc-gword">${esc(q.w)}</div><div class="vc-gmean">${esc(q.t || '')}</div>
      <div class="vc-gbtns"><button data-g="m" class="art-btn-m">der</button><button data-g="f" class="art-btn-f">die</button><button data-g="n" class="art-btn-n">das</button></div>
      <div class="vc-gfb" id="gFb"></div></div>`;
    body.querySelectorAll('.vc-gbtns button').forEach((b) => {
      b.onclick = () => {
        if (G.done) return; G.done = true;
        const right = b.dataset.g === q.g;
        if (right) G.ok++; else G.wrong.push(q);
        b.classList.add(right ? 'right' : 'wrongb');
        body.querySelector(`.vc-gbtns button[data-g="${q.g}"]`).classList.add('right');
        $k('#gFb').innerHTML = right ? '✓ Doğru!' : `✗ Doğrusu: <span class="art art-${q.g}">${Sozluk.ART[q.g]}</span> ${esc(q.w)}`;
        try { App.reader.speakSample(Sozluk.ART[q.g] + ' ' + q.w, 'de'); } catch {}
        setTimeout(() => { G.done = false; G.i++; gameStep(body); }, right ? 900 : 1800);
      };
    });
  }
  function bind() {
    document.querySelectorAll('#vocabView .vc-tabs button').forEach((b) => { b.onclick = () => { tab = b.dataset.t; game = null; render(); }; });
    $k('#vcClose').onclick = close;
    document.querySelectorAll('.btn-vocab').forEach((b) => { b.onclick = () => open(); });
    document.addEventListener('keydown', (e) => {
      if (!$k('#vocabView').classList.contains('open') || $k('#vocabEdit').classList.contains('open')) return;
      if (e.key === 'Escape') { close(); return; }
      if (tab === 'tekrar' && cur) {
        if ((e.key === ' ' || e.key === 'Enter') && !flipped) { e.preventDefault(); $k('#vcShow') && $k('#vcShow').click(); }
        else if (flipped && /^[1-4]$/.test(e.key)) { const b = document.querySelector(`.vc-grades button[data-q="${+e.key - 1}"]`); if (b) b.click(); }
      }
    });
    all().then(updateBadge);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bind); else bind();
  return { open, close, add, has: (w, l) => has(w, l), all, remove, key, artHtml, wordHtml, updateBadge, list: () => list };
})();

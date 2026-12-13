/* Yaprak — akış belgelerini (TXT/DOCX) sabit boyutlu defter sayfalarına böler ve kelimeleri işaretler. */
'use strict';
const Paginator = (() => {
  const SPLITTABLE = new Set(['P', 'DIV', 'UL', 'OL', 'LI', 'BLOCKQUOTE', 'TABLE', 'TBODY', 'THEAD', 'SECTION', 'ARTICLE', 'PRE', 'DL', 'DD', 'SPAN', 'B', 'STRONG', 'I', 'EM', 'U', 'A', 'SMALL', 'SUB', 'SUP', 'CODE', 'FONT', 'MARK', 'S']);
  const BLOCK = /^(P|DIV|UL|OL|BLOCKQUOTE|TABLE|H[1-6]|FIGURE|HR|PRE|SECTION|ARTICLE|DL|IMG|SVG)$/;
  const tick = () => new Promise((r) => setTimeout(r, 0));

  function sanitize(root) {
    root.querySelectorAll('script,style,iframe,object,embed,link,meta').forEach((e) => e.remove());
    root.querySelectorAll('*').forEach((e) => {
      for (const a of Array.from(e.attributes)) if (/^on/i.test(a.name) || (a.name === 'href' && /^\s*javascript:/i.test(a.value))) e.removeAttribute(a.name);
    });
  }

  // Satır içi düğümleri paragraflara toplar
  function topNodes(root) {
    const out = []; let para = null;
    for (const n of Array.from(root.childNodes)) {
      const isBlock = n.nodeType === 1 && BLOCK.test(n.tagName.toUpperCase());
      if (isBlock) { para = null; out.push(n); continue; }
      if (n.nodeType === 3 && !n.data.trim() && !para) continue;
      if (n.nodeType !== 1 && n.nodeType !== 3) continue;
      if (!para) { para = document.createElement('p'); out.push(para); }
      para.appendChild(n);
    }
    return out;
  }

  function hasContent(el) {
    return !!(el.textContent.trim() || el.querySelector('img,svg,hr,table,figure'));
  }

  function wrapWords(el, startG) {
    let g = startG;
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, {
      acceptNode: (n) => (n.parentNode.closest('svg,style,script') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
    });
    const nodes = [];
    while (walker.nextNode()) if (walker.currentNode.data.trim()) nodes.push(walker.currentNode);
    for (const t of nodes) {
      const parts = t.data.split(/(\s+)/);
      const frag = document.createDocumentFragment();
      for (const p of parts) {
        if (!p) continue;
        if (/^\s+$/.test(p)) { frag.appendChild(document.createTextNode(p)); continue; }
        const s = document.createElement('span'); s.className = 'w'; s.dataset.g = g++; s.textContent = p; frag.appendChild(s);
      }
      t.replaceWith(frag);
    }
    return g;
  }

  async function run(html, opts, onProgress) {
    const host = document.createElement('div');
    host.className = 'measure-host ' + (opts.hostClass || '');
    const page = document.createElement('div');
    page.className = 'page-content flow';
    for (const [k, v] of Object.entries(opts.vars || {})) page.style.setProperty(k, v);
    host.appendChild(page);
    document.body.appendChild(host);
    const src = document.createElement('div');
    src.innerHTML = html;
    sanitize(src);
    // resimlerin boyutu bilinmeden ölçüm yapılamaz
    await Promise.all(Array.from(src.querySelectorAll('img')).map((img) => (img.decode ? img.decode().catch(() => {}) : Promise.resolve())));

    const overflow = () => page.scrollHeight > page.clientHeight + 1;

    function fill(container, node) {
      container.appendChild(node);
      if (!overflow()) return null;
      container.removeChild(node);
      if (node.nodeType === 3) {
        const toks = node.data.split(/(\s+)/);
        const t = document.createTextNode('');
        container.appendChild(t);
        let lo = 0, hi = toks.length;
        while (lo < hi) {
          const mid = (lo + hi + 1) >> 1;
          t.data = toks.slice(0, mid).join('');
          if (overflow()) hi = mid - 1; else lo = mid;
        }
        if (lo === 0 || !toks.slice(0, lo).join('').trim()) { container.removeChild(t); return node; }
        t.data = toks.slice(0, lo).join('');
        const rest = toks.slice(lo).join('').replace(/^\s+/, '');
        return rest ? document.createTextNode(rest) : null;
      }
      if (node.nodeType !== 1) return null;
      const tag = node.tagName.toUpperCase();
      if (!SPLITTABLE.has(tag) || !node.firstChild) return node;
      const shell = node.cloneNode(false);
      container.appendChild(shell);
      const kids = Array.from(node.childNodes);
      for (let i = 0; i < kids.length; i++) {
        const r = fill(shell, kids[i]);
        if (r === null) continue;
        const rest = node.cloneNode(false);
        rest.appendChild(r);
        for (let j = i + 1; j < kids.length; j++) rest.appendChild(kids[j]);
        if (!hasContent(shell)) { container.removeChild(shell); return rest; }
        const partial = r !== kids[i];
        if (tag === 'P' || tag === 'DIV' || tag === 'BLOCKQUOTE') rest.classList.add('p-cont');
        if (tag === 'OL') {
          const base = parseInt(node.getAttribute('start') || '1', 10);
          const done = shell.querySelectorAll(':scope > li').length;
          rest.setAttribute('start', String(base + done - (partial ? 1 : 0)));
        }
        if ((tag === 'OL' || tag === 'UL') && partial && rest.firstElementChild) rest.firstElementChild.classList.add('li-cont');
        return rest;
      }
      return null;
    }

    const pages = []; const starts = []; let g = 0;
    const flush = () => {
      if (!page.firstChild) return;
      starts.push(g);
      g = wrapWords(page, g);
      pages.push(page.innerHTML);
      page.innerHTML = '';
    };

    const queue = topNodes(src);
    const total = queue.length || 1; let done = 0, lastYield = performance.now();
    while (queue.length) {
      const node = queue.shift();
      done++;
      const r = fill(page, node);
      if (r !== null) {
        if (!hasContent(page)) { page.appendChild(r); flush(); }
        else {
          const carry = [r];
          const last = page.lastElementChild;
          if (last && /^H[1-6]$/.test(last.tagName) && page.children.length > 1 && last === page.lastChild) { page.removeChild(last); carry.unshift(last); }
          flush();
          queue.unshift(...carry);
          done -= 1;
        }
      }
      if (performance.now() - lastYield > 60) { onProgress && onProgress(Math.min(0.99, done / total), pages.length); await tick(); lastYield = performance.now(); }
    }
    flush();
    host.remove();
    if (!pages.length) { pages.push('<p><i>(Bu belgede gösterilecek içerik bulunamadı.)</i></p>'); starts.push(0); }
    onProgress && onProgress(1, pages.length);
    return { pages, starts, total: g };
  }

  return { run };
})();

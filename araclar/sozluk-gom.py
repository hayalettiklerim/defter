#!/usr/bin/env python3
"""Çevrimdışı sözlükler (FreeDict deu-tur, eng-tur; GPL) → models/sozluk-de.js, models/sozluk-en.js
Kullanım: git clone --depth 1 --filter=blob:none --sparse https://github.com/freedict/fd-dictionaries fdd
          (cd fdd && git sparse-checkout set deu-tur eng-tur)
          python3 araclar/sozluk-gom.py fdd"""
import sys, os, re, json
import xml.etree.ElementTree as ET
src = sys.argv[1]
kok = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
NS = '{http://www.tei-c.org/ns/1.0}'
def parse(path, lang):
    tree = ET.parse(path); root = tree.getroot()
    ents = {}
    for e in root.iter(NS + 'entry'):
        orth = [o.text.strip() for o in e.iter(NS + 'orth') if o.text]
        if not orth: continue
        w = orth[0]
        g = ''
        for gg in e.iter(NS + 'gen'):
            if gg.text: g = gg.text.strip()[:1]
        pl = any((x.text or '').strip() == 'pl' for x in e.iter(NS + 'number'))
        pos = ''
        for p in e.iter(NS + 'pos'):
            if p.text: pos = p.text.strip()
        tr = []
        for q in e.iter(NS + 'quote'):
            t = re.sub(r'\s+', ' ', (q.text or '')).strip()
            t = re.split(r'\.\s', t)[0].strip().strip('.').strip()   # "elma. apple blossom ..." → "elma"
            t = re.sub(r'^\([^)]*\)\s*(?=\S{2})', '', t) if t.startswith('(') and len(t) > 25 else t
            t = re.sub(r'^[^()]*\)\s*', '', t)          # "ran; run run'ning) koşmak" → "koşmak"
            t = t.strip(' ;,')
            if t and t not in tr and len(t) < 60: tr.append(t)
        if not tr: continue
        k = w
        cur = ents.get(k)
        if cur:
            for t in tr:
                if t not in cur['t'] and len(cur['t']) < 12: cur['t'].append(t)
            if g and not cur['g']: cur['g'] = g
            if not pl: cur['pl'] = False
        else:
            ents[k] = {'g': g, 't': tr[:12], 'pl': pl, 'p': pos}
    return ents
for lang, d, f in (('de', 'deu-tur', 'deu-tur.tei'), ('en', 'eng-tur', 'eng-tur.tei')):
    ents = parse(os.path.join(src, d, f), lang)
    lines = []
    for w, v in sorted(ents.items(), key=lambda x: x[0].lower()):
        if '\t' in w or '\n' in w: continue
        g = v['g'] if lang == 'de' else ''
        if not g and v['pl'] and lang == 'de' and w[:1].isupper(): g = 'p'   # yalnız çoğul biçim: die
        # sade anlamlar öne: parantezsiz, kısa
        v['t'].sort(key=lambda t: (t.startswith('('), len(t.split()) > 2, len(t.split()) > 1))
        lines.append(w + '\t' + g + '\t' + '; '.join(v['t'][:5]))
    data = '\n'.join(lines)
    open(os.path.join(kok, 'models', 'sozluk-%s.js' % lang), 'w', encoding='utf-8').write(
        '/* Otomatik: araclar/sozluk-gom.py — FreeDict %s (GPL) */\n(window.YAPRAK_SOZLUK=window.YAPRAK_SOZLUK||{}).%s=%s;\n' % (d, lang, json.dumps(data, ensure_ascii=False)))
    print(lang, len(lines), os.path.getsize(os.path.join(kok, 'models', 'sozluk-%s.js' % lang)))

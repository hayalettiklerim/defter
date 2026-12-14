#!/usr/bin/env python3
"""Dil algılama verisi (Türkçe/Almanca/İngilizce): sık kelimeler + harf üçlüsü modeli.
Kaynak: wordfreq (rspeer/wordfreq, MIT; veri CC BY-SA 4.0).  pip install wordfreq
Çıktı: js/dil-veri.js"""
import os, json, math, re
from wordfreq import top_n_list, zipf_frequency
kok = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
NW, NT = 5000, 2500
out = {}
for l in ['tr', 'de', 'en']:
    low = (lambda s: s.replace('I', 'ı').replace('İ', 'i').lower()) if l == 'tr' else str.lower
    words = [w for w in top_n_list(l, 40000) if re.fullmatch(r"[^\W\d_]+(?:'[^\W\d_]+)?", w)]
    top = words[:NW]
    lst = {}
    for w in top:
        z = zipf_frequency(w, l)
        lst[low(w)] = max(1, min(9, round(z)))
    cnt = {}; tot = 0
    for w in words:
        f = 10 ** zipf_frequency(w, l)
        s = '^' + low(w) + '$'
        for i in range(len(s) - 2):
            t = s[i:i + 3]; cnt[t] = cnt.get(t, 0) + f; tot += f
    best = sorted(cnt.items(), key=lambda x: -x[1])[:NT]
    tri = {t: round(math.log(c / tot), 1) for t, c in best}
    floor = round(math.log(best[-1][1] / tot) - 1.5, 1)
    # kelimeleri sıklık sınıfına göre grupla (küçük dosya)
    groups = {}
    for w, z in lst.items(): groups.setdefault(z, []).append(w)
    out[l] = {'w': {str(z): ' '.join(ws) for z, ws in groups.items()}, 't': tri, 'f': floor}
open(os.path.join(kok, 'js/dil-veri.js'), 'w', encoding='utf-8').write('/* Otomatik: araclar/dil-veri.py — wordfreq (MIT, veri CC BY-SA 4.0) */\nwindow.YAPRAK_DIL=' + json.dumps(out, ensure_ascii=False, separators=(',', ':')) + ';\n')
print(os.path.getsize(os.path.join(kok, 'js/dil-veri.js')))

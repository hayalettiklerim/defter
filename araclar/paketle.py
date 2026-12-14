#!/usr/bin/env python3
"""Flipbook dışa aktarma için gömülü kaynakları (js/export-assets.js, js/exe-stub.js) yeniden üretir.
Başlatıcıyı derlemek için: x86_64-w64-mingw32-gcc -O2 -s -municode -mwindows araclar/exe/baslatici.c araclar/exe/ikon.o -o araclar/exe/baslatici.exe -lshell32
css/style.css, js/book.js, js/tts.js ya da js/flipbook-runtime.js değişirse bunu çalıştır:
    python3 araclar/paketle.py"""
import json, os
kok = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
oku = lambda p: open(os.path.join(kok, p), encoding='utf-8').read()
veri = {'css': oku('css/fonts.css') + oku('css/style.css'), 'book': oku('js/book.js'), 'shared': oku('js/shared.js'), 'dil': oku('js/dil-veri.js'), 'tts': oku('js/tts.js'), 'runtime': oku('js/flipbook-runtime.js')}
with open(os.path.join(kok, 'js/export-assets.js'), 'w', encoding='utf-8') as f:
    f.write('/* Otomatik üretildi: araclar/paketle.py — elle düzenleme. */\nwindow.YAPRAK_ASSETS = ' + json.dumps(veri, ensure_ascii=False) + ';\n')
import base64
stub = base64.b64encode(open(os.path.join(kok, 'araclar/exe/baslatici.exe'), 'rb').read()).decode()
with open(os.path.join(kok, 'js/exe-stub.js'), 'w', encoding='utf-8') as f:
    f.write('/* Otomatik üretildi: araclar/paketle.py — Windows başlatıcısı (araclar/exe/baslatici.c) */\nwindow.YAPRAK_EXE_STUB = "' + stub + '";\n')
print('js/export-assets.js ve js/exe-stub.js yazıldı')

# ---- uygulama olarak yükleme (PWA): hizmet çalışanının önbellek sürümü ve uygulama dosyaları listesi ----
import hashlib, re
kabuk = ['./', 'index.html', 'manifest.webmanifest', 'coi-serviceworker.js']
for d in ['css', 'js', 'ikonlar']:
    for ad in sorted(os.listdir(os.path.join(kok, d))):
        kabuk.append(d + '/' + ad)
for ad in ['lib/pdf.min.js', 'lib/pdf.worker.min.js', 'lib/jszip.min.js', 'lib/mammoth.browser.min.js', 'lib/lame.min.js', 'lib/mp4-muxer.min.js', 'lib/webm-muxer.min.js']:
    kabuk.append(ad)
h = hashlib.sha256(); hb = hashlib.sha256()
for kl, _, dosyalar in sorted(os.walk(kok)):
    if '/araclar' in kl or '__pycache__' in kl: continue
    for ad in sorted(dosyalar):
        if ad == 'coi-serviceworker.js': continue
        yol = os.path.join(kl, ad); g = yol[len(kok):]
        hh = hb if re.search(r'/(models|lib|ahenk|ikonlar)/', g) else h
        hh.update(g.encode()); hh.update(open(yol, 'rb').read())
surum = 'yaprak-' + h.hexdigest()[:10]
surum_b = 'yaprak-buyuk-' + hb.hexdigest()[:10]
sw = oku('coi-serviceworker.js')
yeni = '    // YAPRAK-SURUM-BASLA (araclar/paketle.py günceller)\n    const YAPRAK_BIG = "%s";\n    const YAPRAK_CACHE = "%s";\n    const YAPRAK_SHELL = %s;\n    // YAPRAK-SURUM-BITIR' % (surum_b, surum, json.dumps(kabuk, ensure_ascii=False))
sw = re.sub(r'    // YAPRAK-SURUM-BASLA.*?// YAPRAK-SURUM-BITIR', lambda m: yeni, sw, flags=re.S)
open(os.path.join(kok, 'coi-serviceworker.js'), 'w', encoding='utf-8').write(sw)
print('coi-serviceworker.js önbellek sürümü:', surum, '(', len(kabuk), 'dosya )')

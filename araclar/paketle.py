#!/usr/bin/env python3
"""Flipbook dışa aktarma için gömülü kaynakları (js/export-assets.js, js/exe-stub.js) yeniden üretir.
Başlatıcıyı derlemek için: x86_64-w64-mingw32-gcc -O2 -s -municode -mwindows araclar/exe/baslatici.c araclar/exe/ikon.o -o araclar/exe/baslatici.exe -lshell32
css/style.css, js/book.js, js/tts.js ya da js/flipbook-runtime.js değişirse bunu çalıştır:
    python3 araclar/paketle.py"""
import json, os
kok = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
oku = lambda p: open(os.path.join(kok, p), encoding='utf-8').read()
veri = {'css': oku('css/fonts.css') + oku('css/style.css'), 'book': oku('js/book.js'), 'shared': oku('js/shared.js'), 'tts': oku('js/tts.js'), 'runtime': oku('js/flipbook-runtime.js')}
with open(os.path.join(kok, 'js/export-assets.js'), 'w', encoding='utf-8') as f:
    f.write('/* Otomatik üretildi: araclar/paketle.py — elle düzenleme. */\nwindow.YAPRAK_ASSETS = ' + json.dumps(veri, ensure_ascii=False) + ';\n')
import base64
stub = base64.b64encode(open(os.path.join(kok, 'araclar/exe/baslatici.exe'), 'rb').read()).decode()
with open(os.path.join(kok, 'js/exe-stub.js'), 'w', encoding='utf-8') as f:
    f.write('/* Otomatik üretildi: araclar/paketle.py — Windows başlatıcısı (araclar/exe/baslatici.c) */\nwindow.YAPRAK_EXE_STUB = "' + stub + '";\n')
print('js/export-assets.js ve js/exe-stub.js yazıldı')

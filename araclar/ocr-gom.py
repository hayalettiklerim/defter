#!/usr/bin/env python3
"""Fotoğraftan metin (OCR) için Tesseract.js dosyalarını file:// ile de çalışacak biçimde paketler.
Kullanım:  npm i tesseract.js@7 tesseract.js-core @tesseract.js-data/tur @tesseract.js-data/eng
           python3 araclar/ocr-gom.py <node_modules yolu>"""
import sys, os, json, gzip, base64, shutil
nm = sys.argv[1]
kok = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
o = lambda p: os.path.join(kok, p)
shutil.copy(os.path.join(nm, 'tesseract.js/dist/tesseract.min.js'), o('lib/ocr/tesseract.min.js'))
w = open(os.path.join(nm, 'tesseract.js/dist/worker.min.js'), encoding='utf-8').read()
open(o('lib/ocr/ocr-worker.js'), 'w', encoding='utf-8').write('/* Otomatik: araclar/ocr-gom.py — Tesseract.js worker (Apache-2.0) */\nwindow.YAPRAK_OCR_WORKER=' + json.dumps(w) + ';\n')
core = open(os.path.join(nm, 'tesseract.js-core/tesseract-core-simd-lstm.wasm.js'), 'rb').read()
open(o('lib/ocr/ocr-core.js'), 'w').write('/* Otomatik: araclar/ocr-gom.py — Tesseract çekirdeği (Apache-2.0), gzip+base64 */\nwindow.YAPRAK_OCR_CORE_GZ="' + base64.b64encode(gzip.compress(core, 9)).decode() + '";\n')
for dil in ['tur', 'eng']:
    gz = open(os.path.join(nm, '@tesseract.js-data/%s/4.0.0_best_int/%s.traineddata.gz' % (dil, dil)), 'rb').read()
    open(o('models/ocr-%s.js' % dil), 'w').write('/* Otomatik: araclar/ocr-gom.py — Tesseract %s dil verisi (tessdata_best int, Apache-2.0) */\n(window.YAPRAK_OCR_LANG=window.YAPRAK_OCR_LANG||{}).%s="' % (dil, dil) + base64.b64encode(gz).decode() + '";\n')
print('tamam')

#!/usr/bin/env python3
"""Almanca/İngilizce Piper seslerini (rhasspy/piper, MIT) Yaprak için paketler.
Kullanım:
  npm pack @diffusionstudio/piper-wasm@1.0.0   (piper_phonemize.js/.wasm/.data)
  sherpa-onnx tts-models: vits-piper-de_DE-thorsten-medium-int8, vits-piper-en_US-ljspeech-medium-int8
  python3 araclar/piper-gom.py <piper-wasm build klasörü> <de klasörü> <en klasörü> [worker.iife.js]
Çıktı: lib/piper/fonem.js (espeak-ng fonem çevirici, yalnızca de+en sözlükleri),
       models/piper-<dil>-N.js (ses modeli, gzip+base64, parçalı), models/piper-manifest.js,
       lib/piper/piper-motor.js (işçi: onnxruntime-web + fonem çevirici + Yaprak kodu)"""
import sys, os, re, json, gzip, base64, hashlib
bdir, dedir, endir = sys.argv[1:4]
kok = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
o = lambda p: os.path.join(kok, p)
glue = open(os.path.join(bdir, 'piper_phonemize.js'), encoding='utf-8').read()
data = open(os.path.join(bdir, 'piper_phonemize.data'), 'rb').read()
m = re.search(r'loadPackage\((\{"files":.*?\})\)', glue)
meta = json.loads(m.group(1))
keep = []; out = bytearray()
for f in meta['files']:
    n = f['filename']
    if n.endswith('_dict') and not re.search(r'/(de|en)_dict$', n): continue
    b = data[f['start']:f['end']]
    keep.append(dict(f, start=len(out), end=len(out) + len(b))); out += b
meta2 = dict(meta, files=keep, remote_package_size=len(out))
glue = glue.replace(m.group(1), json.dumps(meta2, separators=(',', ':')))
glue = re.sub(r'(var REMOTE_PACKAGE_SIZE\s*=\s*metadata\["remote_package_size"\])', r'\1', glue)
wasm = open(os.path.join(bdir, 'piper_phonemize.wasm'), 'rb').read()
b64 = lambda x: base64.b64encode(gzip.compress(bytes(x), 9)).decode()
open(o('lib/piper/fonem.js'), 'w').write('/* Otomatik: araclar/piper-gom.py — piper-phonemize / espeak-ng (GPL-3.0), yalnızca de+en sözlükleri */\nwindow.PIPER_PHON={wasm:"%s",data:"%s",size:%d};\n' % (b64(wasm), b64(out), len(out)))
man = {}
for dil, d in (('de', dedir), ('en', endir)):
    onnx = [x for x in os.listdir(d) if x.endswith('.onnx')][0]
    cfg = json.load(open(os.path.join(d, onnx + '.json')))
    raw = open(os.path.join(d, onnx), 'rb').read()
    # ikili (gzip) dosya: base64'e göre %25 küçük; GitHub Pages / yerel sunucudan fetch ile alınır
    gzb = gzip.compress(raw, 9); PART = 4 * 1024 * 1024
    parts = [gzb[i:i + PART] for i in range(0, len(gzb), PART)]
    for i, pb in enumerate(parts, 1): open(o('models/piper-%s-%d.bin' % (dil, i)), 'wb').write(pb)
    card = open(os.path.join(d, 'MODEL_CARD')).read() if os.path.exists(os.path.join(d, 'MODEL_CARD')) else ''
    man[dil] = {'name': onnx[:-5], 'files': ['models/piper-%s-%d.bin' % (dil, i) for i in range(1, len(parts) + 1)], 'sha256': hashlib.sha256(raw).hexdigest(), 'bytes': len(raw),
                'sample_rate': cfg['audio']['sample_rate'], 'inference': cfg['inference'], 'espeak': ('en-us' if onnx.startswith('en_US') and cfg['espeak']['voice'] == 'en' else cfg['espeak']['voice']),
                'speakers': cfg.get('num_speakers', 1), 'license': (re.search(r'License:\s*(.*)', card) or [None, ''])[1].strip()}
open(o('models/piper-manifest.js'), 'w').write('/* Otomatik: araclar/piper-gom.py */\nwindow.PIPER_MANIFEST=' + json.dumps(man, ensure_ascii=False) + ';\n')
open(o('lib/piper/fonem-glue.js'), 'w', encoding='utf-8').write(glue)
if len(sys.argv) > 4:
    iife = open(sys.argv[4], encoding='utf-8').read()
    open(o('lib/piper/piper-motor.js'), 'w', encoding='utf-8').write('/* Otomatik: araclar/piper-gom.py — Piper işçisi: onnxruntime-web (MIT) + piper-phonemize (GPL-3.0) */\nwindow.PIPER_WORKER_SRC=' + json.dumps(glue + '\n;\n' + iife) + ';\n')
    os.remove(o('lib/piper/fonem-glue.js'))
print(json.dumps(man, ensure_ascii=False, indent=1)); print('fonem verisi', len(out), 'bayt')

#!/usr/bin/env python3
"""Ahenk ses modelini ve ses motorunu (onnxruntime WebAssembly) sıkıştırılmış, parçalı JS dosyaları olarak yazar.
Aynı dosyaları hem http (başlatıcı, GitHub Pages; çok çekirdekli) hem file:// (çift tıklama) kullanır.
  models/m-manifest.js, models/m-text.js, m-cond.js, m-step.js, m-decoder.js   (gzip + base64)
  lib/ort/ort-wasm.gz.js                                                         (gzip + base64)
Ham dosyaları (ahenk-cep.json, *.f16.onnx, ort-wasm-simd-threaded.wasm) bir klasöre koyup:
  python3 araclar/ahenk-gom.py <ham_klasör> [worker.iife.js]"""
import base64, gzip, json, os, sys
kok = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
p = lambda *a: os.path.join(kok, *a)
ham = sys.argv[1] if len(sys.argv) > 1 else p('models')
gz = lambda b: base64.b64encode(gzip.compress(b, 9, mtime=0)).decode()
man = json.load(open(os.path.join(ham, 'ahenk-cep.json'), encoding='utf-8'))
with open(p('models', 'm-manifest.js'), 'w', encoding='utf-8') as o:
    o.write('/* Ahenk Cep (Özgür Güler, CC BY 4.0) */\nwindow.AHENK_MANIFEST=' + json.dumps(man, ensure_ascii=False) + ';\n')
PART = 4 * 1024 * 1024   # GitHub web yüklemesi için dosya başına ≤ 4 MB
for g in ('text', 'cond', 'step', 'decoder'):
    f = man['files'][g]['f16']['file']
    b = gz(open(os.path.join(ham, f), 'rb').read())
    parts = [b[i:i + PART] for i in range(0, len(b), PART)]
    man['files'][g]['f16']['jsParts'] = len(parts)
    if len(parts) == 1:
        open(p('models', f'm-{g}.js'), 'w').write(f'(window.AHENK_PARTS=window.AHENK_PARTS||{{}})["{f}"]="' + b + '";\n')
    else:
        for i, q in enumerate(parts, 1):
            open(p('models', f'm-{g}-{i}.js'), 'w').write(f'(window.AHENK_PARTS=window.AHENK_PARTS||{{}})["{f}#{i}"]="' + q + '";\n')
with open(p('models', 'm-manifest.js'), 'w', encoding='utf-8') as o:
    o.write('/* Ahenk Cep (Özgür Güler, CC BY 4.0) */\nwindow.AHENK_MANIFEST=' + json.dumps(man, ensure_ascii=False) + ';\n')
json.dump(man, open(p('models', 'ahenk-cep.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
with open(p('lib', 'ort', 'ort-wasm.gz.js'), 'w') as o:
    o.write('/* onnxruntime-web 1.30.0 (MIT) — gzip+base64 */\nwindow.AHENK_WASM_GZ="' + gz(open(os.path.join(ham, 'ort-wasm-simd-threaded.wasm'), 'rb').read()) + '";\n')
if len(sys.argv) > 2:
    src = open(sys.argv[2], encoding='utf-8').read()
    with open(p('ahenk', 'yerel-motor.js'), 'w', encoding='utf-8') as o:
        o.write('/* Ahenk Cep motoru (Apache-2.0) + onnxruntime-web (MIT), file:// için tek parça */\nwindow.AHENK_WORKER_SRC=' + json.dumps(src) + ';\n')
print('tamam')

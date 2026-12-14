// Yaprak — Piper (Almanca / İngilizce) ses işçisi. Klasik worker; model ve wasm'lar sayfadan ArrayBuffer olarak gelir.
// Önüne piper_phonemize.js (createPiperPhonemize) eklenir (araclar/piper-gom.py).
import * as ort from 'onnxruntime-web/dist/ort.wasm.bundle.min.mjs';
const post = (m, t) => self.postMessage(m, t || []);
let phonWasmMod = null, phonData = null;
const voices = {};
function phonemize(text, voice) {
  return new Promise((resolve, reject) => {
    const ids = []; let errs = '';
    self.createPiperPhonemize({
      print: (line) => { try { const j = JSON.parse(line); if (j.phoneme_ids) ids.push(...j.phoneme_ids); } catch {} },
      printErr: (m) => { errs += m + '\n'; },
      instantiateWasm: (imports, cb) => { WebAssembly.instantiate(phonWasmMod, imports).then((inst) => cb(inst)); return {}; },
      getPreloadedPackage: () => phonData.buffer.slice(0),
      locateFile: (u) => u,
      noInitialRun: true,
    }).then((mod) => {
      try { mod.callMain(['-l', voice, '--input', JSON.stringify([{ text }]), '--espeak_data', '/espeak-ng-data']); }
      catch (e) { if (!(e && (e.name === 'ExitStatus' || /exit/i.test(String(e))))) { reject(e); return; } }
      if (ids.length) resolve(ids); else reject(new Error('Fonem çevrilemedi ' + errs));
    }, reject);
  });
}
async function init({ wasm, phonWasm, phonDataBuf }) {
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmBinary = wasm;
  phonWasmMod = await WebAssembly.compile(phonWasm);
  phonData = new Uint8Array(phonDataBuf);
  await phonemize('Hallo.', 'de');
  post({ type: 'ready' });
}
async function loadVoice({ lang, model, cfg, id }) {
  const s = await ort.InferenceSession.create(new Uint8Array(model), { executionProviders: ['wasm'], graphOptimizationLevel: 'all', logSeverityLevel: 3 });
  voices[lang] = { s, cfg };
  await say({ lang, text: lang === 'de' ? 'Hallo.' : 'Hello.', speed: 1 });
  post({ type: 'voice', lang, id });
}
async function say({ lang, text, speed }) {
  const v = voices[lang]; if (!v) throw new Error('Ses yüklenmedi: ' + lang);
  const ids = await phonemize(text, v.cfg.espeak);
  const inf = v.cfg.inference;
  const feeds = {
    input: new ort.Tensor('int64', BigInt64Array.from(ids.map(BigInt)), [1, ids.length]),
    input_lengths: new ort.Tensor('int64', BigInt64Array.from([BigInt(ids.length)]), [1]),
    scales: new ort.Tensor('float32', Float32Array.from([inf.noise_scale, inf.length_scale / (speed || 1), inf.noise_w]), [3]),
  };
  if (v.s.inputNames.includes('sid')) feeds.sid = new ort.Tensor('int64', BigInt64Array.from([0n]), [1]);
  const out = await v.s.run(feeds);
  const a = out[v.s.outputNames[0]].data;
  return { audio: a instanceof Float32Array ? a : Float32Array.from(a), sampleRate: v.cfg.sample_rate };
}
self.onmessage = async ({ data }) => {
  try {
    if (data.type === 'init') await init(data);
    else if (data.type === 'voice') await loadVoice(data);
    else if (data.type === 'say') { const r = await say(data); post({ type: 'audio', id: data.id, audio: r.audio, sampleRate: r.sampleRate }, [r.audio.buffer]); }
  } catch (e) { console.error(e); post({ type: 'error', id: data.id, stage: data.type, lang: data.lang, message: String(e && e.message || e) }); }
};

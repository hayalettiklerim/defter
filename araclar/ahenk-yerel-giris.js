// Yaprak — Ahenk motorunun file:// için tek parça (klasik) worker'ı. Model ve wasm, sayfadan ArrayBuffer olarak gelir.
import * as ort from 'onnxruntime-web/dist/ort.wasm.bundle.min.mjs';
import { CepEngine, variantFiles } from '../ahenk/engine.js';
import * as front from '../ahenk/front-native.js';
let engine = null, info = null;
const post = (m, t) => self.postMessage(m, t || []);
async function init({ manifest, models, wasm }) {
  const t0 = performance.now();
  post({ type: 'status', stage: 'sessions', threads: 1 });
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmBinary = wasm;
  const opts = { executionProviders: ['wasm'], graphOptimizationLevel: 'all', logSeverityLevel: 3 };
  const s = {};
  for (const f of variantFiles(manifest, 'f16')) s[f.graph] = await ort.InferenceSession.create(new Uint8Array(models[f.file]), opts);
  engine = new CepEngine(ort, s, manifest, (t, sp) => front.prepare(t, sp, manifest.vocab));
  await engine.say('Merhaba.', { steps: 2 });
  info = { backend: 'wasm', threads: 1, variant: 'f16', fromCache: false, front: 'js', ms: performance.now() - t0, sampleRate: manifest.sample_rate, file: true };
  post({ type: 'ready', info });
}
self.onmessage = async ({ data }) => {
  if (data.type === 'init') {
    try { await init(data); } catch (e) { console.error(e); post({ type: 'error', stage: 'init', kind: 'engine', message: String(e && e.message || e), threads: 0 }); }
  } else if (data.type === 'say') {
    try {
      const out = await engine.say(data.text, { style: data.style || 'neutral', steps: data.steps, cfg: 2.0, speed: data.speed, seed: data.seed || 0 });
      post({ type: 'audio', id: data.id, audio: out.audio, sampleRate: out.sampleRate, spoken: out.spoken }, [out.audio.buffer]);
    } catch (e) { console.error(e); post({ type: 'error', id: data.id, kind: 'engine', message: String(e && e.message || e) }); }
  }
};

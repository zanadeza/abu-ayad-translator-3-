// عامل المحرك الذكي: نماذج ترجمة تعمل داخل المتصفح بدون إنترنت بعد التحميل الأول
// © منصة أبو إياد الرقمية — يستخدم مكتبة Transformers.js (رخصة Apache-2.0)
import { pipeline, env } from '../lib/transformers.min.js';

env.allowLocalModels = false;
env.useBrowserCache = true; // النماذج تُحفظ في ذاكرة المتصفح الدائمة (Cache Storage)
env.backends.onnx.wasm.wasmPaths = new URL('../lib/', import.meta.url).href;
env.backends.onnx.wasm.numThreads = 1;

const pipes = {};
async function get(dir, model) {
  if (!pipes[dir]) {
    pipes[dir] = pipeline('translation', model, {
      dtype: 'q8',
      progress_callback: (p) => self.postMessage({ type: 'progress', dir, p }),
    }).catch(e => { delete pipes[dir]; throw e; });
  }
  return pipes[dir];
}

let hostSet = false;
self.onmessage = async ({ data }) => {
  const { type, dir, model, id } = data;
  if (!hostSet && data.selfHosted) { // استضافة النماذج داخل مجلد models في موقعك بدلا من Hugging Face
    env.remoteHost = new URL('../models/', import.meta.url).href;
    env.remotePathTemplate = '{model}/';
  }
  hostSet = true;
  try {
    if (type === 'load') {
      await get(dir, model);
      self.postMessage({ type: 'ready', dir });
    } else if (type === 'translate') {
      const p = await get(dir, model);
      const out = [];
      const beams = data.beams || 2;
      for (const s of data.parts) {
        if (!s) { out.push(''); continue; }
        const words = s.split(/\s+/).length;
        const r = await p(s, {
          max_new_tokens: Math.min(512, words * 3 + 24),
          num_beams: beams, early_stopping: beams > 1,
          no_repeat_ngram_size: 3, repetition_penalty: 1.15,
        });
        out.push(r[0]?.translation_text ?? '');
      }
      self.postMessage({ type: 'result', id, out });
    }
  } catch (e) {
    self.postMessage({ type: 'error', id, dir, error: String(e?.message || e) });
  }
};

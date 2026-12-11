import { pipeline, env } from "../lib/transformers.min.js";
env.allowLocalModels = false;
env.useBrowserCache = true;
env.backends.onnx.wasm.wasmPaths = new URL("../lib/", import.meta.url).href;
env.backends.onnx.wasm.numThreads = 1;
const pipes = {};
async function get(dir, model) {
  if (!pipes[dir]) {
    pipes[dir] = pipeline("translation", model, {
      dtype: "q8",
      progress_callback: (p) => self.postMessage({ type: "progress", dir, p })
    }).catch((e) => {
      delete pipes[dir];
      throw e;
    });
  }
  return pipes[dir];
}
let hostSet = false;
self.onmessage = async ({ data }) => {
  var _a, _b;
  const { type, dir, model, id } = data;
  if (!hostSet && data.selfHosted) {
    env.remoteHost = new URL("../models/", import.meta.url).href;
    env.remotePathTemplate = "{model}/";
  }
  hostSet = true;
  try {
    if (type === "load") {
      await get(dir, model);
      self.postMessage({ type: "ready", dir });
    } else if (type === "translate") {
      const p = await get(dir, model);
      const out = [];
      const beams = data.beams || 2;
      for (const s of data.parts) {
        if (!s) {
          out.push("");
          continue;
        }
        const words = s.split(/\s+/).length;
        const r = await p(s, {
          max_new_tokens: Math.min(512, words * 3 + 24),
          num_beams: beams,
          early_stopping: beams > 1,
          no_repeat_ngram_size: 3,
          repetition_penalty: 1.15
        });
        out.push((_b = (_a = r[0]) == null ? void 0 : _a.translation_text) != null ? _b : "");
      }
      self.postMessage({ type: "result", id, out });
    }
  } catch (e) {
    self.postMessage({ type: "error", id, dir, error: String((e == null ? void 0 : e.message) || e) });
  }
};

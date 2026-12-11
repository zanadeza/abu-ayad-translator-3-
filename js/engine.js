import { splitSentences } from "./text.js";
const CACHE = "transformers-cache";
let worker = null, seq = 0;
const pending = /* @__PURE__ */ new Map();
const listeners = /* @__PURE__ */ new Set();
const loading = {};
const engine = { selfHosted: false, models: { "ar-en": "Xenova/opus-mt-ar-en", "en-ar": "Xenova/opus-mt-en-ar" }, ready: {}, progress: {} };
function w() {
  if (worker) return worker;
  worker = new Worker(new URL("./worker.js", import.meta.url), { type: "module" });
  const files = {};
  worker.onmessage = ({ data }) => {
    var _a, _b, _c;
    const { type, dir } = data;
    if (type === "progress") {
      const p = data.p;
      if (p.status === "progress" && p.file) {
        files[dir] = files[dir] || {};
        files[dir][p.file] = { loaded: p.loaded || 0, total: p.total || 0 };
        const v = Object.values(files[dir]);
        const tot = v.reduce((a, b) => a + b.total, 0), ld = v.reduce((a, b) => a + b.loaded, 0);
        engine.progress[dir] = { pct: tot ? Math.round(ld / tot * 100) : 0, loaded: ld, total: tot };
        emit({ type: "progress", dir });
      }
    } else if (type === "ready") {
      engine.ready[dir] = true;
      try {
        localStorage.setItem("engine:" + dir, "1");
      } catch (e) {
      }
      (_a = loading[dir]) == null ? void 0 : _a.res();
      delete loading[dir];
      emit({ type: "ready", dir });
    } else if (type === "result") {
      (_b = pending.get(data.id)) == null ? void 0 : _b.res(data.out);
      pending.delete(data.id);
    } else if (type === "error") {
      if (data.id != null) {
        (_c = pending.get(data.id)) == null ? void 0 : _c.rej(new Error(data.error));
        pending.delete(data.id);
      } else if (loading[dir]) {
        loading[dir].rej(new Error(data.error));
        delete loading[dir];
      }
      emit({ type: "error", dir, error: data.error });
    }
  };
  return worker;
}
function emit(ev) {
  listeners.forEach((f) => f(ev));
}
function onEngine(f) {
  listeners.add(f);
  return () => listeners.delete(f);
}
function isInstalled(dir) {
  try {
    return localStorage.getItem("engine:" + dir) === "1";
  } catch (e) {
    return false;
  }
}
async function verifyInstalled(dir) {
  try {
    if (!("caches" in self)) return false;
    const c = await caches.open(CACHE);
    const keys = await c.keys();
    const ok = keys.some((r) => r.url.includes(engine.models[dir]) && r.url.includes(".onnx"));
    if (!ok) localStorage.removeItem("engine:" + dir);
    return ok;
  } catch (e) {
    return isInstalled(dir);
  }
}
function install(dir) {
  if (engine.ready[dir]) return Promise.resolve();
  if (loading[dir]) return loading[dir].p;
  let res, rej;
  const p = new Promise((a, b) => {
    res = a;
    rej = b;
  });
  loading[dir] = { p, res, rej };
  engine.progress[dir] = { pct: 0 };
  w().postMessage({ type: "load", dir, model: engine.models[dir], selfHosted: engine.selfHosted });
  emit({ type: "start", dir });
  return p;
}
function isLoading(dir) {
  return !!loading[dir];
}
const DIAC = /[\u064B-\u065F\u0670\u0640]/g;
function prep(t, dir) {
  t = t.replace(/[\u200e\u200f\u202a-\u202e]/g, "").replace(/[ \t]+/g, " ");
  if (dir === "ar-en") t = t.replace(DIAC, "");
  return t.trim();
}
function chunk(s, max = 38) {
  const w2 = s.split(/\s+/);
  if (w2.length <= max) return [s];
  const parts = s.split(/(?<=[,،;؛:])\s+/);
  const out = [];
  let cur = "";
  for (const p of parts) {
    if ((cur + " " + p).split(/\s+/).length > max && cur) {
      out.push(cur);
      cur = p;
    } else cur = cur ? cur + " " + p : p;
  }
  if (cur) out.push(cur);
  return out.flatMap((x) => {
    const ww = x.split(/\s+/);
    if (ww.length <= max * 1.4) return [x];
    const r = [];
    for (let i = 0; i < ww.length; i += max) r.push(ww.slice(i, i + max).join(" "));
    return r;
  });
}
function post(t, dir) {
  t = t.replace(/\s+([.,!?;:،؛؟])/g, "$1").replace(/\s{2,}/g, " ").trim();
  if (dir === "ar-en" && t) t = t[0].toUpperCase() + t.slice(1);
  return t;
}
const memo = /* @__PURE__ */ new Map();
async function translateAI(dir, text, { beams = 2 } = {}) {
  text = prep(text, dir);
  const key = dir + beams + "|" + text;
  if (memo.has(key)) return memo.get(key);
  const res = await translateAIRaw(dir, text, beams);
  memo.set(key, res);
  if (memo.size > 300) memo.delete(memo.keys().next().value);
  return res;
}
async function translateAIRaw(dir, text, beams) {
  const sents = splitSentences(text);
  const parts = [];
  sents.forEach((p, i) => {
    const cs = p.t ? chunk(p.t) : [""];
    cs.forEach((c, j) => parts.push({ t: c, nl: p.nl && j === cs.length - 1, join: j < cs.length - 1 }));
  });
  const id = ++seq;
  const out = await new Promise((res, rej) => {
    pending.set(id, { res, rej });
    w().postMessage({ type: "translate", id, dir, beams, model: engine.models[dir], selfHosted: engine.selfHosted, parts: parts.map((p) => p.t) });
  });
  let s = "";
  parts.forEach((p, i) => {
    s += post(out[i] || "", dir);
    s += p.nl ? "\n" : " ";
  });
  return s.replace(/ +\n/g, "\n").trim();
}
async function uninstall(dir) {
  try {
    const c = await caches.open(CACHE);
    for (const r of await c.keys()) if (r.url.includes(engine.models[dir])) await c.delete(r);
  } catch (e) {
  }
  try {
    localStorage.removeItem("engine:" + dir);
  } catch (e) {
  }
  engine.ready[dir] = false;
  if (worker) {
    worker.terminate();
    worker = null;
    for (const d in engine.ready) engine.ready[d] = false;
  }
  emit({ type: "removed", dir });
}
const MODEL_FILES = [
  ["config.json", 0.01],
  ["generation_config.json", 0.01],
  ["tokenizer_config.json", 0.01],
  ["tokenizer.json", 2],
  ["onnx/encoder_model_quantized.onnx", 52],
  ["onnx/decoder_model_merged_quantized.onnx", 59]
];
function modelURL(dir, file) {
  const m = engine.models[dir];
  return engine.selfHosted ? new URL(`../models/${m}/${file}`, import.meta.url).href : `https://huggingface.co/${m}/resolve/main/${file}`;
}
async function isModelFileCached(dir, file) {
  try {
    const c = await caches.open(CACHE);
    return !!await c.match(modelURL(dir, file));
  } catch (e) {
    return false;
  }
}
async function downloadModelFile(dir, file, onBytes) {
  var _a;
  const url = modelURL(dir, file);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${file}: ${res.status}`);
  const reader = (_a = res.body) == null ? void 0 : _a.getReader();
  let blob;
  if (reader) {
    const chunks = [];
    let got = 0;
    for (; ; ) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      got += value.length;
      onBytes == null ? void 0 : onBytes(got);
    }
    blob = new Blob(chunks);
  } else {
    blob = await res.blob();
    onBytes == null ? void 0 : onBytes(blob.size);
  }
  const c = await caches.open(CACHE);
  await c.put(url, new Response(blob, { headers: { "Content-Type": res.headers.get("Content-Type") || "application/octet-stream", "Content-Length": String(blob.size) } }));
  return blob.size;
}
function markInstalled(dir) {
  try {
    localStorage.setItem("engine:" + dir, "1");
  } catch (e) {
  }
}
export {
  MODEL_FILES,
  downloadModelFile,
  engine,
  install,
  isInstalled,
  isLoading,
  isModelFileCached,
  markInstalled,
  modelURL,
  onEngine,
  translateAI,
  uninstall,
  verifyInstalled
};

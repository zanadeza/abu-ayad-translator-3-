const BASE = new URL("../lib/piper/", import.meta.url).href;
const VOICES = { ar: "ar_JO-kareem-medium", us: "en_US-hfc_female-medium", uk: "en_GB-alba-medium" };
const VOICE_MB = 63;
let modP = null;
const lib = () => modP || (modP = import("../lib/piper/piper-tts.js").catch((e) => {
  modP = null;
  throw e;
}));
const sessions = /* @__PURE__ */ new Map();
let installed = /* @__PURE__ */ new Set();
let audio = null;
function setVoices(v) {
  if (v) Object.assign(VOICES, v);
}
async function refreshInstalled() {
  try {
    const m = await lib();
    installed = new Set(await m.stored());
  } catch (e) {
    installed = /* @__PURE__ */ new Set();
  }
  return installed;
}
const hasVoice = (kind) => installed.has(VOICES[kind]);
const HF = "https://huggingface.co/diffusionstudio/piper-voices/resolve/main/";
const PATHS = { "ar_JO-kareem-medium": "ar/ar_JO/kareem/medium/", "en_US-hfc_female-medium": "en/en_US/hfc_female/medium/", "en_GB-alba-medium": "en/en_GB/alba/medium/" };
async function writeOPFS(name, data) {
  const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle("piper", { create: true });
  const w = await (await dir.getFileHandle(name, { create: true })).createWritable();
  await w.write(data);
  await w.close();
}
async function installVoice(kind, onProgress) {
  var _a;
  const id = VOICES[kind], base = PATHS[id];
  if (base && ((_a = navigator.storage) == null ? void 0 : _a.getDirectory)) {
    try {
      const { fetchResumable, clearPartial } = await import("./dl.js");
      const cfg = await (await fetch(HF + base + id + ".onnx.json", { credentials: "omit" })).blob();
      const url = HF + base + id + ".onnx";
      const onnx = await fetchResumable(url, { key: "voice:" + id, size: VOICE_MB * 1048576, onBytes: (b) => onProgress == null ? void 0 : onProgress(Math.min(100, Math.round(b / (VOICE_MB * 1048576) * 100))) });
      await writeOPFS(id + ".onnx.json", cfg);
      await writeOPFS(id + ".onnx", onnx);
      clearPartial("voice:" + id);
      installed.add(id);
      return;
    } catch (e) {
      if (!navigator.onLine) throw e;
      console.warn("voice resumable failed, fallback", e);
    }
  }
  const m = await lib();
  await m.download(id, (p) => onProgress == null ? void 0 : onProgress(p.total ? Math.round(p.loaded / p.total * 100) : 0));
  installed.add(id);
}
async function removeVoice(kind) {
  const m = await lib();
  await m.remove(VOICES[kind]);
  installed.delete(VOICES[kind]);
  sessions.delete(VOICES[kind]);
}
async function session(id) {
  const m = await lib();
  let s = sessions.get(id);
  if (s) {
    m.TtsSession._instance = s;
    return s;
  }
  m.TtsSession._instance = null;
  s = await m.TtsSession.create({ voiceId: id, wasmPaths: { onnxWasm: BASE, piperData: BASE + "piper_phonemize.data", piperWasm: BASE + "piper_phonemize.wasm" } });
  sessions.set(id, s);
  return s;
}
async function speakBuiltIn(text, kind, rate = 1) {
  stopBuiltIn();
  const s = await session(VOICES[kind]);
  const blob = await s.predict(text);
  audio = new Audio(URL.createObjectURL(blob));
  audio.playbackRate = rate;
  await audio.play();
}
function stopBuiltIn() {
  if (audio) {
    audio.pause();
    audio = null;
  }
}
export {
  VOICES,
  VOICE_MB,
  hasVoice,
  installVoice,
  refreshInstalled,
  removeVoice,
  setVoices,
  speakBuiltIn,
  stopBuiltIn
};

// أصوات أبو إياد المدمجة: نطق عالي الجودة يعمل بدون إنترنت بعد تحميل الصوت مرة واحدة
// يعتمد على Piper TTS (MIT) — © منصة أبو إياد الرقمية
const BASE = new URL('../lib/piper/', import.meta.url).href;
export const VOICES = { ar: 'ar_JO-kareem-medium', us: 'en_US-hfc_female-medium', uk: 'en_GB-alba-medium' };
export const VOICE_MB = 63;
let modP = null;
const lib = () => (modP ||= import('../lib/piper/piper-tts.js').catch(e => { modP = null; throw e; }));
const sessions = new Map();
let installed = new Set();
let audio = null;

export function setVoices(v) { if (v) Object.assign(VOICES, v); }
export async function refreshInstalled() {
  try { const m = await lib(); installed = new Set(await m.stored()); } catch { installed = new Set(); }
  return installed;
}
export const hasVoice = (kind) => installed.has(VOICES[kind]);
export async function installVoice(kind, onProgress) {
  const m = await lib();
  await m.download(VOICES[kind], (p) => onProgress?.(p.total ? Math.round(p.loaded / p.total * 100) : 0));
  installed.add(VOICES[kind]);
}
export async function removeVoice(kind) {
  const m = await lib();
  await m.remove(VOICES[kind]);
  installed.delete(VOICES[kind]); sessions.delete(VOICES[kind]);
}
async function session(id) {
  const m = await lib();
  let s = sessions.get(id);
  if (s) { m.TtsSession._instance = s; return s; }
  m.TtsSession._instance = null; // جلسة مستقلة لكل صوت
  s = await m.TtsSession.create({ voiceId: id, wasmPaths: { onnxWasm: BASE, piperData: BASE + 'piper_phonemize.data', piperWasm: BASE + 'piper_phonemize.wasm' } });
  sessions.set(id, s);
  return s;
}
export async function speakBuiltIn(text, kind, rate = 1) {
  stopBuiltIn();
  const s = await session(VOICES[kind]);
  const blob = await s.predict(text);
  audio = new Audio(URL.createObjectURL(blob));
  audio.playbackRate = rate;
  await audio.play();
}
export function stopBuiltIn() { if (audio) { audio.pause(); audio = null; } }

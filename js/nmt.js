// محرك الترجمة العصبية (Neural Machine Translation) — © منصة أبو إياد الرقمية
// يعمل على جهاز المستخدم بدون إنترنت بعد التنزيل الأول.
// المحرك: Bergamot / Marian (نفس محرك الترجمة المدمج في متصفح Firefox) — رخصة MPL-2.0
// النماذج: Firefox Translations (عربي ⇄ إنجليزي، معمارية Transformer) — رخصة MPL-2.0
import { LatencyOptimisedTranslator, TranslatorBacking } from '../lib/bergamot/translator.js';
import { decompress } from '../lib/fzstd.mjs';

const CDN = 'https://firefox-settings-attachments.cdn.mozilla.net/main-workspace/translations-models-v2/';
// ملفات النماذج (الإصدار 3.0، base-memory) مع بصمة SHA-256 للتحقق من سلامتها
export const NMT = {
  'ar-en': {
    from: 'ar', to: 'en',
    files: {
      model: { name: 'model.aren.intgemm.alphas.bin', cdn: 'c1fc44d3-7b80-415e-9b74-57c4ee027559.zst', zst: 22770191, size: 31561787, sha: '7b7af0282dc5f4d8805b9a298c2fa828967e3f09ca10f1942ebeea0b2cfc12fa' },
      lex: { name: 'lex.50.50.aren.s2t.bin', cdn: '5fef8e32-9215-4eda-b63d-b4105b9820f6.zst', zst: 1623998, size: 4627200, sha: '4b45f14dbea40d368093a13563fc1ca48457ee70c1291c82b206f3baff210081' },
      vocab: { name: 'vocab.aren.spm', cdn: '324af319-7174-4574-a0e5-dc047a78aa33.zst', zst: 349058, size: 860035, sha: '51b4ee3f828d10015464523d0b4f5a6c086b0b2a9bde716a581001cf6c260366' },
    },
  },
  'en-ar': {
    from: 'en', to: 'ar',
    files: {
      model: { name: 'model.enar.intgemm.alphas.bin', cdn: '0d56ac93-c0ac-4854-b48e-09e38d51dace.zst', zst: 22272394, size: 31561787, sha: 'ae659d7045fc2e5d6ba50583586a5d94ee4358d92c019847e37b57a0e627faa8' },
      lex: { name: 'lex.50.50.enar.s2t.bin', cdn: '6b7c1061-729a-44e3-858d-409a7061a704.zst', zst: 1204697, size: 3139692, sha: '2b7194817c5dd9225ca90c0d908cc92e1d6d1f45625781a5feb037ac568d6a61' },
      vocab: { name: 'vocab.enar.spm', cdn: '371728a2-8c02-4528-bd76-4cd1c4e8f05e.zst', zst: 351089, size: 863591, sha: '8d93c54aa5e2044c416ec680b5ff9af0227bd698521666e8b1a1ea1b041fbae8' },
    },
  },
};
export const NMT_PARTS = ['vocab', 'lex', 'model'];
export const NMT_MB = (dir) => Object.values(NMT[dir].files).reduce((a, f) => a + f.zst, 0) / 1048576;
const CACHE = 'abu-ayad-nmt';
const keyURL = (dir, part) => new URL(`../models/nmt/${dir}/${NMT[dir].files[part].name}`, import.meta.url).href;
// المصدر الأول: نسخة النماذج على موقعك (مجلد models/nmt)، والثاني: خوادم Mozilla مباشرة
const sources = (dir, part) => [new URL(`../models/nmt/${dir}/${NMT[dir].files[part].name}.zst`, import.meta.url).href, CDN + NMT[dir].files[part].cdn];

export async function nmtFileCached(dir, part) {
  try { const c = await caches.open(CACHE); return !!(await c.match(keyURL(dir, part))); } catch { return false; }
}
export async function nmtInstalled(dir) {
  for (const p of NMT_PARTS) if (!(await nmtFileCached(dir, p))) { try { localStorage.removeItem('nmt:' + dir); } catch {} return false; }
  try { localStorage.setItem('nmt:' + dir, '1'); } catch {}
  return true;
}
export const nmtMaybeInstalled = (dir) => { try { return localStorage.getItem('nmt:' + dir) === '1'; } catch { return false; } };

async function sha256hex(buf) {
  if (!crypto?.subtle) return null;
  const h = await crypto.subtle.digest('SHA-256', buf);
  return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, '0')).join('');
}
async function fetchBytes(url, onBytes) {
  const res = await fetch(url, { cache: 'no-cache', credentials: 'omit' });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  const reader = res.body?.getReader();
  if (!reader) { const b = new Uint8Array(await res.arrayBuffer()); onBytes?.(b.length); return b; }
  const chunks = []; let got = 0;
  for (;;) { const { done, value } = await reader.read(); if (done) break; chunks.push(value); got += value.length; onBytes?.(got); }
  const out = new Uint8Array(got); let o = 0;
  for (const c of chunks) { out.set(c, o); o += c.length; }
  return out;
}
// ينزّل ملفا واحدا (مضغوط zstd)، يفك ضغطه، يتحقق من بصمته، ثم يحفظه
export async function downloadNmtFile(dir, part, onBytes) {
  const f = NMT[dir].files[part];
  let lastErr;
  for (const url of sources(dir, part)) {
    try {
      const zst = await fetchBytes(url, onBytes);
      const raw = decompress(zst);
      const h = await sha256hex(raw);
      if (h && h !== f.sha) throw new Error('hash mismatch ' + f.name);
      const c = await caches.open(CACHE);
      await c.put(keyURL(dir, part), new Response(raw, { headers: { 'Content-Type': 'application/octet-stream', 'Content-Length': String(raw.length) } }));
      return zst.length;
    } catch (e) { lastErr = e; console.warn('NMT source failed:', url, e?.message || e); }
  }
  throw lastErr;
}
export async function uninstallNmt() {
  try { await caches.delete(CACHE); } catch {}
  for (const d of Object.keys(NMT)) try { localStorage.removeItem('nmt:' + d); } catch {}
  tr?.delete?.(); tr = null;
}

class LocalBacking extends TranslatorBacking {
  loadModelRegistery() { return Promise.resolve(Object.values(NMT).map(m => ({ from: m.from, to: m.to, files: {} }))); }
  async loadTranslationModel({ from, to }) {
    const dir = `${from}-${to}`;
    const c = await caches.open(CACHE);
    const get = async (p) => { const r = await c.match(keyURL(dir, p)); if (!r) throw new Error('NMT model missing: ' + dir); return r.arrayBuffer(); };
    return { model: await get('model'), shortlist: await get('lex'), vocabs: [await get('vocab')], qualityModel: null, config: {} };
  }
}
let tr = null;
const ready = {};
function translator() {
  if (!tr) {
    const opts = { pivotLanguage: null, cacheSize: 2000, downloadTimeout: 0 };
    tr = new LatencyOptimisedTranslator(opts, new LocalBacking(opts));
  }
  return tr;
}
export const nmtReady = (dir) => !!ready[dir];

// تجهيز النص: إزالة التشكيل والتطويل ورموز الاتجاه، مع الحفاظ على الأسطر
const DIAC = /[ً-ٰٟـ]/g;
function prep(t, dir) {
  t = t.replace(/[‎‏‪-‮]/g, '').replace(/[ \t]+/g, ' ');
  if (dir === 'ar-en') t = t.replace(DIAC, '');
  return t.split('\n').map(s => s.trim()).join('\n').trim();
}
// ===== محرك fxtranslate =====
// كل ملفات المحرك تُقرأ من ذاكرة الجهاز في الصفحة نفسها ثم تُمرَّر للعامل،
// لأن بعض المتصفحات لا تسمح لعامل الخلفية بالقراءة من ذاكرة العمل بدون إنترنت.
async function cachedResponse(path) {
  const url = new URL(path, import.meta.url).href;
  const hit = await caches.match(url).catch(() => null);
  if (hit) return hit;
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${r.status} ${path}`);
  return r;
}
const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout: ' + what)), ms))]);
let fxw = null, fxBoot = null, fxSeq = 0; const fxPend = new Map(); const fxLoaded = {};
function fxReset() { try { fxw?.terminate(); } catch {} fxw = null; fxBoot = null; for (const k in fxLoaded) delete fxLoaded[k]; for (const p of fxPend.values()) p.rej(new Error('engine reset')); fxPend.clear(); }
function fxPost(type, payload, transfer) {
  return new Promise((res, rej) => { const id = ++fxSeq; fxPend.set(id, { res, rej }); fxw.postMessage({ id, type, ...payload }, transfer || []); });
}
function fxStart() {
  return fxBoot ||= (async () => {
    const [glue, code, wasm] = await Promise.all([
      cachedResponse('../lib/fxtranslate/fxtranslate_wasm.js').then(r => r.text()),
      cachedResponse('./fx-worker.js').then(r => r.text()),
      cachedResponse('../lib/fxtranslate/fxtranslate_wasm_bg.wasm').then(r => r.arrayBuffer()),
    ]);
    const url = URL.createObjectURL(new Blob([glue, '\n;\n', code], { type: 'text/javascript' }));
    fxw = new Worker(url);
    fxw.onmessage = ({ data }) => { const p = fxPend.get(data.id); if (!p) return; fxPend.delete(data.id); data.error ? p.rej(new Error(data.error)) : p.res(data.out); };
    fxw.onerror = (e) => { const err = new Error('worker error: ' + (e.message || '')); for (const p of fxPend.values()) p.rej(err); fxPend.clear(); };
    await fxPost('init', { wasm }, [wasm]);
  })().catch(e => { fxReset(); throw e; });
}
async function fx(type, payload, transfer) { await fxStart(); return fxPost(type, payload, transfer); }
async function fxTranslate(dir, text) {
  if (!fxLoaded[dir]) fxLoaded[dir] = (async () => {
    const c = await caches.open(CACHE);
    const get = async (p) => { const r = await c.match(keyURL(dir, p)); if (!r) throw new Error('NMT model missing: ' + dir); return r.arrayBuffer(); };
    const model = await get('model'), vocab = await get('vocab');
    await withTimeout(fx('load', { dir, model, vocab }, [model, vocab]), 120000, 'fx load');
  })().catch(e => { delete fxLoaded[dir]; throw e; });
  try {
    await fxLoaded[dir];
    return await withTimeout(fx('translate', { dir, text }), 60000, 'fx translate');
  } catch (e) { if (/timeout/.test(e.message)) fxReset(); throw e; }
}
export const fxPing = (text) => fx('ping', { text });

// نختار المحرك الذي يعمل على هذا الجهاز ونتذكره
// fxtranslate مُتحقَّق منه رسميا مع نماذج الإصدار 3 فنبدأ به، وBergamot احتياطي
const pref = () => { try { return localStorage.getItem('nmt:engine') || 'fx'; } catch { return 'fx'; } };
const setPref = (v) => { try { localStorage.setItem('nmt:engine', v); } catch {} };
async function bergamot(dir, src) {
  const { from, to } = NMT[dir];
  try {
    const res = await withTimeout(translator().translate({ from, to, text: src, html: false }), navigator.onLine ? 90000 : 25000, 'bergamot');
    return res.target.text.trim();
  } catch (e) { try { tr?.delete?.(); } catch {} tr = null; throw e; }
}
let busy = Promise.resolve();
export async function translateNMT(dir, text) {
  const src = prep(text, dir);
  if (!src) return '';
  // ننتظر الطلب السابق حتى لا يُلغى (المحرك يلغي الطلبات المعلّقة عند وصول طلب جديد)
  const run = busy.then(async () => {
    // نترجم كل فقرة وحدها حتى يبقى تنسيق النص (الأسطر والفقرات) كما هو
    const paras = src.split('\n');
    if (paras.length > 1) {
      const out = [];
      for (const p of paras) out.push(p.trim() ? await translateOne(dir, p) : '');
      return out.join('\n');
    }
    return translateOne(dir, src);
  });
  busy = run.catch(() => {});
  return run;
}
async function translateOne(dir, src) {
  {
    const order = pref() === 'fx' ? [['fx', fxTranslate], ['bergamot', bergamot]] : [['bergamot', bergamot], ['fx', fxTranslate]];
    let err;
    for (const [name, f] of order) {
      try {
        const out = await f(dir, src);
        if (!out || !out.trim()) throw new Error('empty output');
        // فحص سلامة: الترجمة إلى العربية يجب أن تحتوي حروفا عربية، والعكس
        const want = NMT[dir].to === 'ar' ? /[\u0600-\u06FF]/ : /[A-Za-z]/;
        if (!want.test(out)) throw new Error('output in wrong script: ' + out.slice(0, 60));
        if (name !== pref()) setPref(name); ready[dir] = true; return out.trim();
      } catch (e) {
        err = e; console.warn(`NMT engine ${name} failed:`, e?.message || e);
        if (name === 'bergamot') { try { tr?.delete?.(); } catch {} tr = null; }
      }
    }
    throw err;
  }
}

// ===== فحص شامل لمعرفة سبب أي مشكلة في المحرك =====
export async function diagnose(onUpdate) {
  const R = []; const add = (ok, t, d = '') => { R.push({ ok, t, d: String(d) }); onUpdate?.(R); };
  add(true, 'المتصفح', navigator.userAgent.replace(/^Mozilla\/5\.0 /, '').slice(0, 140));
  add(typeof WebAssembly === 'object', 'دعم WebAssembly', typeof WebAssembly === 'object' ? 'مدعوم' : 'غير مدعوم — حدّث المتصفح');
  add(!!crypto?.subtle, 'اتصال آمن HTTPS', location.protocol);
  add('caches' in self, 'ذاكرة التخزين الدائم', 'caches' in self ? 'متاحة' : 'غير متاحة (وضع التصفح الخاص؟)');
  for (const dir of Object.keys(NMT)) {
    const url = sources(dir, 'vocab')[0];
    try { const r = await fetch(url, { method: 'HEAD', cache: 'no-store' }); add(r.ok, `النماذج على موقعك (${dir})`, r.ok ? 'موجودة ✓' : `غير موجودة (${r.status}) — شغّل عملية «نشر الموقع» في GitHub Actions`); }
    catch (e) { add(false, `النماذج على موقعك (${dir})`, e.message); }
  }
  try { const r = await fetch(CDN + NMT['ar-en'].files.vocab.cdn, { cache: 'no-store', credentials: 'omit' }); add(r.ok, 'خوادم Mozilla (احتياطي)', r.ok ? 'متاحة' : r.status); }
  catch (e) { add(false, 'خوادم Mozilla (احتياطي)', 'غير متاحة من المتصفح (CORS) — لذلك يجب أن تكون النماذج على موقعك'); }
  for (const dir of Object.keys(NMT)) {
    const miss = [];
    for (const p of NMT_PARTS) if (!(await nmtFileCached(dir, p))) miss.push(p);
    add(!miss.length, `النموذج محفوظ على الجهاز (${dir})`, miss.length ? 'ناقص: ' + miss.join('، ') : 'كامل ✓');
  }
  const tests = { 'ar-en': 'مرحبا، كيف حالك اليوم؟ أين أقرب مستشفى؟', 'en-ar': 'Hello, how are you today? Where is the nearest hospital?' };
  for (const dir of Object.keys(NMT)) {
    let ok = true; for (const p of NMT_PARTS) if (!(await nmtFileCached(dir, p))) ok = false;
    if (!ok) { add(false, `تجربة الترجمة (${dir})`, 'لم تُجرَّب لأن النموذج غير منزّل'); continue; }
    for (const [name, f] of [['fxtranslate', fxTranslate], ['Bergamot', bergamot]]) {
      const t0 = performance.now();
      try { const out = await f(dir, tests[dir]); add(!!out, `محرك ${name} (${dir})`, `${out} — ${Math.round(performance.now() - t0)} ms`); }
      catch (e) { add(false, `محرك ${name} (${dir})`, e?.message || e); if (name === 'Bergamot') { try { tr?.delete?.(); } catch {} tr = null; } }
    }
  }
  return R;
}

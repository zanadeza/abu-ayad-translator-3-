import { detectLang, esc, normAr, normEn, stripTo } from "./text.js";
import { db, addHistory, favKey, persist } from "./db.js";
import { dict, knownAr, loadDictionaries, loadForms, lookup, lookupStem, nearSentences, search, suggest, wordByWord, autocomplete, keywords, setUserEntries, addUserEntry, warmIndexes } from "./dict.js";
import { toMSA } from "./dialect.js";
import { initVariants, convert } from "./variant.js";
import { engine, install, isInstalled, isLoading, translateAI, onEngine, uninstall, verifyInstalled, MODEL_FILES, isModelFileCached, downloadModelFile, markInstalled } from "./engine.js";
import { tts } from "./tts.js";
import * as EX from "./extras.js";
import { NMT, NMT_PARTS, NMT_MB, nmtFileCached, nmtInstalled, nmtMaybeInstalled, downloadNmtFile, uninstallNmt, translateNMT, diagnose } from "./nmt.js";
import { VOICES, VOICE_MB, setVoices, refreshInstalled, hasVoice, installVoice, removeVoice, speakBuiltIn, stopBuiltIn } from "./voices.js";
const APP_VERSION = "3.29.0";
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const icon = (n, cls = "") => `<svg class="ico ${cls}"><use href="#i-${n}"/></svg>`;
const MODEL_MB = 24;
const THEMES = [["blue", "أبيض وأزرق", "#f6f8fc", "#1a73e8"], ["sky", "سماوي", "#f2f8fb", "#0b81b3"], ["mint", "نعناعي", "#f3f8f5", "#18865a"], ["warm", "بيج مريح للعين", "#faf6ee", "#2f6db3"], ["lavender", "لافندر", "#f7f5fc", "#6750a4"]];
let CONFIG = {};
const DEFAULT_SETTINGS = { theme: "blue", fontSize: "medium", variant: "both", autoTranslate: true, saveHistory: true, rate: 0.95, from: "ar", voices: {}, voiceSrc: "auto", speakAfter: true, quality: "balanced", wod: true, packs: [], autoLearn: true };
let S = { ...DEFAULT_SETTINGS };
const OLD_THEMES = { light: "blue", sepia: "warm", olive: "mint", dark: "blue", night: "blue" };
function loadSettings() {
  try {
    S = { ...DEFAULT_SETTINGS, ...CONFIG.defaults ? mapDefaults(CONFIG.defaults) : {}, ...JSON.parse(localStorage.getItem("settings") || "{}") };
  } catch (e) {
  }
  if (OLD_THEMES[S.theme]) S.theme = OLD_THEMES[S.theme];
  if (!THEMES.some((t) => t[0] === S.theme)) S.theme = "blue";
}
function mapDefaults(d) {
  return { theme: d.theme, variant: d.englishVariant, autoTranslate: d.autoTranslate, fontSize: d.fontSize, rate: d.speechRate };
}
function saveSettings() {
  try {
    localStorage.setItem("settings", JSON.stringify(S));
  } catch (e) {
  }
}
function applyLook() {
  document.documentElement.dataset.theme = S.theme;
  document.documentElement.dataset.fs = S.fontSize;
  const meta = document.querySelector("meta[name=theme-color]");
  meta.content = getComputedStyle(document.documentElement).getPropertyValue("--bg").trim() || "#f6f8fc";
  $("#trBtnWrap").classList.toggle("hide", !!S.autoTranslate);
}
let toastT;
function toast(msg, ms = 2200) {
  const t = $("#toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toastT);
  toastT = setTimeout(() => t.classList.remove("show"), ms);
}
function modal(html) {
  $("#modalBody").classList.remove("wide");
  $("#modalBody").innerHTML = html;
  $("#modal").classList.add("show");
}
function closeModal() {
  $("#modal").classList.remove("show");
}
$("#modal").addEventListener("click", (e) => {
  if (e.target.id === "modal" || e.target.closest("[data-close]")) closeModal();
});
async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
    toast("تم النسخ ✓");
  } catch (e) {
    const ta = document.createElement("textarea");
    ta.value = text;
    document.body.append(ta);
    ta.select();
    document.execCommand("copy");
    ta.remove();
    toast("تم النسخ ✓");
  }
}
function speak(text, kind) {
  if (!text) return;
  if (kind === "ar" && S.speakTashkeel !== false) text = EX.tashkeelSync(text);
  const noDevice = !tts.supported || !tts.list(kind).length;
  const useBuiltIn = hasVoice(kind) && (S.voiceSrc !== "device" || noDevice);
  if (useBuiltIn) {
    tts.stop();
    speakBuiltIn(text, kind, S.rate).catch((e) => {
      console.warn(e);
      speakDevice(text, kind);
    });
    return;
  }
  speakDevice(text, kind);
}
let voiceFetch = {};
function ensureBuiltIn(text, kind) {
  if (hasVoice(kind)) return speakBuiltIn(text, kind, S.rate).catch(() => {
  });
  if (!navigator.onLine) return toast(kind === "ar" ? "الصوت العربي يتجهّز تلقائيا أول ما يتصل جهازك بالإنترنت" : "الصوت يتجهّز تلقائيا عند الاتصال بالإنترنت", 3e3);
  if (!voiceFetch[kind]) {
    toast(kind === "ar" ? "جاري تجهيز الصوت العربي على جهازك… لحظات" : "جاري تجهيز الصوت…", 3500);
    voiceFetch[kind] = installVoice(kind).then(() => refreshInstalled()).catch((e) => {
      console.warn(e);
      voiceFetch[kind] = null;
      throw e;
    });
  } else toast("الصوت قيد التجهيز… سيُنطق فور جاهزيته", 2500);
  voiceFetch[kind].then(() => speakBuiltIn(text, kind, S.rate)).catch(() => {
  });
}
const enKind = () => S.variant === "uk" ? "uk" : "us";
function sayAny(text) {
  if (text) speak(text, detectLang(text) === "ar" ? "ar" : enKind());
}
const sayBtn = (t, cls = "") => `<button class="say-mini ${cls}" data-say-t="${esc(t)}" title="استمع" aria-label="استمع">${icon("speaker", "sm")}</button>`;
function bindSay(root) {
  $$("[data-say-t]", root).forEach((b) => b.onclick = (ev) => {
    ev.stopPropagation();
    sayAny(b.dataset.sayT);
  });
}
function speakDevice(text, kind) {
  stopBuiltIn();
  if (!tts.supported) return ensureBuiltIn(text, kind);
  const listed = tts.list(kind).length > 0;
  let started = false;
  tts.speak(text, kind, { pref: S.voices[kind], rate: S.rate, onstart: () => {
    started = true;
  }, onerror: () => {
    if (!started) ensureBuiltIn(text, kind);
  } });
  if (!listed) setTimeout(() => {
    if (!started && !tts.speaking()) {
      tts.stop();
      ensureBuiltIn(text, kind);
    }
  }, 1500);
}
const fmtDate = (t) => new Date(t).toLocaleString("ar", { dateStyle: "medium", timeStyle: "short" });
function highlight(text, q) {
  if (!q) return esc(text);
  const i = text.toLowerCase().indexOf(q.toLowerCase());
  if (i < 0) return esc(text);
  return esc(text.slice(0, i)) + "<mark>" + esc(text.slice(i, i + q.length)) + "</mark>" + esc(text.slice(i + q.length));
}
const pages = ["home", "search", "saved", "history", "more", "offline", "settings", "about", "social", "image", "files", "talk", "learn", "phrases", "stats", "medical"];
const navOf = { medical: "home", learn: "more", phrases: "home", stats: "more", offline: "more", settings: "more", about: "more", social: "more", image: "home", files: "home", talk: "home" };
function route() {
  var _a, _b, _c;
  const name = location.hash.replace(/^#\/?/, "").split("?")[0] || "home";
  const p = pages.includes(name) ? name : "home";
  $$(".page").forEach((s) => s.classList.toggle("active", s.dataset.page === p));
  $$(".nav a").forEach((a) => a.classList.toggle("on", a.dataset.nav === (navOf[p] || p)));
  $("#backBtn").hidden = p === "home";
  window.scrollTo({ top: 0 });
  if (p === "home") {
    renderRecent();
    renderWod();
  }
  document.body.classList.toggle("talk-mode", p === "talk");
  if (p !== "talk") stopListen();
  (_a = $("#seoInfo")) == null ? void 0 : _a.classList.toggle("hide", p !== "home");
  (_c = (_b = { search: renderSearch, saved: renderSaved, history: renderHistory, offline: renderOffline, settings: renderSettings, about: renderAbout, social: renderSocial, more: renderMore })[p]) == null ? void 0 : _c.call(_b);
  try {
    EX.onRoute(p);
  } catch (e) {
    console.error(e);
  }
}
let navCount = 0;
$("#backBtn").addEventListener("click", () => {
  if (navCount > 0) {
    navCount -= 2;
    history.back();
  } else location.hash = "#/";
});
window.addEventListener("hashchange", () => {
  navCount++;
  route();
});
const go = (h) => {
  location.hash = h;
};
const input = $("#input"), output = $("#output");
let current = null;
let token = 0, autoT, histT, statT, acT;
function hideAC() {
  const el = $("#acList");
  if (el) {
    el.innerHTML = "";
    el.classList.add("hide");
  }
}
function showAC() {
  const el = $("#acList");
  if (!el) return;
  const t = input.value.trim();
  if (!t || t.length > 120) return hideAC();
  const from = detectLang(t) || S.from;
  let list = [];
  try {
    list = autocomplete(t, from, 6);
  } catch (e) {
    console.error(e);
  }
  if (!list.length || list.length === 1 && list[0].exact) return hideAC();
  const KN = { word: "كلمة", phrase: "جملة", term: "مصطلح", name: "اسم" };
  el.innerHTML = `<div class="ac-h">${icon("search", "sm")} اقتراحات من القاموس والكتب</div>` + list.map((a, i) => `<div class="ac-i" data-i="${i}" role="button" tabindex="0">
      <div class="ac-txt"><div class="ac-s" dir="auto">${highlight(a.src, t)}</div><div class="ac-t" dir="auto">${esc(a.tr)}</div><small>${a.mine ? "كلماتي" : KN[a.kind] || ""}${a.book && a.kind === "phrase" ? " · " + esc(a.book) : ""}</small></div>
      ${sayBtn(a.src)}${sayBtn(a.tr, "tr")}</div>`).join("");
  el.classList.remove("hide");
  bindSay(el);
  $$(".ac-i", el).forEach((d) => d.onclick = () => {
    const a = list[+d.dataset.i];
    input.value = a.src;
    updateCount();
    hideAC();
    translate(true);
  });
}
document.addEventListener("click", (e) => {
  if (!e.target.closest("#acList") && e.target !== input) hideAC();
});
input.addEventListener("keydown", (e) => {
  if (e.key === "Escape") hideAC();
});
function setFrom(lang) {
  var _a;
  S.from = lang;
  saveSettings();
  $("#fromLang").textContent = lang === "ar" ? "العربية" : "English";
  $("#toLang").textContent = lang === "ar" ? "English" : "العربية";
  input.dir = lang === "ar" ? "rtl" : "ltr";
  (_a = $("#tashkeelIn")) == null ? void 0 : _a.classList.toggle("hide", lang !== "ar");
  input.placeholder = lang === "ar" ? "اكتب النص بالعربية..." : "Type English text...";
}
function setVariant(v) {
  S.variant = v;
  saveSettings();
  $$("#variantSeg button").forEach((b) => b.classList.toggle("on", b.dataset.v === v));
  $("#variantSeg").style.visibility = S.from === "ar" ? "visible" : "hidden";
  if (current) renderOutput(current);
}
$$("#variantSeg button").forEach((b) => b.addEventListener("click", () => setVariant(b.dataset.v)));
["#fromLang", "#toLang"].forEach((id) => $(id).addEventListener("click", () => $("#swapBtn").click()));
$("#swapBtn").addEventListener("click", () => {
  const sw = $("#swapBtn");
  sw.classList.toggle("spin");
  const out = current ? current.from === "ar" ? S.variant === "uk" ? current.uk : current.us : current.ar : "";
  setFrom(S.from === "ar" ? "en" : "ar");
  setVariant(S.variant);
  if (out) {
    input.value = out;
    updateCount();
    translate();
  }
});
function updateCount() {
  $("#count").textContent = `${input.value.length} / 5000`;
  $("#clearBtn").classList.toggle("hide", !input.value);
}
input.addEventListener("input", () => {
  updateCount();
  $("#clearBtn").classList.toggle("hide", !input.value);
  const l = detectLang(input.value);
  if (l && l !== S.from) {
    setFrom(l);
    setVariant(S.variant);
  }
  clearTimeout(autoT);
  clearTimeout(acT);
  if (!input.value.trim()) {
    hideAC();
    return resetOutput();
  }
  acT = setTimeout(showAC, 90);
  clearTimeout(learnT);
  if (S.autoTranslate) autoT = setTimeout(translate, 650);
});
input.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) translate();
});
$("#translateBtn").addEventListener("click", () => translate(true));
$("#clearBtn").addEventListener("click", () => {
  input.value = "";
  updateCount();
  resetOutput();
  input.focus();
});
$("#pasteBtn").addEventListener("click", async () => {
  try {
    const t = await navigator.clipboard.readText();
    input.value = t;
    input.dispatchEvent(new Event("input"));
  } catch (e) {
    toast("اسمح بالوصول للحافظة أو الصق يدويا");
  }
});
$("#speakIn").addEventListener("click", () => speak(input.value, S.from === "ar" ? "ar" : S.variant === "uk" ? "uk" : "us"));
$("#speakOut").addEventListener("click", () => {
  if (!current) return;
  if (current.from === "ar") speak(S.variant === "uk" ? current.uk : current.us, S.variant === "uk" ? "uk" : "us");
  else speak(current.ar, "ar");
});
$("#copyBtn").addEventListener("click", () => current && copy(outText(current)));
$("#shareBtn").addEventListener("click", async () => {
  if (!current) return;
  const text = `${current.src}
— ${outText(current)}

${CONFIG.siteName || "مترجم أبو إياد"}: ${EX.shareLink(current.src, current.from)}`;
  if (navigator.share) {
    try {
      await navigator.share({ text });
    } catch (e) {
    }
  } else copy(text);
});
$("#favBtn").addEventListener("click", toggleFav);
function outText(r) {
  if (r.from === "en") return r.ar;
  if (S.variant === "us") return r.us;
  if (S.variant === "uk") return r.uk;
  return r.us === r.uk ? r.us : `🇺🇸 ${r.us}
🇬🇧 ${r.uk}`;
}
function resetOutput() {
  var _a;
  current = null;
  output.innerHTML = "";
  $("#outArea").classList.add("hide");
  $("#alts").innerHTML = "";
  $("#srcBadge").innerHTML = "";
  setFavIcon(false);
  (_a = $("#examples")) == null ? void 0 : _a.classList.add("hide");
}
function cap(s) {
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}
async function translateCore(text, from, { onAI } = {}) {
  const dir = from === "ar" ? "ar-en" : "en-ar";
  const fromHits = (hits2, base) => {
    var _a;
    const r = { src: text, from, source: "dict", alts: [], base, pron: (_a = hits2.find((h) => h.pron && (from === "ar" || normEn(stripTo(h.en)) === normEn(text)))) == null ? void 0 : _a.pron };
    if (from === "ar") {
      const e = hits2[0];
      r.us = convert(e.en, "us");
      r.uk = e.uk || convert(e.en, "uk");
      r.alts = [.../* @__PURE__ */ new Set([...e.alt || [], ...hits2.slice(1).map((h) => h.en)])];
    } else {
      const ars = [...new Set(hits2.map((h) => h.ar))];
      r.ar = ars[0];
      r.alts = ars.slice(1);
    }
    return r;
  };
  const mine = CORR[corrKey(text, from)];
  if (mine) {
    const r = { src: text, from, source: "mine", alts: [] };
    if (from === "ar") {
      r.us = convert(mine, "us");
      r.uk = convert(mine, "uk");
    } else r.ar = mine;
    return r;
  }
  const hits = lookup(text, from);
  if (hits.length) return fromHits(hits);
  const msa = from === "ar" ? toMSA(text, knownAr) : text;
  if (msa !== text) {
    const h2 = lookup(msa, "ar");
    if (h2.length) {
      const r = fromHits(h2);
      r.src = text;
      r.msa = msa;
      return r;
    }
  }
  if (nmtMaybeInstalled(dir)) {
    onAI == null ? void 0 : onAI();
    try {
      const out = await translateNMT(dir, from === "en" ? convert(text, "us") : msa);
      if (out) {
        const r = { src: text, from, source: "nmt", alts: [], msa: msa !== text ? msa : void 0 };
        if (from === "ar") {
          r.us = cap(convert(out, "us"));
          r.uk = cap(convert(out, "uk"));
        } else r.ar = out;
        const st0 = !/\s/.test(text.trim()) ? lookupStem(msa, from) : null;
        if (st0) r.alts = [...new Set(st0.hits.map((h) => from === "ar" ? h.en : h.ar))].filter((a) => a && a.toLowerCase() !== out.toLowerCase()).slice(0, 6);
        return r;
      }
    } catch (e) {
      console.error("NMT", e);
      nmtFailed[dir] = true;
    }
  }
  if (!engine.ready[dir] && !isInstalled(dir) && !isLoading(dir) && navigator.onLine && (nmtFailed[dir] || !nmtMaybeInstalled(dir) && !dlRunning)) startBackup(dir);
  const aiReady = engine.ready[dir] || isInstalled(dir) || isLoading(dir);
  const st = lookupStem(msa, from);
  if (st && !aiReady) return fromHits(st.hits, st.base);
  if (aiReady) {
    onAI == null ? void 0 : onAI();
    try {
      if (!engine.ready[dir]) await install(dir);
      const out = await translateAI(dir, from === "en" ? convert(text, "us") : msa, { beams: BEAMS[S.quality] || 2 });
      const r = { src: text, from, source: "ai", alts: [], msa: msa !== text ? msa : void 0 };
      if (from === "ar") {
        r.us = convert(out, "us");
        r.uk = convert(out, "uk");
      } else r.ar = out;
      return r;
    } catch (e) {
      console.error(e);
      if (st) return fromHits(st.hits, st.base);
      return noNeural(text, msa, from, dir, true);
    }
  }
  return noNeural(text, msa, from, dir, false);
}
const nmtFailed = {};
function noNeural(text, msa, from, dir, failed) {
  const r = basic(msa, from);
  r.src = text;
  if (msa !== text) r.msa = msa;
  if (failed) r.aiFailed = true;
  const words = (from === "ar" ? normAr(msa) : normEn(msa)).split(" ").filter(Boolean).length;
  if (words >= 3 || r.unknown) {
    r.pending = true;
    r.approx = from === "ar" ? r.us : r.ar;
    r.dir = dir;
  }
  return r;
}
function startBackup(dir) {
  install(dir).then(() => {
    toast("المحرك العصبي الاحتياطي جاهز ✓", 2500);
    if ((current == null ? void 0 : current.pending) && current.dir === dir) translate(true);
  }).catch((e) => console.warn("backup engine", e));
}
function neuralStatus(dir) {
  var _a;
  const p = (_a = engine.progress[dir]) == null ? void 0 : _a.pct;
  if (isLoading(dir)) return `جاري تجهيز المحرك العصبي الاحتياطي على جهازك... ${p || 0}%`;
  if (dlRunning && DL.current === "engine") return `جاري تنزيل محرك الترجمة العصبية... ${DL.overall || 0}%`;
  if (!navigator.onLine) return "المحرك العصبي يحتاج إنترنت مرة واحدة فقط ليتنزّل، ثم يعمل بدون إنترنت.";
  return "جاري تجهيز محرك الترجمة العصبية...";
}
let dictReady = Promise.resolve();
async function translate(explicit = false) {
  const text = input.value.trim();
  if (!text) return resetOutput();
  await dictReady;
  const from = detectLang(text) || S.from;
  if (from !== S.from) {
    setFrom(from);
    setVariant(S.variant);
  }
  const dir = from === "ar" ? "ar-en" : "en-ar";
  const my = ++token;
  if (explicit) hideAC();
  const r = await translateCore(text, from, { onAI: () => {
    $("#outArea").classList.remove("hide");
    output.innerHTML = `<span class="ph"><span class="spinner"></span> جاري الترجمة الذكية...</span>`;
  } });
  if (my !== token) return;
  if (r.aiFailed) toast("تعذر تشغيل المحرك الذكي، استخدمت الترجمة الأساسية", 3e3);
  if (r.source !== "dict" && r.source !== "mine" && /\s/.test(text)) {
    try {
      r.near = nearSentences(text, from, 5);
    } catch (e) {
      console.error(e);
    }
  }
  current = r;
  renderOutput(r);
  showEngineHint(r.source === "basic" && !r.pending && !isLoading(dir) ? dir : null);
  clearTimeout(histT);
  clearTimeout(statT);
  statT = setTimeout(() => EX.onTranslate(), explicit ? 0 : 2500);
  if (r.source === "nmt" && S.autoLearn !== false) histT2(r, explicit);
  if (S.saveHistory && !r.pending) histT = setTimeout(() => addHistory({ src: r.src, from: r.from, us: r.us, uk: r.uk, ar: r.ar, source: r.source }).then(renderRecent), explicit ? 0 : 2500);
}
let LEARNED = {}, learnT;
async function loadLearned() {
  LEARNED = await db.get("kv", "learned") || {};
}
const saveLearned = () => db.put("kv", LEARNED, "learned");
function userEntry(src, from, tr, mine) {
  const ar = from === "ar" ? src : tr, en = from === "ar" ? tr : src;
  return { ar, en, kind: /\s/.test(src.trim()) ? "phrase" : "word", cat: mine ? "تصحيحاتي" : "كلمات وجمل أضيفت تلقائيا", user: true, id: "user#" + (mine ? "c:" : "l:") + from + ":" + src };
}
function refreshUserEntries() {
  const list = [];
  for (const [k, v] of Object.entries(LEARNED)) if (!CORR[k]) list.push(userEntry(v.src, v.from, v.tr, false));
  for (const [k, tr] of Object.entries(CORR)) {
    const i = k.indexOf("|");
    list.push(userEntry(k.slice(i + 1), k.slice(0, i), tr, true));
  }
  setUserEntries(list);
}
function histT2(r, explicit) {
  clearTimeout(learnT);
  learnT = setTimeout(async () => {
    const src = r.src.trim(), tr = r.from === "ar" ? r.us : r.ar;
    if (!src || !tr || src.length > 220 || src.split(/\s+/).length > 14) return;
    const k = corrKey(src, r.from);
    if (LEARNED[k] || CORR[k]) return;
    LEARNED[k] = { src, from: r.from, tr, t: Date.now() };
    await saveLearned();
    addUserEntry(userEntry(src, r.from, tr, false));
  }, explicit ? 600 : 2600);
}
function basic(text, from) {
  const w = wordByWord(text, from, "us");
  const r = { src: text, from, source: "basic", alts: [], unknown: w.unknown };
  if (from === "ar") {
    r.us = cap(convert(w.text, "us"));
    r.uk = cap(convert(w.text, "uk"));
  } else r.ar = w.text;
  return r;
}
function renderOutput(r) {
  var _a, _b, _c;
  $("#outArea").classList.remove("hide");
  const badge = { mine: `<span class="badge dict">${icon("check", "sm")} تصحيحك المحفوظ</span>`, dict: `<span class="badge dict">${icon("db", "sm")} من قاعدة البيانات</span>`, ai: `<span class="badge ai">${icon("cpu", "sm")} ترجمة ذكية على جهازك</span>`, nmt: `<span class="badge ai">${icon("cpu", "sm")} ترجمة عصبية (NMT) على جهازك</span>`, basic: `<span class="badge">${icon("book", "sm")} ترجمة أساسية كلمة بكلمة</span>` }[r.source];
  $("#srcBadge").innerHTML = badge;
  if (r.pending) {
    $("#srcBadge").innerHTML = `<span class="badge">${icon("cpu", "sm")} الترجمة الذكية تتجهز</span>`;
    output.dir = "rtl";
    output.innerHTML = `<div class="pend"><div class="pend-h"><span class="spinner"></span> ${esc(neuralStatus(r.dir))}</div><div class="muted" style="font-size:.85em">لن نعرض ترجمة كلمة بكلمة. شوف تحت الجمل القريبة من الكتب ومعاني الكلمات، وستُترجم الجملة تلقائيا حين يجهز المحرك.</div>${r.approx ? `<details class="pend-approx"><summary>اعرض ترجمة تقريبية مؤقتة</summary><div dir="${r.from === "ar" ? "ltr" : "rtl"}">${esc(r.approx)}</div></details>` : ""}</div>`;
  } else if (r.from === "en") {
    output.dir = "rtl";
    output.innerHTML = esc(r.ar);
  } else {
    output.dir = "ltr";
    if (S.variant === "both" && r.us !== r.uk) {
      output.innerHTML = `<div><div class="var-label"><span class="flag">🇺🇸</span> أمريكي <button class="icon-btn" data-say="us" style="width:30px;height:30px">${icon("volume", "sm")}</button></div>${esc(r.us)}</div>
        <div class="out-var"><div class="var-label"><span class="flag">🇬🇧</span> بريطاني <button class="icon-btn" data-say="uk" style="width:30px;height:30px">${icon("volume", "sm")}</button></div>${esc(r.uk)}</div>`;
    } else {
      const lab = S.variant === "both" ? "🇺🇸 🇬🇧 أمريكي وبريطاني" : S.variant === "uk" ? "🇬🇧 بريطاني" : "🇺🇸 أمريكي";
      output.innerHTML = `<div class="var-label">${lab}</div>${esc(S.variant === "uk" ? r.uk : r.us)}`;
    }
  }
  $$("[data-say]", output).forEach((b) => b.onclick = () => speak(b.dataset.say === "uk" ? r.uk : r.us, b.dataset.say));
  if (!r.kw && r.from && /\s/.test(r.src.trim())) {
    try {
      r.kw = keywords(r.src, r.from, 8, r.from === "ar" ? r.us : r.ar);
    } catch (e) {
      r.kw = [];
    }
  }
  $("#alts").innerHTML = (r.pron ? `<div class="pron-line">${icon("volume", "sm")} طريقة النطق: <b>${esc(r.pron)}</b> ${sayBtn(r.from === "ar" ? S.variant === "uk" ? r.uk : r.us : r.src)}</div>` : "") + (r.msa ? `<div style="margin-bottom:4px">فهمتها بالفصحى: <b>${esc(r.msa)}</b></div>` : "") + (r.base ? `<div style="margin-bottom:4px">أصل الكلمة: <b>${esc(r.base)}</b></div>` : "") + (((_a = r.alts) == null ? void 0 : _a.length) ? "معانٍ أخرى: " + r.alts.slice(0, 8).map((a) => `<span class="alt-c" data-say-t="${esc(a)}">${esc(a)} ${icon("speaker", "sm")}</span>`).join("") : "") + (((_b = r.kw) == null ? void 0 : _b.length) ? `<div class="kw"><div class="near-h">${icon("bulb", "sm")} كلمات مفتاحية</div>${r.kw.map((k) => `<span class="kw-c"><b dir="auto">${esc(k.src)}</b> <i dir="auto">${esc(k.tr)}</i> ${sayBtn(k.src)}${sayBtn(k.tr, "tr")}</span>`).join("")}</div>` : "");
  if ((_c = r.near) == null ? void 0 : _c.length) {
    $("#alts").insertAdjacentHTML("beforeend", `<div class="near"><div class="near-h">${icon("book", "sm")} جمل قريبة من الكتب</div>${r.near.map((n, i) => `<div class="near-i" role="button" tabindex="0" data-n="${i}"><div class="near-s" dir="${r.from === "ar" ? "rtl" : "ltr"}">${esc(n.src)}</div><div class="near-t" dir="${r.from === "ar" ? "ltr" : "rtl"}">${esc(n.tr)}</div>${n.book ? `<small>${esc(n.book)}</small>` : ""}<span class="near-say">${sayBtn(n.src)}${sayBtn(n.tr, "tr")}</span></div>`).join("")}</div>`);
    $$("#alts .near-i").forEach((b) => b.onclick = () => {
      const n = r.near[+b.dataset.n];
      input.value = n.src;
      updateCount();
      translate(true);
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
  }
  bindSay($("#alts"));
  $$("#alts .kw-c b").forEach((b) => b.onclick = () => openInTranslator(b.textContent, detectLang(b.textContent) || "ar"));
  db.get("favorites", favKey(r.src, r.from)).then((f) => setFavIcon(!!f));
  try {
    EX.afterRender(r);
  } catch (e) {
    console.error(e);
  }
}
function setFavIcon(on) {
  $("#favBtn").classList.toggle("on", on);
  $("#favBtn use").setAttribute("href", on ? "#i-star-f" : "#i-star");
}
async function toggleFav() {
  if (!current) return;
  const k = favKey(current.src, current.from);
  if (await db.get("favorites", k)) {
    await db.del("favorites", k);
    setFavIcon(false);
    toast("أزيلت من المحفوظات");
  } else {
    await db.put("favorites", { key: k, src: current.src, from: current.from, us: current.us, uk: current.uk, ar: current.ar, t: Date.now() });
    setFavIcon(true);
    toast("حُفظت في المحفوظات ⭐");
  }
}
function showEngineHint(dir) {
  const el = $("#engineHint");
  if (!dir) return el.classList.add("hide");
  el.classList.remove("hide");
  el.innerHTML = `<div class="row" style="gap:12px;align-items:flex-start">${icon("cpu", "lg")}<div style="flex:1"><b>هذه ترجمة أساسية كلمة بكلمة</b><div class="muted" style="font-size:.88em">للترجمة الصحيحة للجمل يلزم محرك الترجمة العصبية (NMT) — حوالي ${Math.round(MODEL_MB * 2)} ميغابايت مرة واحدة، ثم يعمل بدون إنترنت.</div><div class="row" style="margin-top:8px"><button class="btn" id="hintInstall">${icon("download", "sm")} تنزيل المحرك الآن</button><button class="btn ghost" id="hintDiag">${icon("info", "sm")} فحص المشكلة</button></div></div></div>`;
  $("#hintInstall").onclick = () => openDownload();
  $("#hintDiag").onclick = () => openDiagnose();
}
function openInTranslator(text, from) {
  go("#/");
  input.value = text;
  updateCount();
  setFrom(from);
  setVariant(S.variant);
  translate();
}
let phraseCat = null;
function renderPhrases() {
  const cats = [...new Set(dict.entries.filter((e) => e.kind === "phrase" && (!e.src || e.src === "tatoeba")).map((e) => e.cat))];
  if (!phraseCat) phraseCat = cats[0];
  $("#phraseCats").innerHTML = cats.map((c) => `<button class="chip ${c === phraseCat ? "on" : ""}" data-c="${esc(c)}">${esc(c)}</button>`).join("");
  $$("#phraseCats .chip").forEach((b) => b.onclick = () => {
    phraseCat = b.dataset.c;
    renderPhrases();
  });
  let list = dict.entries.filter((e) => e.kind === "phrase" && e.cat === phraseCat);
  if (list.length > 12) {
    const st = Math.floor(Math.random() * (list.length - 12));
    list = list[0].src ? list.slice(st, st + 12) : list.slice(0, 12);
  }
  renderEntries($("#phraseList"), list);
}
function entryHTML(e, q = "") {
  const uk = e.uk ? ` <span class="uk">· 🇬🇧 ${esc(e.uk)}</span>` : "";
  return `<div class="item" data-id="${esc(e.id)}">
    <div class="txt"><div class="a">${highlight(e.ar, q)}</div><div class="e">${highlight(e.en, q)}${uk}</div><div class="meta">${e.pron && e.pron !== e.ar ? `النطق: <b>${esc(e.pron)}</b> · ` : ""}${esc(e.cat)}${e.dict ? " · " + esc(e.dict) : ""}${e.def ? ` · <span dir="ltr">${esc(e.def)}</span>` : ""}</div></div>
    <button class="icon-btn" data-act="say-ar" title="نطق عربي">${icon("speaker", "sm")}</button>
    <button class="icon-btn" data-act="say-en" title="نطق إنجليزي">${icon("volume", "sm")}</button>
    <button class="icon-btn" data-act="fav" title="حفظ">${icon("star", "sm")}</button></div>`;
}
function renderEntries(el, list, q = "") {
  el.innerHTML = list.map((e) => entryHTML(e, q)).join("");
  const byId = new Map(list.map((e) => [e.id, e]));
  $$(".item", el).forEach((it) => {
    const e = byId.get(it.dataset.id);
    $(".txt", it).onclick = () => openInTranslator(e.ar, "ar");
    $("[data-act=say-ar]", it).onclick = () => speak(e.ar, "ar");
    $("[data-act=say-en]", it).onclick = () => speak(S.variant === "uk" && e.uk ? e.uk : stripTo(e.en), S.variant === "uk" ? "uk" : "us");
    const fb = $("[data-act=fav]", it);
    const k = favKey(e.ar, "ar");
    db.get("favorites", k).then((f) => {
      if (f) {
        fb.classList.add("on");
        $("use", fb).setAttribute("href", "#i-star-f");
      }
    });
    fb.onclick = async () => {
      if (await db.get("favorites", k)) {
        await db.del("favorites", k);
        fb.classList.remove("on");
        $("use", fb).setAttribute("href", "#i-star");
      } else {
        await db.put("favorites", { key: k, src: e.ar, from: "ar", us: e.en, uk: e.uk || convert(e.en, "uk"), t: Date.now() });
        fb.classList.add("on");
        $("use", fb).setAttribute("href", "#i-star-f");
        toast("حُفظت ⭐");
      }
    };
  });
}
let sCat = null, sKind = null, sLimit = 60, sTimer;
const KINDS = [["", "الكل"], ["word", "كلمات"], ["phrase", "جمل وعبارات"], ["term", "مصطلحات متخصصة"], ["name", "أسماء ومدن"]];
function renderSearch() {
  $("#kindChips").innerHTML = KINDS.map(([k, n]) => `<button class="chip ${(sKind || "") === k ? "on" : ""}" data-k="${k}">${n} (${(k ? dict.entries.filter((e) => e.kind === k).length : dict.entries.length).toLocaleString("ar")})</button>`).join("");
  $$("#kindChips .chip").forEach((b) => b.onclick = () => {
    sKind = b.dataset.k || null;
    sCat = null;
    sLimit = 60;
    renderSearch();
  });
  const tp = (CONFIG.packs || []).find((p) => p.id === "terms");
  $("#packHint").innerHTML = tp && !S.packs.includes("terms") ? `<div class="install-card" style="margin:8px 0 4px"><svg class="ico lg" style="color:var(--primary)"><use href="#i-db"/></svg><div class="body"><b>${esc(tp.name)}: ${tp.count.toLocaleString("ar")} مصطلح إضافي</b><small>${esc(tp.desc)} · ${tp.sizeMB} ميغابايت · اختياري</small></div><button class="btn" id="getTerms">تنزيل</button></div>` : "";
  $("#getTerms") && ($("#getTerms").onclick = () => openDownload());
  const cats = sKind ? [...new Set(dict.entries.filter((e) => e.kind === sKind).map((e) => e.cat))].map((n) => dict.cats.find((c) => c.name === n)) : dict.cats;
  $("#catChips").innerHTML = `<button class="chip ${!sCat ? "on" : ""}" data-c="">كل الفئات</button>` + cats.map((c) => `<button class="chip ${c.name === sCat ? "on" : ""}" data-c="${esc(c.name)}">${esc(c.name)} (${c.count.toLocaleString("ar")})</button>`).join("");
  $$("#catChips .chip").forEach((b) => b.onclick = () => {
    sCat = b.dataset.c || null;
    sLimit = 60;
    renderSearch();
  });
  runSearch();
}
function runSearch() {
  const q = $("#q").value.trim();
  const { results, q: nq } = search(q, { cat: sCat, kind: sKind });
  const shown = results.slice(0, sLimit).map((r) => r.e);
  renderEntries($("#results"), shown, q ? detectLang(q) === "ar" ? q : q : "");
  $("#moreBtn").classList.toggle("hide", results.length <= sLimit);
  if (q && !results.length) {
    const s = suggest(q);
    $("#results").innerHTML = `<div class="empty">${icon("search")}<div>لا توجد نتائج لـ "${esc(q)}"</div>${s ? `<div style="margin-top:8px">هل تقصد: <a href="#" id="didYou">${esc(detectLang(q) === "ar" ? s.ar : s.en)}</a>؟</div>` : ""}<button class="btn" style="margin-top:12px" id="trInstead">ترجمها في المترجم</button></div>`;
    $("#didYou") && ($("#didYou").onclick = (ev) => {
      ev.preventDefault();
      $("#q").value = detectLang(q) === "ar" ? s.ar : s.en;
      runSearch();
    });
    $("#trInstead").onclick = () => openInTranslator(q, detectLang(q) || "ar");
  }
  $("#qInfo").textContent = q ? `${results.length.toLocaleString("ar")} نتيجة` : `تصفح ${results.length.toLocaleString("ar")} مدخل${sCat ? " في " + sCat : ""}`;
}
$("#q").addEventListener("input", () => {
  clearTimeout(sTimer);
  sLimit = 60;
  sTimer = setTimeout(runSearch, 120);
});
$("#qClear").addEventListener("click", () => {
  $("#q").value = "";
  runSearch();
  $("#q").focus();
});
$("#moreBtn").addEventListener("click", () => {
  sLimit += 60;
  runSearch();
});
function recordHTML(o, q) {
  var _a;
  const res = o.from === "en" ? o.ar : S.variant === "uk" ? o.uk : o.us;
  return `<div class="item" data-k="${esc((_a = o.key) != null ? _a : o.id)}">
    <div class="txt"><div class="a" dir="auto">${highlight(o.src, q)}</div><div dir="auto" class="muted">${highlight(res || "", q)}</div><div class="meta">${o.from === "ar" ? "عربي ← إنجليزي" : "إنجليزي ← عربي"} · ${fmtDate(o.t)}</div></div>
    <button class="icon-btn" data-act="say" title="استمع">${icon("speaker", "sm")}</button>
    <button class="icon-btn" data-act="copy" title="نسخ">${icon("copy", "sm")}</button>
    <button class="icon-btn" data-act="del" title="حذف">${icon("trash", "sm")}</button></div>`;
}
function bindRecords(el, list, store, rerender) {
  const m = new Map(list.map((o) => {
    var _a;
    return [String((_a = o.key) != null ? _a : o.id), o];
  }));
  $$(".item", el).forEach((it) => {
    const o = m.get(it.dataset.k);
    const res = o.from === "en" ? o.ar : S.variant === "uk" ? o.uk : o.us;
    $(".txt", it).onclick = () => openInTranslator(o.src, o.from);
    $("[data-act=say]", it).onclick = () => speak(res, o.from === "en" ? "ar" : S.variant === "uk" ? "uk" : "us");
    $("[data-act=copy]", it).onclick = () => copy(res);
    $("[data-act=del]", it).onclick = async () => {
      var _a;
      await db.del(store, (_a = o.key) != null ? _a : o.id);
      rerender();
    };
  });
}
function filt(list, q) {
  if (!q) return list;
  const a = normAr(q), e = normEn(q);
  return list.filter((o) => [o.src, o.us, o.uk, o.ar].some((x) => x && (normAr(x).includes(a) || normEn(x).includes(e))));
}
async function renderSaved() {
  const q = $("#savedQ").value.trim();
  const list = filt((await db.all("favorites")).sort((a, b) => b.t - a.t), q);
  const el = $("#savedList");
  if (!list.length) {
    el.innerHTML = `<div class="empty">${icon("star")}<div>${q ? "لا نتائج" : "لا توجد محفوظات بعد. اضغط ⭐ بجانب أي ترجمة لحفظها."}</div></div>`;
    return;
  }
  el.innerHTML = list.map((o) => recordHTML(o, q)).join("");
  bindRecords(el, list, "favorites", renderSaved);
}
async function renderHistory() {
  const q = $("#histQ").value.trim();
  const list = filt((await db.all("history")).sort((a, b) => b.t - a.t), q).slice(0, 300);
  const el = $("#histList");
  if (!list.length) {
    el.innerHTML = `<div class="empty">${icon("clock")}<div>${q ? "لا نتائج" : "السجل فارغ"}</div></div>`;
    return;
  }
  el.innerHTML = list.map((o) => recordHTML(o, q)).join("");
  bindRecords(el, list, "history", renderHistory);
}
$("#savedQ").addEventListener("input", renderSaved);
$("#histQ").addEventListener("input", renderHistory);
$("#clearHist").addEventListener("click", () => {
  modal(`<h3 style="margin-top:0">مسح السجل؟</h3><p class="muted">سيتم حذف جميع الترجمات من السجل. المحفوظات لن تُحذف.</p><div class="row"><button class="btn danger" id="okClear">مسح</button><button class="btn ghost" data-close>إلغاء</button></div>`);
  $("#okClear").onclick = async () => {
    await db.clear("history");
    closeModal();
    renderHistory();
    toast("تم مسح السجل");
  };
});
function renderMore() {
  $("#dbCount").textContent = `${dict.entries.length.toLocaleString("ar")} كلمة وجملة ومصطلح`;
}
const DIRS = { "ar-en": "عربي ← إنجليزي", "en-ar": "إنجليزي ← عربي" };
async function renderOffline() {
  var _a, _b, _c;
  const swOk = !!((_a = navigator.serviceWorker) == null ? void 0 : _a.controller);
  let est = "";
  try {
    const e = await navigator.storage.estimate();
    est = `المساحة المستخدمة: ${(e.usage / 1048576).toFixed(0)} ميغابايت من ${(e.quota / 1073741824).toFixed(1)} غيغابايت متاحة`;
  } catch (e) {
  }
  let persisted = false;
  try {
    persisted = await ((_c = (_b = navigator.storage) == null ? void 0 : _b.persisted) == null ? void 0 : _c.call(_b));
  } catch (e) {
  }
  $("#offlineCard").innerHTML = `
    ${stat(swOk, "ملفات التطبيق", swOk ? "محفوظة على جهازك — التطبيق يفتح بدون إنترنت" : "تُحفظ تلقائيا بعد أول تحميل (أعد فتح الصفحة مرة)")}
    ${stat(dict.entries.length > 0, "قواعد البيانات", `${dict.meta.length} ملفات · ${dict.entries.length.toLocaleString("ar")} مدخل محفوظ للعمل بدون إنترنت`)}
    ${(CONFIG.packs || []).map((p) => {
    var _a2;
    return S.packs.includes(p.id) ? stat(true, p.name, `${p.count.toLocaleString("ar")} مدخل إضافي محفوظ على جهازك`, ((_a2 = CONFIG.autoInstall) == null ? void 0 : _a2.enabled) ? "" : `<button class="btn ghost" data-rmpack="${p.id}" style="margin-top:6px">${icon("trash", "sm")} إزالة</button>`) : stat(false, p.name, `اختياري: ${p.count.toLocaleString("ar")} مدخل (${p.sizeMB} ميغابايت)`, `<button class="btn ghost" data-getpack="${p.id}" style="margin-top:6px">${icon("download", "sm")} تنزيل</button>`);
  }).join("")}
    ${stat(true, "السجل والمحفوظات", "تُحفظ على جهازك دائما")}
    ${(() => {
    const sa = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
    return stat(sa, "التطبيق مثبّت على الجهاز", sa ? "ممتاز — هذا يحمي ملفاتك من الحذف التلقائي" : "ثبّته على الشاشة الرئيسية لحماية ملفاتك لفترة طويلة", sa ? "" : `<button class="btn ghost" id="instFromOff" style="margin-top:6px">${icon("install", "sm")} تثبيت التطبيق</button>`);
  })()}
    ${stat(persisted, "التخزين الدائم", persisted ? "مفعّل — لن يحذف المتصفح البيانات" : "غير مفعّل بعد", persisted ? "" : `<button class="btn ghost" id="persistBtn" style="margin-top:6px">تفعيل</button>`)}
    <p class="muted" style="font-size:.8em;margin:8px 0 0">${est}</p>`;
  $("#instFromOff") && ($("#instFromOff").onclick = promptInstall);
  $$("[data-getpack]").forEach((b) => b.onclick = () => openDownload());
  $$("[data-rmpack]").forEach((b) => b.onclick = async () => {
    const id = b.dataset.rmpack, p = CONFIG.packs.find((x) => x.id === id);
    S.packs = S.packs.filter((x) => x !== id);
    saveSettings();
    setWanted(wanted().filter((x) => x !== id));
    try {
      const c = await caches.open("abu-ayad-data");
      for (const f of p.files) await c.delete(new URL(f, location.href).href);
    } catch (e) {
    }
    await reloadData();
    toast("تمت الإزالة");
    renderOffline();
  });
  $("#persistBtn") && ($("#persistBtn").onclick = async () => {
    const ok = await persist();
    toast(ok ? "تم تفعيل التخزين الدائم ✓" : "المتصفح لم يسمح بذلك — ثبّت التطبيق على الشاشة الرئيسية");
    renderOffline();
  });
  renderEngineCard();
  renderBuiltinVoices();
  renderToolsCard();
  renderVoiceCard();
}
const VK = { ar: "الصوت العربي", us: "الإنجليزي الأمريكي 🇺🇸", uk: "الإنجليزي البريطاني 🇬🇧" };
const voiceLoading = {};
async function renderBuiltinVoices() {
  const el = $("#builtinVoiceCard");
  if (!el) return;
  await refreshInstalled();
  el.innerHTML = `<p class="muted" style="margin-top:0;font-size:.88em">أصوات طبيعية تعمل داخل التطبيق بدون إنترنت وبنفس الجودة على كل الأجهزة. كل صوت حوالي ${VOICE_MB} ميغابايت ويُحمَّل مرة واحدة.</p>` + Object.keys(VK).map((k) => {
    var _a;
    const inst = hasVoice(k), ld = voiceLoading[k];
    return `<div class="stat ${inst ? "ok" : "warn"}" data-v="${k}"><div class="dot">${icon(inst ? "check" : "volume", "sm")}</div><div class="body"><b>${VK[k]}</b><small>${inst ? "مثبّت ويعمل بدون إنترنت" : ld != null ? `جاري التحميل... ${ld}%` : "غير مثبّت"}</small>${ld != null ? `<div class="progress"><i style="width:${ld}%"></i></div>` : ""}</div>
      ${inst ? `<button class="btn ghost" data-try="${k}">${icon("speaker", "sm")}</button>${((_a = CONFIG.autoInstall) == null ? void 0 : _a.enabled) ? "" : `<button class="btn ghost" data-vrm="${k}">${icon("trash", "sm")}</button>`}` : ld != null ? "" : `<button class="btn" data-vin="${k}">${icon("download", "sm")} تثبيت</button>`}</div>`;
  }).join("");
  $$("[data-vin]", el).forEach((b) => b.onclick = async () => {
    const k = b.dataset.vin;
    if (!navigator.onLine) return toast("تحتاج إنترنت لتحميل الصوت أول مرة");
    voiceLoading[k] = 0;
    renderBuiltinVoices();
    try {
      await installVoice(k, (pct) => {
        voiceLoading[k] = pct;
        const row = $(`#builtinVoiceCard [data-v="${k}"]`);
        if (row) {
          const bar = $(".progress i", row);
          if (bar) bar.style.width = pct + "%";
          $("small", row).textContent = `جاري التحميل... ${pct}%`;
        }
      });
      toast(`تم تثبيت ${VK[k]} ✓`);
    } catch (e) {
      console.error(e);
      toast("فشل تحميل الصوت: " + e.message, 4e3);
    }
    delete voiceLoading[k];
    renderBuiltinVoices();
  });
  $$("[data-vrm]", el).forEach((b) => b.onclick = async () => {
    await removeVoice(b.dataset.vrm);
    toast("تمت الإزالة");
    renderBuiltinVoices();
  });
  $$("[data-try]", el).forEach((b) => b.onclick = () => {
    const k = b.dataset.try;
    b.innerHTML = '<span class="spinner"></span>';
    speakBuiltIn(k === "ar" ? "مرحبا بك في مترجم أبو إياد" : "Welcome to Abu Iyad Translator", k, S.rate).catch((e) => toast("تعذر التشغيل: " + e.message)).finally(() => b.innerHTML = icon("speaker", "sm"));
  });
}
const TOOL_FILES = [
  "lib/ocr/tesseract.esm.min.js",
  "lib/ocr/worker.min.js",
  "lib/ocr/tesseract-core-simd-lstm.wasm.js",
  "lib/ocr/tesseract-core-lstm.wasm.js",
  "lib/ocr/ara.traineddata.gz",
  "lib/ocr/eng.traineddata.gz",
  "lib/files/pdf.min.mjs",
  "lib/files/pdf.worker.min.mjs",
  "lib/files/mammoth.browser.min.js",
  "lib/files/jszip.min.js"
];
async function toolsCached() {
  try {
    const c = await caches.open("abu-ayad-lib");
    const k = (await c.keys()).map((r) => new URL(r.url).pathname);
    return TOOL_FILES.every((f) => k.some((p) => p.endsWith(f)));
  } catch (e) {
    return false;
  }
}
async function renderToolsCard() {
  const el = $("#toolsCard");
  if (!el) return;
  const ok = await toolsCached();
  el.innerHTML = stat(ok, "قراءة الصور وترجمة الملفات", ok ? "جاهزة وتعمل بدون إنترنت" : "تُحمَّل تلقائيا عند أول استخدام، أو حمّلها الآن (حوالي 15 ميغابايت)", ok ? "" : `<button class="btn ghost" id="prefetchTools" style="margin-top:6px">${icon("download", "sm")} تحميل الآن</button>`);
  $("#prefetchTools") && ($("#prefetchTools").onclick = async (ev) => {
    const b = ev.currentTarget;
    b.disabled = true;
    b.innerHTML = '<span class="spinner"></span> جاري التحميل...';
    try {
      for (const f of TOOL_FILES) await fetch(f);
      toast("أدوات الصور والملفات جاهزة بدون إنترنت ✓");
    } catch (e) {
      toast("تعذر التحميل، تحقق من الإنترنت");
    }
    renderToolsCard();
  });
}
function stat(ok, title, sub, extra = "") {
  return `<div class="stat ${ok ? "ok" : "warn"}"><div class="dot">${icon(ok ? "check" : "info", "sm")}</div><div class="body"><b>${title}</b><small>${sub}</small>${extra}</div></div>`;
}
async function renderEngineCard() {
  var _a;
  const el = $("#engineCard");
  let html = `<p class="muted" style="margin-top:0;font-size:.88em">محرك ترجمة عصبية (Neural Machine Translation) من نوع Transformer — نفس محرك الترجمة المدمج في متصفح Firefox — يعمل داخل جهازك بدون إنترنت. حجمه حوالي ${Math.round(MODEL_MB)} ميغابايت لكل اتجاه، يُنزَّل مرة واحدة فقط.</p>`;
  for (const dir of Object.keys(DIRS)) {
    const inst = await nmtInstalled(dir);
    const loading = dlRunning && DL.current === "engine";
    html += `<div class="stat ${inst ? "ok" : "warn"}" data-dir="${dir}"><div class="dot">${icon(inst ? "check" : "cpu", "sm")}</div><div class="body"><b>${DIRS[dir]}</b>
      <small>${inst ? "مثبّت ويعمل بدون إنترنت" : loading ? "جاري التنزيل…" : "غير مثبّت"}</small></div>
      ${inst ? ((_a = CONFIG.autoInstall) == null ? void 0 : _a.enabled) ? "" : `<button class="btn ghost" data-rm="${dir}">${icon("trash", "sm")} إزالة</button>` : loading ? "" : `<button class="btn" data-in="${dir}">${icon("download", "sm")} تثبيت</button>`}</div>`;
  }
  html += `<button class="btn ghost block" id="diagBtn" style="margin-top:10px">${icon("info", "sm")} فحص محرك الترجمة</button><div id="diagOut"></div>`;
  el.innerHTML = html;
  $("#diagBtn").onclick = runDiagnose;
  $$("[data-in]", el).forEach((b) => b.onclick = () => startInstall());
  $$("[data-rm]", el).forEach((b) => b.onclick = async () => {
    await uninstallNmt();
    toast("تمت الإزالة");
    renderEngineCard();
  });
}
async function runDiagnose() {
  const out = $("#diagOut");
  $("#diagBtn").disabled = true;
  const draw = (R2, done) => {
    out.innerHTML = `<div class="diag">${R2.map((r) => `<div class="dg ${r.ok ? "ok" : "bad"}"><b>${r.ok ? "✓" : "✗"} ${esc(r.t)}</b><small dir="auto">${esc(r.d)}</small></div>`).join("")}${done ? "" : '<div class="muted"><span class="spinner"></span> جاري الفحص…</div>'}</div>` + (done ? `<div class="row" style="margin-top:8px"><button class="btn ghost" id="diagCopy">${icon("copy", "sm")} نسخ التقرير</button>${waNumber() ? `<button class="btn ghost" id="diagWa">${icon("whatsapp", "sm")} إرسال التقرير</button>` : ""}</div>` : "");
  };
  const R = await diagnose((R2) => draw(R2, false));
  draw(R, true);
  $("#diagBtn").disabled = false;
  const text = `تقرير فحص المحرك — ${CONFIG.siteName} ${APP_VERSION}
${location.href.split("#")[0]}

` + R.map((r) => `${r.ok ? "✓" : "✗"} ${r.t}: ${r.d}`).join("\n");
  $("#diagCopy").onclick = () => copy(text);
  $("#diagWa") && ($("#diagWa").onclick = () => window.open(`https://wa.me/${waNumber()}?text=${encodeURIComponent(text)}`, "_blank", "noopener"));
}
function openDiagnose() {
  go("#/offline");
  setTimeout(() => {
    renderEngineCard().then(() => runDiagnose());
  }, 300);
}
async function startInstall() {
  if (!navigator.onLine) return toast("تحتاج اتصالا بالإنترنت لتنزيل المحرك أول مرة");
  persist();
  await runInstall(["engine"]);
  renderEngineCard();
}
let engRaf;
onEngine((ev) => {
  var _a;
  if (ev.type === "progress" && (current == null ? void 0 : current.pending)) {
    const h = $("#output .pend-h");
    if (h) h.innerHTML = `<span class="spinner"></span> ${esc(neuralStatus(current.dir))}`;
  }
  if (ev.type === "progress") {
    cancelAnimationFrame(engRaf);
    engRaf = requestAnimationFrame(() => {
      const row = $(`#engineCard [data-dir="${ev.dir}"]`);
      if (row) {
        const pct = engine.progress[ev.dir].pct;
        const bar = $(".progress i", row);
        if (bar) bar.style.width = pct + "%";
        $("small", row).textContent = `جاري التحميل... ${pct}%`;
      }
      const w = $("#welcomeProg");
      if (w) {
        const v = Object.values(engine.progress);
        const pct = Math.round(v.reduce((a, b) => a + (b.pct || 0), 0) / 2);
        w.style.width = pct + "%";
      }
    });
  }
  if (ev.type === "ready" && ((_a = $(".page.active")) == null ? void 0 : _a.dataset.page) === "offline") renderEngineCard();
});
function renderVoiceCard() {
  const el = $("#voiceCard");
  if (!tts.supported) {
    el.innerHTML = stat(false, "غير مدعوم", "هذا المتصفح لا يدعم النطق الصوتي");
    return;
  }
  const row = (k, name) => {
    const l = tts.list(k), local = l.filter((v) => v.localService);
    return stat(local.length > 0, name, local.length ? `${local.length} صوت محلي يعمل بدون إنترنت: ${esc(local.slice(0, 2).map((v) => v.name).join("، "))}` : l.length ? "يوجد صوت لكنه يحتاج إنترنت" : "لا يوجد صوت على هذا الجهاز");
  };
  el.innerHTML = row("ar", "الصوت العربي") + row("us", "الإنجليزي الأمريكي 🇺🇸") + row("uk", "الإنجليزي البريطاني 🇬🇧") + `<p class="muted" style="font-size:.8em;margin:8px 0 0">النطق يستخدم أصوات جهازك. إذا كان صوت ما غير متوفر بدون إنترنت، ثبّته مرة واحدة من إعدادات الجهاز: <b>أندرويد:</b> الإعدادات ← تحويل النص إلى كلام ← تثبيت بيانات الصوت (العربية والإنجليزية). <b>آيفون:</b> الإعدادات ← تسهيلات الاستخدام ← المحتوى المنطوق ← الأصوات. <b>ويندوز:</b> الإعدادات ← الوقت واللغة ← الكلام ← إضافة أصوات.</p>`;
}
tts.onVoices(() => {
  var _a, _b;
  if (((_a = $(".page.active")) == null ? void 0 : _a.dataset.page) === "offline") renderVoiceCard();
  if (((_b = $(".page.active")) == null ? void 0 : _b.dataset.page) === "settings") fillVoices();
});
function renderSettings() {
  $("#themes").innerHTML = THEMES.map(([k, n, bg, p]) => `<button class="theme-sw ${S.theme === k ? "on" : ""}" data-t="${k}"><i style="background:linear-gradient(135deg,${bg} 55%,${p} 55%)"></i>${n}</button>`).join("");
  $$("#themes .theme-sw").forEach((b) => b.onclick = () => {
    S.theme = b.dataset.t;
    saveSettings();
    applyLook();
    renderSettings();
  });
  $$("#fsSeg button").forEach((b) => {
    b.classList.toggle("on", b.dataset.v === S.fontSize);
    b.onclick = () => {
      S.fontSize = b.dataset.v;
      saveSettings();
      applyLook();
      renderSettings();
    };
  });
  $("#varSel").value = S.variant;
  $("#varSel").onchange = (e) => setVariant(e.target.value);
  $("#autoTr").checked = S.autoTranslate;
  $("#autoTr").onchange = (e) => {
    S.autoTranslate = e.target.checked;
    saveSettings();
    applyLook();
  };
  $("#saveHist").checked = S.saveHistory;
  $("#saveHist").onchange = (e) => {
    S.saveHistory = e.target.checked;
    saveSettings();
  };
  $("#qualitySel").value = S.quality;
  $("#qualitySel").onchange = (e) => {
    S.quality = e.target.value;
    saveSettings();
  };
  $("#wodToggle").checked = S.wod;
  $("#wodToggle").onchange = (e) => {
    S.wod = e.target.checked;
    saveSettings();
  };
  fillBookSelect($("#myBookSel"));
  const canNotify = "Notification" in window && "serviceWorker" in navigator;
  $("#wodNotify").checked = !!S.wodNotify && canNotify && Notification.permission === "granted";
  $("#wodNotifyInfo").textContent = !canNotify ? "جهازك أو متصفحك لا يدعم الإشعارات" : Notification.permission === "denied" ? "الإشعارات محظورة — فعّلها من إعدادات المتصفح للموقع" : "يصلك إشعار كل يوم بكلمة وجملة من كتابك";
  $("#wodNotify").onchange = async (e) => {
    var _a;
    if (!e.target.checked) {
      S.wodNotify = false;
      saveSettings();
      try {
        (_a = (await navigator.serviceWorker.ready).periodicSync) == null ? void 0 : _a.unregister("wod-daily");
      } catch (e2) {
      }
      return;
    }
    if (!canNotify) {
      e.target.checked = false;
      return toast("الإشعارات غير مدعومة هنا");
    }
    const p = await Notification.requestPermission();
    if (p !== "granted") {
      e.target.checked = false;
      return toast("لم يتم السماح بالإشعارات");
    }
    S.wodNotify = true;
    saveSettings();
    localStorage.removeItem("wodNotified");
    await planWodNotifications();
    toast("تم! سيصلك إشعار كلمة اليوم يوميا 🔔", 3e3);
  };
  $("#corrCount").textContent = `${Object.keys(CORR).length} ترجمة صحّحتها بنفسك`;
  $("#corrClear").onclick = async () => {
    CORR = {};
    await saveCorr();
    toast("مُسحت تصحيحاتك");
    renderSettings();
  };
  $("#autoLearn").checked = S.autoLearn !== false;
  $("#autoLearn").onchange = (e) => {
    S.autoLearn = e.target.checked;
    saveSettings();
  };
  $("#learnCount").textContent = `${Object.keys(LEARNED).length.toLocaleString("ar")} كلمة وجملة محفوظة على جهازك وتظهر في البحث`;
  $("#learnClear").onclick = async () => {
    LEARNED = {};
    await saveLearned();
    refreshUserEntries();
    toast("مُسحت الكلمات المحفوظة تلقائيا");
    renderSettings();
  };
  $("#voiceSrc").value = S.voiceSrc;
  $("#voiceSrc").onchange = (e) => {
    S.voiceSrc = e.target.value;
    saveSettings();
  };
  $("#speakAfter").checked = S.speakAfter;
  $("#speakAfter").onchange = (e) => {
    S.speakAfter = e.target.checked;
    saveSettings();
  };
  $("#rate").value = S.rate;
  $("#rate").oninput = (e) => {
    S.rate = +e.target.value;
    saveSettings();
  };
  $("#rate").onchange = () => speak(S.from === "ar" ? "مرحبا بك في مترجم أبو إياد" : "Welcome to Abu Iyad Translator", S.from === "ar" ? "ar" : "us");
  fillVoices();
}
function fillVoices() {
  for (const [id, k] of [["vAr", "ar"], ["vUS", "us"], ["vUK", "uk"]]) {
    const sel = $("#" + id), l = tts.list(k);
    sel.innerHTML = `<option value="">تلقائي</option>` + l.map((v) => `<option value="${esc(v.voiceURI)}">${esc(v.name)}${v.localService ? " (بدون إنترنت)" : ""}</option>`).join("");
    sel.value = S.voices[k] || "";
    sel.onchange = () => {
      S.voices[k] = sel.value;
      saveSettings();
      speak(k === "ar" ? "مرحبا" : "Hello", k);
    };
  }
}
$("#exportBtn").addEventListener("click", async () => {
  const data = { app: "abu-ayad-translator", version: APP_VERSION, exported: (/* @__PURE__ */ new Date()).toISOString(), favorites: await db.all("favorites"), history: await db.all("history"), settings: S };
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: "application/json" }));
  a.download = `abu-ayad-backup-${(/* @__PURE__ */ new Date()).toISOString().slice(0, 10)}.json`;
  a.click();
});
$("#importFile").addEventListener("change", async (e) => {
  const f = e.target.files[0];
  if (!f) return;
  try {
    const d = JSON.parse(await f.text());
    for (const o of d.favorites || []) await db.put("favorites", o);
    for (const o of d.history || []) {
      const { id, ...rest } = o;
      await db.put("history", rest);
    }
    toast(`تم استيراد ${(d.favorites || []).length} محفوظة و${(d.history || []).length} من السجل`);
  } catch (e2) {
    toast("الملف غير صالح");
  }
  e.target.value = "";
});
$("#wipeBtn").addEventListener("click", () => {
  modal(`<h3 style="margin-top:0">مسح كل البيانات؟</h3><p class="muted">سيتم حذف السجل والمحفوظات والإعدادات من هذا الجهاز. المحرك الذكي يبقى مثبتا.</p><div class="row"><button class="btn danger" id="okWipe">مسح الكل</button><button class="btn ghost" data-close>إلغاء</button></div>`);
  $("#okWipe").onclick = async () => {
    await db.clear("history");
    await db.clear("favorites");
    localStorage.removeItem("settings");
    loadSettings();
    applyLook();
    closeModal();
    toast("تم المسح");
    renderSettings();
  };
});
function renderAbout() {
  const a = CONFIG.about || {};
  $("#aboutTitle").textContent = a.title || CONFIG.siteName;
  $("#aboutTagline").textContent = CONFIG.tagline || "";
  $("#aboutText").textContent = a.text || "";
  $("#aboutFeatures").innerHTML = (a.features || []).map((f) => `<div class="feat">${icon("check")}<span>${esc(f)}</span></div>`).join("");
  $("#appVersion").textContent = APP_VERSION;
  $("#aboutDb").textContent = `${dict.entries.length.toLocaleString("ar")} مدخل`;
  $("#aboutSources").innerHTML = dict.meta.map((m) => `<div class="row sb" style="padding:6px 0;border-bottom:1px solid var(--border)"><span>${esc(m.name || m.file)}<div class="meta muted" style="font-size:.75em" dir="ltr">${esc(m.source || "منصة أبو إياد الرقمية")}${m.license ? " — " + esc(m.license) : ""}</div></span><b>${(m.count || 0).toLocaleString("ar")}</b></div>`).join("");
  $("#aboutRights").innerHTML = `${esc(CONFIG.siteName)} (${esc(CONFIG.siteNameEn || "")}) هو ملك لـ <b>${esc(CONFIG.platform)}</b>. جميع الحقوق محفوظة © ${esc(CONFIG.copyrightYear || (/* @__PURE__ */ new Date()).getFullYear())}. يُمنع نسخ التصميم أو المحتوى أو قاعدة البيانات أو إعادة نشرها دون إذن خطي.<br><span style="font-size:.9em">بعض قواعد البيانات والمحرك الذكي مأخوذة من مصادر مفتوحة ومستخدمة بموجب رخصها، كما هو موضح في قائمة المصادر أعلاه.</span>`;
}
const SOCIAL_ICON = { facebook: "facebook", instagram: "instagram", whatsapp: "whatsapp", telegram: "telegram", youtube: "youtube", tiktok: "tiktok", x: "x-logo", globe: "globe", email: "mail", phone: "phone" };
function renderSocial() {
  var _a, _b;
  const list = [...CONFIG.socials || []];
  if ((_a = CONFIG.contact) == null ? void 0 : _a.email) list.push({ name: "البريد الإلكتروني", icon: "email", url: "mailto:" + CONFIG.contact.email, label: CONFIG.contact.email });
  if ((_b = CONFIG.contact) == null ? void 0 : _b.phone) list.push({ name: "الهاتف", icon: "phone", url: "tel:" + CONFIG.contact.phone, label: CONFIG.contact.phone });
  $("#socialList").innerHTML = list.map((s) => `<a class="item social ${s.url ? "" : "disabled"}" href="${esc(s.url || "#")}" target="_blank" rel="noopener">${icon(SOCIAL_ICON[s.icon] || "globe")}<div class="txt"><b>${esc(s.name)}</b><div class="meta">${s.url ? esc(s.label || s.url.replace(/^https?:\/\//, "")) : "قريبا"}</div></div>${icon("back", "sm")}</a>`).join("") || `<div class="empty">لا توجد روابط بعد</div>`;
}
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let rec = null;
$("#micBtn").addEventListener("click", () => {
  if (!SR) return toast("متصفحك لا يدعم التعرف على الكلام. جرّب Chrome أو Safari", 3500);
  if (rec) {
    rec.stop();
    return;
  }
  if (!navigator.onLine) toast("التعرف على الكلام يحتاج إنترنت في أغلب الأجهزة", 3e3);
  rec = new SR();
  rec.lang = S.from === "ar" ? "ar-SA" : S.variant === "uk" ? "en-GB" : "en-US";
  rec.interimResults = true;
  rec.continuous = false;
  rec.maxAlternatives = 1;
  const base = input.value.trim();
  let heard = false;
  rec.onresult = (e) => {
    let t = "";
    for (let i = 0; i < e.results.length; i++) t += e.results[i][0].transcript;
    input.value = (base ? base + " " : "") + t;
    updateCount();
    heard = true;
  };
  rec.onerror = (e) => toast({ "not-allowed": "اسمح للتطبيق باستخدام الميكروفون من إعدادات المتصفح", "network": "التعرف على الكلام يحتاج إنترنت", "no-speech": "لم أسمع شيئا، حاول مرة أخرى", "language-not-supported": "هذه اللغة غير مدعومة للتعرف على الكلام في متصفحك" }[e.error] || "تعذر التعرف على الكلام", 3e3);
  rec.onend = async () => {
    rec = null;
    $("#micBtn").classList.remove("on");
    $("#micBtn use").setAttribute("href", "#i-mic");
    if (heard) {
      await translate(true);
      if (S.speakAfter && current) $("#speakOut").click();
    }
  };
  rec.start();
  $("#micBtn").classList.add("on");
  toast(S.from === "ar" ? "تكلّم الآن بالعربية… (اضغط ⇄ للإنجليزية)" : "Speak now in English… (اضغط ⇄ للعربية)", 2500);
});
async function handleImage(file) {
  if (!file) return;
  const prev = $("#imgPreview");
  prev.src = URL.createObjectURL(file);
  prev.classList.remove("hide");
  const st = $("#imgStatus"), pg = $("#imgProg");
  st.classList.remove("hide");
  pg.classList.remove("hide");
  $("#imgResult").classList.add("hide");
  st.textContent = "جاري تجهيز قارئ الصور...";
  try {
    const { readImage } = await import("./ocr.js");
    const text = await readImage(file, (m) => {
      if (m.status === "recognizing text") {
        st.textContent = `جاري قراءة النص... ${Math.round(m.progress * 100)}%`;
        $("i", pg).style.width = Math.round(m.progress * 100) + "%";
      } else if (m.status) st.textContent = "جاري تجهيز قارئ الصور...";
    });
    pg.classList.add("hide");
    if (!text) {
      st.textContent = "لم أجد نصا واضحا في الصورة. جرّب صورة أوضح وبإضاءة أفضل.";
      return;
    }
    st.classList.add("hide");
    $("#imgText").value = text;
    $("#imgResult").classList.remove("hide");
  } catch (e) {
    console.error(e);
    pg.classList.add("hide");
    st.textContent = "تعذر قراءة الصورة: " + e.message;
  }
}
$("#camInput").addEventListener("change", (e) => {
  handleImage(e.target.files[0]);
  e.target.value = "";
});
$("#galInput").addEventListener("change", (e) => {
  handleImage(e.target.files[0]);
  e.target.value = "";
});
$("#imgTranslate").addEventListener("click", () => {
  const t = $("#imgText").value.trim();
  if (t) openInTranslator(t, detectLang(t) || "en");
});
$("#imgCopy").addEventListener("click", () => copy($("#imgText").value));
let fileMode = "trans", fileOut = null;
$$("#fileMode button").forEach((b) => b.onclick = () => {
  fileMode = b.dataset.v;
  $$("#fileMode button").forEach((x) => x.classList.toggle("on", x === b));
});
$("#fileInput").addEventListener("change", async (e) => {
  const f = e.target.files[0];
  e.target.value = "";
  if (!f) return;
  const st = $("#fileStatus"), pg = $("#fileProg"), bar = $("i", pg);
  st.classList.remove("hide");
  pg.classList.remove("hide");
  $("#fileResult").classList.add("hide");
  bar.style.width = "0%";
  try {
    let paras;
    if (f.type.startsWith("image/")) {
      st.textContent = "جاري قراءة النص من الصورة...";
      const { readImage } = await import("./ocr.js");
      paras = (await readImage(f, (m) => {
        if (m.progress) bar.style.width = Math.round(m.progress * 100) + "%";
      })).split(/\n+/).filter(Boolean);
    } else {
      st.textContent = "جاري قراءة الملف...";
      const { extractText } = await import("./files.js");
      paras = await extractText(f, (p, msg) => {
        bar.style.width = Math.round(p * 100) + "%";
        if (msg) st.textContent = msg;
      });
    }
    if (!paras.length) throw new Error("لم أجد نصا مقروءا في الملف.");
    const MAX = 400;
    if (paras.length > MAX) {
      toast(`الملف طويل؛ سأترجم أول ${MAX} فقرة`, 3500);
      paras = paras.slice(0, MAX);
    }
    const out = [];
    const variant = S.variant === "uk" ? "uk" : "us";
    const anyAI = Object.keys(DIRS).some((d) => nmtMaybeInstalled(d) || engine.ready[d] || isInstalled(d));
    for (let i = 0; i < paras.length; i++) {
      st.textContent = `جاري الترجمة ${i + 1} من ${paras.length}${anyAI ? "" : " (ترجمة أساسية — ثبّت المحرك الذكي لنتيجة أفضل)"}`;
      bar.style.width = Math.round((i + 1) / paras.length * 100) + "%";
      const from = detectLang(paras[i]);
      if (!from) {
        out.push({ src: paras[i], tr: paras[i] });
        continue;
      }
      const r = await translateCore(paras[i], from);
      out.push({ src: paras[i], tr: from === "ar" ? r[variant] : r.ar, from });
    }
    fileOut = { name: f.name.replace(/\.[^.]+$/, ""), out };
    st.classList.add("hide");
    pg.classList.add("hide");
    $("#fileName").textContent = f.name;
    $("#fileCount").textContent = `${out.length} فقرة`;
    $("#filePreview").innerHTML = out.slice(0, 60).map((o) => `<div class="item"><div class="txt"><div dir="auto" class="muted" style="font-size:.88em">${esc(o.src)}</div><div dir="auto" style="margin-top:4px">${esc(o.tr || "")}</div></div></div>`).join("") + (out.length > 60 ? `<p class="muted" style="text-align:center;font-size:.85em">والمزيد في الملف المنزّل…</p>` : "");
    $("#fileResult").classList.remove("hide");
  } catch (err) {
    console.error(err);
    pg.classList.add("hide");
    st.textContent = err.message;
  }
});
function fileBlocks() {
  const blocks = [{ text: `${fileOut.name} — ${CONFIG.siteName}`, bold: true, size: 30 }];
  for (const o of fileOut.out) {
    if (fileMode === "both") {
      blocks.push({ text: o.src, size: 22, color: "666666" });
      blocks.push({ text: o.tr || "", size: 24 });
    } else blocks.push({ text: o.tr || "", size: 24 });
  }
  blocks.push({ text: `تُرجم بواسطة ${CONFIG.siteName} — ${CONFIG.platform}`, size: 18, color: "888888" });
  return blocks;
}
$("#dlDocx").addEventListener("click", async () => {
  if (!fileOut) return;
  const { buildDocx, download } = await import("./files.js");
  download(await buildDocx(fileBlocks()), `${fileOut.name} - مترجم.docx`);
});
$("#dlTxt").addEventListener("click", async () => {
  if (!fileOut) return;
  const { download } = await import("./files.js");
  download(new Blob([fileBlocks().map((b) => b.text).join("\n\n")], { type: "text/plain;charset=utf-8" }), `${fileOut.name} - مترجم.txt`);
});
$("#copyAll").addEventListener("click", () => fileOut && copy(fileOut.out.map((o) => o.tr).join("\n\n")));
const BEAMS = { fast: 1, balanced: 2, accurate: 4 };
let CORR = {};
const corrKey = (t, from) => from + "|" + (from === "ar" ? normAr(t) : normEn(t));
async function loadCorr() {
  CORR = await db.get("kv", "corrections") || {};
}
const saveCorr = async () => {
  await db.put("kv", CORR, "corrections");
  refreshUserEntries();
};
function waNumber() {
  var _a;
  const n = ((_a = CONFIG.report) == null ? void 0 : _a.whatsapp) || (CONFIG.socials || []).map((s) => {
    var _a2;
    return (_a2 = (s.url || "").match(/wa\.me\/(\d+)/)) == null ? void 0 : _a2[1];
  }).find(Boolean);
  return n || "";
}
$("#reportBtn").addEventListener("click", () => {
  if (!current) return;
  const r = current, k = corrKey(r.src, r.from), has = !!CORR[k];
  const now = outText(r);
  modal(`<h3 style="margin-top:0">الترجمة غير دقيقة؟</h3>
    <div class="wod-ex" style="margin-bottom:10px"><div dir="auto"><b>${esc(r.src)}</b></div><div dir="auto" class="muted" style="margin-top:4px">${esc(now)}</div></div>
    <label style="font-size:.88em;color:var(--muted)">اكتب الترجمة الصحيحة</label>
    <div class="tbox" style="background:var(--surface-2);border-radius:14px;padding:8px 12px;margin-top:6px"><textarea id="fixText" dir="auto" style="min-height:70px;font-size:1.05em;padding:0">${esc(has ? CORR[k] : (r.from === "ar" ? S.variant === "uk" ? r.uk : r.us : r.ar) || "")}</textarea></div>
    <div class="row" style="margin-top:12px">
      <button class="btn" id="fixSave">${icon("check", "sm")} احفظ تصحيحي</button>
      ${waNumber() ? `<button class="btn ghost" id="fixSend">${icon("whatsapp", "sm")} أرسل لأبو إياد</button>` : ""}
      ${has ? `<button class="btn outline" id="fixDel">حذف تصحيحي</button>` : ""}
    </div>
    <p class="muted" style="font-size:.78em;margin:10px 0 0">"احفظ تصحيحي" يجعل المترجم يستخدم ترجمتك على هذا الجهاز دائما. و"أرسل لأبو إياد" يفتح واتساب برسالة جاهزة لنحسّن القاموس للجميع.</p>`);
  $("#fixSave").onclick = async () => {
    const t = $("#fixText").value.trim();
    if (!t) return;
    CORR[k] = t;
    await saveCorr();
    closeModal();
    toast("حُفظ تصحيحك ✓");
    translate(true);
  };
  $("#fixDel") && ($("#fixDel").onclick = async () => {
    delete CORR[k];
    await saveCorr();
    closeModal();
    toast("حُذف التصحيح");
    translate(true);
  });
  $("#fixSend") && ($("#fixSend").onclick = () => {
    const fix = $("#fixText").value.trim();
    const msg = `📢 بلاغ عن ترجمة — ${CONFIG.siteName}

النص: ${r.src}
الترجمة الحالية: ${now}
الترجمة الصحيحة: ${fix || "(لم تُكتب)"}
الاتجاه: ${r.from === "ar" ? "عربي ← إنجليزي" : "إنجليزي ← عربي"}
المصدر: ${{ dict: "القاموس", ai: "المحرك الذكي", basic: "ترجمة أساسية", mine: "تصحيح محلي" }[r.source] || r.source}`;
    window.open(`https://wa.me/${waNumber()}?text=${encodeURIComponent(msg)}`, "_blank", "noopener");
    if (fix) {
      CORR[k] = fix;
      saveCorr();
    }
    closeModal();
  });
});
const notifSupported = () => "Notification" in window && "serviceWorker" in navigator;
async function notifGate() {
  var _a;
  const req = (_a = CONFIG.notifications) == null ? void 0 : _a.required;
  if (notifSupported() && Notification.permission === "granted") return notifReady();
  if (!req) return notifSoftPrompt();
  if (!notifSupported()) {
    if (isIOS && !isStandalone()) return showNotifGate("ios");
    return;
  }
  showNotifGate(Notification.permission === "denied" ? "denied" : "ask");
}
function showNotifGate(mode) {
  var _a;
  let g = $("#notifGate");
  if (!g) {
    g = document.createElement("div");
    g.id = "notifGate";
    g.className = "notif-gate";
    document.body.append(g);
  }
  const body = {
    ask: `<p>حتى يعمل المترجم يجب تفعيل الإشعارات. عن طريقها يصلك كل جديد: كلمة اليوم، كتب ومصطلحات جديدة، وتنبيهات مهمة.</p><button class="btn big block" id="ngOk">${icon("bell", "sm")} تفعيل الإشعارات</button>`,
    denied: `<p>الإشعارات محظورة لهذا الموقع، والتطبيق يحتاجها ليعمل.</p><ol class="ng-steps"><li>اضغط على رمز القفل 🔒 بجانب عنوان الموقع (أو إعدادات الموقع في المتصفح).</li><li>اختر <b>الإشعارات</b> ← <b>السماح</b>.</li><li>ارجع هنا واضغط الزر بالأسفل.</li></ol><button class="btn big block" id="ngRe">فعّلتها، تحقق الآن</button>`,
    ios: `<p>على الآيفون تعمل الإشعارات فقط بعد تثبيت التطبيق على الشاشة الرئيسية.</p><ol class="ng-steps"><li>اضغط زر المشاركة <b>⬆️</b> في سفاري.</li><li>اختر <b>إضافة إلى الشاشة الرئيسية</b>.</li><li>افتح التطبيق من أيقونته وفعّل الإشعارات.</li></ol><p class="muted" style="font-size:.9em">ملاحظة: الآيفون لا يسمح بالتذكير اليومي التلقائي في الخلفية، لذلك تظهر لك كلمة وجملة اليوم عند فتح التطبيق.</p>`
  }[mode];
  g.innerHTML = `<div class="ng-card"><img src="icons/icon-192.png" alt="" width="72" height="72"><h2>فعّل الإشعارات</h2>${body}<a class="ng-wa" href="https://wa.me/${waNumber() || "972595806913"}" target="_blank" rel="noopener">${icon("whatsapp", "sm")} مساعدة على واتساب</a></div>`;
  document.body.classList.add("gated");
  $("#ngOk") && ($("#ngOk").onclick = async () => {
    const p = await Notification.requestPermission();
    if (p === "granted") notifReady();
    else showNotifGate(p === "denied" ? "denied" : "ask");
  });
  $("#ngRe") && ($("#ngRe").onclick = () => {
    if (Notification.permission === "granted") notifReady();
    else if (Notification.permission === "default") showNotifGate("ask");
    else toast("ما زالت الإشعارات محظورة — فعّلها من إعدادات الموقع");
  });
  try {
    (_a = navigator.permissions) == null ? void 0 : _a.query({ name: "notifications" }).then((st) => {
      st.onchange = () => {
        if (st.state === "granted") notifReady();
      };
    });
  } catch (e) {
  }
}
function notifSoftPrompt() {
  var _a;
  if (!notifSupported() || Notification.permission !== "default") return;
  const days = ((_a = CONFIG.notifications) == null ? void 0 : _a.remindEveryDays) || 3;
  const last = +localStorage.getItem("notifAskedAt") || 0;
  if (Date.now() - last < days * 864e5) return;
  setTimeout(() => {
    if (Notification.permission !== "default" || $("#notifSoft") || document.body.classList.contains("gated")) return;
    const el = document.createElement("div");
    el.id = "notifSoft";
    el.className = "notif-soft";
    el.innerHTML = `<div class="row" style="gap:10px;align-items:flex-start"><span class="ns-ic">${icon("bell")}</span><div style="flex:1"><b>بدك توصلك كلمة اليوم والجديد؟</b><div class="muted" style="font-size:.85em">فعّل الإشعارات ليصلك كل يوم كلمة وجملة من كتابك، وكل كتاب أو مصطلحات جديدة نضيفها.</div><div class="row" style="gap:8px;margin-top:10px"><button class="btn" id="nsOk">${icon("bell", "sm")} فعّل</button><button class="btn ghost" id="nsLater">لاحقا</button></div></div><button class="icon-btn" id="nsX" title="إغلاق">${icon("x", "sm")}</button></div>`;
    document.body.append(el);
    const close = () => {
      localStorage.setItem("notifAskedAt", String(Date.now()));
      el.remove();
    };
    $("#nsLater").onclick = close;
    $("#nsX").onclick = close;
    $("#nsOk").onclick = async () => {
      el.remove();
      const p = await Notification.requestPermission();
      localStorage.setItem("notifAskedAt", String(Date.now()));
      if (p === "granted") {
        notifReady();
        toast("تم تفعيل الإشعارات 🔔", 2500);
      }
    };
  }, 4e4);
}
let notifTimer = null;
async function notifReady() {
  var _a, _b, _c, _d;
  (_a = $("#notifGate")) == null ? void 0 : _a.remove();
  document.body.classList.remove("gated");
  if (S.wodNotify == null || ((_b = CONFIG.notifications) == null ? void 0 : _b.required)) {
    S.wodNotify = true;
    saveSettings();
  }
  planWodNotifications();
  checkRemoteNotifs();
  clearInterval(notifTimer);
  notifTimer = setInterval(checkRemoteNotifs, (((_c = CONFIG.notifications) == null ? void 0 : _c.checkEveryHours) || 6) * 36e5);
  window.addEventListener("online", checkRemoteNotifs);
  try {
    const reg = await navigator.serviceWorker.ready;
    if ("periodicSync" in reg) await reg.periodicSync.register("notif-check", { minInterval: (((_d = CONFIG.notifications) == null ? void 0 : _d.checkEveryHours) || 6) * 36e5 });
  } catch (e) {
  }
}
async function notifSeen() {
  try {
    const r = await (await caches.open("abu-ayad-wod")).match("notif-seen.json");
    return r ? await r.json() : [];
  } catch (e) {
    return [];
  }
}
async function setNotifSeen(l) {
  try {
    await (await caches.open("abu-ayad-wod")).put("notif-seen.json", new Response(JSON.stringify(l.slice(-300))));
  } catch (e) {
  }
}
let notifItems = [];
async function checkRemoteNotifs() {
  var _a;
  if (!navigator.onLine) return;
  try {
    const f = ((_a = CONFIG.notifications) == null ? void 0 : _a.file) || "notifications.json";
    const j = await (await fetch(f + "?t=" + Date.now(), { cache: "no-store" })).json();
    notifItems = (j.items || []).filter((i) => i && i.id && i.title);
    try {
      localStorage.setItem("notifItems", JSON.stringify(notifItems.slice(-50)));
    } catch (e) {
    }
    const seen = await notifSeen();
    const fresh = notifItems.filter((i) => !seen.includes(i.id));
    if (!fresh.length) return;
    const reg = await navigator.serviceWorker.ready;
    for (const i of fresh.slice(-3)) reg.showNotification(i.title, { body: i.body || "", icon: "icons/icon-192.png", badge: "icons/icon-192.png", tag: "msg-" + i.id, data: { url: i.url || "./#/" } });
    await setNotifSeen([...seen, ...fresh.map((i) => i.id)]);
  } catch (e) {
    console.warn("notifications", e);
  }
}
function openNotifInbox() {
  let items = notifItems;
  if (!items.length) try {
    items = JSON.parse(localStorage.getItem("notifItems") || "[]");
  } catch (e) {
  }
  modal(`<h3 style="margin-top:0">${icon("bell", "sm")} الإشعارات والتنبيهات</h3>${items.length ? [...items].reverse().map((i) => `<div class="med-card"><b>${esc(i.title)}</b>${i.body ? `<div class="muted" style="margin-top:4px">${esc(i.body)}</div>` : ""}${i.date ? `<small class="muted">${esc(i.date)}</small>` : ""}${i.url && !/^\.\/#\/?$/.test(i.url) ? `<div><a href="${esc(i.url)}" target="_blank" rel="noopener">فتح الرابط</a></div>` : ""}</div>`).join("") : '<div class="empty">لا توجد إشعارات بعد</div>'}<button class="btn ghost block" data-close>إغلاق</button>`);
}
let wodPool = null, wodEntry = null, wodSent = null;
async function loadWod() {
  try {
    wodPool = (await (await fetch("data/wod.json", { cache: "no-cache" })).json()).words;
  } catch (e) {
    wodPool = [];
  }
}
function bookList() {
  const m = /* @__PURE__ */ new Map();
  for (const e of dict.entries) if (e.book) m.set(e.book, (m.get(e.book) || 0) + 1);
  return [...m.keys()].sort();
}
const dayNum = (d = /* @__PURE__ */ new Date()) => Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5);
const goodSent = (e) => {
  const n = e.en.split(" ").length;
  return n >= 5 && n <= 16 && /[.?!]$/.test(e.en) && /^[A-Z][a-z]/.test(e.en) && !/…|\.\.\.|_{2,}|[():;\/=]|\.\s+[A-Z]|\d\s*[a-d]\b/.test(e.en) && !/[():;]/.test(e.ar);
};
let bookPools = /* @__PURE__ */ new Map();
function bookPool(book) {
  if (bookPools.has(book)) return bookPools.get(book);
  const words = [], sents = [];
  for (const e of dict.entries) {
    if (book) {
      if (e.book !== book) continue;
      if (e.kind === "word" && /^[a-z][a-z-]{3,}$/i.test(stripTo(e.en)) && e.ar.length > 2 && e.ar.length < 30 && !/[()]/.test(e.ar)) words.push(e);
      else if (e.kind === "phrase" && goodSent(e)) sents.push(e);
    } else if (e.kind === "phrase" && !e.src && !e.book && /^جمل/.test(e.cat || "") && goodSent(e)) sents.push(e);
  }
  const p = { words, sents };
  bookPools.set(book, p);
  return p;
}
function wodFor(day) {
  const pool = S.myBook ? bookPool(S.myBook) : null;
  const word = (pool == null ? void 0 : pool.words.length) ? pool.words[day * 7919 % pool.words.length] : (wodPool == null ? void 0 : wodPool.length) ? wodPool[day % wodPool.length] : { ar: "مرحبا", en: "hello" };
  const sp = (pool == null ? void 0 : pool.sents.length) ? pool.sents : bookPool("").sents;
  const sent = sp.length ? sp[day * 104729 % sp.length] : null;
  return { word, sent };
}
function fillBookSelect(sel) {
  const books = bookList();
  if (S.myBook && !books.includes(S.myBook)) books.push(S.myBook);
  sel.innerHTML = `<option value="">كلمات عامة متنوعة</option>` + books.map((b) => `<option ${b === S.myBook ? "selected" : ""}>${esc(b)}</option>`).join("");
  sel.onchange = () => {
    S.myBook = sel.value;
    saveSettings();
    renderWod();
    planWodNotifications();
    toast(S.myBook ? "كلمة اليوم صارت من: " + S.myBook : "كلمة اليوم: كلمات عامة");
  };
}
async function planWodNotifications() {
  var _a;
  if (!S.wodNotify || !("caches" in window)) return;
  try {
    const today = dayNum(), plan = [];
    for (let i = 0; i < 30; i++) {
      const { word, sent } = wodFor(today + i);
      plan.push({ day: today + i, title: `كلمة اليوم: ${word.ar} = ${stripTo(word.en)}`, body: sent ? `${sent.en}
${sent.ar}` : "افتح المترجم لتتعلم كلمة جديدة" });
    }
    const c = await caches.open("abu-ayad-wod");
    await c.put("wod-plan.json", new Response(JSON.stringify(plan), { headers: { "content-type": "application/json" } }));
    const reg = await ((_a = navigator.serviceWorker) == null ? void 0 : _a.ready);
    if (reg && "periodicSync" in reg) {
      try {
        await reg.periodicSync.register("wod-daily", { minInterval: 12 * 36e5 });
      } catch (e) {
        console.warn("periodicSync", e);
      }
    }
    if (Notification.permission === "granted" && localStorage.getItem("wodNotified") !== String(today) && reg) {
      localStorage.setItem("wodNotified", String(today));
      await c.put("wod-shown.json", new Response(String(today)));
      reg.showNotification(plan[0].title, { body: plan[0].body, icon: "icons/icon-192.png", badge: "icons/icon-192.png", tag: "wod", data: { url: "./#/" } });
    }
  } catch (e) {
    console.warn("wod notify", e);
  }
}
function renderWod() {
  var _a;
  const card = $("#wodCard");
  if (!S.wod || !(wodPool == null ? void 0 : wodPool.length)) {
    card.classList.add("hide");
    return;
  }
  const d = /* @__PURE__ */ new Date(), day = dayNum(d);
  const today = wodFor(day);
  const e = wodEntry = today.word;
  wodSent = today.sent;
  fillBookSelect($("#wodBook"));
  $("#wodSent").classList.toggle("hide", !wodSent);
  if (wodSent) {
    $("#wodSentEnT").textContent = wodSent.en;
    $("#wodSentArT").textContent = wodSent.ar;
    $("#wodSentEnT").onclick = () => openInTranslator(wodSent.en, "en");
  }
  card.classList.remove("hide");
  $("#wodDate").textContent = d.toLocaleDateString("ar", { weekday: "long", day: "numeric", month: "long" });
  $("#wodAr").textContent = e.ar;
  $("#wodEn").innerHTML = `${esc(stripTo(e.en))}${e.uk ? ` <small>🇬🇧 ${esc(e.uk)}</small>` : ""}${((_a = e.alt) == null ? void 0 : _a.length) ? ` <small>· ${esc(e.alt.join("، "))}</small>` : ""}`;
  $("#wodEx").innerHTML = e.exAr ? `<div>${esc(e.exAr)}</div><div class="en">${esc(e.exEn)}</div>` : "";
  $("#wodAr").onclick = () => openInTranslator(e.ar, "ar");
  db.get("favorites", favKey(e.ar, "ar")).then((f) => {
    $("#wodFav").classList.toggle("on", !!f);
    $("#wodFav use").setAttribute("href", f ? "#i-star-f" : "#i-star");
  });
}
$("#wodSayAr").addEventListener("click", () => wodEntry && speak(wodEntry.ar, "ar"));
$("#wodSentAr").addEventListener("click", () => wodSent && speak(wodSent.ar, "ar"));
$("#wodSentEn").addEventListener("click", () => wodSent && speak(wodSent.en, S.variant === "uk" ? "uk" : "us"));
$("#wodSayEn").addEventListener("click", () => wodEntry && speak(stripTo(wodEntry.en), S.variant === "uk" ? "uk" : "us"));
$("#wodShare").addEventListener("click", async () => {
  var _a;
  if (!wodEntry) return;
  const t = `✨ كلمة اليوم من ${CONFIG.siteName}
${wodEntry.ar} = ${stripTo(wodEntry.en)}${wodEntry.uk ? " (🇬🇧 " + wodEntry.uk + ")" : ""}
${((_a = CONFIG.seo) == null ? void 0 : _a.siteUrl) || location.origin + location.pathname}`;
  if (navigator.share) {
    try {
      await navigator.share({ text: t });
    } catch (e) {
    }
  } else copy(t);
});
$("#wodFav").addEventListener("click", async () => {
  if (!wodEntry) return;
  const e = wodEntry;
  await db.put("favorites", { key: favKey(e.ar, "ar"), src: e.ar, from: "ar", us: e.en, uk: e.uk || convert(e.en, "uk"), t: Date.now() });
  $("#wodFav").classList.add("on");
  $("#wodFav use").setAttribute("href", "#i-star-f");
  toast("حُفظت ⭐");
});
const talk = [];
let talkRec = null;
function stopListen() {
  try {
    talkRec == null ? void 0 : talkRec.abort();
  } catch (e) {
  }
  talkRec = null;
  $$(".mic-btn").forEach((b) => b.classList.remove("on"));
}
function renderTalk() {
  for (const side of ["ar", "en"]) {
    const log = $(side === "ar" ? "#logAr" : "#logEn");
    if (!talk.length) continue;
    log.innerHTML = talk.map((t) => {
      const mine = t.who === side;
      const txt = side === "ar" ? t.ar : t.en;
      return `<div class="msg ${mine ? "me" : "them"}" dir="${side === "ar" ? "rtl" : "ltr"}">${mine ? "" : `<small>${side === "ar" ? "قال" : "They said"}</small>`}${esc(txt || "…")}</div>`;
    }).join("");
    log.scrollTop = log.scrollHeight;
  }
}
async function talkSay(side, text) {
  text = text.trim();
  if (!text) return;
  const turn = { who: side, ar: side === "ar" ? text : "", en: side === "en" ? text : "" };
  talk.push(turn);
  renderTalk();
  const r = await translateCore(text, side);
  const v = S.variant === "uk" ? "uk" : "us";
  if (side === "ar") turn.en = r[v];
  else turn.ar = r.ar;
  renderTalk();
  if ($("#talkSpeak").checked) speak(side === "ar" ? turn.en : turn.ar, side === "ar" ? v : "ar");
}
$$("[data-send]").forEach((b) => b.addEventListener("click", () => {
  const side = b.dataset.send, inp = $(side === "ar" ? "#inAr" : "#inEn");
  talkSay(side, inp.value);
  inp.value = "";
}));
["#inAr", "#inEn"].forEach((id) => $(id).addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    const side = id === "#inAr" ? "ar" : "en";
    talkSay(side, e.target.value);
    e.target.value = "";
  }
}));
$$("[data-mic]").forEach((b) => b.addEventListener("click", () => {
  const side = b.dataset.mic;
  if (talkRec) {
    const was = talkRec._side;
    stopListen();
    if (was === side) return;
  }
  if (!SR) return toast("متصفحك لا يدعم التعرف على الكلام — اكتب في المربع", 3500);
  tts.stop();
  stopBuiltIn();
  const rec2 = new SR();
  talkRec = rec2;
  rec2._side = side;
  rec2.lang = side === "ar" ? "ar-SA" : S.variant === "uk" ? "en-GB" : "en-US";
  rec2.interimResults = true;
  rec2.continuous = false;
  const inp = $(side === "ar" ? "#inAr" : "#inEn");
  let finalT = "";
  rec2.onresult = (e) => {
    let t = "";
    for (let i = 0; i < e.results.length; i++) t += e.results[i][0].transcript;
    inp.value = t;
    if (e.results[e.results.length - 1].isFinal) finalT = t;
  };
  rec2.onerror = (e) => toast(e.error === "not-allowed" ? "اسمح باستخدام الميكروفون" : e.error === "network" ? "التعرف على الكلام يحتاج إنترنت" : e.error === "no-speech" ? "لم أسمع شيئا" : "تعذر التعرف على الكلام", 2500);
  rec2.onend = () => {
    b.classList.remove("on");
    if (talkRec === rec2) talkRec = null;
    const t = finalT || inp.value;
    if (t.trim()) {
      inp.value = "";
      talkSay(side, t);
    }
  };
  rec2.start();
  b.classList.add("on");
}));
$("#talkClear").addEventListener("click", () => {
  talk.length = 0;
  $("#logAr").innerHTML = '<p class="tp-hint">مرحبا! تكلّم بالعربية وسأترجم إلى الإنجليزية.</p>';
  $("#logEn").innerHTML = `<p class="tp-hint">Hello! Speak English and I'll translate to Arabic.</p>`;
});
$("#talkFlip").addEventListener("click", () => $("#tpEn").classList.toggle("flip"));
let deferredPrompt = null;
const isStandalone = () => matchMedia("(display-mode: standalone)").matches || matchMedia("(display-mode: window-controls-overlay)").matches || navigator.standalone === true;
const UA = navigator.userAgent;
const isIOS = /iphone|ipad|ipod/i.test(UA) || navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
function updateInstallUI() {
  const show = !isStandalone();
  $("#installCard").classList.toggle("hide", !show);
  $("#installBtn").hidden = !show;
}
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  deferredPrompt = e;
  updateInstallUI();
});
window.addEventListener("appinstalled", () => {
  deferredPrompt = null;
  localStorage.setItem("installed", "1");
  $("#installCard").classList.add("hide");
  $("#installBtn").hidden = true;
  toast("تم تثبيت التطبيق على جهازك ✓", 3e3);
});
async function promptInstall() {
  if (deferredPrompt) {
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    deferredPrompt = null;
    if (outcome === "accepted") {
      $("#installCard").classList.add("hide");
      $("#installBtn").hidden = true;
    }
    return;
  }
  const inApp = /FBAN|FBAV|Instagram|Line\/|WhatsApp|Snapchat|TikTok/i.test(UA);
  const safari = isIOS && /Safari/i.test(UA) && !/CriOS|FxiOS|EdgiOS/i.test(UA);
  let steps;
  if (inApp) steps = `<p>أنت تفتح الموقع من داخل تطبيق (مثل فيسبوك أو واتساب). افتحه أولا في المتصفح:</p><ol class="steps"><li>اضغط القائمة <b>⋮</b> أو <b>…</b> أعلى الشاشة</li><li>اختر <b>فتح في المتصفح</b> (Chrome أو Safari)</li><li>ثم اضغط زر <b>تثبيت</b> مرة أخرى</li></ol>`;
  else if (isIOS && !safari) steps = `<p>على آيفون يتم التثبيت من متصفح <b>Safari</b>:</p><ol class="steps"><li>انسخ رابط الموقع وافتحه في <b>Safari</b></li><li>اضغط زر المشاركة <b>⬆︎</b> أسفل الشاشة</li><li>اختر <b>إضافة إلى الشاشة الرئيسية</b> ثم <b>إضافة</b></li></ol>`;
  else if (isIOS) steps = `<ol class="steps"><li>اضغط زر المشاركة <b>⬆︎</b> أسفل الشاشة</li><li>مرّر للأسفل واختر <b>إضافة إلى الشاشة الرئيسية</b></li><li>اضغط <b>إضافة</b> — ستجد أيقونة المترجم على شاشتك</li></ol>`;
  else if (/Android/i.test(UA)) steps = `<ol class="steps"><li>اضغط قائمة المتصفح <b>⋮</b> أعلى الشاشة</li><li>اختر <b>تثبيت التطبيق</b> أو <b>إضافة إلى الشاشة الرئيسية</b></li><li>اضغط <b>تثبيت</b></li></ol>`;
  else steps = `<ol class="steps"><li>في Chrome أو Edge: اضغط أيقونة التثبيت <b>⊕</b> في شريط العنوان</li><li>أو من قائمة المتصفح <b>⋮</b> اختر <b>تثبيت مترجم أبو إياد</b></li></ol>`;
  modal(`<div style="text-align:center"><img src="icons/icon-192.png" width="72" height="72" style="border-radius:18px;box-shadow:var(--shadow-2)"><h3 style="margin:10px 0 2px">ثبّت مترجم أبو إياد</h3><p class="muted" style="margin:0;font-size:.88em">مجاني · يفتح من شاشة جهازك · يعمل بدون إنترنت</p></div>${steps}<p class="muted" style="font-size:.8em">إذا لم يظهر خيار التثبيت فقد يكون التطبيق مثبتا مسبقا على جهازك.</p><button class="btn block big" data-close>حسنا</button>`);
}
$("#installBtn").addEventListener("click", promptInstall);
$("#installTile").addEventListener("click", promptInstall);
$("#installCardBtn").addEventListener("click", promptInstall);
function netState() {
  document.body.classList.toggle("is-offline", !navigator.onLine);
}
window.addEventListener("online", netState);
window.addEventListener("offline", netState);
async function renderRecent() {
  const list = (await db.all("history")).sort((a, b) => b.t - a.t).slice(0, 4);
  $("#recentWrap").classList.toggle("hide", !list.length);
  if (!list.length) return;
  $("#recentList").innerHTML = list.map((o) => recordHTML(o, "")).join("");
  bindRecords($("#recentList"), list, "history", renderRecent);
}
const wanted = () => {
  try {
    return JSON.parse(localStorage.getItem("offline:wanted") || "[]");
  } catch (e) {
    return [];
  }
};
const setWanted = (l) => localStorage.setItem("offline:wanted", JSON.stringify([...new Set(l)]));
const packFiles = (ids = S.packs) => (CONFIG.packs || []).filter((p) => ids.includes(p.id)).flatMap((p) => p.files);
const allDataFiles = () => [...CONFIG.dataFiles || ["data/dictionary.json"], ...packFiles()];
async function packCached(id) {
  const p = (CONFIG.packs || []).find((x) => x.id === id);
  if (!p) return false;
  try {
    const c = await caches.open("abu-ayad-data");
    for (const f of p.files) if (!await c.match(new URL(f, location.href).href)) return false;
    return true;
  } catch (e) {
    return false;
  }
}
async function reloadData() {
  var _a;
  await loadDictionaries(allDataFiles());
  bookPools = /* @__PURE__ */ new Map();
  phraseCat = null;
  renderPhrases();
  setTimeout(() => {
    warmIndexes().catch(() => {
    });
  }, 800);
  if (((_a = $(".page.active")) == null ? void 0 : _a.dataset.page) === "search") renderSearch();
}
async function pkgState() {
  await refreshInstalled();
  const eng = await Promise.all(Object.keys(DIRS).map((d) => nmtInstalled(d)));
  try {
    const c = await caches.open("abu-ayad-lib");
    for (const f of NMT_LIB) if (!await c.match(new URL(f, location.href).href)) eng.push(false);
  } catch (e) {
  }
  const st = { engine: eng.every(Boolean), tools: await toolsCached(), voices: Object.keys(VK).every((k) => hasVoice(k)) };
  for (const p of CONFIG.packs || []) st[p.id] = S.packs.includes(p.id) && await packCached(p.id);
  return st;
}
async function updateOffBtn() {
  var _a;
  const st = await pkgState(), w = wanted();
  const ready = st.engine && st.tools && (!w.includes("voices") || st.voices);
  const b = $("#offBtn");
  b.classList.toggle("ready", ready);
  $("use", b).setAttribute("href", ready ? "#i-cloud-ok" : "#i-download");
  $(".lbl", b).textContent = ready ? "جاهز بدون إنترنت" : "تنزيل بدون إنترنت";
  const missing = w.filter((p) => !st[p]);
  if (missing.length && navigator.onLine && !((_a = CONFIG.autoInstall) == null ? void 0 : _a.enabled)) {
    const bn = $("#banner");
    bn.innerHTML = `${icon("info", "sm")}<span style="flex:1">بعض ملفات العمل بدون إنترنت حُذفت من جهازك.</span><button class="btn" id="reDl" style="padding:6px 14px">إعادة التنزيل</button>`;
    bn.classList.remove("hide");
    $("#reDl").onclick = () => {
      bn.classList.add("hide");
      openDownload(missing);
    };
  }
  return st;
}
let dlRunning = false;
const DL = { step: "", pct: 0, overall: 0, current: null, done: /* @__PURE__ */ new Set() };
function pkgList() {
  return [
    ["engine", "الترجمة العصبية (NMT)", "عربي ⇄ إنجليزي، أي جملة أو نص", Math.round(MODEL_MB * 2)],
    ["tools", "قراءة الصور والملفات", "الكاميرا وWord وPDF", 15],
    ...(CONFIG.packs || []).map((p) => [p.id, `${p.name} (${Math.round(p.count / 1e3)} ألف)`, p.desc, p.sizeMB]),
    ["voices", "الأصوات المدمجة", "نطق عربي وأمريكي وبريطاني بجودة عالية", VOICE_MB * 3]
  ].filter(([k]) => {
    var _a;
    return !((_a = CONFIG.autoInstall) == null ? void 0 : _a.packages) || CONFIG.autoInstall.packages.includes(k) || k === "engine" || k === "tools";
  });
}
const totalMB = () => pkgList().reduce((a, p) => a + p[3], 0);
const fmtEta = (s) => s == null ? "" : s < 60 ? "أقل من دقيقة" : s < 3600 ? `حوالي ${Math.ceil(s / 60)} دقيقة` : `حوالي ${(s / 3600).toFixed(1)} ساعة`;
function dlUpdateUI() {
  const card = $("#setupCard");
  const counter = DL.totalMB ? `${Math.round(DL.gotMB || 0)} من ${Math.round(DL.totalMB)} ميغابايت` : "";
  const batchTxt = DL.batches ? `الدفعة ${DL.batch || 1} من ${DL.batches}` : "";
  const extra = [DL.speed ? `${DL.speed.toFixed(1)} ميغابايت/ث` : "", DL.eta != null ? `متبقٍ ${fmtEta(DL.eta)}` : ""].filter(Boolean).join(" · ");
  if (card) {
    card.classList.toggle("hide", !dlRunning);
    $("#setupPct").textContent = DL.overall + "%";
    $("#setupBar").style.width = DL.overall + "%";
    $("#setupBatch").textContent = batchTxt;
    $("#setupCount").textContent = counter;
    $("#setupStep").textContent = DL.step || "";
    $("#setupExtra").textContent = extra;
  }
  const b = $("#offBtn");
  if (dlRunning) {
    $("use", b).setAttribute("href", "#i-download");
    $(".lbl", b).textContent = `جاري التنزيل ${DL.overall}%`;
    b.classList.remove("ready");
    document.title = `(${DL.overall}%) ${CONFIG.siteName}`;
  }
  if ($("#dlStep")) {
    $("#dlProgWrap").classList.toggle("hide", !dlRunning);
    $("#dlStep").textContent = [batchTxt, DL.step].filter(Boolean).join(" · ");
    $("#dlPct").textContent = DL.overall + "%";
    $("#dlBar").style.width = DL.overall + "%";
    $("#dlCount").textContent = [counter, extra].filter(Boolean).join(" · ");
  }
  $$("#modalBody [data-pk]").forEach((el) => {
    const k = el.dataset.pk;
    const done = DL.done.has(k);
    el.classList.toggle("done", done);
    $(".size", el).textContent = done ? "جاهز ✓" : DL.current === k ? "جاري التنزيل…" : el.dataset.size;
  });
}
const NMT_LIB = ["lib/bergamot/translator.js", "lib/bergamot/worker/translator-worker.js", "lib/bergamot/worker/bergamot-translator-worker.js", "lib/bergamot/worker/bergamot-translator-worker.wasm", "lib/fzstd.mjs", "lib/fxtranslate/fxtranslate_wasm.js", "lib/fxtranslate/fxtranslate_wasm_bg.wasm", "js/fx-worker.js"];
function warmNMT(dir) {
  translateNMT(dir, dir === "ar-en" ? "مرحبا" : "Hello").catch((e) => console.warn("NMT warm-up", e));
}
const MB = 1048576;
async function libPut(f, b, r) {
  try {
    const c = await caches.open("abu-ayad-lib");
    const u = new URL(f, location.href);
    const key = u.origin + u.pathname;
    if (!await c.match(key)) await c.put(key, new Response(b, { headers: { "Content-Type": r.headers.get("Content-Type") || "application/octet-stream" } }));
  } catch (e) {
  }
}
async function buildPlan(list) {
  var _a;
  const items = [];
  for (const k of list) {
    if (k === "tools") {
      for (const f of TOOL_FILES) items.push({
        pkg: k,
        id: "tools:" + f,
        label: "قراءة الصور والملفات",
        mb: f.includes("traineddata") ? 2.5 : f.includes("wasm") ? 4 : 0.6,
        done: async () => {
          try {
            const c = await caches.open("abu-ayad-lib");
            return !!await c.match(new URL(f, location.href).href);
          } catch (e) {
            return false;
          }
        },
        run: async (onB) => {
          const r = await fetch(f);
          if (!r.ok) throw new Error(f);
          const b = await r.arrayBuffer();
          await libPut(f, b, r);
          onB(b.byteLength);
        }
      });
    } else if (k === "engine") {
      for (const f of NMT_LIB) items.push({
        pkg: k,
        id: "nmtlib:" + f,
        label: "محرك الترجمة العصبية",
        mb: f.endsWith(".wasm") ? 5 : 0.05,
        done: async () => {
          try {
            const c = await caches.open("abu-ayad-lib");
            return !!await c.match(new URL(f, location.href).href);
          } catch (e) {
            return false;
          }
        },
        run: async (onB) => {
          const r = await fetch(f);
          if (!r.ok) throw new Error(f);
          const b = await r.arrayBuffer();
          await libPut(f, b, r);
          onB(b.byteLength);
        }
      });
      for (const d of Object.keys(DIRS)) for (const part of NMT_PARTS)
        items.push({ pkg: k, dir: d, id: `nmt:${d}:${part}`, label: `الترجمة العصبية (${DIRS[d]})`, mb: NMT[d].files[part].zst / MB, done: () => nmtFileCached(d, part), run: (onB) => downloadNmtFile(d, part, onB) });
    } else if ((CONFIG.packs || []).some((p) => p.id === k)) {
      const pk = CONFIG.packs.find((p) => p.id === k);
      const per = pk.sizeMB / pk.files.length;
      for (const f of pk.files) items.push({
        pkg: k,
        id: "pack:" + f,
        label: pk.name,
        mb: per,
        done: async () => {
          try {
            const c = await caches.open("abu-ayad-data");
            return !!await c.match(new URL(f, location.href).href);
          } catch (e) {
            return false;
          }
        },
        run: async (onB) => {
          const r = await fetch(f);
          if (!r.ok) throw new Error(f);
          const b = await r.arrayBuffer();
          try {
            const c = await caches.open("abu-ayad-data");
            if (!await c.match(new URL(f, location.href).href)) await c.put(new URL(f, location.href).href, new Response(b, { headers: { "Content-Type": "application/json" } }));
          } catch (e) {
          }
          onB(b.byteLength);
        }
      });
    } else if (k === "voices") {
      for (const v of Object.keys(VK)) items.push({ pkg: k, id: "voice:" + v, label: `الأصوات: ${VK[v]}`, mb: VOICE_MB, done: async () => hasVoice(v), run: (onB) => installVoice(v, (pct) => onB(pct / 100 * VOICE_MB * MB)) });
    }
  }
  const todo = [];
  for (const it of items) if (!await it.done()) todo.push(it);
  const limit = ((_a = CONFIG.autoInstall) == null ? void 0 : _a.batchMB) || 50;
  const batches = [];
  let cur = [], sum = 0;
  for (const it of todo) {
    if (cur.length && sum + it.mb > limit) {
      batches.push(cur);
      cur = [];
      sum = 0;
    }
    cur.push(it);
    sum += it.mb;
  }
  if (cur.length) batches.push(cur);
  return { items, todo, batches, totalMB: todo.reduce((a, i) => a + i.mb, 0) };
}
let wakeLock = null;
async function keepAwake(on) {
  try {
    if (on && "wakeLock" in navigator && !wakeLock) {
      wakeLock = await navigator.wakeLock.request("screen");
      wakeLock.addEventListener("release", () => {
        wakeLock = null;
      });
    }
    if (!on && wakeLock) {
      await wakeLock.release();
      wakeLock = null;
    }
  } catch (e) {
  }
}
document.addEventListener("visibilitychange", () => {
  var _a;
  if (document.visibilityState === "visible") {
    if (dlRunning) keepAwake(true);
    else if (((_a = CONFIG.autoInstall) == null ? void 0 : _a.enabled) && navigator.onLine && !localStorage.getItem("offline:complete")) setTimeout(autoInstall, 1500);
  }
});
const baseTitle = () => `${CONFIG.siteName} — ${CONFIG.platform}`;
async function runInstall(list) {
  var _a, _b, _c;
  if (dlRunning || !list.length) return true;
  const ORDER = ["engine", "tools", "voices"];
  const rank = (k) => k === "engine" ? 0 : k === "voices" ? 9 : ORDER.includes(k) ? 1 : 2;
  list = [...new Set(list)].sort((x, y) => rank(x) - rank(y));
  const plan = await buildPlan(list);
  if (!plan.todo.length) {
    list.forEach((k) => DL.done.add(k));
    return true;
  }
  dlRunning = true;
  persist();
  keepAwake(true);
  setWanted([...wanted(), ...list]);
  const total = plan.totalMB * MB;
  let doneBytes = 0, failed = false;
  const t0 = Date.now();
  DL.batches = plan.batches.length;
  const render = (curBytes) => {
    const got = doneBytes + curBytes;
    DL.overall = Math.min(99, Math.floor(got / total * 100));
    DL.gotMB = got / MB;
    DL.totalMB = plan.totalMB;
    const secs = (Date.now() - t0) / 1e3;
    DL.speed = secs > 2 ? got / MB / secs : 0;
    DL.eta = DL.speed > 0 ? Math.max(0, (plan.totalMB - DL.gotMB) / DL.speed) : null;
    dlUpdateUI();
  };
  const prio = (it) => it.pkg === "engine" ? 0 : it.id === "voice:ar" ? 1 : it.pkg === "tools" ? 2 : it.pkg === "voices" ? 4 : 3;
  const queue = [...plan.todo].sort((x, y) => prio(x) - prio(y));
  const live = /* @__PURE__ */ new Map();
  const curSum = () => {
    let t = 0;
    for (const v of live.values()) t += v;
    return t;
  };
  let rT = 0;
  const tick = () => {
    const n = Date.now();
    if (n - rT > 250) {
      rT = n;
      render(curSum());
    }
  };
  DL.batches = 0;
  const conc = ((_a = navigator.connection) == null ? void 0 : _a.saveData) || /2g/.test(((_b = navigator.connection) == null ? void 0 : _b.effectiveType) || "") ? 2 : 4;
  let packsTouched = false, engineDone = false, packsLoaded = false;
  const isPack = (it) => it.pkg !== "engine" && it.pkg !== "voices" && it.pkg !== "tools";
  const activatePacks = async () => {
    for (const p of CONFIG.packs || []) if (await packCached(p.id) && !S.packs.includes(p.id)) {
      S.packs.push(p.id);
      saveSettings();
    }
    await reloadData();
  };
  const worker = async () => {
    for (; ; ) {
      const it = queue.shift();
      if (!it) return;
      if (failed && !navigator.onLine) return;
      DL.current = it.pkg;
      DL.step = it.label;
      let ok = false;
      for (let attempt = 0; attempt < 3 && !ok; attempt++) {
        try {
          live.set(it, 0);
          await it.run((bytes) => {
            live.set(it, Math.min(bytes, it.mb * MB * 1.5));
            tick();
          });
          ok = true;
        } catch (e) {
          console.error(e);
          if (!navigator.onLine) break;
          await new Promise((r) => setTimeout(r, 2e3 * (attempt + 1)));
        }
      }
      const got = live.get(it) || 0;
      live.delete(it);
      if (ok) {
        doneBytes += Math.max(got, it.mb * MB * 0.5);
        if (it.pkg !== "engine" && it.pkg !== "voices" && it.pkg !== "tools") packsTouched = true;
      } else failed = true;
      render(curSum());
      if (ok && it.pkg === "engine" && !engineDone) for (const d of Object.keys(DIRS)) {
        if (!nmtMaybeInstalled(d) && await nmtInstalled(d)) {
          warmNMT(d);
          if ((current == null ? void 0 : current.pending) && current.dir === d) setTimeout(() => translate(true), 800);
        }
      }
      if (ok && it.id === "voice:ar") refreshInstalled();
      if (isPack(it) && !queue.some(isPack) && ![...live.keys()].some(isPack) && !packsLoaded) {
        packsLoaded = true;
        activatePacks();
      }
    }
  };
  await Promise.all(Array.from({ length: conc }, worker));
  if (packsTouched && !packsLoaded) await activatePacks();
  for (const d of Object.keys(DIRS)) {
    if (await nmtInstalled(d)) warmNMT(d);
  }
  dlRunning = false;
  DL.current = null;
  DL.overall = 100;
  keepAwake(false);
  document.title = baseTitle();
  dlUpdateUI();
  const st = await updateOffBtn();
  pkgList().forEach(([k]) => st[k] && DL.done.add(k));
  const all = pkgList().every(([k]) => st[k]);
  if (all) {
    localStorage.setItem("offline:complete", "1");
    toast("تم! المترجم جاهز للعمل بدون إنترنت ✓", 4e3);
  } else toast("لم يكتمل التنزيل بسبب الاتصال — سيُستكمل تلقائيا من حيث توقف", 4e3);
  if (((_c = $(".page.active")) == null ? void 0 : _c.dataset.page) === "offline") renderOffline();
  return !failed;
}
async function reloadIfPackDone(batch) {
  for (const p of CONFIG.packs || []) {
    if (!batch.some((it) => it.pkg === p.id)) continue;
    if (await packCached(p.id)) {
      if (!S.packs.includes(p.id)) {
        S.packs.push(p.id);
        saveSettings();
      }
      await reloadData();
    }
  }
}
async function autoInstall() {
  var _a;
  if (!((_a = CONFIG.autoInstall) == null ? void 0 : _a.enabled) || dlRunning) return;
  const st = await pkgState();
  pkgList().forEach(([k]) => st[k] && DL.done.add(k));
  const missing = pkgList().map((p) => p[0]).filter((k) => !st[k]);
  if (!missing.length) {
    localStorage.setItem("offline:complete", "1");
    return;
  }
  if (!navigator.onLine) {
    window.addEventListener("online", () => setTimeout(autoInstall, 2e3), { once: true });
    return;
  }
  await runInstall(missing);
  if (!navigator.onLine) window.addEventListener("online", () => setTimeout(autoInstall, 2e3), { once: true });
}
async function openDownload() {
  const st = await pkgState();
  pkgList().forEach(([k]) => st[k] && DL.done.add(k));
  const missing = pkgList().filter(([k]) => !st[k]);
  modal(`<div style="text-align:center"><svg class="ico lg" style="color:var(--primary);width:42px;height:42px"><use href="#i-cloud-ok"/></svg>
    <h3 style="margin:6px 0 2px">العمل بدون إنترنت</h3>
    <p class="muted" style="margin:0 0 8px;font-size:.88em">${missing.length ? `يتم تنزيل كل شيء تلقائيا مرة واحدة فقط، عدة ملفات معا بسرعة (حوالي ${totalMB()} ميغابايت)، ثم يعمل المترجم بدون إنترنت شهورا وسنين. يكمل التنزيل من حيث توقف إذا انقطع الإنترنت أو أُغلق التطبيق.` : "كل شيء جاهز على جهازك ويعمل بدون إنترنت ✓"}</p></div>
    <div class="pkg done"><span style="width:20px;text-align:center">✓</span><div class="body"><b>القاموس والعبارات</b><small>${dict.entries.length.toLocaleString("ar")} كلمة وجملة ومصطلح</small></div><span class="size">جاهز</span></div>
    ${pkgList().map(([k, t, d, z]) => `<div class="pkg ${st[k] ? "done" : ""}" data-pk="${k}" data-size="${z} ميغابايت"><span style="width:20px;text-align:center">${st[k] ? "✓" : "•"}</span><div class="body"><b>${t}</b><small>${d}</small></div><span class="size">${st[k] ? "جاهز ✓" : z + " ميغابايت"}</span></div>`).join("")}
    <div id="dlProgWrap" class="${dlRunning ? "" : "hide"}" style="margin-top:14px"><div class="keep-open">✓ استخدم التطبيق عادي أثناء التنزيل — وإذا انقطع الإنترنت أو سكّرت التطبيق يكمل من حيث وقف</div><div class="row sb" style="font-size:.85em"><span id="dlStep"></span><b id="dlPct">0%</b></div><div class="progress"><i id="dlBar"></i></div><small class="muted" id="dlCount"></small></div>
    ${isStandalone() ? "" : `<div class="install-card" style="margin:12px 0 0;box-shadow:none"><img src="icons/icon-192.png" alt=""><div class="body"><b>ثبّت التطبيق على جهازك</b><small>يحمي ملفاتك من الحذف${isIOS ? " (ضروري على آيفون)" : ""}</small></div><button class="btn" id="dlInstall">تثبيت</button></div>`}
    <div class="row" style="margin-top:14px">${missing.length && !dlRunning ? `<button class="btn big" id="dlGo" style="flex:1">${icon("download", "sm")} ابدأ التنزيل الآن</button>` : ""}<button class="btn ${missing.length && !dlRunning ? "ghost" : ""} big" data-close style="flex:1">${dlRunning ? "متابعة في الخلفية" : "حسنا"}</button></div>`);
  localStorage.setItem("welcomed", "1");
  dlUpdateUI();
  $("#dlInstall") && ($("#dlInstall").onclick = () => {
    closeModal();
    promptInstall();
  });
  $("#dlGo") && ($("#dlGo").onclick = () => {
    if (!navigator.onLine) return toast("تحتاج إنترنت للتنزيل أول مرة");
    $("#dlGo").remove();
    $("#modalBody [data-close]").textContent = "متابعة في الخلفية";
    runInstall(missing.map((p) => p[0]));
  });
}
$("#offBtn").addEventListener("click", () => openDownload());
$("#notifTile").addEventListener("click", () => openNotifInbox());
$("#openDl").addEventListener("click", () => openDownload());
function welcome() {
  if (localStorage.getItem("welcomed") || localStorage.getItem("offline:complete")) return;
  openDownload();
}
async function boot() {
  var _a, _b;
  try {
    CONFIG = await (await fetch("config.json", { cache: "no-cache" })).json();
  } catch (e) {
    CONFIG = {};
  }
  CONFIG.siteName || (CONFIG.siteName = "مترجم أبو إياد");
  CONFIG.platform || (CONFIG.platform = "منصة أبو إياد الرقمية");
  if ((_a = CONFIG.engine) == null ? void 0 : _a.models) Object.assign(engine.models, CONFIG.engine.models);
  engine.selfHosted = !!((_b = CONFIG.engine) == null ? void 0 : _b.selfHosted);
  loadSettings();
  applyLook();
  netState();
  $("#brandName").textContent = CONFIG.siteName;
  $("#brandPlatform").textContent = CONFIG.platform;
  document.title = `${CONFIG.siteName} — ${CONFIG.platform}`;
  $("#copyright").innerHTML = `© ${esc(CONFIG.copyrightYear || (/* @__PURE__ */ new Date()).getFullYear())} ${esc(CONFIG.platform)} — جميع الحقوق محفوظة<br>${esc(CONFIG.siteName)} · ${esc(CONFIG.siteNameEn || "")} · <a href="privacy.html">سياسة الخصوصية</a> · <a href="licenses.html">الرخص</a>`;
  if (CONFIG.voices) setVoices(CONFIG.voices);
  refreshInstalled();
  if (CONFIG.announcement) {
    $("#banner").textContent = CONFIG.announcement;
    $("#banner").classList.remove("hide");
  }
  setFrom(S.from);
  setVariant(S.variant);
  updateCount();
  try {
    const ic = $("#installCard"), tc = $(".tr-card");
    if (ic && tc) tc.after(ic);
  } catch (e) {
  }
  route();
  document.body.classList.add("booted");
  fetch("data/us-uk.json").then((r) => r.json()).then((j) => initVariants(j.pairs)).catch(() => {
  });
  dictReady = (async () => {
    await Promise.all([loadDictionaries(allDataFiles()), loadForms(), loadCorr(), loadLearned()]);
    refreshUserEntries();
  })().catch((e) => console.error(e));
  await dictReady;
  try {
    await loadWod();
  } catch (e) {
  }
  const idle = window.requestIdleCallback || ((f) => setTimeout(f, 1500));
  idle(() => {
    warmIndexes().catch((e) => console.warn(e));
    planWodNotifications();
  });
  renderPhrases();
  try {
    EX.initExtras({
      S: () => S,
      saveSettings,
      current: () => current,
      CONFIG: () => CONFIG,
      toast,
      modal,
      closeModal,
      copy,
      speak,
      openInTranslator,
      translateCore,
      handleImage,
      waNumber,
      saveCorrection: async (t, from, tr) => {
        CORR[corrKey(t, from)] = tr;
        await saveCorr();
        refreshUserEntries();
      }
    });
  } catch (e) {
    console.error(e);
  }
  updateInstallUI();
  route();
  if (input.value.trim() && !current) translate(true);
  const qp = new URLSearchParams(location.search);
  const shared = qp.get("q") || qp.get("t") || [qp.get("title"), qp.get("text"), qp.get("url")].filter(Boolean).join("\n").trim();
  if (shared) {
    history.replaceState(null, "", location.pathname + "#/");
    openInTranslator(shared.slice(0, 5e3), qp.get("from") === "ar" || qp.get("from") === "en" ? qp.get("from") : detectLang(shared) || "en");
  }
  for (const d of Object.keys(DIRS)) if (nmtMaybeInstalled(d)) setTimeout(() => warmNMT(d), 2500);
  for (const d of Object.keys(DIRS)) if (!nmtMaybeInstalled(d) && isInstalled(d)) verifyInstalled(d).then((ok) => ok && install(d).catch(() => {
  }));
  persist();
  notifGate();
  setTimeout(async () => {
    await updateOffBtn();
    autoInstall();
  }, 1200);
  setTimeout(() => {
    var _a2;
    try {
      if (navigator.onLine && ((_a2 = navigator.serviceWorker) == null ? void 0 : _a2.controller) && localStorage.getItem("dataRefreshed") !== APP_VERSION) {
        navigator.serviceWorker.controller.postMessage("refresh-data");
        localStorage.setItem("dataRefreshed", APP_VERSION);
      }
    } catch (e) {
    }
  }, 3e4);
}
if ("serviceWorker" in navigator) {
  let had = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register("sw.js").catch((e) => console.warn("SW", e));
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (had) toast("تم تحديث التطبيق إلى أحدث إصدار ✓", 3e3);
    had = true;
  });
}
boot();
export {
  APP_VERSION,
  openDiagnose,
  openInTranslator,
  translateCore
};

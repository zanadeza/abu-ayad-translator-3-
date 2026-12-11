import { esc, normAr, normEn, splitSentences as splitRaw, detectLang } from "./text.js";
const splitSentences = (t) => splitRaw(t || "").map((p) => p.t).filter(Boolean);
import { db, favKey } from "./db.js";
import { dict } from "./dict.js";
import { convert } from "./variant.js";
import { buildDocx, download } from "./files.js";
let X;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const icon = (n, cls = "") => `<svg class="ico ${cls}"><use href="#i-${n}"/></svg>`;
const shuffle = (a) => {
  a = [...a];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
const DAY = 864e5;
const today = (t = Date.now()) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const enOf = (o) => (X.S().variant === "uk" ? o.uk || o.us : o.us || o.uk) || "";
const resOf = (o) => o.from === "en" ? o.ar : enOf(o);
const kindOf = (lang) => lang === "ar" ? "ar" : X.S().variant === "uk" ? "uk" : "us";
function getStats() {
  try {
    return { days: {}, total: 0, quizBest: 0, quizPlayed: 0, quizQ: 0, quizOk: 0, reviews: 0, pronTries: 0, pronBest: 0, ...JSON.parse(localStorage.getItem("stats") || "{}") };
  } catch (e) {
    return { days: {}, total: 0 };
  }
}
function setStats(s) {
  try {
    localStorage.setItem("stats", JSON.stringify(s));
  } catch (e) {
  }
}
function bump(fn) {
  const s = getStats();
  fn(s);
  setStats(s);
}
function markActive() {
  bump((s) => {
    var _a, _b, _c;
    (_c = (_a = s.days)[_b = today()]) != null ? _c : _a[_b] = 0;
  });
}
function streak() {
  const days = getStats().days;
  let n = 0;
  let t = Date.now();
  if (!(today(t) in days)) t -= DAY;
  while (today(t) in days) {
    n++;
    t -= DAY;
  }
  return n;
}
function onTranslate() {
  bump((s) => {
    s.total++;
    s.days[today()] = (s.days[today()] || 0) + 1;
  });
}
const BOX_DAYS = [0, 1, 2, 4, 7, 15, 30, 60];
let SRS = null;
async function loadSRS() {
  if (!SRS) SRS = await db.get("kv", "srs") || {};
  return SRS;
}
const saveSRS = () => db.put("kv", SRS, "srs");
async function dueCards() {
  await loadSRS();
  const favs = (await db.all("favorites")).filter((f) => f.src && resOf(f));
  const now = Date.now();
  const due = favs.filter((f) => !SRS[f.key] || SRS[f.key].due <= now);
  due.sort((a, b) => {
    var _a, _b;
    return (SRS[a.key] ? 0 : 1) - (SRS[b.key] ? 0 : 1) || (((_a = SRS[a.key]) == null ? void 0 : _a.due) || a.t) - (((_b = SRS[b.key]) == null ? void 0 : _b.due) || b.t);
  });
  return { favs, due };
}
async function dueCount() {
  try {
    return (await dueCards()).due.length;
  } catch (e) {
    return 0;
  }
}
async function rate(card, q) {
  await loadSRS();
  const s = SRS[card.key] || { box: 0, due: 0, ok: 0, fail: 0 };
  if (q === 0) {
    s.box = 0;
    s.due = Date.now() + 10 * 6e4;
    s.fail++;
  } else if (q === 1) {
    s.due = Date.now() + Math.max(1, Math.round(BOX_DAYS[s.box] / 2)) * DAY;
    s.ok++;
  } else {
    s.box = Math.min(BOX_DAYS.length - 1, s.box + 1);
    s.due = Date.now() + BOX_DAYS[s.box] * DAY;
    s.ok++;
  }
  SRS[card.key] = s;
  await saveSRS();
  bump((st) => {
    var _a, _b, _c;
    st.reviews++;
    (_c = (_a = st.days)[_b = today()]) != null ? _c : _a[_b] = 0;
  });
}
let wodWords = null;
async function wodPool() {
  if (!wodWords) {
    try {
      wodWords = (await (await fetch("data/wod.json")).json()).words || [];
    } catch (e) {
      wodWords = [];
    }
  }
  return wodWords;
}
async function addStarter(n = 10) {
  const pool = shuffle(await wodPool()).slice(0, n);
  for (const w of pool) await db.put("favorites", { key: favKey(w.ar, "ar"), src: w.ar, from: "ar", us: convert(w.en, "us"), uk: convert(w.en, "uk"), t: Date.now() });
  X.toast(`أُضيفت ${pool.length} كلمات للمراجعة ⭐`);
}
let learnTab = "cards", session = null, flipDir = false;
async function renderCards(el) {
  const { favs, due } = await dueCards();
  if (!favs.length) {
    el.innerHTML = `<div class="empty">${icon("cards")}<div><b>لا توجد كلمات للمراجعة بعد</b><br>احفظ أي ترجمة بالنجمة ⭐ فتظهر هنا كبطاقة مراجعة، أو ابدأ بكلمات جاهزة.</div><button class="btn" id="starter" style="margin-top:12px">${icon("plus", "sm")} أضف 10 كلمات للبدء</button></div>`;
    $("#starter").onclick = async () => {
      await addStarter(10);
      renderLearn();
    };
    return;
  }
  if (!session || !session.list.length) session = { list: due.slice(0, 20), i: 0, shown: false, done: 0 };
  const learned = favs.filter((f) => {
    var _a;
    return (((_a = SRS[f.key]) == null ? void 0 : _a.box) || 0) >= 4;
  }).length;
  const head = `<div class="learn-stats"><span><b>${due.length}</b> للمراجعة</span><span><b>${favs.length}</b> بطاقة</span><span><b>${learned}</b> أتقنتها</span></div>`;
  const card = session.list[session.i];
  if (!card) {
    el.innerHTML = head + `<div class="empty">${icon("check")}<div><b>أحسنت! أنهيت مراجعة اليوم 🎉</b><br>راجعت ${session.done} بطاقة. ارجع غدا لتثبيت الحفظ.</div><div class="row" style="justify-content:center;margin-top:12px"><button class="btn ghost" id="again">مراجعة إضافية</button><button class="btn ghost" id="starter">${icon("plus", "sm")} كلمات جديدة</button></div></div>`;
    $("#again").onclick = () => {
      session = { list: shuffle(favs).slice(0, 15), i: 0, shown: false, done: 0 };
      renderLearn();
    };
    $("#starter").onclick = async () => {
      await addStarter(10);
      session = null;
      renderLearn();
    };
    return;
  }
  const front = flipDir ? resOf(card) : card.src, back = flipDir ? card.src : resOf(card);
  const fLang = flipDir ? card.from === "ar" ? "en" : "ar" : card.from, bLang = fLang === "ar" ? "en" : "ar";
  const extra = !flipDir && card.from === "ar" && card.us && card.uk && card.us !== card.uk ? `<div class="muted" dir="ltr" style="font-size:.85em">🇺🇸 ${esc(card.us)} · 🇬🇧 ${esc(card.uk)}</div>` : "";
  el.innerHTML = head + `
    <div class="row sb" style="margin:4px 2px 8px"><small class="muted">البطاقة ${session.i + 1} من ${session.list.length}</small><button class="chip" id="flipDir">${icon("swap", "sm")} اعكس الاتجاه</button></div>
    <div class="flash ${session.shown ? "shown" : ""}" id="flash">
      <div class="f-front" dir="auto">${esc(front)}</div>
      <button class="icon-btn" id="sayFront">${icon("speaker")}</button>
      ${session.shown ? `<div class="f-back" dir="auto">${esc(back)}</div>${extra}<button class="icon-btn" id="sayBack">${icon("volume")}</button>` : `<div class="muted" style="margin-top:14px">اضغط لإظهار الترجمة</div>`}
    </div>
    ${session.shown ? `<div class="rate-row"><button class="btn danger" data-q="0">لم أعرفها</button><button class="btn outline" data-q="1">صعبة</button><button class="btn ok" data-q="2">عرفتها ✓</button></div>` : `<button class="btn block big" id="showAns">أظهر الترجمة</button>`}`;
  const show = () => {
    if (!session.shown) {
      session.shown = true;
      renderLearn();
      X.speak(back, kindOf(bLang));
    }
  };
  $("#flash").onclick = (e) => {
    if (!e.target.closest("button")) show();
  };
  $("#showAns") && ($("#showAns").onclick = show);
  $("#sayFront").onclick = () => X.speak(front, kindOf(fLang));
  $("#sayBack") && ($("#sayBack").onclick = () => X.speak(back, kindOf(bLang)));
  $("#flipDir").onclick = () => {
    flipDir = !flipDir;
    session.shown = false;
    renderLearn();
  };
  $$("[data-q]", el).forEach((b) => b.onclick = async () => {
    const q = +b.dataset.q;
    await rate(card, q);
    if (q === 0) session.list.push(card);
    session.i++;
    session.done++;
    session.shown = false;
    renderLearn();
    updateHomeDue();
  });
}
let quiz = null;
async function quizPool() {
  const favs = (await db.all("favorites")).filter((f) => f.src && resOf(f) && f.src.split(/\s+/).length <= 4);
  const pool = favs.map((f) => f.from === "ar" ? { ar: f.src, en: enOf(f) } : { ar: f.ar, en: f.src });
  const w = await wodPool();
  for (const x of shuffle(w).slice(0, 60)) pool.push({ ar: x.ar, en: convert(x.en, X.S().variant === "uk" ? "uk" : "us") });
  const seen = /* @__PURE__ */ new Set();
  return pool.filter((p) => p.ar && p.en && !seen.has(p.ar) && seen.add(p.ar));
}
async function newQuiz() {
  const pool = await quizPool();
  const qs = shuffle(pool).slice(0, 10).map((p) => {
    const toEn = Math.random() < 0.5;
    const ans = toEn ? p.en : p.ar;
    const wrong = shuffle(pool.filter((o) => o !== p).map((o) => toEn ? o.en : o.ar)).filter((x) => x !== ans).slice(0, 3);
    return { prompt: toEn ? p.ar : p.en, pLang: toEn ? "ar" : "en", ans, opts: shuffle([ans, ...wrong]) };
  });
  quiz = { qs, i: 0, score: 0, combo: 0, ok: 0, picked: null };
}
function renderQuiz(el) {
  if (!quiz) {
    const st = getStats();
    el.innerHTML = `<div class="card" style="text-align:center;padding:24px">${icon("quiz", "lg")}<h3 style="margin:8px 0 4px">اختبر نفسك</h3><p class="muted" style="margin:0 0 14px;font-size:.9em">10 أسئلة من محفوظاتك وكلمات اليوم. كل إجابة صحيحة 10 نقاط، والإجابات المتتالية تعطيك نقاطا إضافية.</p>
      <div class="learn-stats" style="justify-content:center"><span>أفضل نتيجة <b>${st.quizBest || 0}</b></span><span>اختبارات <b>${st.quizPlayed || 0}</b></span><span>الدقة <b>${st.quizQ ? Math.round(st.quizOk / st.quizQ * 100) : 0}%</b></span></div>
      <button class="btn big" id="startQuiz" style="margin-top:12px">ابدأ الاختبار</button></div>`;
    $("#startQuiz").onclick = async () => {
      await newQuiz();
      renderLearn();
    };
    return;
  }
  const q = quiz.qs[quiz.i];
  if (!q) {
    const st = getStats();
    const best = quiz.score > (st.quizBest || 0);
    bump((s) => {
      var _a, _b, _c;
      s.quizPlayed++;
      s.quizQ += quiz.qs.length;
      s.quizOk += quiz.ok;
      s.quizBest = Math.max(s.quizBest || 0, quiz.score);
      (_c = (_a = s.days)[_b = today()]) != null ? _c : _a[_b] = 0;
    });
    el.innerHTML = `<div class="card" style="text-align:center;padding:26px"><div style="font-size:2.6em">${quiz.ok >= 8 ? "🏆" : quiz.ok >= 5 ? "👏" : "💪"}</div><h3 style="margin:6px 0">نتيجتك ${quiz.score} نقطة</h3><p class="muted" style="margin:0">أجبت ${quiz.ok} من ${quiz.qs.length} بشكل صحيح${best ? " · رقم قياسي جديد! 🎉" : ""}</p>
      <div class="row" style="justify-content:center;margin-top:14px"><button class="btn" id="retry">اختبار جديد</button><button class="btn ghost" id="toCards">راجع البطاقات</button></div></div>`;
    $("#retry").onclick = async () => {
      await newQuiz();
      renderLearn();
    };
    $("#toCards").onclick = () => {
      quiz = null;
      setTab("cards");
    };
    return;
  }
  el.innerHTML = `<div class="row sb" style="margin:0 2px 8px"><small class="muted">السؤال ${quiz.i + 1} من ${quiz.qs.length}</small><b style="color:var(--primary)">${quiz.score} نقطة ${quiz.combo > 1 ? `· ${icon("fire", "sm")} ×${quiz.combo}` : ""}</b></div>
    <div class="progress" style="margin-bottom:12px"><i style="width:${quiz.i / quiz.qs.length * 100}%"></i></div>
    <div class="card quiz-q"><small class="muted">${q.pLang === "ar" ? "ما معنى هذه الكلمة بالإنجليزية؟" : "ما معنى هذه الكلمة بالعربية؟"}</small><div class="qq" dir="auto">${esc(q.prompt)}</div><button class="icon-btn" id="sayQ">${icon("speaker")}</button></div>
    <div class="quiz-opts">${q.opts.map((o, i) => `<button class="qopt ${quiz.picked != null ? o === q.ans ? "right" : i === quiz.picked ? "wrong" : "" : ""}" data-i="${i}" dir="auto" ${quiz.picked != null ? "disabled" : ""}>${esc(o)}</button>`).join("")}</div>
    ${quiz.picked != null ? `<button class="btn block big" id="nextQ" style="margin-top:12px">${quiz.i + 1 < quiz.qs.length ? "السؤال التالي" : "النتيجة"}</button>` : ""}`;
  $("#sayQ").onclick = () => X.speak(q.prompt, kindOf(q.pLang));
  $$(".qopt", el).forEach((b) => b.onclick = () => {
    var _a;
    const i = +b.dataset.i;
    quiz.picked = i;
    if (q.opts[i] === q.ans) {
      quiz.combo++;
      quiz.ok++;
      quiz.score += 10 + (quiz.combo > 1 ? (quiz.combo - 1) * 2 : 0);
    } else {
      quiz.combo = 0;
      (_a = navigator.vibrate) == null ? void 0 : _a.call(navigator, 80);
    }
    renderLearn();
  });
  $("#nextQ") && ($("#nextQ").onclick = () => {
    quiz.i++;
    quiz.picked = null;
    renderLearn();
  });
}
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let pron = { lang: "en", item: null, res: null, listening: false }, pronRec = null;
function levDist(a, b) {
  const m = a.length, n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}
const pnorm = (s, lang) => (lang === "ar" ? normAr(s) : normEn(s).replace(/'/g, "")).replace(/[^\p{L}\p{N} ]/gu, "").trim();
function similarity(a, b, lang) {
  a = pnorm(a, lang);
  b = pnorm(b, lang);
  const d = levDist(a, b);
  return Math.max(0, Math.round((1 - d / Math.max(a.length, b.length, 1)) * 100));
}
async function nextPron() {
  const favs = (await db.all("favorites")).filter((f) => f.src && resOf(f));
  const cand = favs.map((f) => pron.lang === "en" ? f.from === "ar" ? enOf(f) : f.src : f.from === "ar" ? f.src : f.ar).filter(Boolean);
  const w = await wodPool();
  for (const x of shuffle(w).slice(0, 30)) cand.push(pron.lang === "en" ? convert(x.en, X.S().variant === "uk" ? "uk" : "us").replace(/^to /, "") : x.ar);
  const ph = dict.entries.filter((e) => e.kind === "phrase" && !e.src && e.en.split(" ").length <= 7);
  for (const e of shuffle(ph).slice(0, 20)) cand.push(pron.lang === "en" ? e.en : e.ar);
  pron.item = shuffle(cand.filter((c) => c.length < 90).map((c) => c.replace(/^to /, "")))[0] || (pron.lang === "en" ? "Hello, how are you?" : "مرحبا، كيف حالك؟");
  pron.res = null;
}
function renderPron(el) {
  if (!SR) {
    el.innerHTML = `<div class="empty">${icon("mic")}<div><b>متصفحك لا يدعم التعرف على الكلام</b><br>جرّب متصفح Chrome أو Edge أو Safari الحديث.</div></div>`;
    return;
  }
  if (!pron.item) {
    nextPron().then(() => renderLearn());
    el.innerHTML = '<div class="empty"><span class="spinner"></span></div>';
    return;
  }
  const r = pron.res;
  const col = r ? r.score >= 85 ? "var(--ok)" : r.score >= 60 ? "#b06000" : "var(--danger)" : "";
  el.innerHTML = `<div class="seg" id="pronLang" style="margin-bottom:12px"><button data-v="en" class="${pron.lang === "en" ? "on" : ""}">الإنجليزية</button><button data-v="ar" class="${pron.lang === "ar" ? "on" : ""}">العربية</button></div>
    <div class="card" style="text-align:center;padding:22px">
      <small class="muted">استمع ثم اضغط الميكروفون واقرأ بصوت واضح</small>
      <div class="pron-text" dir="auto">${r ? r.marked : esc(pron.item)}</div>
      <div class="row" style="justify-content:center;gap:14px">
        <button class="icon-btn big-ico" id="pronSay" title="استمع">${icon("speaker")}</button>
        <button class="mic-btn ${pron.listening ? "on" : ""}" id="pronMic" style="width:64px;height:64px" title="تكلّم">${icon("mic", "lg")}</button>
      </div>
      ${pron.listening ? '<p class="muted">أستمع إليك… تكلّم الآن</p>' : ""}
      ${r ? `<div class="pron-score" style="color:${col}">${r.score}%</div><div style="font-weight:600">${r.score >= 85 ? "ممتاز! نطقك واضح 👏" : r.score >= 60 ? "جيد، حاول مرة أخرى بوضوح أكثر" : "حاول مرة أخرى ببطء"}</div><div class="muted" dir="auto" style="font-size:.88em;margin-top:6px">سمعتُ: «${esc(r.heard)}»</div>` : ""}
    </div>
    <div class="row" style="justify-content:center"><button class="btn ghost" id="pronNext">جملة أخرى</button></div>
    <p class="muted" style="font-size:.75em;text-align:center">التعرف على الكلام يتم عبر خدمة المتصفح وقد يحتاج إلى إنترنت.</p>`;
  $$("#pronLang button").forEach((b) => b.onclick = async () => {
    pron.lang = b.dataset.v;
    pron.item = null;
    renderLearn();
  });
  $("#pronSay").onclick = () => X.speak(pron.item, kindOf(pron.lang));
  $("#pronNext").onclick = async () => {
    await nextPron();
    renderLearn();
  };
  $("#pronMic").onclick = () => {
    if (pron.listening) {
      try {
        pronRec == null ? void 0 : pronRec.stop();
      } catch (e) {
      }
      return;
    }
    pronRec = new SR();
    pronRec.lang = pron.lang === "ar" ? "ar-SA" : X.S().variant === "uk" ? "en-GB" : "en-US";
    pronRec.maxAlternatives = 4;
    pronRec.interimResults = false;
    pronRec.onresult = (e) => {
      const alts = [...e.results[0]].map((a) => a.transcript);
      let best = { score: -1, heard: "" };
      for (const a of alts) {
        const s = similarity(pron.item, a, pron.lang);
        if (s > best.score) best = { score: s, heard: a };
      }
      const heardW = new Set(pnorm(best.heard, pron.lang).split(" "));
      best.marked = pron.item.split(/(\s+)/).map((w) => /\s/.test(w) ? w : `<span class="${heardW.has(pnorm(w, pron.lang)) ? "w-ok" : "w-bad"}">${esc(w)}</span>`).join("");
      pron.res = best;
      bump((s) => {
        var _a, _b, _c;
        s.pronTries++;
        s.pronBest = Math.max(s.pronBest || 0, best.score);
        (_c = (_a = s.days)[_b = today()]) != null ? _c : _a[_b] = 0;
      });
    };
    pronRec.onerror = (e) => {
      if (e.error === "not-allowed") X.toast("اسمح باستخدام الميكروفون");
      else if (e.error === "network") X.toast("التعرف على الكلام يحتاج إلى إنترنت");
      else if (e.error === "no-speech") X.toast("لم أسمع شيئا، حاول مرة أخرى");
    };
    pronRec.onend = () => {
      pron.listening = false;
      renderLearn();
    };
    try {
      pronRec.start();
      pron.listening = true;
      renderLearn();
    } catch (e) {
    }
  };
}
function setTab(t) {
  learnTab = t;
  $$("#learnTabs button").forEach((b) => b.classList.toggle("on", b.dataset.v === t));
  renderLearn();
}
function renderLearn() {
  const n = streak();
  $("#streakBadge").innerHTML = n ? `${icon("fire", "sm")} ${n === 1 ? "يوم واحد" : n + " أيام"} على التوالي` : "";
  $$("#learnTabs button").forEach((b) => {
    b.classList.toggle("on", b.dataset.v === learnTab);
    b.onclick = () => setTab(b.dataset.v);
  });
  const el = $("#learnBody");
  ({ cards: renderCards, quiz: renderQuiz, pron: renderPron })[learnTab](el);
}
async function updateHomeDue() {
  const el = $("#learnDue");
  if (!el || !X) return;
  if (X.S().srsRemind === false) {
    el.textContent = "بطاقات واختبارات ونطق";
    el.classList.remove("due");
    return;
  }
  const n = await dueCount();
  el.textContent = n ? `${n} بطاقة تنتظر المراجعة اليوم` : "بطاقات واختبارات ونطق";
  el.classList.toggle("due", n > 0);
}
const SIT_ICON = [["الممرض", "👩‍⚕️"], ["المطار", "✈️"], ["المواصلات", "🚌"], ["التعارف", "🤝"], ["المطعم", "🍽️"], ["الطبيب", "🩺"], ["المستشفى", "🏥"], ["السيارة", "🚗"], ["الفندق", "🏨"], ["التسوق عبر", "🛒"], ["التسوق", "🛍️"], ["البنك", "🏦"], ["الطوارئ", "🚨"], ["الهاتف", "📱"], ["التكنولوجيا", "💻"], ["الجامعة", "🎓"], ["الدراسة", "📚"], ["المدرسة", "🎒"], ["العمل الحر", "💼"], ["العمل", "💼"], ["الطقس", "☀️"], ["الوقت", "⏰"], ["البيت", "🏠"], ["المطبخ", "🍳"], ["الطعام", "🥘"], ["السكن", "🔑"], ["المشاعر", "❤️"], ["العائلة", "👨‍👩‍👧"], ["الدين", "🕌"], ["العبادة", "🕌"], ["الحكومية", "🏛️"], ["السوق", "🧺"], ["التواصل", "💬"], ["الاتجاهات", "🧭"], ["الرياضة", "⚽"], ["الأخبار", "📰"], ["الصحة", "💪"], ["المجاملات", "🎉"], ["رسائل", "✉️"], ["السفر", "🧳"], ["أسئلة", "❓"]];
const sitIcon = (c) => (SIT_ICON.find(([k]) => c.includes(k)) || [0, "💬"])[1];
let sitCat = null;
function renderPhrasebook() {
  var _a;
  const cats = {};
  for (const e of dict.entries) if (e.kind === "phrase" && !e.src && /^جمل/.test(e.cat || "")) (cats[_a = e.cat] || (cats[_a] = [])).push(e);
  const names = Object.keys(cats).sort((a, b) => a.startsWith("جمل طويلة") - b.startsWith("جمل طويلة") || cats[b].length - cats[a].length);
  const label = (c) => c.replace(/^جمل( طويلة)?:\s*/, "") + (c.startsWith("جمل طويلة") ? " (جمل طويلة)" : "");
  $("#sitGrid").innerHTML = names.map((c) => `<button class="sit ${c === sitCat ? "on" : ""}" data-c="${esc(c)}"><span class="em">${sitIcon(c)}</span><b>${esc(label(c))}</b><small>${cats[c].length} جملة</small></button>`).join("");
  $$("#sitGrid .sit").forEach((b) => b.onclick = () => {
    sitCat = b.dataset.c;
    renderPhrasebook();
    $("#sitList").scrollIntoView({ behavior: "smooth", block: "start" });
  });
  const list = sitCat ? cats[sitCat] || [] : [];
  $("#sitList").innerHTML = !sitCat ? "" : `<h2 class="sec">${sitIcon(sitCat)} ${esc(label(sitCat))}</h2><div class="list">${list.map((e, i) => `
    <div class="item phr" data-i="${i}"><div class="txt"><div class="a">${esc(e.ar)}</div><div class="e" dir="ltr">${esc(X.S().variant === "uk" && e.uk ? e.uk : e.en)}</div></div>
    <button class="icon-btn" data-act="ar" title="نطق عربي">${icon("speaker", "sm")}</button><button class="icon-btn" data-act="en" title="نطق إنجليزي">${icon("volume", "sm")}</button><button class="icon-btn" data-act="big" title="اعرضها بخط كبير">${icon("columns", "sm")}</button></div>`).join("")}</div>`;
  $$("#sitList .item").forEach((it) => {
    const e = list[+it.dataset.i];
    const en = X.S().variant === "uk" && e.uk ? e.uk : e.en;
    $(".txt", it).onclick = () => X.openInTranslator(e.ar, "ar");
    $("[data-act=ar]", it).onclick = () => X.speak(e.ar, "ar");
    $("[data-act=en]", it).onclick = () => X.speak(en, kindOf("en"));
    $("[data-act=big]", it).onclick = () => showBig(e.ar, en);
  });
}
function showBig(ar, en) {
  X.modal(`<div class="big-show"><div class="bs-en" dir="ltr">${esc(en)}</div><div class="bs-ar">${esc(ar)}</div>
    <div class="row" style="justify-content:center;margin-top:16px"><button class="btn" id="bsEn">${icon("volume", "sm")} English</button><button class="btn ghost" id="bsAr">${icon("speaker", "sm")} عربي</button><button class="btn ghost" data-close>إغلاق</button></div></div>`);
  $("#bsEn").onclick = () => X.speak(en, kindOf("en"));
  $("#bsAr").onclick = () => X.speak(ar, "ar");
}
let exIdx = null;
const STOP = /* @__PURE__ */ new Set(["the", "a", "an", "to", "of", "is", "in", "on", "and", "i", "you", "it", "be", "at", "for", "في", "من", "على", "الى", "عن", "و", "هل", "ما", "لا", "ان", "هذا", "هذه"]);
function buildExIdx() {
  exIdx = { ar: /* @__PURE__ */ new Map(), en: /* @__PURE__ */ new Map() };
  const add = (m, t, e) => {
    if (t.length < 2 || STOP.has(t)) return;
    let l = m.get(t);
    if (!l) m.set(t, l = []);
    if (l.length < 40) l.push(e);
  };
  const ph = dict.entries.filter((e) => e.kind === "phrase" && e.en && e.ar && e.en.length < 140);
  ph.sort((a, b) => (a.src ? 1 : 0) - (b.src ? 1 : 0));
  for (const e of ph) {
    for (const t of new Set(normAr(e.ar).split(" "))) {
      add(exIdx.ar, t, e);
      if (t.startsWith("ال") && t.length > 3) add(exIdx.ar, t.slice(2), e);
    }
    for (const t of new Set(normEn(e.en).split(" "))) add(exIdx.en, t, e);
  }
}
function examplesFor(text, from, n = 3) {
  if (!exIdx) buildExIdx();
  const toks = (from === "ar" ? normAr(text) : normEn(text).replace(/^to /, "")).split(" ").filter((t) => t && !STOP.has(t));
  if (!toks.length || toks.length > 3) return [];
  const m = exIdx[from];
  let res = null;
  for (const t of toks) {
    const l = m.get(t) || (from === "ar" && t.startsWith("ال") ? m.get(t.slice(2)) : null) || [];
    res = res ? res.filter((e) => l.includes(e)) : [...l];
  }
  const self = from === "ar" ? normAr(text) : normEn(text);
  return (res || []).filter((e) => (from === "ar" ? normAr(e.ar) : normEn(e.en)) !== self).sort((a, b) => a.en.length - b.en.length).slice(0, n);
}
function renderExamples(r) {
  const el = $("#examples");
  const ex = r && r.src.length < 40 ? examplesFor(r.src, r.from) : [];
  if (!ex.length) {
    el.classList.add("hide");
    el.innerHTML = "";
    return;
  }
  el.classList.remove("hide");
  el.innerHTML = `<div class="ex-h">${icon("book", "sm")} أمثلة على الاستخدام</div>` + ex.map((e, i) => `<div class="ex" data-i="${i}"><div class="ex-t"><div>${esc(e.ar)}</div><div dir="ltr" class="muted">${esc(X.S().variant === "uk" && e.uk ? e.uk : e.en)}</div></div><button class="icon-btn" title="استمع">${icon("volume", "sm")}</button></div>`).join("");
  $$(".ex", el).forEach((d) => {
    const e = ex[+d.dataset.i];
    $("button", d).onclick = () => X.speak(r.from === "ar" ? X.S().variant === "uk" && e.uk ? e.uk : e.en : e.ar, r.from === "ar" ? kindOf("en") : "ar");
    $(".ex-t", d).onclick = () => X.openInTranslator(r.from === "ar" ? e.ar : e.en, r.from);
  });
}
let TSK = null, tskP = null;
function loadTashkeel() {
  return tskP || (tskP = fetch("data/tashkeel.json").then((r) => r.json()).then((d) => {
    TSK = d;
    return d;
  }).catch(() => {
    tskP = null;
    return null;
  }));
}
const HAS_DIAC = /[ً-ْ]/;
const FINAL = /[ً-ِْ]+$/;
function tashkeelSync(text) {
  if (!TSK || !text) return text;
  const { w, c } = TSK;
  let prev = "^";
  return text.replace(/[ء-يً-ْ]+/g, (tok) => {
    if (HAS_DIAC.test(tok)) {
      prev = tok.replace(/[ً-ْ]/g, "");
      return tok;
    }
    let r = c[prev + " " + tok] || w[tok];
    if (!r && tok.length > 2) {
      const rest = tok.slice(1);
      if (/^[وف]/.test(tok) && w[rest]) r = tok[0] + "َ" + w[rest];
      else if (/^[بل]/.test(tok) && w[rest]) r = tok[0] + "ِ" + w[rest];
      else if (/^ك/.test(tok) && w[rest]) r = "كَ" + w[rest];
    }
    prev = tok;
    if (!r) return tok;
    if (/ًا$|ًى$/.test(r) || /ً$/.test(r)) return r;
    return r.replace(FINAL, "");
  });
}
async function tashkeel(text) {
  await loadTashkeel();
  return tashkeelSync(text);
}
const stripDiac = (s) => s.replace(/[ً-ْٰ]/g, "");
function shareLink(src, from) {
  return `${location.origin}${location.pathname}?t=${encodeURIComponent(src)}&from=${from}`;
}
function exportBlocks(r) {
  const C = X.CONFIG();
  const b = [{ text: C.siteName + " — " + C.platform, bold: true, size: 30, color: "1A73E8" }, { text: r.from === "ar" ? "النص العربي:" : "English text:", bold: true, color: "5F6670" }, { text: r.src, size: 28 }];
  if (r.from === "ar") {
    b.push({ text: "English translation:", bold: true, color: "5F6670" });
    if (r.us === r.uk || X.S().variant !== "both") b.push({ text: X.S().variant === "uk" ? r.uk : r.us, size: 28 });
    else b.push({ text: "🇺🇸 American: " + r.us, size: 28 }, { text: "🇬🇧 British: " + r.uk, size: 28 });
  } else b.push({ text: "الترجمة العربية:", bold: true, color: "5F6670" }, { text: r.ar, size: 28 });
  b.push({ text: "© " + C.platform + " — " + location.host, size: 18, color: "8A9099" });
  return b;
}
async function exportImage(r) {
  var _a;
  await document.fonts.load('600 40px "Plex Arabic"').catch(() => {
  });
  const C = X.CONFIG(), W = 1080, pad = 70;
  const cv = document.createElement("canvas");
  const g = cv.getContext("2d");
  const out = r.from === "ar" ? X.S().variant === "both" && r.us !== r.uk ? `🇺🇸 ${r.us}
🇬🇧 ${r.uk}` : X.S().variant === "uk" ? r.uk : r.us : r.ar;
  const wrap = (text, font, maxW) => {
    g.font = font;
    const lines = [];
    for (const para of text.split("\n")) {
      let line = "";
      for (const w of para.split(" ")) {
        const t = line ? line + " " + w : w;
        if (g.measureText(t).width > maxW && line) {
          lines.push(line);
          line = w;
        } else line = t;
      }
      lines.push(line);
    }
    return lines;
  };
  const F1 = '500 46px "Plex Arabic", sans-serif', F2 = '600 52px "Plex Arabic", sans-serif';
  const L1 = wrap(r.src, F1, W - pad * 2 - 40).slice(0, 14), L2 = wrap(out, F2, W - pad * 2 - 40).slice(0, 16);
  const H = 230 + L1.length * 66 + 120 + L2.length * 74 + 200;
  cv.width = W;
  cv.height = H;
  g.fillStyle = "#f6f8fc";
  g.fillRect(0, 0, W, H);
  g.fillStyle = "#1a73e8";
  g.fillRect(0, 0, W, 150);
  try {
    const img = new Image();
    img.src = "icons/icon-192.png";
    await img.decode();
    g.drawImage(img, W - pad - 96, 27, 96, 96);
  } catch (e) {
  }
  g.direction = "rtl";
  g.textAlign = "right";
  g.fillStyle = "#fff";
  g.font = '700 46px "Plex Arabic", sans-serif';
  g.fillText(C.siteName, W - pad - 116, 82);
  g.font = '400 28px "Plex Arabic", sans-serif';
  g.fillText(C.platform, W - pad - 116, 124);
  const box = (y, h, lines, font, lh, color, label, rtl) => {
    g.fillStyle = "#fff";
    g.beginPath();
    g.roundRect ? g.roundRect(pad, y, W - pad * 2, h, 28) : g.rect(pad, y, W - pad * 2, h);
    g.fill();
    g.direction = "rtl";
    g.textAlign = "right";
    g.fillStyle = "#5f6670";
    g.font = '500 28px "Plex Arabic", sans-serif';
    g.fillText(label, W - pad - 24, y + 48);
    g.direction = rtl ? "rtl" : "ltr";
    g.textAlign = rtl ? "right" : "left";
    g.fillStyle = color;
    g.font = font;
    lines.forEach((l, i) => g.fillText(l, rtl ? W - pad - 24 : pad + 24, y + 100 + i * lh));
  };
  const h1 = 80 + L1.length * 66, y1 = 190;
  box(y1, h1, L1, F1, 66, "#1f2328", r.from === "ar" ? "النص" : "النص الإنجليزي", r.from === "ar");
  const y2 = y1 + h1 + 30, h2 = 90 + L2.length * 74;
  box(y2, h2, L2, F2, 74, "#174ea6", "الترجمة", r.from !== "ar");
  g.direction = "rtl";
  g.textAlign = "center";
  g.fillStyle = "#8a9099";
  g.font = '400 26px "Plex Arabic", sans-serif';
  g.fillText(`© ${C.platform} · ${location.host}`, W / 2, H - 50);
  const blob = await new Promise((res) => cv.toBlob(res, "image/png"));
  const file = new File([blob], "ترجمة-أبو-إياد.png", { type: "image/png" });
  if ((_a = navigator.canShare) == null ? void 0 : _a.call(navigator, { files: [file] })) {
    try {
      await navigator.share({ files: [file], text: C.siteName });
      return;
    } catch (e) {
      if (e.name === "AbortError") return;
    }
  }
  download(blob, file.name);
}
function printPDF(title, bodyHTML) {
  const C = X.CONFIG();
  const base = location.href.replace(/[#?].*$/, "").replace(/[^/]*$/, "");
  const html = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>${esc(title)}</title><style>
    @font-face{font-family:P;src:url(${base}fonts/plex-arabic-400.woff2)}@font-face{font-family:P;font-weight:700;src:url(${base}fonts/plex-arabic-700.woff2)}
    body{font-family:P,Arial,sans-serif;margin:32px;color:#1f2328;line-height:1.8}h1{color:#1a73e8;font-size:22px;margin:0}.p{color:#5f6670;font-size:13px;margin-bottom:22px}
    .b{border:1px solid #dfe4ec;border-radius:12px;padding:14px 18px;margin:10px 0}.l{color:#5f6670;font-size:12px}.t{font-size:18px}
    table{width:100%;border-collapse:collapse}td{border:1px solid #dfe4ec;padding:8px 10px;vertical-align:top;width:50%}.f{margin-top:28px;color:#8a9099;font-size:12px;text-align:center}</style></head>
    <body><h1>${esc(C.siteName)}</h1><div class="p">${esc(C.platform)}</div>${bodyHTML}<div class="f">© ${esc(C.platform)} — ${esc(location.host)}</div></body></html>`;
  const fr = document.createElement("iframe");
  fr.style.cssText = "position:fixed;width:0;height:0;border:0;left:-9999px";
  document.body.append(fr);
  fr.onload = () => setTimeout(() => {
    try {
      fr.contentWindow.focus();
      fr.contentWindow.print();
    } catch (e) {
      X.toast("تعذرت الطباعة");
    }
    setTimeout(() => fr.remove(), 6e4);
  }, 600);
  fr.srcdoc = html;
}
function openExport() {
  const r = X.current();
  if (!r) return;
  X.modal(`<h3 style="margin-top:0">تصدير الترجمة</h3><div class="exp-grid">
    <button class="exp" id="exImg">${icon("image")}<b>صورة</b><small>للمشاركة على واتساب</small></button>
    <button class="exp" id="exDoc">${icon("file")}<b>Word</b><small>ملف ‎.docx</small></button>
    <button class="exp" id="exPdf">${icon("download")}<b>PDF</b><small>طباعة أو حفظ PDF</small></button>
    <button class="exp" id="exTxt">${icon("copy")}<b>نص</b><small>ملف ‎.txt</small></button>
    <button class="exp" id="exLink">${icon("link")}<b>رابط</b><small>يفتح الترجمة مباشرة</small></button>
  </div><button class="btn ghost block" data-close style="margin-top:12px">إغلاق</button>`);
  const base = "ترجمة-أبو-إياد";
  $("#exImg").onclick = async () => {
    X.closeModal();
    X.toast("جاري تجهيز الصورة…");
    await exportImage(r);
  };
  $("#exDoc").onclick = async () => {
    X.closeModal();
    download(await buildDocx(exportBlocks(r)), base + ".docx");
  };
  $("#exPdf").onclick = () => {
    X.closeModal();
    const bl = exportBlocks(r).slice(1, -1);
    printPDF("ترجمة", bl.map((b) => b.bold ? `<div class="l">${esc(b.text)}</div>` : `<div class="b t" dir="auto">${esc(b.text)}</div>`).join(""));
  };
  $("#exTxt").onclick = () => {
    X.closeModal();
    download(new Blob([exportBlocks(r).map((b) => b.text).join("\n")], { type: "text/plain;charset=utf-8" }), base + ".txt");
  };
  $("#exLink").onclick = () => {
    X.closeModal();
    X.copy(shareLink(r.src, r.from));
  };
}
async function openCompare() {
  const r = X.current();
  if (!r) return;
  const sents = splitSentences(r.src);
  X.modal(`<h3 style="margin-top:0">${icon("columns", "sm")} مقارنة جملة بجملة</h3><div id="cmpBody"><span class="spinner"></span> جاري الترجمة…</div>`);
  $("#modalBody").classList.add("wide");
  const rows = [];
  for (const s of sents) {
    const t = await X.translateCore(s, r.from);
    rows.push([s, t.from === "en" ? t.ar : X.S().variant === "uk" ? t.uk : t.us]);
    if (!$("#cmpBody")) return;
  }
  $("#cmpBody").innerHTML = `<div class="cmp">${rows.map(([a, b], i) => `<div class="cmp-row"><div class="cmp-n">${i + 1}</div><div class="cmp-a" dir="auto">${esc(a)}</div><div class="cmp-b" dir="auto">${esc(b)}</div><button class="icon-btn" data-i="${i}" title="استمع">${icon("volume", "sm")}</button></div>`).join("")}</div>
    <div class="row" style="margin-top:12px"><button class="btn" id="cmpDoc">${icon("download", "sm")} تنزيل Word</button><button class="btn ghost" id="cmpPdf">PDF</button><button class="btn ghost" id="cmpCopy">${icon("copy", "sm")} نسخ</button><button class="btn ghost" data-close>إغلاق</button></div>`;
  $$(".cmp [data-i]").forEach((b) => b.onclick = () => X.speak(rows[+b.dataset.i][1], r.from === "ar" ? kindOf("en") : "ar"));
  $("#cmpCopy").onclick = () => X.copy(rows.map(([a, b]) => `${a}
${b}`).join("\n\n"));
  $("#cmpDoc").onclick = async () => {
    const C = X.CONFIG();
    download(await buildDocx([{ text: C.siteName, bold: true, size: 30, color: "1A73E8" }, ...rows.flatMap(([a, b], i) => [{ text: `${i + 1}. ${a}`, bold: true }, { text: b, color: "174EA6" }])]), "مقارنة-أبو-إياد.docx");
  };
  $("#cmpPdf").onclick = () => printPDF("مقارنة", `<table>${rows.map(([a, b]) => `<tr><td dir="auto">${esc(a)}</td><td dir="auto">${esc(b)}</td></tr>`).join("")}</table>`);
}
async function checkClipboard() {
  var _a;
  const chip = $("#clipChip");
  if (X.S().clipSuggest === false || document.visibilityState !== "visible" || !$(".page[data-page=home].active") || $("#input").value.trim()) return;
  try {
    const p = await ((_a = navigator.permissions) == null ? void 0 : _a.query({ name: "clipboard-read" }));
    if (!p || p.state !== "granted") return;
    const t = (await navigator.clipboard.readText()).trim();
    if (!t || t.length > 5e3 || t === localStorage.getItem("clip:last") || !detectLang(t)) return;
    localStorage.setItem("clip:last", t);
    chip.innerHTML = `${icon("paste", "sm")}<span>ترجمة ما نسخته: <b>«${esc(t.length > 40 ? t.slice(0, 40) + "…" : t)}»</b></span><i data-x>${icon("x", "sm")}</i>`;
    chip.classList.remove("hide");
    chip.onclick = (e) => {
      chip.classList.add("hide");
      if (e.target.closest("[data-x]")) return;
      X.openInTranslator(t, detectLang(t));
    };
    setTimeout(() => chip.classList.add("hide"), 15e3);
  } catch (e) {
  }
}
function bindImagePaste() {
  const pick = (items) => {
    var _a;
    for (const it of items || []) {
      if ((_a = it.type) == null ? void 0 : _a.startsWith("image/")) return it.getAsFile ? it.getAsFile() : it;
    }
    return null;
  };
  document.addEventListener("paste", (e) => {
    var _a;
    if (!$(".page[data-page=image].active")) return;
    const f = pick((_a = e.clipboardData) == null ? void 0 : _a.items);
    if (f) {
      e.preventDefault();
      X.handleImage(f);
    }
  });
  $("#pasteImg").onclick = async () => {
    try {
      for (const item of await navigator.clipboard.read()) {
        const type = item.types.find((t) => t.startsWith("image/"));
        if (type) return X.handleImage(new File([await item.getType(type)], "clip.png", { type }));
      }
      X.toast("لا توجد صورة منسوخة");
    } catch (e) {
      X.toast("انسخ صورة أولا ثم اضغط لصق، أو استخدم Ctrl+V");
    }
  };
  const dz = $("#dropZone");
  ["dragenter", "dragover"].forEach((ev) => dz.addEventListener(ev, (e) => {
    e.preventDefault();
    dz.classList.add("over");
  }));
  ["dragleave", "drop"].forEach((ev) => dz.addEventListener(ev, (e) => {
    e.preventDefault();
    dz.classList.remove("over");
  }));
  dz.addEventListener("drop", (e) => {
    var _a;
    const f = [...((_a = e.dataTransfer) == null ? void 0 : _a.files) || []].find((f2) => f2.type.startsWith("image/"));
    if (f) X.handleImage(f);
    else X.toast("أفلت صورة فقط");
  });
}
function openSuggest(word = "") {
  const lang = detectLang(word) || "ar";
  X.modal(`<h3 style="margin-top:0">${icon("bulb", "sm")} اقترح كلمة ناقصة</h3>
    <label class="f2">الكلمة أو العبارة<input id="sgW" class="in2" dir="auto" value="${esc(word)}"></label>
    <label class="f2">ترجمتها<input id="sgT" class="in2" dir="auto" placeholder="${lang === "ar" ? "English translation" : "الترجمة العربية"}"></label>
    <label class="f2">مثال أو ملاحظة (اختياري)<input id="sgN" class="in2" dir="auto"></label>
    <label class="row" style="gap:8px;font-size:.88em;margin:6px 0"><input type="checkbox" id="sgLocal" checked> أضفها لقاموسي على هذا الجهاز الآن</label>
    <div class="row" style="margin-top:10px">${X.waNumber() ? `<button class="btn" id="sgSend">${icon("whatsapp", "sm")} أرسل لأبو إياد</button>` : ""}<button class="btn ghost" id="sgSave">احفظ عندي فقط</button><button class="btn ghost" data-close>إلغاء</button></div>`);
  const save = async () => {
    const w = $("#sgW").value.trim(), t = $("#sgT").value.trim();
    if (!w || !t) {
      X.toast("اكتب الكلمة وترجمتها");
      return null;
    }
    if ($("#sgLocal").checked) await X.saveCorrection(w, detectLang(w) || "ar", t);
    return { w, t, n: $("#sgN").value.trim() };
  };
  $("#sgSave").onclick = async () => {
    if (await save()) {
      X.closeModal();
      X.toast("أُضيفت لقاموسك ✓");
    }
  };
  $("#sgSend") && ($("#sgSend").onclick = async () => {
    const d = await save();
    if (!d) return;
    const msg = `💡 اقتراح كلمة جديدة — ${X.CONFIG().siteName}

الكلمة: ${d.w}
الترجمة: ${d.t}${d.n ? `
ملاحظة/مثال: ${d.n}` : ""}`;
    window.open(`https://wa.me/${X.waNumber()}?text=${encodeURIComponent(msg)}`, "_blank", "noopener");
    X.closeModal();
  });
}
async function renderStats() {
  const s = getStats();
  const favs = await db.all("favorites");
  await loadSRS();
  const hist = await db.all("history");
  const learned = favs.filter((f) => {
    var _a;
    return (((_a = SRS[f.key]) == null ? void 0 : _a.box) || 0) >= 4;
  }).length;
  const due = await dueCount();
  const days = [...Array(7)].map((_, i) => today(Date.now() - (6 - i) * DAY));
  const vals = days.map((d) => s.days[d] || 0);
  const mx = Math.max(1, ...vals);
  const dn = (d) => (/* @__PURE__ */ new Date(d + "T12:00")).toLocaleDateString("ar", { weekday: "short" });
  const tile = (n, l, ic) => `<div class="st-tile">${icon(ic)}<b>${(+n || 0).toLocaleString("ar")}</b><small>${l}</small></div>`;
  $("#statsBody").innerHTML = `
    <div class="card streak-card">${icon("fire", "lg")}<div><b>${streak() === 1 ? "يوم واحد" : streak() + " أيام"} على التوالي</b><div class="muted" style="font-size:.85em">استخدمت المترجم ${Object.keys(s.days).length} يوما حتى الآن</div></div></div>
    <div class="st-grid">
      ${tile(s.total, "ترجمة", "globe")}${tile(s.days[today()] || 0, "ترجمة اليوم", "clock")}${tile(favs.length, "كلمة محفوظة", "star")}
      ${tile(learned, "كلمة أتقنتها", "cap")}${tile(due, "للمراجعة اليوم", "cards")}${tile(s.reviews, "مراجعة", "check")}
      ${tile(s.quizBest, "أفضل نتيجة اختبار", "quiz")}${tile(s.quizQ ? Math.round(s.quizOk / s.quizQ * 100) : 0, "دقة الاختبارات %", "sparkle")}${tile(s.pronBest, "أفضل نطق %", "mic")}
    </div>
    <h2 class="sec">ترجماتك آخر 7 أيام</h2>
    <div class="card"><div class="bars">${vals.map((v, i) => `<div class="bar"><span>${v}</span><i style="height:${Math.round(v / mx * 100)}%"></i><small>${dn(days[i])}</small></div>`).join("")}</div></div>
    <p class="muted" style="font-size:.8em;text-align:center">الإحصائيات محفوظة على جهازك فقط · في السجل ${hist.length.toLocaleString("ar")} ترجمة</p>`;
}
function renderNotice() {
  const n = X.CONFIG().notice;
  const el = $("#noticeCard");
  if (!n || !n.enabled || !(n.text || n.title)) return el.classList.add("hide");
  const id = String(n.id || n.title || n.text).slice(0, 80);
  if (localStorage.getItem("notice:closed") === id) return el.classList.add("hide");
  el.className = "notice " + (n.style || "info");
  el.innerHTML = `${icon(n.style === "update" ? "sparkle" : n.style === "warn" ? "info" : "bell")}<div class="n-body">${n.title ? `<b>${esc(n.title)}</b>` : ""}${n.text ? `<div>${esc(n.text)}</div>` : ""}${n.link ? `<a href="${esc(n.link)}" target="_blank" rel="noopener" class="n-link">${esc(n.linkText || "التفاصيل")}</a>` : ""}</div><button class="icon-btn" title="إغلاق">${icon("x", "sm")}</button>`;
  $("button", el).onclick = () => {
    localStorage.setItem("notice:closed", id);
    el.classList.add("hide");
  };
}
function afterRender(r) {
  const ar = r.from === "en";
  $("#tashkeelOut").classList.toggle("hide", !ar);
  if (ar && X.S().tashkeelOut) loadTashkeel().then(() => {
    if (X.current() === r) {
      $("#output").textContent = tashkeelSync(r.ar);
      $("#tashkeelOut").classList.add("on");
    }
  });
  else $("#tashkeelOut").classList.remove("on");
  $("#compareBtn").classList.toggle("hide", splitSentences(r.src).length < 2);
  renderExamples(r);
}
function onRoute(p) {
  if (!X) return;
  if (p === "learn") renderLearn();
  if (p === "medical") renderMedical();
  if (p === "phrases") renderPhrasebook();
  if (p === "stats") renderStats();
  if (p === "home") {
    updateHomeDue();
    setTimeout(checkClipboard, 400);
  }
  if (p === "settings") {
    const S = X.S();
    $("#clipToggle").checked = S.clipSuggest !== false;
    $("#clipToggle").onchange = (e) => {
      S.clipSuggest = e.target.checked;
      X.saveSettings();
    };
    $("#srsToggle").checked = S.srsRemind !== false;
    $("#srsToggle").onchange = (e) => {
      S.srsRemind = e.target.checked;
      X.saveSettings();
      updateHomeDue();
    };
  }
}
function initExtras(api) {
  X = api;
  markActive();
  renderNotice();
  bindImagePaste();
  $("#exportBtnOut").onclick = openExport;
  $("#compareBtn").onclick = openCompare;
  $("#suggestBtn").onclick = () => openSuggest($("#q").value.trim());
  $("#suggestTile").onclick = () => openSuggest();
  $("#tashkeelIn").onclick = async () => {
    const inp = $("#input");
    const v = inp.value;
    if (!v.trim() || detectLang(v) !== "ar") return X.toast("اكتب نصا عربيا أولا");
    if (HAS_DIAC.test(v)) {
      inp.value = stripDiac(v);
      X.toast("أُزيل التشكيل");
      return;
    }
    X.toast("جاري التشكيل…", 1200);
    inp.value = await tashkeel(v);
    if (!TSK) return X.toast("التشكيل يحتاج تنزيل البيانات مرة واحدة — اتصل بالإنترنت");
    X.toast("تشكيل تقريبي بدون حركات الإعراب ✓", 2500);
  };
  $("#tashkeelOut").onclick = async () => {
    const r = X.current();
    if (!r || r.from !== "en") return;
    const S = X.S();
    S.tashkeelOut = !S.tashkeelOut;
    X.saveSettings();
    if (S.tashkeelOut) {
      await loadTashkeel();
      $("#output").textContent = tashkeelSync(r.ar);
      X.toast("تشكيل تقريبي بدون حركات الإعراب");
    } else $("#output").textContent = r.ar;
    $("#tashkeelOut").classList.toggle("on", !!S.tashkeelOut);
  };
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      checkClipboard();
      markActive();
      updateHomeDue();
    }
  });
  setTimeout(() => window.requestIdleCallback ? requestIdleCallback(() => loadTashkeel(), { timeout: 8e3 }) : loadTashkeel(), 4e3);
  updateHomeDue();
}
let medTab = "abbr", medQT, medGrp = null;
function medMatch(q, ...fields) {
  if (!q) return true;
  const a = normAr(q), e = normEn(q);
  return fields.some((f) => f && (normAr(f).includes(a) || normEn(f).includes(e)));
}
function renderMedical() {
  var _a;
  $$("#medTabs button").forEach((b) => {
    b.classList.toggle("on", b.dataset.v === medTab);
    b.onclick = () => {
      medTab = b.dataset.v;
      renderMedical();
    };
  });
  const qEl = $("#medQ");
  qEl.oninput = () => {
    clearTimeout(medQT);
    medQT = setTimeout(renderMedical, 120);
  };
  const q = qEl.value.trim();
  const el = $("#medBody");
  const say = (t, l) => `<button class="icon-btn" data-say="${esc(t)}" data-l="${l}" title="استمع">${icon(l === "ar" ? "speaker" : "volume", "sm")}</button>`;
  if (medTab === "abbr") {
    const list = dict.entries.filter((e) => e.cat === "اختصارات طبية" && medMatch(q, e.abbr, e.full, e.ar, e.exp));
    el.innerHTML = `<p class="muted" style="font-size:.82em;margin:0 0 8px">${list.length} اختصار يستخدمه الطاقم الطبي يوميا. اضغط السماعة لسماع النطق.</p>` + list.map((e) => `
      <div class="med-card"><div class="row sb" style="align-items:flex-start"><div><span class="abbr" dir="ltr">${esc(e.abbr)}</span> <span class="muted" dir="ltr">${esc(e.full)}</span></div><span class="row" style="gap:0">${say(e.full, "en")}${say(e.ar, "ar")}</span></div>
      <div class="med-ar">${esc(e.ar)}</div><div class="muted med-exp">${esc(e.exp)}</div></div>`).join("") || `<div class="empty">لا نتائج</div>`;
  } else if (medTab === "terms") {
    const all = dict.entries.filter((e) => (e.cat === "مصطلحات التشريح" || e.cat === "مصطلحات طبية") && e.grp);
    const grps = [...new Set(all.map((e) => e.grp))];
    if (medGrp && !grps.includes(medGrp)) medGrp = null;
    const list = all.filter((e) => (!medGrp || e.grp === medGrp) && medMatch(q, e.en, e.ar, e.pron));
    const extra = q.length >= 2 ? dict.entries.filter((e) => e.cat === "طب وصحة" && medMatch(q, e.en, e.ar)).slice(0, 60) : [];
    el.innerHTML = `<div class="chips" style="margin-bottom:10px"><button class="chip ${!medGrp ? "on" : ""}" data-g="">الكل (${all.length})</button>${grps.map((g) => `<button class="chip ${g === medGrp ? "on" : ""}" data-g="${esc(g)}">${esc(g)}</button>`).join("")}</div>` + list.slice(0, 300).map((e) => `<div class="med-card"><div class="row sb" style="align-items:flex-start"><div><b dir="ltr" style="font-size:1.08em">${esc(e.en)}</b><div class="med-ar">${esc(e.ar)}</div><div class="muted" style="font-size:.85em">النطق: <b>${esc(e.pron)}</b> · ${esc(e.grp)}</div></div><span class="row" style="gap:0">${say(e.en, "en")}${say(e.ar, "ar")}</span></div></div>`).join("") + (extra.length ? `<h2 class="sec">من بنك المصطلحات الطبية (${extra.length}${extra.length === 60 ? "+" : ""})</h2>` + extra.map((e) => `<div class="med-card"><div class="row sb"><div><b dir="ltr">${esc(e.en)}</b><div class="med-ar">${esc(e.ar)}</div></div><span class="row" style="gap:0">${say(e.en, "en")}${say(e.ar, "ar")}</span></div></div>`).join("") : "") + (!list.length && !extra.length ? `<div class="empty">لا نتائج</div>` : "");
    $$("[data-g]", el).forEach((b) => b.onclick = () => {
      medGrp = b.dataset.g || null;
      renderMedical();
    });
  } else if (medTab === "patient") {
    const list = dict.entries.filter((e) => e.cat === "جمل: الممرض والمريض" && medMatch(q, e.ar, e.en, e.grp));
    const groups = {};
    for (const e of list) (groups[_a = e.grp] || (groups[_a] = [])).push(e);
    el.innerHTML = `<p class="muted" style="font-size:.82em;margin:0 0 8px">جمل جاهزة بلهجة يفهمها المريض. اضغط ${icon("columns", "sm")} لعرض الجملة للمريض بخط كبير.</p>` + Object.entries(groups).map(([g, l]) => `<h2 class="sec">${esc(g)}</h2><div class="list">${l.map((e) => `
      <div class="item" data-id="${esc(e.id)}"><div class="txt"><div class="a">${esc(e.ar)}</div><div class="e" dir="ltr">${esc(e.en)}</div></div>
      ${say(e.ar, "ar")}${say(e.en, "en")}<button class="icon-btn" data-big="${esc(e.id)}" title="اعرضها للمريض بخط كبير">${icon("columns", "sm")}</button></div>`).join("")}</div>`).join("") || `<div class="empty">لا نتائج</div>`;
    const byId = new Map(list.map((e) => [String(e.id), e]));
    $$("[data-big]", el).forEach((b) => b.onclick = () => {
      const e = byId.get(b.dataset.big);
      showBig(e.ar, e.en);
    });
    $$(".item .txt", el).forEach((t) => t.onclick = () => {
      const e = byId.get(t.parentElement.dataset.id);
      showBig(e.ar, e.en);
    });
  } else {
    const list = dict.entries.filter((e) => e.cat === "الأدوية" && medMatch(q, e.en, e.ar, e.brands, e.cls, e.use, (e.alt || []).join(" ")));
    el.innerHTML = `<div class="med-warn">${icon("shield", "sm")} <b>معلومات تعليمية للطلاب فقط.</b> ليست وصفة ولا تحدد جرعات. الجرعة يحددها الطبيب أو الصيدلي حسب حالة كل مريض.</div>` + list.map((e) => {
      var _a2;
      return `
      <div class="med-card" data-id="${esc(e.id)}"><div class="row sb" style="align-items:flex-start"><div><b dir="ltr" style="font-size:1.08em">${esc(e.en)}</b>${((_a2 = e.alt) == null ? void 0 : _a2.length) && /acetaminophen|albuterol|adrenaline/i.test(e.alt[0]) ? ` <span class="muted" dir="ltr">(${esc(e.alt[0])})</span>` : ""}<div class="med-ar">${esc(e.ar)}</div></div><span class="row" style="gap:0">${say(e.en, "en")}${say(e.ar, "ar")}</span></div>
      <div class="med-row"><span>النطق</span><b>${esc(e.pron || e.ar)}</b></div>
      <div class="med-row"><span>المجموعة</span>${esc(e.cls)}</div>
      <div class="med-row"><span>أسماء تجارية</span><bdi dir="ltr">${esc(e.brands)}</bdi></div>
      <div class="med-row"><span>الاستخدام</span>${esc(e.use)}</div>
      <div class="med-row"><span>انتبه</span>${esc(e.note)}</div>
      <button class="chip med-more" data-g="${esc(e.en)}">${icon("book", "sm")} جمل من كتاب علم الأدوية</button><div class="med-ex"></div></div>`;
    }).join("") || `<div class="empty">لا نتائج</div>`;
    $$(".med-more", el).forEach((b) => b.onclick = () => {
      const g = normEn(b.dataset.g).split(" ")[0], box = b.nextElementSibling;
      const ex = dict.entries.filter((e) => e.kind === "phrase" && /Pharmacology/i.test(e.book || "") && (" " + e._en + " ").includes(" " + g)).slice(0, 6);
      box.innerHTML = ex.length ? ex.map((e) => `<div class="med-sent"><div dir="ltr">${esc(e.en)}</div><div class="muted">${esc(e.ar)}</div></div>`).join("") : '<div class="muted" style="font-size:.85em">لا توجد جمل عن هذا الدواء في الكتاب.</div>';
      b.remove();
    });
  }
  $$("[data-say]", el).forEach((b) => b.onclick = (ev) => {
    ev.stopPropagation();
    X.speak(b.dataset.say, b.dataset.l === "ar" ? "ar" : kindOf("en"));
  });
}
export {
  afterRender,
  dueCount,
  examplesFor,
  initExtras,
  loadTashkeel,
  onRoute,
  onTranslate,
  renderLearn,
  renderMedical,
  renderPhrasebook,
  renderStats,
  shareLink,
  streak,
  tashkeel,
  tashkeelSync,
  updateHomeDue
};

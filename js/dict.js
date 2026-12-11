import { normAr, normEn, stripTo, detectLang, lev } from "./text.js";
import { arCandidates, enCandidates } from "./stem.js";
const dict = { entries: [], ar: /* @__PURE__ */ new Map(), en: /* @__PURE__ */ new Map(), names: /* @__PURE__ */ new Map(), cats: [], meta: [], forms: null, heads: null };
const knownAr = (t) => {
  var _a;
  return dict.ar.has(t) || !!((_a = dict.forms) == null ? void 0 : _a[t]);
};
async function loadForms(file = "data/forms.json") {
  try {
    const j = await (await fetch(file)).json();
    if (j.forms) {
      dict.forms = j.forms;
      dict.heads = j.heads;
      dict.formsMeta = j.meta;
    }
  } catch (e) {
  }
}
function formHeads(k) {
  if (!dict.forms) return [];
  const v = dict.forms[k];
  if (v == null) return [];
  return (Array.isArray(v) ? v : [v]).map((i) => dict.heads[i]);
}
function arRoots(word) {
  const out = [];
  for (const c of arCandidates(word)) {
    out.push(c);
    for (const h of formHeads(c)) out.push(h);
  }
  return [...new Set(out)];
}
function add(map, k, e) {
  if (!k) return;
  const l = map.get(k);
  if (l) {
    if (!l.includes(e)) l.push(e);
  } else map.set(k, [e]);
}
async function loadDictionaries(files) {
  const all = [];
  const meta = [];
  const loaded = await Promise.all(files.map((f) => fetch(f).then((r) => r.ok ? r.json() : null).catch((err) => {
    console.warn("تعذر تحميل", f, err);
    return null;
  })));
  loaded.forEach((j, n) => {
    if (!j) return;
    const f = files[n];
    meta.push({ file: f, ...j.meta || {}, count: (j.entries || []).length });
    (j.entries || []).forEach((e, i) => {
      var _a;
      e.id = f + "#" + ((_a = e.id) != null ? _a : i);
      all.push(e);
    });
  });
  await indexAsync(all);
  dict.meta = meta;
  return all.length;
}
const yieldUI = () => new Promise((r) => {
  var _a;
  return ((_a = self.scheduler) == null ? void 0 : _a.yield) ? self.scheduler.yield().then(r) : setTimeout(r, 0);
});
async function indexAsync(entries) {
  var _a;
  const ar = /* @__PURE__ */ new Map(), en = /* @__PURE__ */ new Map(), names = /* @__PURE__ */ new Map(), cats = /* @__PURE__ */ new Map();
  let t = performance.now();
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    e._ar = normAr(e.ar);
    e._en = normEn(e.en);
    e._uk = e.uk ? normEn(e.uk) : "";
    add(ar, e._ar, e);
    add(en, e._en, e);
    add(en, stripTo(e._en), e);
    if (e._uk) {
      add(en, e._uk, e);
      add(en, stripTo(e._uk), e);
    }
    if (e.alt) for (const a of e.alt) {
      const k = normEn(a);
      add(en, k, e);
      add(en, stripTo(k), e);
    }
    if (e.kind === "name" && !names.has(e._ar)) names.set(e._ar, e);
    cats.set(e.cat, (cats.get(e.cat) || 0) + 1);
    if ((i & 1023) === 0 && performance.now() - t > 30) {
      await yieldUI();
      t = performance.now();
    }
  }
  dict.entries = entries;
  dict.ar = ar;
  dict.en = en;
  dict.names = names;
  dict.cats = [...cats.entries()].map(([name, count]) => ({ name, count }));
  dict.sortedAr = null;
  dict.sortedEn = null;
  dict._nearAr = null;
  dict._nearEn = null;
  if ((_a = dict.user) == null ? void 0 : _a.length) for (const e of dict.user) indexOne(e);
}
function index(entries) {
  var _a;
  dict.entries = entries;
  dict.ar.clear();
  dict.en.clear();
  dict.names.clear();
  const cats = /* @__PURE__ */ new Map();
  for (const e of entries) {
    e._ar = normAr(e.ar);
    e._en = normEn(e.en);
    e._uk = e.uk ? normEn(e.uk) : "";
    add(dict.ar, e._ar, e);
    add(dict.en, e._en, e);
    add(dict.en, stripTo(e._en), e);
    if (e._uk) {
      add(dict.en, e._uk, e);
      add(dict.en, stripTo(e._uk), e);
    }
    if (e.alt) for (const a of e.alt) {
      const k = normEn(a);
      add(dict.en, k, e);
      add(dict.en, stripTo(k), e);
    }
    if (e.kind === "name" && !dict.names.has(e._ar)) dict.names.set(e._ar, e);
    cats.set(e.cat, (cats.get(e.cat) || 0) + 1);
  }
  dict.cats = [...cats.entries()].map(([name, count]) => ({ name, count }));
  dict.sortedAr = null;
  dict.sortedEn = null;
  dict._nearAr = null;
  dict._nearEn = null;
  if ((_a = dict.user) == null ? void 0 : _a.length) for (const e of dict.user) indexOne(e);
}
function indexOne(e) {
  e._ar = normAr(e.ar);
  e._en = normEn(e.en);
  e._uk = "";
  add(dict.ar, e._ar, e);
  add(dict.en, e._en, e);
  add(dict.en, stripTo(e._en), e);
  dict.entries.push(e);
  dict.sortedAr = null;
  dict.sortedEn = null;
}
function setUserEntries(list) {
  const old = new Set(dict.user || []);
  if (old.size) {
    dict.entries = dict.entries.filter((e) => !old.has(e));
    for (const m of [dict.ar, dict.en]) for (const [k, l] of m) {
      const f = l.filter((e) => !old.has(e));
      if (f.length !== l.length) {
        if (f.length) m.set(k, f);
        else m.delete(k);
      }
    }
  }
  dict.user = list;
  for (const e of list) indexOne(e);
}
function addUserEntry(e) {
  (dict.user || (dict.user = [])).push(e);
  indexOne(e);
}
function sortedKeys(from) {
  const k = from === "ar" ? "sortedAr" : "sortedEn";
  if (!dict[k]) dict[k] = [...(from === "ar" ? dict.ar : dict.en).keys()].filter(Boolean).sort();
  return dict[k];
}
function lowerBound(arr, q) {
  let lo = 0, hi = arr.length;
  while (lo < hi) {
    const m = lo + hi >> 1;
    if (arr[m] < q) lo = m + 1;
    else hi = m;
  }
  return lo;
}
const KIND_RANK = { word: 0, name: 1, term: 2, phrase: 3 };
function pack(e, from, extra = {}, key = null) {
  const own = from === "ar" ? e._ar : e._en;
  const src = key && key !== own && key !== stripTo(own) && key !== e._uk && key !== stripTo(e._uk || "") ? key : from === "ar" ? e.ar : stripTo(e.en);
  return { src, tr: from === "ar" ? stripTo(e.en) : e.ar, kind: e.kind, book: e.book || (e.cat || "").replace(/^جمل:\s*/, ""), mine: !!e.user, ...extra };
}
function autocomplete(text, from, limit = 7) {
  const q = from === "ar" ? normAr(text) : normEn(text);
  if (!q) return [];
  const map = from === "ar" ? dict.ar : dict.en;
  const out = [], seen = /* @__PURE__ */ new Set();
  const push = (e, x, key) => {
    const p = pack(e, from, x, key);
    const k = from === "ar" ? normAr(p.src) : normEn(p.src);
    if (seen.has(k)) return;
    seen.add(k);
    out.push(p);
  };
  for (const e of (map.get(q) || []).slice(0, 2)) push(e, { exact: true }, q);
  const keys = sortedKeys(from);
  const cand = [];
  for (let i = lowerBound(keys, q); i < keys.length && keys[i].startsWith(q) && cand.length < 300; i++) if (keys[i] !== q) cand.push(keys[i]);
  const isWord = !/\s/.test(q);
  cand.sort((a, b) => (isWord ? a.includes(" ") - b.includes(" ") : 0) || a.length - b.length);
  for (const k of cand) {
    if (out.length >= limit) break;
    const l = map.get(k);
    if (!l) continue;
    const e = [...l].sort((x, y) => {
      var _a, _b;
      return ((_a = KIND_RANK[x.kind]) != null ? _a : 4) - ((_b = KIND_RANK[y.kind]) != null ? _b : 4) || (x.src ? 1 : 0) - (y.src ? 1 : 0);
    })[0];
    push(e, {}, k);
  }
  if (out.length < limit && q.length >= 5 && /\s/.test(q)) for (const n of nearSentences(text, from, limit - out.length)) {
    const k = from === "ar" ? normAr(n.src) : normEn(n.src);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push({ ...n, kind: "phrase" });
  }
  return out.slice(0, limit);
}
const KW_STOP_AR = /* @__PURE__ */ new Set(["حول", "عند", "لدي", "كل", "بعد", "قبل", "بين", "حتي", "منذ", "لكن", "اذا", "كيف", "لماذا", "متي", "اين", "هل", "انا", "انت", "نحن", "هم"]);
function keywords(text, from, limit = 8, outText = "") {
  const toks = (from === "ar" ? normAr(text) : normEn(text)).split(" ").filter(Boolean);
  if (toks.length < 2) return [];
  const stop = from === "ar" ? AR_STOP : EN_STOP;
  const map = from === "ar" ? dict.ar : dict.en;
  const res = [], seen = /* @__PURE__ */ new Set();
  const out = outText ? from === "ar" ? normEn(outText) : normAr(outText) : "";
  for (let i = 0; i < toks.length && res.length < limit; ) {
    let hit = null, n = 1;
    for (let len = Math.min(3, toks.length - i); len >= 2; len--) {
      const k = toks.slice(i, i + len).join(" ");
      if (map.has(k)) {
        hit = map.get(k);
        n = len;
        break;
      }
    }
    const w = toks[i];
    if (!hit && (w.length < 3 || stop.has(w) || from === "ar" && KW_STOP_AR.has(w) || /^\d+$/.test(w))) {
      i++;
      continue;
    }
    if (!hit) hit = map.get(w) || (from === "ar" ? arStem(w) : enStem(w));
    const word = toks.slice(i, i + n).join(" ");
    i += n;
    if (!(hit == null ? void 0 : hit.length) || seen.has(word)) continue;
    seen.add(word);
    const inOut = (x) => {
      if (!out) return 0;
      const t = from === "ar" ? normEn(stripTo(x.en)) : normAr(x.ar);
      return t && (" " + out + " ").includes(" " + t + " ") ? 0 : 1;
    };
    const e = [...hit].sort((x, y) => {
      var _a, _b;
      return inOut(x) - inOut(y) || (x.src ? 1 : 0) - (y.src ? 1 : 0) || ((_a = KIND_RANK[x.kind]) != null ? _a : 4) - ((_b = KIND_RANK[y.kind]) != null ? _b : 4);
    })[0];
    res.push({ src: word, tr: from === "ar" ? stripTo(e.en) : e.ar });
  }
  return res;
}
function lookup(text, from) {
  const k = from === "ar" ? normAr(text) : normEn(text);
  if (!k) return [];
  return (from === "ar" ? dict.ar : dict.en).get(k) || (from === "en" ? dict.en.get(stripTo(k)) : null) || [];
}
function lookupStem(text, from) {
  const t = text.trim();
  if (!t || /\s/.test(t)) return null;
  const cands = from === "ar" ? arRoots(t).slice(1) : enCandidates(normEn(t)).slice(1);
  const map = from === "ar" ? dict.ar : dict.en;
  let first = null;
  for (const c of cands.slice(0, 12)) {
    const h = map.get(c);
    if (!(h == null ? void 0 : h.length)) continue;
    const cur = h.filter((e) => !e.src);
    if (cur.length) return { hits: [...cur, ...h.filter((e) => e.src)], base: c };
    first || (first = { hits: h, base: c });
  }
  if (first) return first;
  for (const c of cands.slice(12)) {
    const h = map.get(c);
    if (h == null ? void 0 : h.length) return { hits: h, base: c };
  }
  return null;
}
function scoreKey(q, key, fuzzy = true) {
  if (!key) return 0;
  if (key === q) return 100;
  if (key.startsWith(q)) return 85 - Math.min(15, key.length - q.length);
  const words = key.split(" ");
  if (words.some((w) => w === q)) return 80;
  if (words.some((w) => w.startsWith(q))) return 70;
  if (key.includes(q)) return 60;
  if (fuzzy && q.length >= 3) {
    const max = q.length <= 5 ? 1 : 2;
    let best = 99;
    for (const w of [key, ...words]) best = Math.min(best, lev(q, w, max));
    if (best <= max) return 45 - best * 10;
  }
  return 0;
}
function search(query, { cat = null, kind = null } = {}) {
  const lang = detectLang(query) || "en";
  const q = lang === "ar" ? normAr(query) : stripTo(normEn(query));
  const pool = dict.entries.filter((e) => (!cat || e.cat === cat) && (!kind || e.kind === kind));
  if (!q) return { lang, q, results: pool.map((e) => ({ e, s: 0 })) };
  const qAlt = lang === "ar" ? q.replace(/^(وال|بال|فال|كال|لل|ال|و)/, "") : q;
  const KB = { word: 3, phrase: 1, term: 0 };
  const run = (fuzzy) => {
    var _a;
    const out2 = [];
    for (const e of pool) {
      let s;
      if (lang === "ar") s = Math.max(scoreKey(q, e._ar, fuzzy), qAlt !== q && qAlt.length > 1 ? scoreKey(qAlt, e._ar, false) - 5 : 0);
      else s = Math.max(scoreKey(q, stripTo(e._en), fuzzy), e._uk ? scoreKey(q, stripTo(e._uk), false) : 0, e.alt && e.alt.some((a) => normEn(a) === q) ? 78 : 0);
      if (s > 0) out2.push({ e, s: s + ((_a = KB[e.kind]) != null ? _a : 0) + (e.src ? 0 : 2) });
    }
    return out2;
  };
  let out = run(false);
  if (!/\s/.test(q) && q.length >= 3) {
    const have = new Set(out.map((o) => o.e));
    const cands = lang === "ar" ? arRoots(q).slice(1, 16) : enCandidates(q).slice(1);
    cands.forEach((c, i) => {
      var _a;
      for (const e of (lang === "ar" ? dict.ar : dict.en).get(c) || []) {
        if (cat && e.cat !== cat || kind && e.kind !== kind || have.has(e)) continue;
        have.add(e);
        out.push({ e, s: 74 - i + ((_a = KB[e.kind]) != null ? _a : 0) + (e.src ? 0 : 2), stem: c });
      }
    });
  }
  if (out.length < 8 && q.length >= 3) {
    const extra = run(true).filter((o) => !out.some((x) => x.e === o.e));
    out = out.concat(extra);
  }
  out.sort((a, b) => b.s - a.s || a.e.ar.length - b.e.ar.length);
  return { lang, q, results: out };
}
function suggest(query) {
  const lang = detectLang(query) || "en";
  const q = lang === "ar" ? normAr(query) : normEn(query);
  let best = null, bd = 99;
  for (const e of dict.entries) {
    const k = lang === "ar" ? e._ar : e._en;
    if (Math.abs(k.length - q.length) > 3) continue;
    const d = lev(q, k, 3);
    if (d < bd) {
      bd = d;
      best = e;
    }
  }
  return bd <= 3 ? best : null;
}
const AR_PRE = ["وال", "بال", "فال", "كال", "لل", "ال", "و", "ف", "ب", "ل", "ك"];
const AR_SUF = ["هما", "كما", "هم", "هن", "كم", "نا", "ها", "ات", "ون", "ين", "ان", "ه", "ك", "ي"];
function arStem(tok) {
  if (dict.ar.has(tok)) return dict.ar.get(tok);
  for (const c of arRoots(tok).slice(1)) if (dict.ar.has(c)) return dict.ar.get(c);
  if (/^[اتن]/.test(tok) && tok.length >= 3 && dict.ar.has("ي" + tok.slice(1))) return dict.ar.get("ي" + tok.slice(1));
  for (const p of AR_PRE) {
    if (tok.startsWith(p) && tok.length - p.length >= 2) {
      const r = tok.slice(p.length);
      if (dict.ar.has(r)) return dict.ar.get(r);
      for (const s of AR_SUF) if (r.endsWith(s) && r.length - s.length >= 2 && dict.ar.has(r.slice(0, -s.length))) return dict.ar.get(r.slice(0, -s.length));
    }
  }
  for (const s of AR_SUF) if (tok.endsWith(s) && tok.length - s.length >= 2 && dict.ar.has(tok.slice(0, -s.length))) return dict.ar.get(tok.slice(0, -s.length));
  return null;
}
function enStem(tok) {
  for (const k of enCandidates(tok)) if (k.length > 1 && dict.en.has(k)) return dict.en.get(k);
  const c = [tok, tok.replace(/'s$/, ""), tok.replace(/ies$/, "y"), tok.replace(/es$/, ""), tok.replace(/s$/, ""), tok.replace(/ed$/, ""), tok.replace(/ed$/, "e"), tok.replace(/ing$/, ""), tok.replace(/ing$/, "e")];
  for (const k of c) if (k.length > 1 && dict.en.has(k)) return dict.en.get(k);
  return null;
}
const PERSON_TRIG = /* @__PURE__ */ new Set(["اسمي", "اسمه", "اسمها", "انا", "السيد", "السيده", "الاستاذ", "الاستاذه", "استاذ", "الدكتور", "الدكتوره", "دكتور", "ابو", "ام", "ابن", "بن", "بنت", "صديقي", "صديقتي", "صاحبي", "اخي", "اختي", "الشيخ", "الحاج", "الحاجه", "عمي", "خالي", "جدي", "زوجي", "زوجتي", "يا", "و", "مع", "الطفل", "الطفله", "المهندس", "الطالب", "الطالبه", "المعلم", "المعلمه"]);
const PLACE_TRIG = /* @__PURE__ */ new Set(["من", "الى", "في", "مدينه", "بلد", "زرت", "اسكن", "ساكن", "عايش"]);
function nameAt(toks, i) {
  for (const n of [3, 2, 1]) {
    if (i + n > toks.length) continue;
    const e = dict.names.get(toks.slice(i, i + n).join(" "));
    if (!e) continue;
    const prev = toks[i - 1] || "";
    if (!e.amb || PERSON_TRIG.has(prev) || e.cat !== "أسماء أشخاص" && PLACE_TRIG.has(prev)) return { e, n };
  }
  return null;
}
function wordByWord(text, from, variant = "us") {
  const toks = (from === "ar" ? normAr(text) : normEn(text)).split(" ").filter(Boolean);
  const map = from === "ar" ? dict.ar : dict.en;
  const out = [];
  let unknown = 0;
  for (let i = 0; i < toks.length; ) {
    let hit = null, n = 0;
    if (from === "ar") {
      const nm = nameAt(toks, i);
      if (nm) {
        out.push(nm.e.en);
        i += nm.n;
        continue;
      }
    }
    for (let len = Math.min(14, toks.length - i); len >= 2; len--) {
      const k = toks.slice(i, i + len).join(" ");
      if (map.has(k)) {
        hit = map.get(k);
        n = len;
        break;
      }
    }
    if (!hit && from === "en" && ["the", "a", "an"].includes(toks[i])) {
      i++;
      continue;
    }
    if (!hit && from === "ar" && toks[i].length > 2 && toks[i][0] === "و" && !map.has(toks[i])) {
      const h = arStem(toks[i].slice(1));
      if (h) {
        out.push("and");
        hit = h;
        n = 1;
      }
    }
    if (!hit) {
      hit = from === "ar" ? arStem(toks[i]) : enStem(toks[i]);
      n = 1;
    }
    if (hit) {
      const e = hit[0];
      out.push(from === "ar" ? stripTo(variant === "uk" && e.uk ? e.uk : e.en) : e.ar);
    } else {
      out.push(toks[i]);
      unknown++;
    }
    i += n;
  }
  return { text: out.join(" "), unknown, total: toks.length };
}
const EN_STOP = /* @__PURE__ */ new Set(["the", "a", "an", "of", "to", "in", "on", "at", "is", "are", "was", "were", "and", "or", "for", "with", "by", "it", "be", "this", "that", "i", "you", "he", "she", "we", "they", "do", "does", "did", "have", "has", "my", "your", "from", "as", "not"]);
const AR_STOP = /* @__PURE__ */ new Set(["في", "من", "على", "الى", "عن", "ان", "او", "ما", "لا", "هذا", "هذه", "هو", "هي", "مع", "كان", "التي", "الذي", "ثم", "قد", "و"]);
function nearIndex(from) {
  const k = from === "ar" ? "_nearAr" : "_nearEn";
  if (dict[k]) return dict[k];
  const list = [], starts = [], parts = [], inv = /* @__PURE__ */ new Map();
  let pos = 0;
  for (const e of dict.entries) {
    if (e.kind !== "phrase" && e.kind !== "term") continue;
    const key = from === "ar" ? e._ar : e._en;
    if (!key || key.indexOf(" ") < 0) continue;
    const i = list.length;
    list.push(e);
    starts.push(pos);
    parts.push(key);
    pos += key.length + 1;
    for (const w of new Set(key.split(" "))) {
      if (w.length < 2) continue;
      const l = inv.get(w);
      if (l) l.push(i);
      else inv.set(w, [i]);
    }
  }
  return dict[k] = { list, starts, big: parts.join("\n") + "\n", inv };
}
function nearAt(ix, p) {
  let lo = 0, hi = ix.starts.length - 1;
  while (lo < hi) {
    const m = lo + hi + 1 >> 1;
    if (ix.starts[m] <= p) lo = m;
    else hi = m - 1;
  }
  return lo;
}
function nearSentences(text, from, limit = 5) {
  const q = from === "ar" ? normAr(text) : normEn(text);
  if (!q || q.length < 5) return [];
  const qWords = q.split(" ");
  const stop = from === "ar" ? AR_STOP : EN_STOP;
  const sig = [...new Set(qWords.filter((w) => w.length > 1 && !stop.has(w)))];
  if (!sig.length) return [];
  const ix = nearIndex(from), big = ix.big;
  const score = /* @__PURE__ */ new Map();
  let p = 0, found = 0;
  while (found < 400 && (p = big.indexOf(q, p)) >= 0) {
    const b = p ? big[p - 1] : "\n", a = big[p + q.length];
    if ((b === " " || b === "\n") && (a === " " || a === "\n")) {
      const i = nearAt(ix, p), e = ix.list[i], key = from === "ar" ? e._ar : e._en;
      if (key !== q) {
        score.set(i, 100 - Math.round((1 - q.length / key.length) * 40) + (ix.starts[i] === p ? 5 : 0));
        found++;
      }
    }
    p += q.length;
  }
  if (score.size < limit && sig.length >= 2) {
    const cnt = /* @__PURE__ */ new Map();
    for (const w of sig) for (const i of ix.inv.get(w) || []) cnt.set(i, (cnt.get(i) || 0) + 1);
    for (const [i, m] of cnt) {
      if (m < 2 || score.has(i)) continue;
      const frac = m / sig.length;
      if (frac < 0.6) continue;
      const e = ix.list[i], kw = (from === "ar" ? e._ar : e._en).split(" ").length;
      score.set(i, Math.round(30 + frac * 30 - Math.min(10, (kw - qWords.length) / 3)));
    }
  }
  const out = [...score].map(([i, s]) => ({ e: ix.list[i], s: s + (ix.list[i].book ? 2 : 0) })).sort((a, b) => b.s - a.s);
  const seen = /* @__PURE__ */ new Set(), res = [];
  for (const { e, s } of out) {
    const k = from === "ar" ? e._ar : e._en;
    if (seen.has(k)) continue;
    seen.add(k);
    res.push({ src: from === "ar" ? e.ar : e.en, tr: from === "ar" ? e.en : e.ar, book: e.book || (e.cat || "").replace(/^جمل:\s*/, ""), full: s >= 60 });
    if (res.length >= limit) break;
  }
  return res;
}
async function warmIndexes() {
  for (const f of [() => sortedKeys("ar"), () => sortedKeys("en"), () => nearIndex("ar"), () => nearIndex("en")]) {
    await yieldUI();
    f();
  }
}
export {
  addUserEntry,
  arRoots,
  autocomplete,
  dict,
  index,
  indexAsync,
  keywords,
  knownAr,
  loadDictionaries,
  loadForms,
  lookup,
  lookupStem,
  nearSentences,
  search,
  setUserEntries,
  suggest,
  warmIndexes,
  wordByWord
};

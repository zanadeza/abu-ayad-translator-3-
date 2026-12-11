import { normAr } from "./text.js";
const PRE = [
  ["وبال", 1],
  ["وكال", 1],
  ["وال", 1],
  ["فال", 1],
  ["بال", 1],
  ["كال", 1],
  ["ولل", 1],
  ["لل", 1],
  ["ال", 0.8],
  ["وس", 1],
  ["فس", 1],
  ["س", 1.7],
  ["و", 1.2],
  ["ف", 1.4],
  ["ب", 1.4],
  ["ل", 1.4],
  ["ك", 1.8]
];
const SUF = [
  ["تموها", 1],
  ["كموها", 1],
  ["تموه", 1],
  ["تما", 1],
  ["كما", 1],
  ["هما", 1],
  ["تين", 1],
  ["تان", 1],
  ["ات", 0.9],
  ["ون", 0.9],
  ["ين", 0.9],
  ["ان", 1.1],
  ["وا", 1],
  ["تم", 1.2],
  ["تن", 1.2],
  ["نا", 1],
  ["ها", 1],
  ["هم", 1],
  ["هن", 1],
  ["كم", 1],
  ["كن", 1],
  ["ني", 1],
  ["يه", 1.2],
  ["ته", 1.2],
  ["ه", 1.3],
  ["ك", 1.3],
  ["ي", 1.4],
  ["ت", 1.5],
  ["ا", 1.6]
];
function arCandidates(word, max = 30) {
  const w = normAr(word).replace(/\s+/g, "");
  if (w.length < 2) return [w].filter(Boolean);
  const best = /* @__PURE__ */ new Map([[w, 0]]);
  const queue = [[w, 0]];
  while (queue.length) {
    queue.sort((a, b) => a[1] - b[1]);
    const [t, c] = queue.shift();
    if (c > best.get(t) || c > 4.5) continue;
    const push = (n, k) => {
      if (n.length < 2) return;
      const nc = c + k;
      if (!best.has(n) || nc < best.get(n)) {
        best.set(n, nc);
        queue.push([n, nc]);
      }
    };
    for (const [p, k] of PRE) if (t.startsWith(p) && t.length - p.length >= 2) {
      const r = t.slice(p.length);
      if (p.endsWith("س") && !/^[يتنا]/.test(r)) continue;
      push(r, k);
    }
    for (const [s, k] of SUF) if (t.endsWith(s) && t.length - s.length >= 2) {
      const r = t.slice(0, -s.length);
      push(r, k);
      if (s === "ات") push(r + "ه", k - 0.2);
      if (s === "ت") push(r + "ه", 0.7);
    }
    if (/^[يتنا]/.test(t) && t.length >= 4) push(t.slice(1), 1.1);
    if (/^[تنا]/.test(t) && !t.startsWith("ال") && t.length >= 3) push("ي" + t.slice(1), 0.6);
  }
  return [...best.entries()].filter(([t, c]) => c <= 3.2 && (t.length >= 3 || t === w)).sort((a, b) => a[1] - b[1] || b[0].length - a[0].length).slice(0, max).map((x) => x[0]);
}
const EN_RULES = [
  [/ies$/, "y"],
  [/ied$/, "y"],
  [/ves$/, "f"],
  [/ses$/, "s"],
  [/xes$/, "x"],
  [/ches$/, "ch"],
  [/shes$/, "sh"],
  [/'s$/, ""],
  [/s$/, ""],
  [/([bcdfgklmnprstvz])\1ed$/, "$1"],
  [/ed$/, "e"],
  [/ed$/, ""],
  [/([bcdfgklmnprstvz])\1ing$/, "$1"],
  [/ing$/, "e"],
  [/ing$/, ""],
  [/ier$/, "y"],
  [/iest$/, "y"],
  [/er$/, ""],
  [/est$/, ""],
  [/ily$/, "y"],
  [/ly$/, ""],
  [/ness$/, ""],
  [/ment$/, ""]
];
const IRREG = {
  went: "go",
  gone: "go",
  was: "be",
  were: "be",
  been: "be",
  is: "be",
  are: "be",
  am: "be",
  had: "have",
  has: "have",
  did: "do",
  does: "do",
  done: "do",
  saw: "see",
  seen: "see",
  ate: "eat",
  eaten: "eat",
  took: "take",
  taken: "take",
  gave: "give",
  given: "give",
  came: "come",
  made: "make",
  said: "say",
  knew: "know",
  known: "know",
  thought: "think",
  bought: "buy",
  brought: "bring",
  felt: "feel",
  found: "find",
  got: "get",
  left: "leave",
  met: "meet",
  paid: "pay",
  ran: "run",
  sat: "sit",
  sold: "sell",
  sent: "send",
  slept: "sleep",
  spoke: "speak",
  spoken: "speak",
  stood: "stand",
  taught: "teach",
  told: "tell",
  understood: "understand",
  wrote: "write",
  written: "write",
  drank: "drink",
  drove: "drive",
  driven: "drive",
  forgot: "forget",
  began: "begin",
  begun: "begin",
  children: "child",
  men: "man",
  women: "woman",
  people: "person",
  feet: "foot",
  teeth: "tooth",
  mice: "mouse",
  better: "good",
  best: "good",
  worse: "bad",
  worst: "bad",
  flew: "fly",
  flown: "fly",
  swam: "swim",
  sang: "sing",
  won: "win",
  lost: "lose"
};
function enCandidates(word) {
  const w = word.toLowerCase().trim();
  const out = [w];
  if (IRREG[w]) out.push(IRREG[w]);
  for (const [re, rep] of EN_RULES) if (re.test(w)) {
    const c = w.replace(re, rep);
    if (c.length > 1 && !out.includes(c)) out.push(c);
  }
  return out;
}
export {
  arCandidates,
  enCandidates
};

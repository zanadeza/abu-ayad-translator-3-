// تحويل الإنجليزية بين الأمريكية والبريطانية — © منصة أبو إياد الرقمية
let toUK = null, toUS = null;

function build(pairs, from, to) {
  const map = new Map();
  for (const p of pairs) map.set(p[from].toLowerCase(), p[to]);
  const keys = [...map.keys()].sort((a, b) => b.length - a.length).map(k => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return { map, re: keys.length ? new RegExp('\\b(' + keys.join('|') + ')\\b', 'gi') : null };
}
export function initVariants(pairs) {
  toUK = build(pairs, 0, 1);
  toUS = build(pairs, 1, 0);
}
function matchCase(src, rep) {
  if (src === src.toUpperCase() && src.length > 1) return rep.toUpperCase();
  if (src[0] === src[0].toUpperCase()) return rep[0].toUpperCase() + rep.slice(1);
  return rep;
}
export function convert(text, variant) {
  const t = variant === 'uk' ? toUK : toUS;
  if (!t || !t.re || !text) return text;
  return text.replace(t.re, m => matchCase(m, t.map.get(m.toLowerCase()) || m));
}

// أدوات معالجة النص — © منصة أبو إياد الرقمية
const DIAC = /[ً-ٰٟـۖ-ۭ]/g;
const AR_CHARS = /[؀-ۿݐ-ݿ]/g;
const LAT_CHARS = /[A-Za-z]/g;

export function normAr(s = '') {
  return s.replace(DIAC, '')
    .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و').replace(/ئ/g, 'ي')
    .replace(/[؟،؛!?.,:;"'«»()\[\]{}\-_]/g, ' ')
    .replace(/\s+/g, ' ').trim();
}
export function normEn(s = '') {
  return s.toLowerCase().replace(/[’`]/g, "'")
    .replace(/[?!.,:;"()\[\]{}«»_]/g, ' ')
    .replace(/\s+/g, ' ').trim();
}
export function stripTo(s) { return s.replace(/^to /, ''); }
export function detectLang(s = '') {
  const a = (s.match(AR_CHARS) || []).length, l = (s.match(LAT_CHARS) || []).length;
  if (!a && !l) return null;
  return a >= l ? 'ar' : 'en';
}
export function norm(s, lang) { return lang === 'ar' ? normAr(s) : normEn(s); }

export function lev(a, b, max = 3) {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]; let best = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (cur[j] < best) best = cur[j];
    }
    if (best > max) return max + 1;
    prev = cur;
  }
  return prev[b.length];
}
export function esc(s = '') {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
// تقسيم النص الطويل إلى جمل للمحرك الذكي
export function splitSentences(text) {
  const parts = [];
  for (const line of text.split(/\n/)) {
    if (!line.trim()) { parts.push({ t: '', nl: true }); continue; }
    const segs = line.match(/[^.!?؟。]+[.!?؟]*\s*/g) || [line];
    segs.forEach((s, i) => parts.push({ t: s.trim(), nl: i === segs.length - 1 }));
  }
  return parts;
}

// النطق الصوتي (عربي، إنجليزي أمريكي، إنجليزي بريطاني) — © منصة أبو إياد الرقمية
// يستخدم أصوات الجهاز نفسه؛ الأصوات "المحلية" تعمل بدون إنترنت.
const synth = 'speechSynthesis' in self ? self.speechSynthesis : null;
let voices = [];
const subs = new Set();

function refresh() {
  voices = synth ? synth.getVoices() : [];
  subs.forEach(f => f(voices));
}
if (synth) { refresh(); synth.onvoiceschanged = refresh; setTimeout(refresh, 600); }

export const tts = {
  supported: !!synth,
  onVoices(f) { subs.add(f); f(voices); },
  list(kind) {
    const m = kind === 'ar' ? v => /^ar/i.test(v.lang)
      : kind === 'uk' ? v => /^en[-_]GB/i.test(v.lang)
      : v => /^en[-_]US/i.test(v.lang);
    return voices.filter(m).sort((a, b) => (b.localService - a.localService));
  },
  pick(kind, pref) {
    const l = this.list(kind);
    return l.find(v => v.voiceURI === pref) || l.find(v => v.localService) || l[0]
      || (kind !== 'ar' ? voices.find(v => /^en/i.test(v.lang)) : null) || null;
  },
  speak(text, kind, { pref, rate = 1, onend } = {}) {
    if (!synth || !text) return false;
    synth.cancel();
    const u = new SpeechSynthesisUtterance(text);
    const v = this.pick(kind, pref);
    u.lang = v?.lang || (kind === 'ar' ? 'ar-SA' : kind === 'uk' ? 'en-GB' : 'en-US');
    if (v) u.voice = v;
    u.rate = rate;
    if (onend) u.onend = u.onerror = onend;
    synth.speak(u);
    return !!v;
  },
  stop() { synth?.cancel(); },
  speaking() { return !!synth?.speaking; },
};

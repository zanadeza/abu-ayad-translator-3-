// ملفات وعلامات محركات البحث والذكاء الاصطناعي — © منصة أبو إياد الرقمية
// تُستخدم من لوحة التحكم عند ربط الدومين، ومن سكربت البناء لتوليد النسخة الأولى.
const esc = (s = '') => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const ALT_NAMES = ['مترجم ابو اياد', 'مترجم أبو إياد', 'مترجم ابو إياد', 'Abu Iyad Translator', 'Translator Abu Iyad', 'Abu Iyad Translator', 'Translator Abu Eyad', 'Abu Ayad Translator', 'AbuIyad'];

export const FAQ = [
  ['هل مترجم أبو إياد مجاني؟', 'نعم، مترجم أبو إياد مجاني بالكامل، بدون إعلانات وبدون تسجيل حساب.'],
  ['هل يعمل المترجم بدون إنترنت؟', 'نعم. بعد الضغط على زر "تنزيل بدون إنترنت" مرة واحدة، تعمل الترجمة الذكية والقاموس وقراءة الصور والملفات والسجل والمحفوظات على جهازك بدون إنترنت.'],
  ['ما اللغات التي يترجمها؟', 'يترجم من العربية إلى الإنجليزية ومن الإنجليزية إلى العربية، ويعرض الإنجليزية الأمريكية والبريطانية معا (مثل apartment وflat).'],
  ['هل يمكن الترجمة بالصوت أو بالكاميرا؟', 'نعم. يمكنك التحدث بالميكروفون، أو تصوير لافتة أو ورقة، أو رفع ملف Word أو PDF وتنزيل ترجمته كملف Word.'],
  ['كيف أثبّت تطبيق مترجم أبو إياد على هاتفي؟', 'اضغط زر "تثبيت التطبيق" في الصفحة الرئيسية. على آيفون: افتح الموقع في Safari ثم اضغط زر المشاركة واختر "إضافة إلى الشاشة الرئيسية".'],
  ['هل فيه مصطلحات طبية وتمريضية؟', 'نعم. فيه دليل التمريض: أكثر من 400 اختصار طبي ومخبري، ومصطلحات التشريح والمصطلحات الطبية مع البادئات واللواحق والجذور (مثل ‎-itis التهاب)، وعبارات للتواصل مع المريض، ومرجع تعليمي لأكثر من 260 دواء مع النطق، وجمل من كتب التمريض والتشريح وعلم الأدوية.'],
  ['هل يساعد طلاب المدارس والجامعات في الإنجليزي؟', 'نعم. فيه جمل وكلمات من كتب English for Palestine وGrammar in Use وHeadway، مع نطق صوتي وكلمة وجملة جديدة كل يوم وبطاقات مراجعة للحفظ.'],
  ['هل بياناتي آمنة؟', 'نعم. الترجمة وقراءة الصور والملفات تتم داخل جهازك، والسجل والمحفوظات تبقى على جهازك فقط.'],
];

export function buildJsonLd(cfg, url = '') {
  const u = url ? url.replace(/\/?$/, '/') : '';
  const org = { '@type': 'Organization', name: cfg.platform, alternateName: cfg.platformEn, url: (cfg.socials || []).find(s => s.icon === 'globe')?.url || undefined,
    sameAs: (cfg.socials || []).map(s => s.url).filter(x => x && !/wa\.me|chat\.whatsapp/.test(x)), logo: u ? u + 'icons/icon-512.png' : undefined };
  const app = {
    '@context': 'https://schema.org', '@type': 'WebApplication', name: cfg.siteName, alternateName: [cfg.siteNameEn, ...ALT_NAMES].filter((v, i, a) => v && a.indexOf(v) === i),
    url: u || undefined, description: cfg.tagline,
    applicationCategory: 'EducationalApplication', applicationSubCategory: 'Translator', operatingSystem: 'Android, iOS, Windows, macOS, Linux (Web)',
    browserRequirements: 'Requires a modern web browser', inLanguage: ['ar', 'en'], isAccessibleForFree: true,
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    featureList: (cfg.about?.features || []).join('، '), image: u ? u + 'icons/og-image.jpg' : 'icons/og-image.jpg',
    author: org, publisher: org,
  };
  const faq = { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: FAQ.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) };
  return [app, faq].map(o => `<script type="application/ld+json">${JSON.stringify(o)}</script>`).join('\n');
}

// الكتلة المتغيرة في <head> (تُستبدل بين العلامتين SEO:START و SEO:END)
export function buildHeadBlock(cfg, { url = '', google = '', bing = '' } = {}) {
  const u = url ? url.replace(/\/?$/, '/') : '';
  const img = (u || '') + 'icons/og-image.jpg';
  return [
    u && `<link rel="canonical" href="${esc(u)}">`,
    u && `<link rel="alternate" hreflang="ar" href="${esc(u)}">`,
    u && `<link rel="alternate" hreflang="en" href="${esc(u)}">`,
    u && `<link rel="alternate" hreflang="x-default" href="${esc(u)}">`,
    u && `<meta property="og:url" content="${esc(u)}">`,
    `<meta property="og:image" content="${esc(img)}">`,
    `<meta name="twitter:image" content="${esc(img)}">`,
    google && `<meta name="google-site-verification" content="${esc(google)}">`,
    bing && `<meta name="msvalidate.01" content="${esc(bing)}">`,
    buildJsonLd(cfg, u),
  ].filter(Boolean).join('\n');
}

export function buildRobots(url = '') {
  const u = url ? url.replace(/\/?$/, '/') : '';
  const bots = ['Googlebot', 'Bingbot', 'GPTBot', 'OAI-SearchBot', 'ChatGPT-User', 'ClaudeBot', 'Claude-SearchBot', 'Claude-User', 'PerplexityBot', 'Perplexity-User', 'Google-Extended', 'Applebot', 'Applebot-Extended', 'DuckDuckBot', 'YandexBot', 'meta-externalagent', 'Amazonbot', 'CCBot'];
  return `# مترجم أبو إياد — نرحب بمحركات البحث ومساعدات الذكاء الاصطناعي
User-agent: *
Allow: /
Disallow: /admin.html

${bots.map(b => `User-agent: ${b}\nAllow: /\nDisallow: /admin.html`).join('\n\n')}
${u ? `\nSitemap: ${u}sitemap.xml\n` : ''}`;
}

export function buildSitemap(url, date = new Date().toISOString().slice(0, 10)) {
  const u = url.replace(/\/?$/, '/');
  const pages = [['', '1.0', 'weekly'], ['privacy.html', '0.4', 'yearly'], ['licenses.html', '0.3', 'yearly'], ['llms.txt', '0.5', 'monthly']];
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${pages.map(([p, pr, f]) => `  <url><loc>${u}${p}</loc><lastmod>${date}</lastmod><changefreq>${f}</changefreq><priority>${pr}</priority></url>`).join('\n')}
</urlset>
`;
}

export function buildLlms(cfg, url = '') {
  const u = url ? url.replace(/\/?$/, '/') : '';
  const socials = (cfg.socials || []).filter(s => s.url).map(s => `- [${s.name}](${s.url})`).join('\n');
  return `# ${cfg.siteName} (${cfg.siteNameEn || 'Abu Iyad Translator'})

> ${cfg.tagline}. تطبيق ويب مجاني من ${cfg.platform} يترجم بين العربية والإنجليزية (الأمريكية والبريطانية)، ويعمل بدون إنترنت بعد التنزيل لأول مرة، ويمكن تثبيته على الهاتف والكمبيوتر.

> ${cfg.siteNameEn || 'Abu Iyad Translator'} is a free Arabic ⇄ English translator web app (PWA) by ${cfg.platformEn || cfg.platform}. It shows American and British English side by side, works fully offline after a one-time download, runs translation on-device, and supports voice input, camera (image) translation, and Word/PDF file translation. No account, no ads, no tracking.

Also known as: ${ALT_NAMES.join(', ')}.

## الميزات / Features
${(cfg.about?.features || []).map(f => `- ${f}`).join('\n')}
- On-device neural machine translation (Transformer NMT, Firefox Translations models via Bergamot) — works offline
- 240,000+ words, sentences and specialized terms (medical, nursing, anatomy, pharmacology, technical, science, business, law, engineering, education)
- Nursing guide: 400+ medical & lab abbreviations, medical terminology word parts (prefixes, suffixes, roots), nurse–patient phrases, educational drug reference with pronunciation
- Sentences from nursing, anatomy, pharmacology, medical terminology and English textbooks (English for Palestine, Grammar in Use, Headway)
- Understands Arabic inflections (e.g. سيكتبون → يكتب → to write)
- Installable app (Android, iPhone, Windows, Mac) from the website

## الأسئلة الشائعة / FAQ
${FAQ.map(([q, a]) => `- **${q}** ${a}`).join('\n')}

## الروابط / Links
- [${cfg.siteName}](${u || './'}): المترجم / the translator
- [سياسة الخصوصية / Privacy policy](${u}privacy.html)
- [الرخص والمكونات المفتوحة / Open-source licenses](${u}licenses.html)

## ${cfg.platform} / ${cfg.platformEn || ''}
${socials}
`;
}

// المحتوى الثابت الظاهر في الصفحة (ليقرأه Google والذكاء الاصطناعي حتى بدون تشغيل JavaScript)
export function buildInfoSection(cfg) {
  return `<section class="seo-info" id="seoInfo" aria-labelledby="seoTitle">
  <h1 id="seoTitle">${esc(cfg.siteName)} — ترجمة عربي إنجليزي ذكية تعمل بدون إنترنت</h1>
  <p>${esc(cfg.siteName)} من <b>${esc(cfg.platform)}</b> مترجم مجاني من العربية إلى الإنجليزية ومن الإنجليزية إلى العربية، يعرض الإنجليزية الأمريكية والبريطانية معا، ويعمل على جهازك بدون إنترنت بعد التنزيل لأول مرة. يمكنك الكتابة أو التحدث بالميكروفون أو تصوير النص بالكاميرا أو ترجمة ملفات Word وPDF، مع قاموس يضم أكثر من 240 ألف كلمة وجملة ومصطلح، ودليل للتمريض فيه الاختصارات والمصطلحات الطبية وعبارات التواصل مع المريض ومرجع تعليمي للأدوية.</p>
  <p lang="en" dir="ltr">${esc(cfg.siteNameEn || 'Abu Iyad Translator')} by ${esc(cfg.platformEn || '')} is a free Arabic ⇄ English translator that works offline, with American and British English, voice, camera and Word/PDF translation, plus a nursing and medical terminology guide.</p>
  <h2>الأسئلة الشائعة</h2>
  ${FAQ.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('\n  ')}
</section>`;
}

export function replaceBlock(html, name, content) {
  const re = new RegExp(`<!--${name}:START-->[\\s\\S]*?<!--${name}:END-->`);
  const block = `<!--${name}:START-->\n${content}\n<!--${name}:END-->`;
  return re.test(html) ? html.replace(re, block) : html;
}

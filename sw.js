// عامل الخدمة: يحفظ التطبيق وقواعد البيانات والمكتبات للعمل بدون إنترنت
// © منصة أبو إياد الرقمية
// عند تعديل ملفات التطبيق (HTML/CSS/JS) غيّر رقم الإصدار هنا ليحصل المستخدمون على التحديث.
const VERSION = 'v3.29.0';
const APP_CACHE = 'abu-ayad-app-' + VERSION;
const DATA_CACHE = 'abu-ayad-data';
const LIB_CACHE = 'abu-ayad-lib'; // المكتبات الكبيرة: تبقى بين الإصدارات ولا يعاد تحميلها

const APP_FILES = [
  './', 'index.html', 'privacy.html', 'licenses.html', 'manifest.webmanifest', 'css/style.css',
  'js/app.js', 'js/text.js', 'js/db.js', 'js/dict.js', 'js/stem.js', 'js/variant.js', 'js/engine.js', 'js/worker.js', 'js/tts.js',
  'js/voices.js', 'js/ocr.js', 'js/files.js',
  'fonts/plex-arabic-400.woff2', 'fonts/plex-arabic-500.woff2', 'fonts/plex-arabic-600.woff2', 'fonts/plex-arabic-700.woff2',
  'fonts/plex-latin-400.woff2', 'fonts/plex-latin-500.woff2', 'fonts/plex-latin-600.woff2', 'fonts/plex-latin-700.woff2',
  'favicon.ico', 'icons/favicon-32.png', 'icons/favicon-16.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png', 'icons/apple-touch-icon.png', 'js/seo.js', 'js/dialect.js', 'js/extras.js', 'js/nmt.js', 'js/fx-worker.js', 'js/dl.js',
];
// مكتبات المحرك الذكي (تُحفظ من أول زيارة)
const CORE_LIB = ['lib/transformers.min.js', 'lib/ort-wasm-simd-threaded.jsep.mjs', 'lib/ort-wasm-simd-threaded.jsep.wasm'];
const DATA_FILES = ['config.json', 'data/dictionary.json', 'data/us-uk.json', 'data/forms.json', 'data/wod.json', 'data/tashkeel.json'];

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const app = await caches.open(APP_CACHE);
    await Promise.all(APP_FILES.map(f => app.add(new Request(f, { cache: 'reload' })).catch(() => {})));
    const lib = await caches.open(LIB_CACHE);
    for (const f of CORE_LIB) if (!(await lib.match(f))) { try { await lib.add(f); } catch {} }
    const data = await caches.open(DATA_CACHE);
    let extra = [];
    try { const cfg = await (await fetch('config.json', { cache: 'no-cache' })).json(); extra = cfg.dataFiles || []; } catch {}
    await Promise.all([...new Set([...DATA_FILES, ...extra])].map(async f => {
      try { const r = await fetch(f, { cache: 'no-cache' }); if (r.ok) await data.put(new URL(f, self.registration.scope).href, r); } catch {}
    }));
    self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('abu-ayad-app-') && k !== APP_CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

function timeout(ms) { return new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms)); }

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // ملفات النماذج والأصوات تُدار بواسطة مكتباتها
  if (url.pathname.includes('/models/')) return;
  if (url.pathname.endsWith('/notifications.json')) return; // رسائل أبو إياد: من الإنترنت دائما // نماذج الترجمة العصبية تُحفظ بعد فك ضغطها في ذاكرة خاصة بها

  // المكتبات الكبيرة: من الجهاز أولا، وتُحفظ عند أول استخدام
  if (url.pathname.includes('/lib/')) {
    e.respondWith((async () => {
      const cache = await caches.open(LIB_CACHE);
      const key = url.origin + url.pathname;
      const hit = await cache.match(key);
      if (hit) return hit;
      const r = await fetch(req);
      if (r.ok && r.status === 200) cache.put(key, r.clone());
      return r;
    })());
    return;
  }

  // قواعد البيانات الكبيرة: من الجهاز فورا (بدون إعادة تنزيل عند كل فتح — كان هذا يثقل التطبيق)
  // وتُحدَّث مرة واحدة مع كل إصدار جديد (انظر refreshData)
  if (url.pathname.includes('/data/') && url.pathname.endsWith('.json')) {
    e.respondWith((async () => {
      const cache = await caches.open(DATA_CACHE);
      const key = url.origin + url.pathname;
      const hit = await cache.match(key);
      if (hit) return hit;
      try { const r = await fetch(req); if (r.ok) await cache.put(key, r.clone()); return r; }
      catch { return new Response('{}', { headers: { 'Content-Type': 'application/json' } }); }
    })());
    return;
  }
  // الإعدادات: من الشبكة إذا كانت سريعة، وإلا من الجهاز فورا (لا انتظار بدون إنترنت)
  if (url.pathname.endsWith('.json') && !url.pathname.endsWith('manifest.webmanifest')) {
    e.respondWith((async () => {
      const cache = await caches.open(DATA_CACHE);
      const key = url.origin + url.pathname;
      const hit = await cache.match(key);
      const net = fetch(req, { cache: 'no-cache' }).then(r => { if (r.ok) cache.put(key, r.clone()); return r; });
      if (!hit) { try { return await net; } catch { return new Response('{}', { headers: { 'Content-Type': 'application/json' } }); } }
      e.waitUntil(net.catch(() => {}));
      if (!navigator.onLine) return hit;
      try { return await Promise.race([net.then(r => r.clone()), timeout(1200)]); } catch { return hit; }
    })());
    return;
  }

  // صفحات التنقل: الواجهة من الجهاز فورا (سريع جدا وبدون إنترنت)، وتُحدَّث في الخلفية
  if (req.mode === 'navigate') {
    e.respondWith((async () => {
      const page = ['admin.html', 'privacy.html', 'licenses.html'].find(p => url.pathname.endsWith(p)) || 'index.html';
      const hit = (await caches.match(page, { ignoreSearch: true })) || (page === 'index.html' ? await caches.match('./') : null);
      if (hit) return hit;
      try { return await fetch(req); } catch { return (await caches.match('index.html')) || new Response('', { status: 504 }); }
    })());
    return;
  }

  // باقي الملفات: من الجهاز أولا
  e.respondWith((async () => {
    const hit = await caches.match(req, { ignoreSearch: true });
    if (hit) return hit;
    try {
      const r = await fetch(req);
      if (r.ok) (await caches.open(APP_CACHE)).put(req, r.clone());
      return r;
    } catch { return new Response('', { status: 504 }); }
  })());
});

// ===== تحديث قواعد البيانات المحفوظة مرة واحدة لكل إصدار (فقط الملفات التي تغيّرت) =====
async function refreshData() {
  const cache = await caches.open(DATA_CACHE);
  for (const req of await cache.keys()) {
    try {
      const old = await cache.match(req);
      const h = {}; const et = old.headers.get('ETag'), lm = old.headers.get('Last-Modified');
      if (et) h['If-None-Match'] = et; else if (lm) h['If-Modified-Since'] = lm;
      const r = await fetch(req.url, { cache: 'no-store', headers: h });
      if (r.status === 200 && (!et || r.headers.get('ETag') !== et)) await cache.put(req, r);
    } catch { return; }
  }
}
self.addEventListener('message', (e) => { if (e.data === 'refresh-data') e.waitUntil(refreshData()); });

// ===== الإشعار اليومي بكلمة اليوم (يعمل على أندرويد/كروم عند تثبيت التطبيق) =====
async function showWod() {
  const c = await caches.open('abu-ayad-wod');
  const r = await c.match('wod-plan.json'); if (!r) return;
  const plan = await r.json();
  const d = new Date(), today = Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5);
  const shown = await (await c.match('wod-shown.json'))?.text();
  if (shown === String(today)) return;
  const it = plan.find(p => p.day === today); if (!it) return;
  await c.put('wod-shown.json', new Response(String(today)));
  await self.registration.showNotification(it.title, { body: it.body, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', tag: 'wod', data: { url: './#/' } });
}
self.addEventListener('periodicsync', (e) => { if (e.tag === 'wod-daily') e.waitUntil(showWod()); });
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (all[0]) { all[0].focus(); return; }
    await self.clients.openWindow(e.notification.data?.url || './');
  })());
});

// ===== رسائل أبو إياد: فحص ملف notifications.json في الخلفية وعرض الجديد =====
async function checkNotifs() {
  try {
    const j = await (await fetch('notifications.json?t=' + Date.now(), { cache: 'no-store' })).json();
    const c = await caches.open('abu-ayad-wod');
    const seen = await (await c.match('notif-seen.json'))?.json().catch(() => []) || [];
    const fresh = (j.items || []).filter(i => i && i.id && i.title && !seen.includes(i.id));
    for (const i of fresh.slice(-3)) await self.registration.showNotification(i.title, { body: i.body || '', icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', tag: 'msg-' + i.id, data: { url: i.url || './#/' } });
    if (fresh.length) await c.put('notif-seen.json', new Response(JSON.stringify([...seen, ...fresh.map(i => i.id)].slice(-300))));
  } catch {}
}
self.addEventListener('periodicsync', (e) => { if (e.tag === 'notif-check') e.waitUntil(checkNotifs()); });
self.addEventListener('push', (e) => {
  let d = {}; try { d = e.data?.json() || {}; } catch { d = { title: e.data?.text() }; }
  e.waitUntil(self.registration.showNotification(d.title || 'مترجم أبو إياد', { body: d.body || '', icon: 'icons/icon-192.png', data: { url: d.url || './#/' } }));
});

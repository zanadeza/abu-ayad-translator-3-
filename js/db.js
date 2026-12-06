// قاعدة البيانات المحلية (IndexedDB) — تبقى محفوظة على جهاز المستخدم
// © منصة أبو إياد الرقمية
const DB_NAME = 'abu-ayad-translator';
const DB_VER = 1;
let dbp;

function open() {
  if (dbp) return dbp;
  dbp = new Promise((res, rej) => {
    const r = indexedDB.open(DB_NAME, DB_VER);
    r.onupgradeneeded = () => {
      const d = r.result;
      if (!d.objectStoreNames.contains('history')) d.createObjectStore('history', { keyPath: 'id', autoIncrement: true }).createIndex('t', 't');
      if (!d.objectStoreNames.contains('favorites')) d.createObjectStore('favorites', { keyPath: 'key' });
      if (!d.objectStoreNames.contains('kv')) d.createObjectStore('kv');
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return dbp;
}
async function tx(store, mode, fn) {
  const d = await open();
  return new Promise((res, rej) => {
    const t = d.transaction(store, mode), s = t.objectStore(store);
    let out; const r = fn(s);
    if (r) r.onsuccess = () => { out = r.result; };
    t.oncomplete = () => res(out);
    t.onerror = () => rej(t.error);
  });
}
export const db = {
  all: (store) => tx(store, 'readonly', s => s.getAll()),
  put: (store, v, k) => tx(store, 'readwrite', s => k === undefined ? s.put(v) : s.put(v, k)),
  get: (store, k) => tx(store, 'readonly', s => s.get(k)),
  del: (store, k) => tx(store, 'readwrite', s => s.delete(k)),
  clear: (store) => tx(store, 'readwrite', s => s.clear()),
};

const HIST_MAX = 1000;
export async function addHistory(item) {
  const all = await db.all('history');
  const last = all[all.length - 1];
  if (last && last.src === item.src && last.from === item.from) {
    await db.put('history', { ...last, ...item, id: last.id, t: Date.now() });
  } else {
    await db.put('history', { ...item, t: Date.now() });
  }
  if (all.length >= HIST_MAX) {
    for (const o of all.slice(0, all.length - HIST_MAX + 1)) await db.del('history', o.id);
  }
}
export const favKey = (src, from) => from + ':' + src.trim();

// طلب تخزين دائم كي لا يحذف المتصفح البيانات
export async function persist() {
  try { if (navigator.storage?.persist) return await navigator.storage.persist(); } catch {}
  return false;
}

const PART = "abu-ayad-partial";
const CHUNK = 2 * 1048576;
const k = (key, i) => `https://partial.local/${encodeURIComponent(key)}/${i}`;
async function plain(url, onBytes) {
  var _a, _b;
  const res = await fetch(url, { credentials: "omit" });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  const reader = (_b = (_a = res.body) == null ? void 0 : _a.getReader) == null ? void 0 : _b.call(_a);
  if (!reader) {
    const b = new Uint8Array(await res.arrayBuffer());
    onBytes == null ? void 0 : onBytes(b.length);
    return b;
  }
  const chunks = [];
  let got = 0;
  for (; ; ) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    got += value.length;
    onBytes == null ? void 0 : onBytes(got);
  }
  return join(chunks, got);
}
function join(chunks, total) {
  const out = new Uint8Array(total);
  let o = 0;
  for (const c of chunks) {
    out.set(c, o);
    o += c.length;
  }
  return out;
}
async function getRange(url, a, b) {
  const res = await fetch(url, { credentials: "omit", cache: "no-store", headers: { Range: `bytes=${a}-${b}` } });
  if (res.status !== 206) return { full: res };
  const total = +(res.headers.get("Content-Range") || "").split("/")[1] || 0;
  return { buf: new Uint8Array(await res.arrayBuffer()), total };
}
async function fetchResumable(url, { key = url, size = 0, onBytes } = {}) {
  let cache;
  try {
    cache = await caches.open(PART);
  } catch (e) {
    return plain(url, onBytes);
  }
  let total = size;
  const metaR = await cache.match(k(key, "meta"));
  if (metaR) total = +await metaR.text() || total;
  let first = await cache.match(k(key, 0));
  if (!first) {
    let r;
    try {
      r = await getRange(url, 0, CHUNK - 1);
    } catch (e) {
      if (!navigator.onLine) throw e;
      return plain(url, onBytes);
    }
    if (r.full) {
      if (!r.full.ok) throw new Error(`${r.full.status} ${url}`);
      const b = new Uint8Array(await r.full.arrayBuffer());
      onBytes == null ? void 0 : onBytes(b.length);
      return b;
    }
    total = r.total || total;
    await cache.put(k(key, "meta"), new Response(String(total)));
    await cache.put(k(key, 0), new Response(r.buf));
  }
  if (!total) return plain(url, onBytes);
  const n = Math.ceil(total / CHUNK);
  const parts = new Array(n);
  let got = 0;
  for (let i = 0; i < n; i++) {
    const hit = await cache.match(k(key, i));
    if (hit) {
      parts[i] = new Uint8Array(await hit.arrayBuffer());
      got += parts[i].length;
    }
  }
  onBytes == null ? void 0 : onBytes(got);
  let next = 0;
  const worker = async () => {
    for (; ; ) {
      const i = next++;
      if (i >= n) return;
      if (parts[i]) continue;
      const a = i * CHUNK, b = Math.min(total, a + CHUNK) - 1;
      let r, tries = 0;
      for (; ; ) {
        try {
          r = await getRange(url, a, b);
          if (r.full) throw new Error("range unsupported");
          break;
        } catch (e) {
          if (++tries >= 3 || !navigator.onLine) throw e;
          await new Promise((res) => setTimeout(res, 1500 * tries));
        }
      }
      parts[i] = r.buf;
      await cache.put(k(key, i), new Response(r.buf));
      got += r.buf.length;
      onBytes == null ? void 0 : onBytes(got);
    }
  };
  await Promise.all([worker(), worker()]);
  const out = join(parts, parts.reduce((s, p) => s + p.length, 0));
  return out;
}
async function clearPartial(key) {
  try {
    const cache = await caches.open(PART);
    for (const req of await cache.keys()) if (req.url.startsWith(`https://partial.local/${encodeURIComponent(key)}/`)) await cache.delete(req);
  } catch (e) {
  }
}
export {
  clearPartial,
  fetchResumable
};

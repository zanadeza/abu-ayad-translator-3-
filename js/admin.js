import { esc, normAr, normEn } from "./text.js";
import { db } from "./db.js";
import { buildHeadBlock, buildInfoSection, buildRobots, buildSitemap, buildLlms, replaceBlock } from "./seo.js";
const drafts = () => LS.get("admin:drafts", []);
const setDraft = (f, d) => {
  const l = drafts();
  if (!l.includes(f)) LS.set("admin:drafts", [...l, f]);
  return db.put("kv", d, "admin:data:" + f);
};
const getDraft = (f) => drafts().includes(f) ? db.get("kv", "admin:data:" + f) : Promise.resolve(null);
const delDraft = async (f) => {
  await db.del("kv", "admin:data:" + f);
  LS.set("admin:drafts", drafts().filter((x) => x !== f));
};
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
let toastT;
const toast = (m, ms = 2500) => {
  const t = $("#toast");
  t.textContent = m;
  t.classList.add("show");
  clearTimeout(toastT);
  toastT = setTimeout(() => t.classList.remove("show"), ms);
};
const LS = {
  get: (k, d) => {
    try {
      const v = localStorage.getItem(k);
      return v ? JSON.parse(v) : d;
    } catch (e) {
      return d;
    }
  },
  set: (k, v) => {
    try {
      localStorage.setItem(k, JSON.stringify(v));
    } catch (e) {
      toast("المساحة المحلية ممتلئة");
    }
  },
  del: (k) => localStorage.removeItem(k)
};
$$(".tabs button").forEach((b) => b.onclick = () => {
  $$(".tabs button").forEach((x) => x.classList.toggle("on", x === b));
  $$(".tab").forEach((t) => t.classList.toggle("on", t.dataset.tab === b.dataset.tab));
});
let cfg = {};
const getPath = (o, p) => p.split(".").reduce((a, k) => a == null ? void 0 : a[k], o);
const setPath = (o, p, v) => {
  const ks = p.split(".");
  let a = o;
  ks.slice(0, -1).forEach((k) => {
    var _a;
    (_a = a[k]) != null ? _a : a[k] = {};
    a = a[k];
  });
  a[ks.at(-1)] = v;
};
function fillConfig() {
  $$("[data-k]").forEach((el) => {
    const v = getPath(cfg, el.dataset.k), t = el.dataset.type;
    el.value = t === "lines" ? (v || []).join("\n") : t === "bool" ? String(!!v) : v != null ? v : "";
    el.oninput = el.onchange = () => {
      const raw = el.value;
      setPath(cfg, el.dataset.k, t === "lines" ? raw.split("\n").map((s) => s.trim()).filter(Boolean) : t === "bool" ? raw === "true" : raw);
      LS.set("admin:config", cfg);
      if (el.dataset.k === "dataFiles") fillFiles();
    };
  });
  renderSocials();
  fillFiles();
}
function renderSocials() {
  cfg.socials || (cfg.socials = []);
  $("#socRows").innerHTML = cfg.socials.map((s, i) => `<div class="soc" data-i="${i}">
    <input class="in" data-f="name" value="${esc(s.name)}" placeholder="الاسم">
    <select class="in" data-f="icon">${["facebook", "instagram", "whatsapp", "telegram", "youtube", "tiktok", "x", "globe"].map((n) => `<option ${n === s.icon ? "selected" : ""}>${n}</option>`).join("")}</select>
    <input class="in ltr" data-f="url" value="${esc(s.url)}" placeholder="https://...">
    <button class="btn ghost" data-del>✕</button></div>`).join("");
  $$("#socRows .soc").forEach((row) => {
    const i = +row.dataset.i;
    $$("[data-f]", row).forEach((el) => el.oninput = el.onchange = () => {
      cfg.socials[i][el.dataset.f] = el.value.trim();
      LS.set("admin:config", cfg);
    });
    $("[data-del]", row).onclick = () => {
      cfg.socials.splice(i, 1);
      LS.set("admin:config", cfg);
      renderSocials();
    };
  });
}
$("#addSoc").onclick = () => {
  cfg.socials.push({ name: "", icon: "globe", url: "" });
  renderSocials();
};
let file = null, data = { meta: {}, entries: [] }, editing = null, limit = 100;
function fillFiles() {
  var _a;
  const files = [...((_a = cfg.dataFiles) == null ? void 0 : _a.length) ? cfg.dataFiles : ["data/dictionary.json"], ...(cfg.packs || []).flatMap((p) => p.files)];
  $("#fileSel").innerHTML = files.map((f) => `<option>${esc(f)}</option>`).join("");
  if (!files.includes(file)) {
    file = files[0];
    loadFile();
  } else $("#fileSel").value = file;
}
$("#fileSel").onchange = (e) => {
  file = e.target.value;
  loadFile();
};
$("#reloadFile").onclick = async () => {
  await delDraft(file);
  loadFile();
  toast("تم التحميل من الموقع");
};
async function loadFile() {
  var _a;
  (_a = selected == null ? void 0 : selected.clear) == null ? void 0 : _a.call(selected);
  const draft = await getDraft(file);
  if (draft) data = draft;
  else {
    try {
      data = await (await fetch(file, { cache: "no-cache" })).json();
      if (!data.entries) throw 0;
    } catch (e) {
      data = { meta: { name: file, version: 1 }, entries: [] };
      toast("ملف جديد — سيتم إنشاؤه عند النشر");
    }
  }
  renderData();
}
function saveDraft() {
  data.meta = { ...data.meta, count: data.entries.length, updated: (/* @__PURE__ */ new Date()).toISOString().slice(0, 10) };
  setDraft(file, data);
}
function renderData() {
  const cats = [...new Set(data.entries.map((e) => e.cat))];
  $("#catList").innerHTML = cats.map((c) => `<option value="${esc(c)}">`).join("");
  $("#dataStats").textContent = `${data.entries.length} مدخل · ${data.entries.filter((e) => e.kind === "phrase").length} عبارة · ${cats.length} فئة${drafts().includes(file) ? " · يوجد تعديلات غير منشورة" : ""}`;
  const q = $("#dq").value.trim(), qa = normAr(q), qe = normEn(q), kf = $("#kindFilter").value;
  let list = q ? data.entries.filter((e) => {
    var _a;
    return normAr(e.ar).includes(qa) || normEn(e.en).includes(qe) || e.uk && normEn(e.uk).includes(qe) || ((_a = e.cat) == null ? void 0 : _a.includes(q));
  }) : data.entries;
  if (kf) list = list.filter((e) => (e.kind || "word") === kf);
  currentList = list;
  const shown = [...list].reverse().slice(0, limit);
  $("#rows").innerHTML = shown.map((e) => `<tr data-id="${esc(e.id)}"><td><input type="checkbox" class="sel" ${selected.has(String(e.id)) ? "checked" : ""}></td><td>${esc(e.ar)}</td><td class="en">${esc(e.en)}</td><td class="en">${esc(e.uk || "")}</td><td>${esc(e.cat || "")}</td>
    <td style="white-space:nowrap"><button class="icon-btn" data-e title="تعديل">✏️</button><button class="icon-btn" data-d title="حذف">🗑️</button></td></tr>`).join("");
  $("#dMore").classList.toggle("hide", list.length <= limit);
  $$("#rows tr").forEach((tr) => {
    const e = data.entries.find((x) => String(x.id) === tr.dataset.id);
    $(".sel", tr).onchange = (ev) => {
      ev.target.checked ? selected.add(tr.dataset.id) : selected.delete(tr.dataset.id);
      updSel();
    };
    $("[data-e]", tr).onclick = () => {
      editing = e;
      $("#fAr").value = e.ar;
      $("#fEn").value = e.en;
      $("#fUk").value = e.uk || "";
      $("#fCat").value = e.cat || "";
      $("#fKind").value = e.kind || "word";
      $("#fPron").value = e.pron || "";
      $("#fDef").value = e.def || "";
      $("#formTitle").textContent = "✏️ تعديل";
      $("#fAr").scrollIntoView({ behavior: "smooth", block: "center" });
    };
    $("[data-d]", tr).onclick = () => {
      if (!confirm('حذف "' + e.ar + '"؟')) return;
      data.entries = data.entries.filter((x) => x !== e);
      saveDraft();
      renderData();
    };
  });
}
let currentList = [];
const selected = /* @__PURE__ */ new Set();
function updSel() {
  $("#selCount").textContent = selected.size;
  $("#delSel").disabled = !selected.size;
}
$("#selAll").onchange = (ev) => {
  $$("#rows tr").forEach((tr) => {
    const c = $(".sel", tr);
    c.checked = ev.target.checked;
    ev.target.checked ? selected.add(tr.dataset.id) : selected.delete(tr.dataset.id);
  });
  updSel();
};
$("#delSel").onclick = () => {
  if (!confirm(`حذف ${selected.size} مدخل؟`)) return;
  data.entries = data.entries.filter((e) => !selected.has(String(e.id)));
  selected.clear();
  updSel();
  $("#selAll").checked = false;
  saveDraft();
  renderData();
  toast("تم الحذف (في المسودة)");
};
$("#delAllRes").onclick = () => {
  if (!$("#dq").value.trim() && !$("#kindFilter").value) return toast("اكتب كلمة بحث أولا لتحديد ما تريد حذفه");
  if (!confirm(`حذف كل نتائج البحث (${currentList.length} مدخل)؟`)) return;
  const del = new Set(currentList);
  data.entries = data.entries.filter((e) => !del.has(e));
  saveDraft();
  renderData();
  toast(`حُذف ${del.size} مدخل (في المسودة)`);
};
$("#kindFilter").onchange = () => {
  limit = 100;
  renderData();
};
$("#dq").oninput = () => {
  limit = 100;
  renderData();
};
$("#dMore").onclick = () => {
  limit += 100;
  renderData();
};
const nextId = () => data.entries.reduce((m, e) => Math.max(m, +e.id || 0), 0) + 1;
function clearForm() {
  editing = null;
  ["fAr", "fEn", "fUk", "fPron", "fDef"].forEach((i) => $("#" + i).value = "");
  $("#formTitle").textContent = "➕ إضافة كلمة/عبارة";
}
$("#cancelEdit").onclick = clearForm;
$("#saveEntry").onclick = () => {
  const ar = $("#fAr").value.trim(), en = $("#fEn").value.trim(), uk = $("#fUk").value.trim();
  if (!ar || !en) return toast("اكتب العربية والإنجليزية");
  const e = { ar, en, cat: $("#fCat").value.trim() || "عام", kind: $("#fKind").value };
  if (uk && uk !== en) e.uk = uk;
  const pron = $("#fPron").value.trim(), def = $("#fDef").value.trim();
  if (pron) e.pron = pron;
  else if (editing) delete editing.pron;
  if (def) e.def = def;
  else if (editing) delete editing.def;
  if (editing) Object.assign(editing, e, { uk: e.uk }), editing.uk || delete editing.uk;
  else {
    if (data.entries.some((x) => normAr(x.ar) === normAr(ar) && normEn(x.en) === normEn(en))) return toast("موجودة مسبقا");
    data.entries.push({ id: nextId(), ...e });
  }
  saveDraft();
  clearForm();
  renderData();
  toast("تم الحفظ في المسودة ✓");
};
function parseCSV(text) {
  const rows = [];
  let row = [], cur = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          cur += '"';
          i++;
        } else q = false;
      } else cur += c;
    } else if (c === '"') q = true;
    else if (c === "," || c === "	") {
      row.push(cur);
      cur = "";
    } else if (c === "\n") {
      row.push(cur);
      rows.push(row);
      row = [];
      cur = "";
    } else if (c !== "\r") cur += c;
  }
  if (cur || row.length) {
    row.push(cur);
    rows.push(row);
  }
  return rows.filter((r) => r.some((x) => x.trim()));
}
const HEAD = { ar: /^(ar|arabic|عربي|العربية|عربية)$/i, en: /^(en|english|انجليزي|إنجليزي|الإنجليزية|الانجليزية)$/i, uk: /^(uk|british|بريطاني)$/i, cat: /^(cat|category|فئة|الفئة|تصنيف)$/i, kind: /^(kind|type|نوع|النوع)$/i, pron: /^(pron|pronunciation|نطق|النطق)$/i, def: /^(def|definition|note|شرح|ملاحظة)$/i };
function rowsToItems(rows) {
  rows = rows.map((r) => r.map((x) => String(x != null ? x : "").trim())).filter((r) => r.some(Boolean));
  if (!rows.length) return [];
  let map = { ar: 0, en: 1, uk: 2, cat: 3, kind: 4, pron: 5, def: 6 };
  const head = rows[0].map((h) => Object.keys(HEAD).find((k) => HEAD[k].test(h)));
  if (head.includes("ar") && head.includes("en")) {
    map = {};
    head.forEach((k, i) => {
      if (k && map[k] == null) map[k] = i;
    });
    rows.shift();
  }
  const KIND = { word: "word", "كلمة": "word", phrase: "phrase", "جملة": "phrase", "عبارة": "phrase", term: "term", "مصطلح": "term" };
  return rows.map((r) => {
    const g = (k2) => map[k2] != null ? r[map[k2]] || "" : "";
    const ar = g("ar"), k = KIND[g("kind").toLowerCase()];
    return { ar, en: g("en"), uk: g("uk"), cat: g("cat"), pron: g("pron"), def: g("def"), kind: k || (/\s/.test(ar) && ar.length > 14 ? "phrase" : "word") };
  });
}
let XLSX = null;
async function xlsxLib() {
  if (!XLSX) XLSX = await import("https://cdn.jsdelivr.net/npm/xlsx@0.18.5/+esm");
  return XLSX;
}
$("#importData").onchange = async (ev) => {
  var _a;
  const f = ev.target.files[0];
  if (!f) return;
  let items = [];
  try {
    if (/\.xlsx?$/i.test(f.name)) {
      toast("جاري قراءة ملف Excel...");
      const X = await xlsxLib();
      const wb = X.read(await f.arrayBuffer(), { type: "array" });
      for (const name of wb.SheetNames) items.push(...rowsToItems(X.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: false, defval: "" })));
    } else {
      const text = (await f.text()).replace(/^\uFEFF/, "");
      if (/\.json$/i.test(f.name)) {
        const j = JSON.parse(text);
        items = j.entries || j;
      } else items = rowsToItems(parseCSV(text));
    }
  } catch (e) {
    console.error(e);
    return toast("تعذر قراءة الملف" + (/xlsx/i.test(f.name) ? " — تأكد من الاتصال بالإنترنت" : ""));
  }
  const seen = new Set(data.entries.map((e) => normAr(e.ar) + "|" + normEn(e.en)));
  let added = 0, skipped = 0, id = nextId();
  for (const it of items) {
    if (!(it == null ? void 0 : it.ar) || !(it == null ? void 0 : it.en)) {
      skipped++;
      continue;
    }
    const k = normAr(it.ar) + "|" + normEn(it.en);
    if ($("#skipDup").checked && seen.has(k)) {
      skipped++;
      continue;
    }
    seen.add(k);
    const e = { id: id++, ar: it.ar, en: it.en, cat: it.cat || ((_a = data.meta) == null ? void 0 : _a.name) || "عام", kind: it.kind || "word" };
    if (it.uk && it.uk !== it.en) e.uk = it.uk;
    if (it.pron) e.pron = it.pron;
    if (it.def) e.def = it.def;
    data.entries.push(e);
    added++;
  }
  saveDraft();
  renderData();
  toast(`أضيف ${added} · تخطي ${skipped} — اضغط "نشر" في تبويب النشر`, 4500);
  ev.target.value = "";
};
$("#tplDl").onclick = async () => {
  try {
    const X = await xlsxLib();
    const ws = X.utils.aoa_to_sheet([["ar", "en", "cat", "kind", "pron", "def"], ["عظم الفخذ", "femur", "تشريح", "term", "فيمَر", "أطول عظم في الجسم"], ["خذ نفسا عميقا.", "Take a deep breath.", "جمل تمريضية", "phrase", "", ""], ["مستشفى", "hospital", "عام", "word", "", ""]]);
    const wb = X.utils.book_new();
    X.utils.book_append_sheet(wb, ws, "data");
    X.writeFile(wb, "نموذج-قاعدة-بيانات.xlsx");
  } catch (e) {
    download("template.csv", "\uFEFFar,en,cat,kind,pron,def\nعظم الفخذ,femur,تشريح,term,فيمَر,أطول عظم في الجسم\n");
  }
};
$("#newDb").onclick = async () => {
  const name = prompt("اسم قاعدة البيانات (مثل: مصطلحات الجراحة)");
  if (!(name == null ? void 0 : name.trim())) return;
  let slug = prompt("اسم الملف بالإنجليزي بدون مسافات (مثل: surgery-terms)", "db-" + (/* @__PURE__ */ new Date()).toISOString().slice(0, 10));
  if (!(slug == null ? void 0 : slug.trim())) return;
  slug = slug.trim().toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-|-$/g, "") || "db-" + Date.now();
  const f = "data/" + slug + ".json";
  cfg.dataFiles = [.../* @__PURE__ */ new Set([...cfg.dataFiles || [], f])];
  LS.set("admin:config", cfg);
  fillConfig();
  data = { meta: { name: name.trim(), version: 1, created: (/* @__PURE__ */ new Date()).toISOString().slice(0, 10) }, entries: [] };
  file = f;
  await setDraft(f, data);
  fillFiles();
  $("#fileSel").value = f;
  $("#fCat").value = name.trim();
  renderData();
  toast('أُنشئت "' + name.trim() + '" — أضف الكلمات أو استورد ملف Excel ثم انشر', 4500);
};
let notifs = null, notifsDirty = LS.get("admin:notifsDirty", false);
async function loadNotifs() {
  const d = LS.get("admin:notifs", null);
  if (d) notifs = d;
  else {
    try {
      notifs = await (await fetch("notifications.json?t=" + Date.now(), { cache: "no-store" })).json();
    } catch (e) {
      notifs = { items: [] };
    }
  }
  notifs.items || (notifs.items = []);
  renderNotifs();
}
function renderNotifs() {
  $("#nList").innerHTML = notifs.items.length ? [...notifs.items].reverse().map((i) => `<div class="row sb" style="border-bottom:1px solid var(--border);padding:8px 0"><div><b>${esc(i.title)}</b><div class="muted" style="font-size:.85em">${esc(i.body || "")}</div><small class="muted">${esc(i.date || "")}</small></div><button class="icon-btn" data-nd="${esc(i.id)}" title="حذف">🗑️</button></div>`).join("") + (notifsDirty ? '<p class="muted" style="font-size:.85em">يوجد تعديلات غير منشورة</p>' : "") : '<div class="muted">لا توجد إشعارات</div>';
  $$("[data-nd]").forEach((b) => b.onclick = () => {
    notifs.items = notifs.items.filter((i) => i.id !== b.dataset.nd);
    markNotifs();
  });
}
function markNotifs() {
  notifsDirty = true;
  LS.set("admin:notifs", notifs);
  LS.set("admin:notifsDirty", true);
  renderNotifs();
}
$("#nAdd").onclick = () => {
  const title = $("#nTitle").value.trim(), body = $("#nBody").value.trim(), url = $("#nUrl").value.trim();
  if (!title) return toast("اكتب عنوان الإشعار");
  notifs.items.push({ id: "n-" + Date.now(), title, body, date: (/* @__PURE__ */ new Date()).toISOString().slice(0, 10), url: url || "./#/" });
  $("#nTitle").value = $("#nBody").value = $("#nUrl").value = "";
  markNotifs();
  toast('أضيف — اضغط "نشر" في تبويب النشر ليصل للمستخدمين', 3500);
};
loadNotifs();
function serializeData() {
  saveDraft();
  return '{"meta":' + JSON.stringify(data.meta) + ',"entries":[\n' + data.entries.map((e) => JSON.stringify(e)).join(",\n") + "\n]}\n";
}
const serializeConfig = () => JSON.stringify(cfg, null, 2) + "\n";
function download(name, text) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: name.endsWith(".json") ? "application/json" : "application/octet-stream" }));
  a.download = name.split("/").pop();
  a.click();
}
$("#dlConfig").onclick = () => download("config.json", serializeConfig());
$("#dlData").onclick = () => download(file, serializeData());
const gh = LS.get("admin:gh", {});
["Owner", "Repo", "Branch"].forEach((k) => $("#gh" + k).value = gh[k.toLowerCase()] || "");
$("#ghToken").value = gh.token || "";
$("#ghRemember").checked = !!gh.token;
if (!gh.owner && location.hostname.endsWith(".github.io")) {
  $("#ghOwner").value = location.hostname.split(".")[0];
  const seg = location.pathname.split("/").filter(Boolean)[0];
  $("#ghRepo").value = seg && !seg.endsWith(".html") ? seg : location.hostname;
}
function b64(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 32768) bin += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return btoa(bin);
}
async function putFile(o, path, content, log) {
  const base = `https://api.github.com/repos/${o.owner}/${o.repo}/contents/${path}`;
  const H = { Authorization: "Bearer " + o.token, Accept: "application/vnd.github+json" };
  let sha;
  const g = await fetch(base + "?ref=" + encodeURIComponent(o.branch), { headers: H, cache: "no-store" });
  if (g.ok) sha = (await g.json()).sha;
  else if (g.status !== 404) throw new Error(`${path}: ${g.status} ${(await g.json().catch(() => ({}))).message || ""}`);
  const r = await fetch(base, { method: "PUT", headers: H, body: JSON.stringify({ message: `تحديث ${path} من لوحة التحكم`, content: b64(content), branch: o.branch, sha }) });
  if (!r.ok) throw new Error(`${path}: ${r.status} ${(await r.json().catch(() => ({}))).message || ""}`);
  log(`✓ ${path}`);
}
$("#publishBtn").onclick = async () => {
  const o = { owner: $("#ghOwner").value.trim(), repo: $("#ghRepo").value.trim(), branch: $("#ghBranch").value.trim() || "main", token: $("#ghToken").value.trim() };
  if (!o.owner || !o.repo || !o.token) return toast("أكمل بيانات GitHub");
  LS.set("admin:gh", { owner: o.owner, repo: o.repo, branch: o.branch, token: $("#ghRemember").checked ? o.token : "" });
  const logEl = $("#pubLog");
  logEl.classList.remove("hide");
  logEl.textContent = "";
  const log = (m) => {
    logEl.textContent += m + "\n";
  };
  const btn = $("#publishBtn");
  btn.disabled = true;
  try {
    log("جاري النشر...");
    await putFile(o, "config.json", serializeConfig(), log);
    const files = [...drafts()];
    for (const f of files) {
      const d = f === file ? data : await getDraft(f);
      const text = '{"meta":' + JSON.stringify(d.meta) + ',"entries":[\n' + d.entries.map((e) => JSON.stringify(e)).join(",\n") + "\n]}\n";
      await putFile(o, f, text, log);
      await delDraft(f);
    }
    if (notifsDirty) {
      await putFile(o, "notifications.json", JSON.stringify(notifs, null, 2) + "\n", log);
      notifsDirty = false;
      LS.del("admin:notifs");
      LS.del("admin:notifsDirty");
      renderNotifs();
    }
    LS.del("admin:config");
    log("تم النشر ✓ — يظهر التحديث للزوار خلال دقيقة أو دقيقتين (وقت بناء GitHub Pages).");
    toast("تم النشر ✓");
    renderData();
  } catch (e) {
    log("✗ " + e.message);
    toast("فشل النشر — راجع السجل");
  }
  btn.disabled = false;
};
function ghCreds() {
  return { owner: $("#ghOwner").value.trim(), repo: $("#ghRepo").value.trim(), branch: $("#ghBranch").value.trim() || "main", token: $("#ghToken").value.trim() };
}
function b64dec(b) {
  const bin = atob(b.replace(/\s/g, ""));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}
async function getRepoFile(o, path) {
  const r = await fetch(`https://api.github.com/repos/${o.owner}/${o.repo}/contents/${path}?ref=${encodeURIComponent(o.branch)}`, { headers: { Authorization: "Bearer " + o.token, Accept: "application/vnd.github+json" }, cache: "no-store" });
  if (!r.ok) throw new Error(`${path}: ${r.status}`);
  return b64dec((await r.json()).content);
}
function normUrl(u) {
  u = (u || "").trim();
  if (!u) return "";
  if (!/^https?:\/\//.test(u)) u = "https://" + u;
  try {
    const x = new URL(u);
    return x.origin + x.pathname.replace(/\/?$/, "/");
  } catch (e) {
    return "";
  }
}
function seoFiles(indexHtml) {
  var _a;
  const url = normUrl((_a = cfg.seo) == null ? void 0 : _a.siteUrl);
  cfg.seo = { ...cfg.seo || {}, siteUrl: url };
  let html = replaceBlock(indexHtml, "SEO", buildHeadBlock(cfg, { url, google: cfg.seo.googleVerification, bing: cfg.seo.bingVerification }));
  html = replaceBlock(html, "INFO", buildInfoSection(cfg));
  const files = { "index.html": html, "robots.txt": buildRobots(url), "llms.txt": buildLlms(cfg, url), "config.json": serializeConfig() };
  if (url) {
    files["sitemap.xml"] = buildSitemap(url);
    const host = new URL(url).hostname;
    if (!host.endsWith("github.io")) files["CNAME"] = host + "\n";
  }
  return files;
}
$("#seoPublish").onclick = async () => {
  var _a;
  const o = ghCreds();
  if (!o.owner || !o.repo || !o.token) {
    toast('أكمل بيانات GitHub في تبويب "النشر" أولا');
    return;
  }
  if (!normUrl((_a = cfg.seo) == null ? void 0 : _a.siteUrl)) {
    toast("اكتب رابط الموقع أولا");
    return;
  }
  const logEl = $("#seoLog");
  logEl.classList.remove("hide");
  logEl.textContent = "";
  const log = (m) => {
    logEl.textContent += m + "\n";
  };
  const btn = $("#seoPublish");
  btn.disabled = true;
  try {
    log("جاري قراءة index.html من المستودع...");
    const files = seoFiles(await getRepoFile(o, "index.html"));
    for (const [path, content] of Object.entries(files)) await putFile(o, path, content, log);
    LS.del("admin:config");
    log("تم ✓ — بعد دقيقة افتح موقعك. ثم أكمل الخطوة 4 (Google Search Console).");
    if (files.CNAME) log("ملاحظة: في GitHub ← Settings ← Pages تأكد أن Custom domain هو " + files.CNAME.trim() + " وفعّل Enforce HTTPS.");
    toast("تم النشر ✓");
  } catch (e) {
    log("✗ " + e.message);
    toast("فشل النشر — راجع السجل");
  }
  btn.disabled = false;
};
$("#seoDownload").onclick = async () => {
  var _a;
  if (!normUrl((_a = cfg.seo) == null ? void 0 : _a.siteUrl)) {
    toast("اكتب رابط الموقع أولا");
    return;
  }
  const files = seoFiles(await (await fetch("index.html", { cache: "no-cache" })).text());
  for (const [path, content] of Object.entries(files)) {
    download(path, content);
    await new Promise((r) => setTimeout(r, 400));
  }
  toast("نُزّلت الملفات — ارفعها إلى المجلد الرئيسي في المستودع (استبدل القديمة)", 4e3);
};
$("#discard").onclick = () => {
  if (!confirm("تجاهل كل التعديلات غير المنشورة؟")) return;
  Promise.all(drafts().map(delDraft)).then(() => {
    localStorage.removeItem("admin:config");
    location.reload();
  });
};
(async () => {
  const draft = LS.get("admin:config", null);
  if (draft) cfg = draft;
  else {
    try {
      cfg = await (await fetch("config.json", { cache: "no-cache" })).json();
    } catch (e) {
      cfg = {};
    }
  }
  fillConfig();
})();

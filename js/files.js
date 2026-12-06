// قراءة ملفات Word وPDF والنصوص، وإنشاء ملف Word مترجم — داخل الجهاز
// © منصة أبو إياد الرقمية — يستخدم pdf.js (Apache-2.0) وmammoth (BSD-2) وJSZip (MIT)
const LIB = new URL('../lib/files/', import.meta.url).href;
const scripts = {};
function loadScript(name) {
  return scripts[name] ||= new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = LIB + name; s.onload = res; s.onerror = () => { delete scripts[name]; rej(new Error('تعذر تحميل ' + name)); };
    document.head.append(s);
  });
}

export async function extractText(file, onProgress) {
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  if (ext === 'docx') {
    await loadScript('mammoth.browser.min.js');
    const r = await window.mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
    return split(r.value);
  }
  if (ext === 'pdf') {
    const pdfjs = await import(LIB + 'pdf.min.mjs');
    pdfjs.GlobalWorkerOptions.workerSrc = LIB + 'pdf.worker.min.mjs';
    const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
    const paras = [];
    const PF = /[\uFB50-\uFDFF\uFE70-\uFEFF]/;
    const fixLine = (items) => {
      let s = '', prevEnd = null;
      for (const it of items) {
        const x = it.transform[4], h = Math.abs(it.transform[3]) || it.height || 10;
        if (prevEnd !== null && Math.abs(x - prevEnd) > h * 0.18 && !s.endsWith(' ') && !it.str.startsWith(' ')) s += ' ';
        s += it.str; prevEnd = x + (it.width || 0);
      }
      if (PF.test(s)) { // نص عربي محفوظ بالترتيب المرئي وبأشكال الحروف: نعيده للترتيب الصحيح
        s = [...s].reverse().join('').replace(/[A-Za-z0-9][A-Za-z0-9 .,:%\-/]*[A-Za-z0-9]/g, m => [...m].reverse().join(''));
      }
      return s.normalize('NFKC').replace(/\s+/g, ' ').trim();
    };
    for (let p = 1; p <= doc.numPages; p++) {
      onProgress?.(p / doc.numPages);
      const page = await doc.getPage(p);
      const tc = await page.getTextContent();
      const lines = []; let cur = [], lastY = null;
      const flush = () => { if (cur.length) { const l = fixLine(cur); if (l) lines.push(l); } cur = []; };
      for (const it of tc.items) {
        if (!('str' in it)) continue;
        const y = it.transform[5];
        if (lastY !== null && Math.abs(y - lastY) > 2) flush();
        if (it.str) cur.push(it);
        lastY = y;
        if (it.hasEOL) flush();
      }
      flush();
      // صفحة ممسوحة ضوئيا (صورة بدون نص): نرسمها ونقرأ النص منها بالتعرف الضوئي
      if (lines.join('').replace(/\s/g, '').length < 15) {
        onProgress?.(p / doc.numPages, `قراءة الصفحة ${p} من ${doc.numPages} (ممسوحة ضوئيا)...`);
        const vp = page.getViewport({ scale: 2 });
        const c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height;
        await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
        const blob = await new Promise(r => c.toBlob(r, 'image/png'));
        const { readImage } = await import('./ocr.js');
        const t = await readImage(blob);
        paras.push(...split(t));
        continue;
      }
      // دمج الأسطر في فقرات: سطر ينتهي بعلامة نهاية جملة يبدأ فقرة جديدة
      let para = '';
      for (const l of lines) {
        para += (para ? ' ' : '') + l;
        if (/[.!?؟:]["')»]?$/.test(l)) { paras.push(para); para = ''; }
      }
      if (para) paras.push(para);
    }
    return paras;
  }
  if (['txt', 'md', 'csv', 'srt', 'html', 'htm'].includes(ext)) {
    let t = await file.text();
    if (ext.startsWith('htm')) t = new DOMParser().parseFromString(t, 'text/html').body.innerText;
    return split(t);
  }
  throw new Error('نوع الملف غير مدعوم. الأنواع المدعومة: Word ‏(.docx)، PDF، TXT');
}
function split(t) { return t.replace(/\r/g, '').split(/\n\s*\n|\n/).map(s => s.replace(/\s+/g, ' ').trim()).filter(Boolean); }

const xml = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const isAr = s => /[؀-ۿ]/.test(s);
function para(text, { bold = false, size = 24, color } = {}) {
  const rtl = isAr(text);
  return `<w:p><w:pPr>${rtl ? '<w:bidi/><w:jc w:val="right"/>' : ''}<w:spacing w:after="120"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/>${bold ? '<w:b/><w:bCs/>' : ''}${color ? `<w:color w:val="${color}"/>` : ''}<w:sz w:val="${size}"/><w:szCs w:val="${size}"/>${rtl ? '<w:rtl/>' : ''}</w:rPr><w:t xml:space="preserve">${xml(text)}</w:t></w:r></w:p>`;
}
// blocks: [{ text, bold, size, color }]
export async function buildDocx(blocks) {
  await loadScript('jszip.min.js');
  const z = new window.JSZip();
  z.file('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
  z.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  const body = blocks.map(b => para(b.text, b)).join('');
  z.file('word/document.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr></w:body></w:document>`);
  return z.generateAsync({ type: 'blob', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
}
export function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

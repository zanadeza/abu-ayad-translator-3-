// قراءة النص من الصور (عربي + إنجليزي) داخل الجهاز بدون إنترنت — Tesseract.js (Apache-2.0)
// © منصة أبو إياد الرقمية
const LIB = new URL('../lib/ocr/', import.meta.url).href;
let workerP = null;
let progressCb = null;

async function getWorker() {
  if (!workerP) {
    workerP = (async () => {
      const mod = await import('../lib/ocr/tesseract.esm.min.js');
      const createWorker = mod.createWorker || mod.default?.createWorker;
      return createWorker(['ara', 'eng'], 1, {
        workerPath: LIB + 'worker.min.js',
        corePath: LIB,
        langPath: LIB.replace(/\/$/, ''),
        gzip: true,
        workerBlobURL: false,
        logger: (m) => progressCb?.(m),
      });
    })().catch(e => { workerP = null; throw e; });
  }
  return workerP;
}

// تصغير الصور الكبيرة لتسريع القراءة
async function prepare(file) {
  try {
    const bmp = await createImageBitmap(file);
    const max = 2200, k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    g.drawImage(bmp, 0, 0, c.width, c.height);
    return await new Promise(r => c.toBlob(r, 'image/png'));
  } catch { return file; }
}

export async function readImage(file, onProgress) {
  progressCb = onProgress;
  onProgress?.({ status: 'loading', progress: 0 });
  const w = await getWorker();
  const img = await prepare(file);
  const { data } = await w.recognize(img);
  progressCb = null;
  return (data.text || '').replace(/[\u200e\u200f\u202a-\u202e]/g, '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

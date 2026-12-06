// يولّد ملفات محركات البحث من config.json:  node tools/build-seo.mjs
// (لوحة التحكم تفعل الشيء نفسه تلقائيا عند ربط الدومين)
import fs from 'node:fs';
import { buildHeadBlock, buildInfoSection, buildRobots, buildSitemap, buildLlms, replaceBlock } from '../js/seo.js';
const root = new URL('../', import.meta.url).pathname;
const cfg = JSON.parse(fs.readFileSync(root + 'config.json', 'utf8'));
const url = cfg.seo?.siteUrl || '';
let html = fs.readFileSync(root + 'index.html', 'utf8');
html = replaceBlock(html, 'SEO', buildHeadBlock(cfg, { url, google: cfg.seo?.googleVerification, bing: cfg.seo?.bingVerification }));
html = replaceBlock(html, 'INFO', buildInfoSection(cfg));
fs.writeFileSync(root + 'index.html', html);
fs.writeFileSync(root + 'robots.txt', buildRobots(url));
fs.writeFileSync(root + 'llms.txt', buildLlms(cfg, url));
if (url) {
  fs.writeFileSync(root + 'sitemap.xml', buildSitemap(url));
  const host = new URL(url).hostname;
  if (!host.endsWith('github.io')) fs.writeFileSync(root + 'CNAME', host + '\n');
}
console.log('SEO files built', url || '(no domain yet)');

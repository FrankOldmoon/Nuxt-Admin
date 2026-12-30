// Render an SVG file (or inline svg path) to PNG via playwright chromium for visual QA.
// usage: node render_svg.mjs in.svg out.png [width=700]
// usage: node render_svg.mjs in.svg out.png [width=700]  (visual QA of one SVG crop)
// Playwright is a pnpm store dep of this repo; resolve via the repo root .pnpm dir.
import { chromium } from '/Users/oldmoon/Documents/github/Nuxt-Admin-Base/doc-igclass/node_modules/.pnpm/playwright@1.62.0/node_modules/playwright/index.mjs';
import fs from 'node:fs';
const [,, inPath, outPath] = process.argv;
const w = Number(process.argv[4] || 700);
const svg = fs.readFileSync(inPath, 'utf8');
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: w, height: 800 }, deviceScaleFactor: 2 });
await page.setContent(`<html><body style="margin:0;background:#fff"><div style="width:${w}px">${svg}</div></body></html>`);
const el = page.locator('svg').first();
await el.screenshot({ path: outPath });
await browser.close();
console.log('ok', outPath);

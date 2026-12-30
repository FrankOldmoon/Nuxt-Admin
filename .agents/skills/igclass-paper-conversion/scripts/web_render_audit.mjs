// Real-page rendering crawl for igclass papers (student view, test mode).
// Usage: QA_SUBJECT=0478 QA_BASE=http://127.0.0.1:3000 node .agents/skills/igclass-paper-conversion/scripts/web_render_audit.mjs [paperId ...]
// Cookie file: QA_COOKIE or /tmp/qa${QA_SUBJECT}-student.cookie (Netscape cookie jar exported after login).
import { chromium } from '@playwright/test';
import fs from 'node:fs';

const ROOT = process.env.QA_ROOT || process.cwd();
const SUBJECT = process.env.QA_SUBJECT || '0478';
const BASE = process.env.QA_BASE || 'http://127.0.0.1:3000';
const DATA = `${ROOT}/modules/igclass/server/data/papers`;
const OUT = `${ROOT}/tmp/qa-${SUBJECT}/web`;
fs.mkdirSync(OUT, { recursive: true });
const cookieRaw = fs.readFileSync(process.env.QA_COOKIE || `/tmp/qa${SUBJECT}-student.cookie`, 'utf8');
const token = cookieRaw.split('\n').find(l => l && l.includes('session')).trim().split('\t').pop();

const args = process.argv.slice(2);
const re = new RegExp(`^${SUBJECT}_.*\\.json$`);
const papers = args.length ? args : fs.readdirSync(DATA).filter(f => re.test(f)).map(f => f.slice(0, -5));

function flagsForText(t) {
  const out = [];
  const checks = [
    [/\[FIG:/i, 'FIG-marker'], [/Diagram description/i, 'diagram-description'], [/not reproduced/i, 'not-reproduced'],
    [/\bundefined\b/, 'undefined'], [/\bNaN\b/, 'NaN'], [/\[object Object\]/, 'object-object'],
    [/\*\*/, 'raw-bold'], [/^#{1,6}\s/m, 'raw-heading'], [/\|[ -]*-{3,}[ -]*\|/, 'raw-table-sep'],
    [/&(?:amp|lt|gt|quot|#\d+);/, 'raw-entity'], [/\\\(|\\\[|\\frac|\\text\{/, 'raw-latex'],
  ];
  for (const [r, name] of checks) {
    const m = t.match(r);
    if (m) out.push(`${name}:${JSON.stringify(m[0].slice(0, 40))}`);
  }
  return out;
}

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
await ctx.addCookies([{ name: 'session', value: token, url: BASE }]);
const results = [];
for (const pid of papers) {
  const spec = JSON.parse(fs.readFileSync(`${DATA}/${pid}.json`, 'utf8'));
  const expParts = spec.questions.reduce((n, q) => n + q.parts.length, 0);
  // Economics shows all practice questions, but the badge reports exam marks.
  const expMarks = /^0460_[msw]2[2-6]_1[123]$/.test(pid) ? 75
    : /^0455_[msw]2[2-6]_2[123]$/.test(pid) ? 90
    : ['0455_m22_12', '0455_s25_11', '0455_s26_11'].includes(pid) ? 29
    : spec.questions.reduce((n, q) => n + q.parts.reduce((m, p) => m + p.marks, 0), 0);
  const page = await ctx.newPage();
  const consoleErrors = []; const pageErrors = []; const failedReq = [];
  page.on('console', c => { if (c.type() === 'error') consoleErrors.push(c.text().slice(0, 300)); });
  page.on('pageerror', e => pageErrors.push(String(e.message).slice(0, 300)));
  page.on('requestfailed', r => failedReq.push(`${r.method()} ${r.url().slice(0, 160)} ${r.failure()?.errorText}`));
  page.on('response', r => { if (r.status() >= 400) failedReq.push(`${r.status()} ${r.url().slice(0, 160)}`); });
  let status = 0;
  try {
    const resp = await page.goto(`${BASE}/paper/${pid}?mode=test`, { waitUntil: 'networkidle', timeout: 90000 });
    status = resp?.status() ?? 0;
    await page.waitForTimeout(900);
    const info = await page.evaluate(async () => {
      await Promise.all([...document.images].map(img => {
        img.loading = 'eager';
        return img.decode().catch(() => {});
      }));
      const sections = [...document.querySelectorAll('section[id^="q-"]')];
      const textOf = e => (e?.innerText ?? '');
      const sectionsInfo = sections.map(sec => {
        const txt = textOf(sec);
        const buttons = [...sec.querySelectorAll('button')].map(b => textOf(b).trim());
        const submits = buttons.filter(b => /^Submit$/i.test(b)).length;
        const showAnswers = buttons.filter(b => /Show Answer/i.test(b)).length;
        const inputs = [...sec.querySelectorAll('input:not([type=hidden]),textarea,select')];
        const imgs = [...sec.querySelectorAll('img')].map(im => ({ src: im.src.slice(0, 120), ok: im.complete && im.naturalWidth > 0 }));
        const svgs = [...sec.querySelectorAll('svg')].map(s => ({ w: s.getBoundingClientRect().width, h: s.getBoundingClientRect().height }));
        const katexErrors = [...sec.querySelectorAll('.katex-error')].map(e => textOf(e).slice(0, 80));
        const hrs = sec.querySelectorAll('hr').length;
        return { id: sec.id, text: txt, submits, showAnswers, inputCount: inputs.length, imgs, svgs, katexErrors, hrs };
      });
      const allImgs = [...document.querySelectorAll('img')].map(im => ({ src: (im.getAttribute('src') || '').slice(0, 100), ok: im.complete && im.naturalWidth > 0 }));
      const overflow = [...document.querySelectorAll('section [class*="overflow-x-auto"], section pre, section table')].filter(e => e.scrollWidth > e.clientWidth + 4).length;
      return { bodyHead: document.body.innerText.slice(0, 400), sections: sectionsInfo, brokenImgs: allImgs.filter(i => !i.ok), imgCount: allImgs.length, overflow };
    });
    const badges = {
      questions: /(\d+)\s+questions/.exec(info.bodyHead)?.[1],
      parts: /(\d+)\s+parts?/.exec(info.bodyHead)?.[1],
      marks: /(\d+)\s+marks?/.exec(info.bodyHead)?.[1],
    };
    const flags = [];
    if (info.sections.length !== spec.questions.length) flags.push(`sections ${info.sections.length} != ${spec.questions.length}`);
    const totalSubmits = info.sections.reduce((n, s) => n + s.submits, 0);
    if (expParts && totalSubmits !== expParts) flags.push(`submit-buttons ${totalSubmits} != parts ${expParts}`);
    if (Number(badges.parts) !== expParts) flags.push(`badge-parts ${badges.parts} != ${expParts}`);
    if (Number(badges.marks) !== expMarks) flags.push(`badge-marks ${badges.marks} != ${expMarks}`);
    for (const [i, s] of info.sections.entries()) {
      const q = spec.questions[i];
      if (s.showAnswers > 0) flags.push(`${s.id}: student-sees-show-answer ${s.showAnswers}`);
      const ft = flagsForText(s.text);
      if (ft.length) flags.push(`${s.id}: ${ft.join(',')}`);
      if (s.hrs > 0) flags.push(`${s.id}: stray-hr ${s.hrs}`);
      if (s.katexErrors.length) flags.push(`${s.id}: katex-errors ${s.katexErrors.join('|')}`);
      if (s.imgs.some(im => !im.ok)) flags.push(`${s.id}: broken-img ${s.imgs.filter(im => !im.ok).map(im => im.src).join(',')}`);
      if (q) {
        if (s.submits !== q.parts.length) flags.push(`${s.id}: submits ${s.submits} != parts ${q.parts.length}`);
        for (const p of q.parts) {
          const lab = String(p.label || '').trim();
          if (lab && !/whole question/i.test(lab) && !s.text.includes(lab) && p.text && !p.text.includes(lab)) flags.push(`${s.id}: label-missing ${lab}`);
        }
      }
    }
    if (info.brokenImgs.length) flags.push(`broken-imgs ${info.brokenImgs.map(i => i.src).join(',')}`);
    if (consoleErrors.length) flags.push(`console ${consoleErrors.length}: ${consoleErrors[0]}`);
    if (pageErrors.length) flags.push(`pageerror: ${pageErrors[0]}`);
    if (failedReq.length) flags.push(`req: ${failedReq[0]}`);
    const rec = {
      pid, status, flags: [...new Set(flags)], consoleErrors, pageErrors, failedReq, badges,
      counts: { sections: info.sections.length, expParts, expMarks, submits: totalSubmits, inputs: info.sections.reduce((n, s) => n + s.inputCount, 0), imgs: info.imgCount, svgs: info.sections.reduce((n, s) => n + s.svgs.length, 0), overflow: info.overflow, inlineBlanks: info.sections.reduce((n, s) => n + (s.text.match(/_{3,}/g)?.length ?? 0), 0) }
    };
    fs.writeFileSync(`${OUT}/${pid}.json`, JSON.stringify(rec, null, 1));
    results.push(rec);
    console.log(pid, 'status', status, 'flags', rec.flags.length, rec.flags.slice(0, 3).join(' || ').slice(0, 250));
    if (rec.flags.length) await page.screenshot({ path: `${OUT}/${pid}.png`, fullPage: false }).catch(() => {});
  } catch (e) {
    const rec = { pid, status, error: String(e.message).slice(0, 300), flags: ['crawl-error'], consoleErrors, pageErrors, failedReq };
    fs.writeFileSync(`${OUT}/${pid}.json`, JSON.stringify(rec, null, 1));
    results.push(rec);
    console.log(pid, 'ERROR', rec.error);
  } finally { await page.close(); }
  fs.writeFileSync(`${OUT}/_summary.json`, JSON.stringify(results, null, 1));
}
console.log(`DONE papers=${results.length} flagged=${results.filter(r => r.flags.length).length}`);
await browser.close();

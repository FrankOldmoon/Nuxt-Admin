// Real-page teacher Show Answer + student no-reveal audit.
// Usage: QA_SUBJECT=0478 QA_BASE=http://127.0.0.1:3000 node .agents/skills/igclass-paper-conversion/scripts/reveal_audit.mjs [paperId ...]
// Cookies: QA_TEACHER_COOKIE (default /tmp/qa${QA_SUBJECT}.cookie), QA_STUDENT_COOKIE (default /tmp/qa${QA_SUBJECT}-student.cookie).
// IMPORTANT: wait for hydration + the /api/igclass/scheme 200 response after each click; a fixed short timeout gives false "no revealed answer text".
import { chromium } from '@playwright/test';
import fs from 'node:fs';

const ROOT = process.env.QA_ROOT || process.cwd();
const SUBJECT = process.env.QA_SUBJECT || '0478';
const BASE = process.env.QA_BASE || 'http://127.0.0.1:3000';
const DATA = `${ROOT}/modules/igclass/server/data/papers`;
const OUT = process.env.QA_OUT_DIR || `${ROOT}/tmp/qa-${SUBJECT}`;
fs.mkdirSync(OUT, { recursive: true });
const readToken = f => fs.readFileSync(f, 'utf8').split('\n').find(l => l && l.includes('session')).trim().split('\t').pop();
const token = readToken(process.env.QA_TEACHER_COOKIE || `/tmp/qa${SUBJECT}.cookie`);
const studentToken = readToken(process.env.QA_STUDENT_COOKIE || `/tmp/qa${SUBJECT}-student.cookie`);
const re = new RegExp(`^${SUBJECT}_.*\\.json$`);
const all = fs.readdirSync(DATA).filter(f => re.test(f)).map(f => f.slice(0, -5));
const args = process.argv.slice(2);
const todo = args.length ? args : all;
const browser = await chromium.launch();

async function checkTeacher(pid) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.addCookies([{ name: 'session', value: token, url: BASE }]);
  const page = await ctx.newPage();
  const errors = []; const scheme = [];
  page.on('pageerror', e => errors.push('pageerr:' + e.message.slice(0, 100)));
  page.on('console', c => { if (c.type() === 'error') errors.push('console:' + c.text().slice(0, 100)); });
  page.on('response', r => { if (r.url().includes('/api/igclass/scheme')) scheme.push(r.status()); });
  const rec = { pid, flags: [], sections: 0, revealed: 0, schemeOk: 0, schemeBad: 0 };
  try {
    await page.goto(`${BASE}/paper/${pid}?mode=test`, { waitUntil: 'networkidle', timeout: 120000 });
    // SSR can show an inert button long before Nuxt binds the click handler.
    await page.waitForFunction(() => {
      const app = document.querySelector('#__nuxt')?.__vue_app__;
      return app && !app.config.globalProperties.$nuxt?.isHydrating;
    }, null, { timeout: 60000 });
    rec.sections = await page.locator('section[id^="q-"]').count();
    for (let i = 0; i < rec.sections; i++) {
      const sec = page.locator(`section#q-${i + 1}`);
      const show = sec.getByRole('button', { name: /show answer/i });
      if (!(await show.count())) { rec.flags.push(`q-${i + 1}: no show-answer button`); continue; }
      try {
        await Promise.all([
          page.waitForResponse(r => r.url().includes('/api/igclass/scheme') && r.status() === 200, { timeout: 20000 }),
          show.last().click({ timeout: 8000 })
        ]);
      } catch (e) { rec.flags.push(`q-${i + 1}: click/wait ${e.message.slice(0, 80)}`); }
      await page.waitForTimeout(400);
    }
    await page.waitForTimeout(800);
    for (let i = 0; i < rec.sections; i++) {
      const text = await page.locator(`section#q-${i + 1}`).innerText();
      const ok = /Correct answer|正确答案|Self-assess|自评|Explanation|解析|Correct|正确/.test(text);
      if (/Could not submit|提交失败/.test(text)) rec.flags.push(`q-${i + 1}: error toast`);
      if (ok) rec.revealed++; else rec.flags.push(`q-${i + 1}: no revealed answer text`);
    }
    rec.schemeOk = scheme.filter(s => s === 200).length;
    rec.schemeBad = scheme.filter(s => s !== 200).length;
    if (rec.schemeOk === 0 && rec.sections > 0) rec.flags.push('no scheme requests');
    if (rec.schemeBad) rec.flags.push(`scheme non-200:${rec.schemeBad}`);
    if (errors.length) rec.flags.push('errors:' + errors.slice(0, 2).join('|'));
  } catch (e) { rec.flags.push('exception:' + String(e.message).slice(0, 140)); }
  await page.close(); await ctx.close();
  return rec;
}

let idx = 0; const results = [];
async function worker() {
  while (idx < todo.length) {
    const pid = todo[idx++];
    const rec = await checkTeacher(pid);
    results.push(rec);
    fs.writeFileSync(`${OUT}/reveal-results.json`, JSON.stringify(results, null, 1));
    console.log(pid, 'sec', rec.sections, 'revealed', rec.revealed, 'scheme', rec.schemeOk + '/' + rec.schemeBad, 'flags', rec.flags.slice(0, 3).join(' || ').slice(0, 160));
  }
}
await Promise.all([worker(), worker()]);
const bad = results.filter(r => r.flags.length);
console.log(`TEACHER DONE papers=${results.length} flagged=${bad.length} revealed=${results.reduce((n, r) => n + r.revealed, 0)}/${results.reduce((n, r) => n + r.sections, 0)} scheme200=${results.reduce((n, r) => n + r.schemeOk, 0)} schemeBad=${results.reduce((n, r) => n + r.schemeBad, 0)}`);
for (const b of bad) console.log(' ', b.pid, b.flags.slice(0, 5).join(' | ').slice(0, 200));

// Student sample: no "Show answer" button or text at all.
const sample = args.length ? args : all.filter((_, i) => i % 8 === 0).slice(0, 8);
for (const pid of sample) {
  const sctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await sctx.addCookies([{ name: 'session', value: studentToken, url: BASE }]);
  const sp = await sctx.newPage();
  await sp.goto(`${BASE}/paper/${pid}?mode=test`, { waitUntil: 'networkidle', timeout: 120000 });
  await sp.waitForTimeout(500);
  const n = await sp.getByRole('button', { name: /show answer/i }).count();
  const hasText = await sp.evaluate(() => document.body.innerText.includes('Show answer'));
  console.log('STUDENT-CHECK', pid, 'buttons', n, 'text', hasText);
  fs.appendFileSync(`${OUT}/student-reveal-check.txt`, `${pid} buttons=${n} text=${hasText}\n`);
  await sctx.close();
}
await browser.close();

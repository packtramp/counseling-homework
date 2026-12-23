// Phone-width walk of the whole intake, all 6 marital statuses. See README.md. FAKE data only.
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import path from 'node:path';

const { chromium } = createRequire(path.join(process.env.PLAYWRIGHT, 'x.js'))('playwright-core');
const SITE = 'http://127.0.0.1:5199', API = 'http://127.0.0.1:3999';
const SHOTS = process.env.SHOTS; mkdirSync(SHOTS, { recursive: true });
const only = process.argv[2];
let checks = 0; const bad = [], outside = new Set();
const ok = (cond, what) => { checks++; if (!cond) { bad.push(what); console.log('  ✗', what); } };
const outbox = async () => (await fetch(`${API}/outbox`)).json();
const browser = await chromium.launch({ channel: 'chrome', headless: true });

async function phone(width = 390) {
  const ctx = await browser.newContext({ viewport: { width, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, serviceWorkers: 'block' });
  // FONTS=1: let the real web fonts through (nothing else), to check the look people get
  await ctx.route((u) => !['127.0.0.1', 'localhost'].includes(u.hostname) && !(process.env.FONTS && /^fonts\.(googleapis|gstatic)\.com$/.test(u.hostname)), (r) => { outside.add(new URL(r.request().url()).hostname); return r.abort(); });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => ok(false, `page error: ${e.message}`));
  page.on('dialog', (d) => d.accept());
  return page;
}
const shot = (page, name, full = false) => page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: full });
/** No sideways scroll, nothing sticking out, no button whose words wrap or spill. */
async function fits(page, where, scope = 'body') {
  const r = await page.evaluate((sel) => {
    const w = document.documentElement.clientWidth, root = document.querySelector(sel), out = [];
    if (document.documentElement.scrollWidth > w) out.push(`page is ${document.documentElement.scrollWidth} wide on ${w}`);
    for (const b of root.querySelectorAll('button, .btn')) {
      const box = b.getBoundingClientRect(); if (!box.width) continue;
      const name = b.textContent.trim().slice(0, 30);
      if (box.right > w + 1 || box.left < -1) out.push(`"${name}" off the side`);
      if (b.scrollWidth > b.clientWidth + 1) out.push(`"${name}" spills`);
      if (!b.matches('.opt, .link, .forms-row') && sel !== 'body') {
        const range = document.createRange(); range.selectNodeContents(b);
        const tops = new Set([...range.getClientRects()].map((x) => Math.round(x.top / 8)));
        if (tops.size > 1) out.push(`"${name}" wraps`);
      }
    }
    return out;
  }, scope);
  ok(r.length === 0, `${where}: ${r.join('; ')}`);
}
/** Checklist labels wrap only after a space, "/", "(" or "-", at both phone widths. */
async function checklistFits(page, kind) {
  const was = page.viewportSize();
  for (const width of [390, 360]) {
    await page.setViewportSize({ ...was, width });
    await page.evaluate(() => document.fonts.ready);
    const torn = await page.evaluate(() => [...document.querySelectorAll('.opts.grid .opt span + span')].flatMap((label) => {
      const out = [], walk = document.createTreeWalker(label, NodeFilter.SHOW_TEXT);
      for (let node = walk.nextNode(); node; node = walk.nextNode()) for (const m of node.data.matchAll(/[^\s/(-]+/g)) {
        const r = document.createRange(); r.setStart(node, m.index); r.setEnd(node, m.index + m[0].length);
        if (new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size > 1) out.push(m[0]);
      }
      return out;
    }));
    ok(torn.length === 0, `${kind} checklist at ${width}: broken words ${torn}`);
    await fits(page, `${kind} checklist at ${width}`, '.intake');
    await shot(page, `fix-checklist-${kind}-${width}`, true);
  }
  await page.setViewportSize(was);
}
async function signIn(page, who, at = '/', pw = 'secret1') {
  await page.goto(SITE + at);
  await page.fill('input[type=email]', `robdorsett+${who}@gmail.com`);
  await page.fill('input[type=password]', pw);
  await page.click('button[type=submit]');
}

/** Answer everything on this screen like a person would. */
async function answer(page, marital, skip = []) {
  const wordy = { Separated: 3, Divorced: 1 }[marital] || 0; // long answers, to test the print fitting
  for (let pass = 0; pass < 4; pass++) { // answers open follow-up questions
    for (const q of await page.locator('.q').all()) {
      const id = (await q.getAttribute('id')).slice(2);
      if (skip.includes(id)) continue;
      const opts = q.locator('.opt');
      if (await opts.count()) {
        if (await q.locator('.opt.on').count()) continue;
        if (id === 'marital') await opts.filter({ hasText: marital }).click();
        else if (id === 'checklist') { for (const n of [1, 5, 30]) await opts.nth(n).click(); await opts.last().click(); }
        else if (id === 'everBeen') { for (const o of await opts.all()) if (!(await o.innerText()).includes('None')) await o.click(); }
        else await opts.first().click();
      } else {
        const input = q.locator('input, textarea');
        if (await input.inputValue()) continue;
        const type = await input.getAttribute('type');
        await input.fill(type === 'number' ? '2' : type === 'email' ? 'robdorsett+x@gmail.com' : type === 'tel' ? '2565550101' : `Test answer ${id}${wordy && await input.evaluate((e) => e.tagName === 'TEXTAREA') ? ' and quite a lot more to say about it'.repeat(wordy) : ''}`);
      }
    }
  }
}
async function walkPdi(page, marital, { skip = [], shots = false, leaveAt = -1, words = {} } = {}) {
  const seen = [];
  for (let i = 0; i < 25; i++) {
    if (await page.locator('.rev').count()) return seen;
    for (const q of await page.locator('.q').all()) seen.push((await q.getAttribute('id')).slice(2));
    for (const [id, v] of Object.entries(words)) if (await page.locator(`#${id}`).count()) await page.fill(`#${id}`, v);
    await answer(page, marital, skip);
    for (const q of await page.locator('.q').all()) { const id = (await q.getAttribute('id')).slice(2); if (!seen.includes(id)) seen.push(id); }
    await fits(page, `${marital} PDI screen ${i + 1}`, '.intake');
    if (await page.locator('.opts.grid').count()) await checklistFits(page, await page.locator('.steps span').count() === 3 ? 'short' : 'full');
    if (shots) await shot(page, `${shots === true ? 'person-pdi' : shots}-${i + 1}`, true);
    if (i === leaveAt) return seen;
    const before = await page.locator('main').innerText();
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.waitForFunction((t) => document.querySelector('main').innerText !== t, before);
  }
  throw new Error('never reached the review screen');
}
async function walkWaiver(page, shots) {
  await page.getByText('Consent to Counsel').waitFor();
  ok(await page.inputValue('#phone') !== '', 'waiver phone prefilled');
  if (shots) await shot(page, 'person-waiver-start');
  await page.getByRole('button', { name: 'Begin' }).click();
  for (let i = 1; i <= 10; i++) {
    await page.getByText(`Consent · ${i} of 10`).waitFor();
    if (i === 1 || i === 4) await fits(page, `waiver ${i}`, '.intake');
    await page.getByRole('button', { name: 'Agree' }).click();
  }
  await page.getByRole('button', { name: 'Sign & continue' }).click();
  ok(await page.getByText('Please check the agreement box first.').count() === 1, 'waiver needs the box');
  await page.locator('.agreebox input').check();
  await page.getByRole('button', { name: 'Sign & continue' }).click();
  ok(await page.getByText('Please sign in the box').count() === 1, 'waiver needs a signature');
  const c = page.locator('canvas'); await c.scrollIntoViewIfNeeded(); const b = await c.boundingBox();
  await page.mouse.move(b.x + 30, b.y + 60); await page.mouse.down();
  for (let k = 0; k < 14; k++) await page.mouse.move(b.x + 30 + k * 16, b.y + 60 + (k % 2 ? 25 : -20));
  await page.mouse.up();
  await fits(page, 'waiver sign', '.intake');
  if (shots) await shot(page, 'person-waiver-sign', true);
  await page.getByRole('button', { name: 'Sign & continue' }).click();
  await page.getByText('Consent signed.').waitFor();
}
const openPerson = async (page, name) => {
  await page.goto(SITE + '/');
  await page.getByText(name, { exact: false }).first().click();
  await page.locator('.forms-row').waitFor();
  await page.waitForFunction(() => !document.querySelector('.forms-row-text').innerText.includes('…'));
};
/** Open a finished Short PDI as the counselor: the 3 answers, how to reach them, and no box for what wasn't asked. */
async function openShort(page, name, boxes, file) {
  await openPerson(page, name);
  await page.locator('.forms-row').click();
  await page.locator('.forms-item', { hasText: 'Short PDI' }).getByRole('button', { name: 'Open' }).click();
  await page.getByRole('heading', { name: `Personal Data Inventory (short) — ${name}` }).first().waitFor();
  await page.waitForTimeout(300);
  await fits(page, 'short print view');
  const sheet = page.locator('.pv:not(.measure)');
  ok(await sheet.locator('.qa').count() === 3, 'short sheet has the 3 questions');
  const got = await sheet.locator('.box h2').allInnerTexts();
  ok(got.map((t) => t.toUpperCase()).join('|') === boxes.join('|'), `short sheet boxes: ${got}`);
  ok(await page.locator('.fitnote').innerText() === 'Prints at 12pt on one page', 'short prints full size on one page');
  await shot(page, file, true);
  await page.pdf({ preferCSSPageSize: true, path: path.join(SHOTS, `${file}.pdf`) });
}
const rowSays = async (page, text) => { try { await page.waitForFunction((t) => document.querySelector('.forms-row-text')?.innerText.trim() === t, text, { timeout: 6000 }); ok(true); } catch { ok(false, `row says "${await page.locator('.forms-row-text').innerText()}", wanted "${text}"`); } };
const tick = (page, label) => page.locator('.intake-tick', { hasText: label }).locator('input').click();

await fetch(`${API}/seed`);
const casey = await phone();
await signIn(casey, 'casey');
await casey.getByText('Married Testperson').first().waitFor();

const EXPECT = {
  Single: { yes: ['everEngaged', 'engagedWhen'], no: ['spouseName', 'everBeen', 'partnerName', 'relInLaws', 'dwWhen'] },
  Dating: { yes: ['everBeen', 'engagedWhen', 'divorcedCount', 'partnerName'], no: ['spouseName', 'relInLaws', 'sepWhen'] },
  Married: { yes: ['everBeen', 'everSepWhen', 'divorcedWhen', 'timesMarried', 'spouseName', 'relInLaws'], no: ['engagedWhen', 'partnerName', 'sepTimes'] },
  Separated: { yes: ['sepTimes', 'timesMarriedSep', 'livingTogether', 'spouseName'], no: ['partnerName', 'dwWhen'] },
  Divorced: { yes: ['dwWhen', 'timesMarriedDW', 'relInLaws'], no: ['everBeen', 'spouseName', 'partnerName'] },
  Widowed: { yes: ['dwWhen', 'dwWhat', 'relInLaws'], no: ['everBeen', 'spouseName', 'partnerName'] },
};

for (const [status, want] of Object.entries(EXPECT)) {
  if (only && only !== status) continue;
  console.log(status);
  const who = status.toLowerCase(), name = `${status} Testperson`, main = status === 'Married';
  await openPerson(casey, name);
  await rowSays(casey, 'Forms: none sent');
  if (main) { await shot(casey, 'counselor-1-row-none-sent'); await fits(casey, 'counselee page', 'body'); }
  await casey.locator('.forms-row').click();
  await tick(casey, 'Waiver'); await tick(casey, 'Full PDI');
  if (status === 'Dating') { await tick(casey, 'Short PDI'); ok(!(await casey.locator('.intake-tick', { hasText: 'Full PDI' }).locator('input').isChecked()), 'Short clears Full'); }
  await fits(casey, 'forms sheet', '.forms-sheet');
  if (main) await shot(casey, 'counselor-2-send-forms');
  await casey.getByRole('button', { name: 'Send forms' }).click();
  await casey.getByText(`Sent. ${name} has an email`).waitFor();
  if (main) await shot(casey, 'counselor-3-just-sent');
  await casey.getByRole('button', { name: 'Close' }).click();
  await rowSays(casey, 'Forms: Waiver sent, PDI sent');

  const p = await phone();
  await signIn(p, who, '/intake');       // the link in the email, signed out
  await p.waitForURL('**/intake');
  await walkWaiver(p, main);
  await rowSays(casey, 'Forms: Waiver done, PDI sent');
  await p.getByRole('button', { name: /Continue to the questions/ }).click();
  await p.getByText("Let's start with your story.").waitFor();
  if (main) await shot(p, 'person-pdi-welcome');
  if (status === 'Dating') { ok(await p.getByText('3 short steps, about 3 minutes.').count() === 1, 'short welcome'); await shot(p, 'short-0-welcome', true); }
  await p.getByRole('button', { name: 'Begin' }).click();
  ok(await p.inputValue('#name') === name, 'name prefilled');

  if (status === 'Dating') {             // short first, then full with the short answers still there
    ok(await p.inputValue('#phone') === '2565550100' && await p.inputValue('#email') === 'robdorsett+dating@gmail.com', 'phone and email prefilled');
    ok((await p.locator('.count').innerText()).includes('Step 1 of 3'), 'short counts 3 steps');
    const s = await walkPdi(p, status, { shots: 'short', skip: ['checklist'], words: { problem: 'Typed in the short one', phone: '2565550123' } });
    ok([...new Set(s)].join() === 'name,phone,email,problem,doneAbout,wantUsToDo,checklist', `short asked only ${[...new Set(s)]}`);
    ok(await p.locator('.skipped').count() === 0, 'skipped checklist is not listed as missing');
    await rowSays(casey, 'Forms: Waiver done, PDI 3 of 3');
    await fits(p, 'short review', '.intake'); await shot(p, 'short-5-review', true);
    await p.getByRole('button', { name: 'Submit' }).click();
    await p.getByText('Thank you, Dating.').waitFor();
    await rowSays(casey, 'Forms: Waiver done, PDI done');
    await openShort(casey, name, ['PERSONAL IDENTIFICATION'], 'short-6-counselor-open');
    ok((await casey.locator('.pv').first().innerText()).includes('2565550123'), 'counselor sees the corrected phone');
    await openPerson(casey, name);
    await casey.locator('.forms-row').click();
    ok(await casey.locator('.intake-tick', { hasText: 'Short PDI' }).locator('input').isDisabled(), 'short cannot be sent again');
    await tick(casey, 'Full PDI');
    await casey.getByRole('button', { name: 'Send forms' }).click();
    await casey.getByText(`Sent. ${name} has an email`).waitFor();
    ok((await casey.locator('.forms-item-top strong').allInnerTexts()).join() === 'Waiver,Short PDI,Full PDI', 'the finished Short is listed above the Full just sent');
    await fits(casey, 'sheet, short done and full sent', '.forms-sheet');
    await shot(casey, 'fix-sheet-short-done-full-sent');
    await casey.getByRole('button', { name: 'Close' }).click();
    await rowSays(casey, 'Forms: Waiver done, Short PDI done, Full PDI sent');
    await fits(casey, 'counselee page, short done and full sent'); await shot(casey, 'fix-row-short-done-full-sent');
    await openShort(casey, name, ['PERSONAL IDENTIFICATION'], 'short-8-open-while-full-is-out');
    await openPerson(casey, name);
    await p.goto(SITE + '/');
    await p.getByText('Your counselor sent you forms.').click();
    await p.getByRole('button', { name: 'Begin' }).click();
    ok(await p.inputValue('#name') === name && await p.locator('#phone').count() === 0, 'full is still full');
  }
  let seen;
  if (main) {                            // leave halfway, come back on the same step
    seen = await walkPdi(p, status, { leaveAt: 3, shots: true });
    await p.getByText('Saved', { exact: true }).waitFor();
    const spot = await p.locator('main').innerText();
    await rowSays(casey, 'Forms: Waiver done, PDI 2 of 6');
    await shot(casey, 'counselor-4-row-in-progress');
    await p.reload();
    await p.getByText('Welcome back.').waitFor();
    await p.getByRole('button', { name: 'Pick up where I left off' }).click();
    const back = await p.locator('main').innerText();
    ok(back === spot, `resumes on the same screen with the same answers\n${spot.slice(0, 300)}\n--- vs\n${back.slice(0, 300)}`);
    seen = [...seen, ...await walkPdi(p, status)];
    await shot(p, 'person-review', true);
  } else if (status === 'Single') {      // skip one on purpose
    seen = await walkPdi(p, status, { skip: ['age', 'arrested'] });
    await p.getByText('2 questions still need an answer').waitFor();
    await fits(p, 'review with skipped', '.intake');
    await shot(p, 'person-review-skipped');
    await p.getByRole('button', { name: 'Submit' }).click();
    ok(await p.getByText('Please answer the questions listed').count() === 1, 'submit held until answered');
    await p.locator('.skipped .link', { hasText: 'Age' }).click();
    await p.fill('#age', '33');
    for (let i = 0; i < 25 && !(await p.locator('.rev').count()); i++) { await answer(p, status); await p.getByRole('button', { name: 'Continue' }).click(); await p.waitForTimeout(60); }
    ok(await p.locator('.skipped').count() === 0, 'nothing skipped any more');
  } else seen = await walkPdi(p, status);
  for (const id of want.yes) ok(seen.includes(id), `${status} asked ${id}`);
  for (const id of want.no) ok(!seen.includes(id), `${status} not asked ${id}`);
  await fits(p, `${status} review`, '.intake');
  await p.getByRole('button', { name: 'Submit' }).click();
  await p.getByText(`Thank you, ${status}.`).waitFor();
  if (main) await shot(p, 'person-done');
  await p.getByRole('button', { name: 'Go to my homework' }).click();
  await p.waitForURL(SITE + '/');
  ok(await p.getByText('Your counselor sent you forms.').count() === 0, 'banner gone when finished');
  await rowSays(casey, 'Forms: Waiver done, PDI done');

  // the Short they sent first is still there, in its own words, after Full came in
  if (status === 'Dating') { await openShort(casey, name, ['PERSONAL IDENTIFICATION'], 'short-9-open-after-full'); await openPerson(casey, name); }

  // counselor reads and prints
  await casey.locator('.forms-row').click();
  await fits(casey, 'sheet when done', '.forms-sheet');
  if (main) await shot(casey, 'counselor-5-sheet-done');
  await casey.locator('.forms-item', { hasText: 'Full PDI' }).getByRole('button', { name: 'Open' }).click();
  await casey.getByRole('heading', { name: `Personal Data Inventory — ${name}` }).first().waitFor();
  await casey.waitForTimeout(300);
  await fits(casey, 'print view');
  if (main) await shot(casey, 'counselor-6-open-pdi');
  if (status === 'Dating') ok((await casey.locator('.pv').first().innerText()).includes('Typed in the short one'), 'short answers carried into full');
  const note = await casey.locator('.fitnote').innerText();
  const pdf = await casey.pdf({ preferCSSPageSize: true, path: path.join(SHOTS, `pdi-${who}.pdf`) });
  // The approved rule: shrink to one page, but never below 8pt; past that it runs to a second page and says so.
  const sheets = (pdf.toString('latin1').match(/\/Type\s*\/Page\b/g) || []).length;
  console.log(`  ${sheets} page(s). ${note}`);
  ok(status === 'Separated' ? sheets === 2 && note === 'Prints at 8pt on more than one page' : sheets === 1 && note.endsWith('on one page'), `${status} PDI: ${sheets} pages, screen says: ${note}`);
  await openPerson(casey, name);
  await casey.locator('.forms-row').click();
  await casey.locator('.forms-item', { hasText: 'Waiver' }).getByRole('button', { name: 'Open' }).click();
  await casey.locator('img').first().waitFor();
  if (main) { await shot(casey, 'counselor-7-open-waiver'); await casey.pdf({ preferCSSPageSize: true, path: path.join(SHOTS, 'waiver.pdf') }); }
  await p.context().close();
}

if (!only || only === 'invite') {
  console.log('invite');
  await casey.goto(SITE + '/');
  await casey.getByRole('button', { name: '+ Counselee' }).click();
  await casey.fill('.add-form input[placeholder=Name]', 'Newby Testperson');
  ok(await casey.locator('.intake-ticks').count() === 0, 'no ticks without an email');
  await casey.fill('.add-form input[type=email]', 'robdorsett+newby@gmail.com');
  await casey.fill('.add-form input[type=tel]', '2565550177');
  await casey.fill('.add-form input[placeholder^=Temp]', 'secret1');
  await tick(casey, 'Waiver'); await tick(casey, 'Short PDI');
  await fits(casey, 'add form', '.add-form');
  await casey.locator('.add-form').scrollIntoViewIfNeeded();
  await shot(casey, 'counselor-8-add-counselee');
  const n = (await outbox()).length;
  await casey.getByRole('button', { name: 'Add', exact: true }).click();
  await casey.locator('.add-form').waitFor({ state: 'detached' });
  let mail = (await outbox()).slice(n);
  ok(mail.length === 2 && !mail[0].html.includes('/intake') && mail[1].subject === 'Forms from your counselor' && mail[1].html.includes('/intake'), `welcome email, then the forms email (${mail.map((m) => m.subject)})`);
  const p = await phone(360);
  await signIn(p, 'newby', '/intake');
  await p.getByText('Consent to Counsel').waitFor();
  ok(await p.inputValue('#name') === 'Newby Testperson' && await p.inputValue('#phone') === '2565550177', 'waiver prefilled from the invite');
  await p.waitForTimeout(800);
  mail = (await outbox()).slice(n + 2);
  ok(mail.length === 1 && mail[0].subject === 'Newby Testperson signed in for the first time', `first sign-in email, once (${mail.map((m) => m.subject)})`);
  await walkWaiver(p);
  await p.getByRole('button', { name: /Continue to the questions/ }).click();
  await p.getByRole('button', { name: 'Begin' }).click();
  await walkPdi(p, 'Married');
  await p.getByRole('button', { name: 'Submit' }).click();
  await p.getByText('Thank you, Newby.').waitFor();
  await openShort(casey, 'Newby Testperson', ['PERSONAL IDENTIFICATION', 'PROBLEM CHECKLIST (CHECKED ONLY)'], 'short-7-counselor-open-with-checklist');
  await casey.goto(SITE + '/');
  await p.goto(SITE + '/'); await p.waitForTimeout(800);
  mail = (await outbox()).slice(n + 3);
  ok(mail.length === 1 && mail[0].subject === 'Newby Testperson finished their forms', `finished email, once (${mail.map((m) => m.subject)})`);

  // an existing account: Accept on /intake, then fill
  await casey.getByRole('button', { name: '+ Counselee' }).click();
  await casey.fill('.add-form input[type=email]', 'robdorsett+existing@gmail.com');
  await casey.getByText('Found an existing account').waitFor();
  await casey.fill('.add-form input[placeholder=Name]', 'Existing Account');
  await tick(casey, 'Waiver');
  await fits(casey, 'add form existing', '.add-form');
  await casey.getByRole('button', { name: 'Send', exact: true }).click();
  await casey.locator('.add-form').waitFor({ state: 'detached' });
  const e = await phone(360);
  await signIn(e, 'existing', '/intake');
  await e.getByText('Casey Counselor would like to be your counselor.').waitFor();
  const toThem = async () => (await outbox()).filter((m) => m.to === 'robdorsett+existing@gmail.com').length;
  ok(await toThem() === 0, 'no email to an existing account before they accept');
  await e.getByRole('button', { name: 'Accept and continue' }).click();
  await e.getByText('Consent to Counsel').waitFor(); await e.waitForTimeout(500);
  ok(await toThem() === 1, 'forms email once they accept');
  await walkWaiver(e);

  // 360px counselor side
  const c360 = await phone(360);
  await signIn(c360, 'casey');
  await c360.getByText('Newby Testperson').first().waitFor();
  await fits(c360, '360 dashboard');
  await openPerson(c360, 'Newby Testperson');
  await fits(c360, '360 counselee page');
  await shot(c360, 'counselor-360-row');
  await c360.locator('.forms-row').click();
  await fits(c360, '360 sheet', '.forms-sheet');
  await shot(c360, 'counselor-360-sheet');
  // a stranger opening someone's form link gets nothing
  const s = await phone();
  await signIn(s, 'single', '/intake/view/rec_married/pdi');
  await s.waitForTimeout(1500);
  ok(!(await s.locator('body').innerText()).includes('Married Testperson'), 'another person sees nothing');
  // desktop
  const d = await (await browser.newContext({ viewport: { width: 1280, height: 850 } })).newPage();
  await d.route((u) => !['127.0.0.1', 'localhost'].includes(u.hostname), (r) => r.abort());
  await signIn(d, 'casey'); await d.getByText('Newby Testperson').first().waitFor();
  await openPerson(d, 'Newby Testperson'); await shot(d, 'desktop-row');
  await d.locator('.forms-row').click(); await shot(d, 'desktop-sheet');
}
await browser.close();
console.log(`${checks} checks, ${bad.length} failed`); bad.forEach((b) => console.log(' ✗', b));
console.log('outside hosts blocked in the browser:', [...outside].join(', ') || 'none');
process.exit(bad.length ? 1 : 0);

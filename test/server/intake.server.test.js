// The real api/create-user.js + reminder code against the emulators: npm run test:rules
// FAKE data only. Email is stubbed at the Resend call: nothing leaves this machine.
import { describe, it, expect, beforeEach, vi } from 'vitest';
const { outbox, mailbox } = vi.hoisted(() => ({ outbox: [], mailbox: { down: false } }));
vi.mock('resend', () => ({
  Resend: class { emails = { send: async (m) => { if (mailbox.down) return { error: { message: 'down' } }; outbox.push(m); return { data: { id: 'x' } }; } }; },
}));
process.env.RESEND_API_KEY = 'fake';
import { admin, db, tokenFor, wipe } from './emulator.js';
import handler from '../../api/create-user.js';
import { runIntakeReminders } from '../../api/_lib/intakeServer.js';
import { CONSENT_SECTIONS, CONSENT_VERSION } from '../../api/_lib/consentText.js';
import { makePng, squiggle } from '../../src/test/png.js';
import { applyAnswer, missingRequired, resolve } from '../../api/_lib/intakeSchema.js';

const DAY = 86400e3, PW = 'secret1', SIG = makePng({ ink: squiggle });
const mail = (who) => `robdorsett+${who}@gmail.com`;
const tokens = {}, uids = {};
let ce;

async function login(who, profile, verified = true) {
  const u = await admin.auth().createUser({ email: mail(who), password: PW, emailVerified: verified });
  uids[who] = u.uid; tokens[who] = await tokenFor(mail(who), PW);
  if (profile) await db.doc(`users/${u.uid}`).set({ name: who, email: mail(who), ...profile });
}
async function call(who, body) {
  const out = {};
  const res = { status(c) { out.code = c; return this; }, json(b) { out.body = b; return this; } };
  await handler({ method: 'POST', headers: { authorization: `Bearer ${tokens[who]}` }, body }, res);
  return out;
}
const at = (id) => db.doc(`counselors/${uids.casey}/counselees/${ce}/intake/${id}`);
const read = async (id) => (await at(id).get()).data();
const subjects = (to) => outbox.filter((m) => !to || m.to === mail(to)).map((m) => m.subject);
const send = (extra, who = 'casey') => call(who, { action: 'intake-send', counseleeDocId: ce, ...extra });
const sign = (extra, who = 'pat') => call(who, { action: 'intake-sign', name: 'Pat Test', phone: '5555550100', email: mail('pat'), agreed: true, version: CONSENT_VERSION, signature: SIG, ...extra });
const submit = (who = 'pat') => call(who, { action: 'intake-submit' });
function filled(kind, a = { marital: 'Married', name: 'Pat Test' }) {
  for (let i = 0; i < 20 && missingRequired(kind, a).length; i++) for (const { field: f } of missingRequired(kind, a)) {
    const o = resolve(f.options, a); a = applyAnswer(a, f, f.type === 'checkbox' ? [o[0]] : o ? o[0] : '2');
  }
  return a;
}
const cron = (days, hour = 12) => runIntakeReminders(db, { now: new Date(Date.now() + days * DAY), centralHour: hour });

beforeEach(async () => {
  await wipe(); outbox.length = 0; mailbox.down = false; ce = 'rec1';
  await login('casey', { isCounselor: true });
  await login('other', { isCounselor: true });
  await login('stranger', {});
  await login('pat');
  await db.doc(`counselors/${uids.casey}/counselees/${ce}`).set({ name: 'Pat Test', phone: '5555550100', email: mail('pat'), uid: uids.pat });
  await db.doc(`users/${uids.pat}`).set({ name: 'Pat Test', email: mail('pat'), counselorId: uids.casey, counseleeDocId: ce });
});

describe('sending', () => {
  it('sends, prefills from the invite, and emails one link', async () => {
    expect(await send({ waiver: true, pdi: 'short' })).toEqual({ code: 200, body: { success: true, emailed: true } });
    const s = await read('status');
    expect(s).toMatchObject({ uid: uids.pat, prefill: { name: 'Pat Test', phone: '5555550100', email: mail('pat') }, forms: { waiver: { state: 'sent' }, pdi: { state: 'sent', kind: 'short' } } });
    expect(subjects('pat')).toEqual(['Forms from your counselor']);
    expect((await send({ waiver: true })).code).toBe(409);
    expect(outbox).toHaveLength(1);
  });
  it('refuses nothing ticked, other counselors, strangers and bad ids', async () => {
    expect((await send({})).code).toBe(400);
    expect((await send({ waiver: true }, 'other')).code).toBe(403);
    expect((await send({ waiver: true }, 'stranger')).code).toBe(403);
    expect((await send({ waiver: true, counseleeDocId: `${ce}/intake/status` })).code).toBe(400);
    expect((await call('nobody', { action: 'intake-send' })).code).toBe(401);
    expect(outbox).toHaveLength(0);
  });
  it('a self-made record naming someone else\'s account is not enough', async () => {
    await db.doc(`counselors/${uids.other}/counselees/${ce}`).set({ name: 'x', email: mail('pat'), uid: uids.pat });
    expect((await send({ waiver: true }, 'other')).code).toBe(403);
    await db.doc(`counselors/${uids.other}/counselees/${ce}`).set({ name: 'x', email: mail('pat'), invitePending: true });
    expect((await send({ waiver: true }, 'other')).code).toBe(400);
    expect(outbox).toHaveLength(0);
  });
  it('unconnected offline person: set up login first', async () => {
    await db.doc(`counselors/${uids.casey}/counselees/off`).set({ name: 'Off Line' });
    expect((await send({ waiver: true, counseleeDocId: 'off' })).code).toBe(400);
  });
  it('stops at 30 an hour', async () => {
    await db.doc(`rateLimits/${uids.casey}_intake`).set({ count: 30, windowStart: Date.now() });
    expect((await send({ waiver: true })).code).toBe(429);
  });
});

describe('signing the waiver', () => {
  it('server stamps time, reference, version and wording; signs once', async () => {
    await send({ waiver: true });
    const before = Date.now();
    const r = await sign({ signedAt: 'forged', refId: 'FORGED', signerUid: uids.other });
    expect(r.code).toBe(200);
    const w = await read(`waiver_${r.body.refId}`);
    expect(w.refId).not.toBe('FORGED');
    expect(w).toMatchObject({ signerUid: uids.pat, accountEmail: mail('pat'), version: CONSENT_VERSION, signature: SIG });
    expect(w.signedAt.toMillis()).toBeGreaterThanOrEqual(before - 1000);
    expect(w.sections.map((s) => [s.title, s.text])).toEqual(CONSENT_SECTIONS);
    expect((await sign()).code).toBe(409);
    expect((await at('x').parent.get()).docs.filter((d) => d.id.startsWith('waiver_'))).toHaveLength(1);
  });
  it('two taps at once make one signature', async () => {
    await send({ waiver: true });
    expect((await Promise.all([sign(), sign()])).map((r) => r.code).sort()).toEqual([200, 409]);
  });
  it('refuses no agreement, old wording, no signature, missing details, wrong person', async () => {
    await send({ waiver: true });
    for (const [bad, code] of [[{ agreed: false }, 400], [{ version: 'old' }, 409], [{ signature: '' }, 400], [{ signature: 'data:image/svg+xml;base64,AAAA' }, 400], [{ signature: makePng() }, 400], [{ signature: 'data:image/png;base64,iVBORw0KGgo=' }, 400],
      [{ signature: `data:image/png;base64,${'A'.repeat(400001)}` }, 400], [{ phone: '' }, 400], [{ email: 'nope' }, 400]]) expect((await sign(bad)).code).toBe(code);
    for (const who of ['stranger', 'other', 'casey']) expect((await sign({}, who)).code).toBe(404);
    expect((await read('status')).forms.waiver.state).toBe('sent');
  });
  it('signing again later keeps the earlier signed waiver, unchanged and still listed', async () => {
    await send({ waiver: true });
    const first = (await sign()).body.refId, original = await read(`waiver_${first}`);
    for (let again = 1; again <= 2; again++) {                  // the wording was updated, so it can be sent again
      await at('status').update({ 'forms.waiver.version': `old${again}` });
      expect((await send({ waiver: true })).code).toBe(200);
      const waiting = (await read('status')).forms.waiver;      // reachable even before the new one is signed
      expect(waiting).toMatchObject({ state: 'sent' });
      expect(waiting.history).toHaveLength(again);
      expect((await sign()).code).toBe(200);
    }
    const { docId, history } = (await read('status')).forms.waiver;
    expect(history.map((h) => h.docId)[0]).toBe(`waiver_${first}`);
    expect(history.map((h) => h.version)).toEqual(['old1', 'old2']);
    expect(history[0].doneAt.toMillis()).toBe(original.signedAt.toMillis());
    expect(new Set([docId, ...history.map((h) => h.docId)]).size).toBe(3);
    for (const h of history) expect(await read(h.docId)).toBeTruthy();
    expect(await read(`waiver_${first}`)).toEqual(original);
  });
  it('nothing sent, nothing to sign', async () => { expect((await sign()).code).toBe(404); });
  it('needs a verified email', async () => {
    await send({ waiver: true });
    await admin.auth().updateUser(uids.pat, { emailVerified: false });
    expect((await sign()).code).toBe(403);
  });
});

describe('submitting answers', () => {
  it('reads the saved draft, refuses gaps, files once; short then full stays filled in', async () => {
    await send({ pdi: 'short' });
    expect((await submit()).code).toBe(400);
    const short = filled('short', { name: 'Pat Test', phone: '5555550199', email: mail('pat') }); // checklist skipped
    expect(short.checklist).toBeUndefined();
    await at('draft').set({ answers: { ...short, email: 'nope' }, page: '' });
    expect(await submit()).toMatchObject({ code: 400, body: { error: 'Please check your email address on the first screen.' } });
    await at('draft').set({ answers: { ...short, junk: 'x', spouseName: 'not asked in short', age: '40' }, page: '' });
    expect((await submit()).code).toBe(200);
    const pdi = await read('pdi');
    expect(pdi).toMatchObject({ kind: 'short', answers: short });
    expect(Object.keys(pdi.answers)).not.toContain('junk');
    expect(Object.keys(pdi.answers)).not.toContain('spouseName');
    expect(Object.keys(pdi.answers)).not.toContain('age');       // old short question: not sent...
    expect((await read('draft')).answers.age).toBe('40');        // ...but still there for Full
    expect(pdi).toMatchObject({ phone: '5555550199', email: mail('pat') });
    expect((await submit()).code).toBe(409);
    expect(await read('draft')).toBeTruthy();

    expect((await send({ pdi: 'full' })).code).toBe(200);
    expect((await read('draft')).answers.problem).toBe(short.problem);
    await at('draft').set({ answers: filled('full', { ...short, marital: 'Married' }), page: '' });
    expect((await submit()).code).toBe(200);
    const all = await read('pdi');
    expect(all).toMatchObject({ kind: 'full', phone: '5555550199', answers: { problem: short.problem } });
    expect(all.answers.phone).toBeUndefined();
    expect(await read('draft')).toBeUndefined();
    expect(subjects('casey')).toEqual(['Pat Test finished their forms', 'Pat Test finished their forms']); // one per send
  });
});

describe('Full sent after a submitted Short', () => {
  const fileShort = async () => {
    await send({ pdi: 'short' });
    const answers = filled('short', { name: 'Pat Test', phone: '5555550199', email: mail('pat'), checklist: ['Anger', 'Other'], checklistOther: 'typed in short' });
    await at('draft').set({ answers, page: '' });
    expect((await submit()).code).toBe(200);
    return read('pdi');
  };
  // In Full they reword one answer and empty another: the first version must not be lost.
  const fileFull = async (short) => {
    await at('draft').set({ answers: filled('full', { ...short.answers, marital: 'Married', problem: 'Reworded', checklist: ['Anger'], checklistOther: '' }), page: '' });
    expect((await submit()).code).toBe(200);
  };
  const bothKept = async (short) => {
    const { pdi } = (await read('status')).forms;
    expect(pdi).toMatchObject({ kind: 'full', state: 'done' });
    expect(pdi.history).toHaveLength(1);
    const [h] = pdi.history;
    expect(h).toMatchObject({ kind: 'short', docId: expect.stringMatching(/^pdi_\w+$/) });
    expect(h.doneAt.toMillis()).toBe(short.submittedAt.toMillis());
    expect(await read(h.docId)).toEqual(short);
    expect(await read('pdi')).toMatchObject({ kind: 'full', answers: { problem: 'Reworded' } });
  };
  it('stays listed while Full is out, and is kept whole once Full is in', async () => {
    const short = await fileShort();
    expect((await send({ pdi: 'full' })).code).toBe(200);
    expect((await read('status')).forms.pdi).toMatchObject({ kind: 'full', state: 'sent', history: [{ docId: 'pdi', kind: 'short' }] });
    expect(await read('pdi')).toEqual(short);
    await fileFull(short); await bothKept(short);
  });
  it('is kept too when Full was sent before the pointer existed', async () => {
    const short = await fileShort();
    await send({ pdi: 'full' });
    await at('status').update({ 'forms.pdi.history': admin.firestore.FieldValue.delete() });
    await fileFull(short); await bothKept(short);
  });
  it('a first Full has no history and no extra copy', async () => {
    await send({ pdi: 'full' });
    await at('draft').set({ answers: filled('full'), page: '' });
    expect((await submit()).code).toBe(200);
    expect((await read('status')).forms.pdi.history).toBeUndefined();
    expect((await at('x').parent.get()).docs.map((d) => d.id).sort()).toEqual(['pdi', 'status']);
  });
});

describe('counselor emails, each once', () => {
  it('"finished" only when everything sent is done, and never with an answer in it', async () => {
    await send({ waiver: true, pdi: 'short' });
    await sign();
    expect(subjects('casey')).toEqual([]);
    await at('draft').set({ answers: { ...filled('short', { name: 'Pat Test', email: mail('pat') }), problem: 'VERY PRIVATE' }, page: '' });
    await submit();
    expect(subjects('casey')).toEqual(['Pat Test finished their forms']);
    expect(JSON.stringify(outbox)).not.toContain('VERY PRIVATE');
    await cron(10);
    expect(outbox).toHaveLength(2);
    expect((await db.collection('intakeQueue').get()).size).toBe(0);
  });
  it('a failed "finished" email is retried by the cron, then never again', async () => {
    await send({ waiver: true });
    mailbox.down = true; expect((await sign()).code).toBe(200);
    expect(subjects('casey')).toEqual([]);
    mailbox.down = false;
    await cron(0.1); await cron(0.2);
    expect(subjects('casey')).toEqual(['Pat Test finished their forms']);
  });
  it('3 days: person. 7 days: counselor. Once each, even with two crons at once', async () => {
    await send({ waiver: true }); outbox.length = 0;
    await cron(2.9); expect(outbox).toHaveLength(0);
    await cron(3.1, 7); expect(outbox).toHaveLength(0); // 7 AM: too early to email
    await Promise.all([cron(3.1), cron(3.1)]); await cron(4);
    expect(subjects()).toEqual(['A reminder about your counseling forms']);
    await Promise.all([cron(7.1), cron(7.1)]); await cron(30);
    expect(subjects('casey')).toEqual(["Pat Test hasn't finished their forms yet"]);
    expect(outbox).toHaveLength(2);
  });
  const queued = async () => (await db.collection('intakeQueue').get()).size;
  it('leaves the reminder list once both emails are out; "finished" still works, even after a failed try', async () => {
    await send({ waiver: true }); outbox.length = 0;
    await cron(3.1); expect(await queued()).toBe(1);
    await cron(7.1); expect(await queued()).toBe(0);
    mailbox.down = true; expect((await sign()).code).toBe(200);
    expect(await queued()).toBe(1);                            // back on the list only to retry this email
    mailbox.down = false; await cron(9); await cron(9.1);
    expect(subjects('casey')).toEqual(["Pat Test hasn't finished their forms yet", 'Pat Test finished their forms']);
    expect(await queued()).toBe(0);
  });
  it('stays on the list while a reminder that is due has not gone out', async () => {
    await send({ waiver: true }); outbox.length = 0;
    mailbox.down = true; await cron(8); expect(await queued()).toBe(1);
    mailbox.down = false; await cron(8.1); expect(outbox).toHaveLength(2); expect(await queued()).toBe(0);
  });
  it('leaves the list for reminders-off, graduated and removed people; a new send puts them back', async () => {
    const rec = db.doc(`counselors/${uids.casey}/counselees/${ce}`);
    await send({ waiver: true });
    await db.doc(`users/${uids.pat}`).update({ emailReminders: false });
    await cron(4); expect(await queued()).toBe(1);
    await cron(8); expect(await queued()).toBe(0);
    await send({ pdi: 'short' }); expect(await queued()).toBe(1);
    await rec.update({ graduated: true }); await cron(1); expect(await queued()).toBe(0);
    await rec.update({ graduated: false });
    await send({ pdi: 'full' }); expect(await queued()).toBe(1);
    await rec.delete(); await cron(1); expect(await queued()).toBe(0);
  });
  it('the reminder goes to the account the server connected, whatever the counselor types on the card', async () => {
    await send({ waiver: true }); outbox.length = 0;
    await db.doc(`counselors/${uids.casey}/counselees/${ce}`).update({ uid: uids.stranger, email: mail('stranger') });
    await cron(3.1);
    expect(outbox.map((m) => m.to)).toEqual([mail('pat')]);
  });
  it('someone who has moved to another counselor is not reminded about the old forms', async () => {
    await send({ waiver: true }); outbox.length = 0;
    await db.doc(`users/${uids.pat}`).update({ counselorId: uids.other, counseleeDocId: 'x' });
    await cron(3.1); expect(outbox).toHaveLength(0);
  });
  it('no 3-day reminder for someone who turned reminder emails off; the counselor still hears', async () => {
    await send({ waiver: true }); outbox.length = 0;
    await db.doc(`users/${uids.pat}`).update({ emailReminders: false });
    await cron(8);
    expect(subjects('pat')).toEqual([]); expect(subjects('casey')).toHaveLength(1);
  });
  it('a removed or graduated person gets nothing', async () => {
    await send({ waiver: true }); outbox.length = 0;
    await db.doc(`counselors/${uids.casey}/counselees/${ce}`).update({ graduated: true });
    await cron(8); expect(outbox).toHaveLength(0);
    await db.doc(`counselors/${uids.casey}/counselees/${ce}`).delete();
    await cron(8); expect(outbox).toHaveLength(0);
  });
});

describe('invites and first sign-in', () => {
  it('new login: the welcome email never promises forms; the forms email goes out once they are really sent; first sign-in tells the counselor once', async () => {
    const make = (who, intake) => call('casey', { email: mail(who), password: PW, counselorId: uids.casey, name: who, intake });
    const plain = await make('plain');
    expect((await make('ticked', { waiver: true, pdi: null })).code).toBe(200);
    expect(outbox.at(-1).html).not.toMatch(/\/intake|forms/);
    outbox.length = 0;

    ce = 'recNew';
    await db.doc(`counselors/${uids.casey}/counselees/${ce}`).set({ name: 'Plain New', email: mail('plain'), uid: plain.body.uid });
    expect((await call('casey', { action: 'provision', counseleeUid: plain.body.uid, counseleeDocId: ce, profile: { email: mail('plain'), name: 'Plain New' } })).code).toBe(200);
    expect((await admin.auth().getUser(plain.body.uid)).customClaims?.madeBy).toBeUndefined();
    tokens.plain = await tokenFor(mail('plain'), PW);
    const hello = () => call('plain', { action: 'intake-first-login' });
    await Promise.all([hello(), hello()]); await hello();
    expect(subjects('casey')).toEqual(['Plain New signed in for the first time']);
    expect((await send({ waiver: true, counseleeDocId: 'no-such-card' })).code).toBe(403);
    expect(subjects('plain')).toEqual([]);                      // sending failed: they were told nothing
    expect((await send({ pdi: 'full' })).body).toEqual({ success: true, emailed: true });
    expect(subjects('plain')).toEqual(['Forms from your counselor']);
    await hello(); expect(outbox).toHaveLength(2);
  });
  it('someone added before this feature never triggers a first-login email', async () => {
    await send({ waiver: true }); outbox.length = 0;
    await call('pat', { action: 'intake-first-login' });
    expect(outbox).toHaveLength(0);
  });
  const invite = async (who, by = 'casey') => {
    ce = 'recS';
    await db.doc(`counselors/${uids[by]}/counselees/${ce}`).set({ name: 'Sam Test', email: mail(who), invitePending: true });
    expect((await call(by, { action: 'invite-existing', counseleeDocId: ce })).code).toBe(200);
  };
  it('existing account: forms and their email wait for Accept, then connect', async () => {
    await invite('stranger');
    expect((await send({ waiver: true })).body).toEqual({ success: true, emailed: false, waiting: true });
    expect(outbox).toHaveLength(0);
    expect((await sign({}, 'stranger')).code).toBe(404);          // not accepted yet
    await at('status').update({ 'send.atMs': Date.now() - 5 * DAY }); // they take five days to accept
    expect((await cron(0)).remind).toBe(0);
    expect((await call('stranger', { action: 'accept-counselor-invite' })).code).toBe(200);
    expect(subjects('casey')).toEqual(['Sam Test accepted your invite']);
    expect(subjects('stranger')).toEqual(['Forms from your counselor']);
    await call('stranger', { action: 'accept-counselor-invite' });
    await cron(1); expect(subjects('stranger')).toHaveLength(1);   // the 3 days count from Accept
    await cron(3.1); expect(subjects('stranger')).toHaveLength(2);
    expect((await sign({}, 'stranger')).code).toBe(200);
  });
  it('accepted after the week-later heads-up: back on the reminder list', async () => {
    await invite('stranger'); await send({ waiver: true });
    await cron(8); expect((await db.collection('intakeQueue').get()).size).toBe(0);
    await call('stranger', { action: 'accept-counselor-invite' }); outbox.length = 0;
    await cron(3.1); expect(subjects('stranger')).toEqual(['A reminder about your counseling forms']);
  });
  it('no email to an address by just planting an invite for it', async () => {
    ce = 'spam';
    await db.doc(`counselors/${uids.other}/counselees/${ce}`).set({ name: 'x', email: mail('victim'), invitePending: true });
    await db.doc(`counseleeLinks/${mail('victim').replace(/[.]/g, '_')}`).set({ counselorId: uids.other, counseleeDocId: ce, email: mail('victim') });
    await send({ waiver: true, pdi: 'full' }, 'other');
    await cron(4); await cron(8);
    expect(subjects('victim')).toEqual([]);
    await login('victim', null, false);                         // someone signs up as them, address never confirmed
    await call('victim', { action: 'accept-counselor-invite' }); await cron(12);
    expect(subjects('victim')).toEqual([]);
  });
  it('a counselor cannot take over an existing account by naming it in a self-made record', async () => {
    await db.doc(`counselors/${uids.other}/counselees/grab`).set({ name: 'x', uid: uids.pat, email: mail('pat') });
    const r = await call('other', { action: 'provision', counseleeUid: uids.pat, counseleeDocId: 'grab', profile: { email: mail('pat') } });
    expect(r.code).toBe(403);
    expect((await db.doc(`users/${uids.pat}`).get()).data().counselorId).toBe(uids.casey);
  });
  it('nor someone else\'s login that has no profile yet, nor their own once it has been signed in to', async () => {
    await login('fresh');                                       // signed in once, no users doc
    await db.doc(`counselors/${uids.other}/counselees/grab`).set({ name: 'x', uid: uids.fresh, email: mail('fresh') });
    const grab = (counseleeUid) => call('other', { action: 'provision', counseleeUid, counseleeDocId: 'grab', profile: { email: mail('fresh') } });
    expect((await grab(uids.fresh)).code).toBe(403);
    expect((await db.doc(`users/${uids.fresh}`).get()).exists).toBe(false);
    await db.doc(`counselors/${uids.other}/counselees/grab`).update({ uid: 'nobody-here' });
    expect((await grab('nobody-here')).code).toBe(403);

    const made = (await call('casey', { email: mail('newer'), password: PW, counselorId: uids.casey, name: 'Newer' })).body.uid;
    await db.doc(`counselors/${uids.other}/counselees/grab`).update({ uid: made });
    expect((await grab(made)).code).toBe(403);                  // casey made it, not other
    await db.doc(`counselors/${uids.casey}/counselees/n`).set({ name: 'n', uid: made, email: mail('newer') });
    await new Promise((r) => { setTimeout(r, 1100); });         // sign-in times are whole seconds
    await tokenFor(mail('newer'), PW);
    const provision = () => call('casey', { action: 'provision', counseleeUid: made, counseleeDocId: 'n', profile: {} });
    expect((await provision()).code).toBe(403);
  });
});

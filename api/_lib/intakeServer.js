/**
 * Intake forms, server side. Runs inside api/create-user.js (the 12-function cap leaves no room for
 * a new endpoint) and the 30-minute reminder cron. Everything a client must not be able to fake
 * happens here: what was sent, the signature's time and reference, "done", and the emails.
 */
import crypto from 'crypto';
import admin from 'firebase-admin';
import { cleanAnswers, missingRequired, submittedAnswers } from './intakeSchema.js';
import { CONSENT_SECTIONS, CONSENT_VERSION, CONSENT_AGREEMENT } from './consentText.js';
import { readTicks, anyTicked, planSend, allDone, dueEmails } from './intakeLogic.js';
import { sendIntakeMail } from './intakeMail.js';
import { emailKey, isLikelyEmail } from './counselorInvite.js';

const { FieldValue, Timestamp } = admin.firestore;
const recPath = (cid, ceid) => `counselors/${cid}/counselees/${ceid}`;
const intakeRef = (db, cid, ceid, id) => db.doc(`${recPath(cid, ceid)}/intake/${id}`);
const queueRef = (db, cid, ceid) => db.doc(`intakeQueue/${cid}_${ceid}`);
const text = (v, n) => String(v ?? '').trim().slice(0, n);
const newRef = () => crypto.randomBytes(5).toString('hex').toUpperCase();

class Refuse extends Error { constructor(code, message) { super(message); this.code = code; } }

/* ---------- emails: claim first, then send. Each at most once per send. ---------- */

/** Mark an email as sent inside a transaction; false if somebody already did. `field` is a status path. */
async function claim(db, ref, field, stillDue) {
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists || !stillDue(snap.data())) return null;
    tx.update(ref, { [field]: Timestamp.now() });
    return snap.data();
  });
}

async function mailContext(db, cid, ceid) {
  const [counselor, rec] = await Promise.all([db.doc(`users/${cid}`).get(), db.doc(recPath(cid, ceid)).get()]);
  // Login emails win over the email typed on a record, which either side can edit.
  const loginEmail = async (uid) => { try { return uid ? (await admin.auth().getUser(uid)).email || '' : ''; } catch { return ''; } };
  return {
    counselorEmail: await loginEmail(cid) || counselor.data()?.email || '', counselorName: counselor.data()?.name || '',
    personEmail: await loginEmail(rec.data()?.uid) || rec.data()?.email || '', personName: rec.data()?.name || '', counseleeDocId: ceid,
    recordExists: rec.exists, graduated: rec.data()?.graduated === true,
  };
}

/** Send one of the per-send emails if it is due. Failed sends give the claim back so the cron retries. */
async function sendOnce(db, cid, ceid, kind, nowMs, mail, ctx) {
  const ref = intakeRef(db, cid, ceid, 'status');
  const field = `send.notified.${kind}`;
  const claimed = await claim(db, ref, field, (s) => dueEmails(s, nowMs).includes(kind));
  if (!claimed) return false;
  try {
    const c = ctx || await mailContext(db, cid, ceid);
    const to = kind === 'remind' ? c.personEmail : c.counselorEmail;
    if (to) await mail(kind, to, c);
    return true;
  } catch (e) {
    console.error(`intake email ${kind} failed:`, e.message);
    // Only undo OUR claim: a newer send has its own fresh record.
    await db.runTransaction(async (tx) => {
      const s = await tx.get(ref);
      if (s.data()?.send?.id === claimed.send.id) tx.update(ref, { [field]: FieldValue.delete() });
    });
    return false;
  }
}

async function finishIfAllDone(db, cid, ceid, mail) {
  const status = (await intakeRef(db, cid, ceid, 'status').get()).data();
  if (!allDone(status?.forms)) return;
  if (await sendOnce(db, cid, ceid, 'done', Date.now(), mail)) await queueRef(db, cid, ceid).delete();
}

/** Called when the counselor creates a login: remember to tell them about its first sign-in. */
export async function markAwaitingFirstLogin(db, cid, ceid, uid) {
  const ref = intakeRef(db, cid, ceid, 'status');
  await db.runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (s.data()?.firstLogin) tx.set(ref, { uid }, { merge: true });
    else tx.set(ref, { uid, firstLogin: { waiting: true } }, { merge: true });
  });
}

async function tellFirstLogin(db, cid, ceid, mail, kind = 'firstLogin') {
  const ref = intakeRef(db, cid, ceid, 'status');
  const claimed = await claim(db, ref, 'firstLogin.toldAt', (s) => s.firstLogin?.waiting === true && !s.firstLogin.toldAt);
  if (!claimed) return false;
  try {
    const c = await mailContext(db, cid, ceid);
    if (c.counselorEmail) await mail(kind, c.counselorEmail, c);
    return true;
  } catch (e) {
    console.error('intake email firstLogin failed:', e.message);
    await ref.update({ 'firstLogin.toldAt': FieldValue.delete() });
    return false;
  }
}

/* ---------- the counselor ---------- */

async function limitSends(db, uid) {
  const ref = db.doc(`rateLimits/${uid}_intake`);
  await db.runTransaction(async (tx) => {
    const r = (await tx.get(ref)).data();
    const now = Date.now();
    const fresh = !r || now - r.windowStart >= 3600e3;
    if (!fresh && r.count >= 30) throw new Refuse(429, 'Too many sends. Try again in an hour.');
    tx.set(ref, fresh ? { count: 1, windowStart: now } : { count: r.count + 1, windowStart: r.windowStart });
  });
}

/** Tick boxes -> forms sent. The caller must own this counselee and be really connected to them. */
async function send(db, caller, body, mail) {
  const cid = caller.uid;
  const ceid = text(body.counseleeDocId, 128);
  const ticks = readTicks(body);
  if (!ceid || ceid.includes('/')) throw new Refuse(400, 'Missing counselee');
  if (!anyTicked(ticks)) throw new Refuse(400, 'Tick at least one form');
  if (ceid === cid) throw new Refuse(400, "That's your own page");

  const [me, rec] = await Promise.all([db.doc(`users/${cid}`).get(), db.doc(recPath(cid, ceid)).get()]);
  if (!me.exists || me.data().approved === false) throw new Refuse(403, 'Your account is not approved yet');
  if (!rec.exists) throw new Refuse(403, 'Not your counselee');
  const { uid = null, email = '', name = '', phone = '' } = rec.data();
  if (!isLikelyEmail(email)) throw new Refuse(400, 'Add an email and login for them first');

  // The record alone proves nothing (the counselor writes it), so check the server-written side:
  // either their account is bound to this counselor, or a real invite to them is waiting.
  if (uid) {
    const person = (await db.doc(`users/${uid}`).get()).data();
    if (person?.counselorId !== cid || person?.counseleeDocId !== ceid) throw new Refuse(403, 'They are not connected to you yet');
  } else {
    const link = (await db.doc(`counseleeLinks/${emailKey(email)}`).get()).data();
    if (!rec.data().invitePending || link?.counselorId !== cid || link?.counseleeDocId !== ceid) throw new Refuse(400, 'Set up their login first');
  }
  await limitSends(db, cid);

  const ref = intakeRef(db, cid, ceid, 'status');
  const at = Timestamp.now();
  const sendId = newRef();
  await db.runTransaction(async (tx) => {
    const old = (await tx.get(ref)).data() || {};
    let forms;
    try { forms = planSend(old.forms, ticks, { sendId, at }); } catch (e) { throw new Refuse(409, e.message); }
    // merge:false on forms/send (whole-map replace), while firstLogin is carried over untouched
    tx.set(ref, {
      ...old, uid, forms,
      prefill: old.prefill || { name: text(name, 120), phone: text(phone, 40), email: text(email, 200) },
      send: { id: sendId, at, atMs: at.toMillis(), notified: {} },
    });
    tx.set(queueRef(db, cid, ceid), { counselorId: cid, counseleeDocId: ceid });
  });

  // The new-login welcome email already carries the /intake link, so that path skips this one.
  let emailed = false;
  if (body.notify !== false) {
    try { const c = await mailContext(db, cid, ceid); await mail('sent', c.personEmail, c); emailed = true; } catch (e) { console.error('intake email sent failed:', e.message); }
  }
  return { success: true, emailed };
}

/* ---------- the person filling it out ---------- */

/** Whose forms are these? Taken only from the server-written binding, never from the request. */
async function myIntake(db, caller) {
  const account = await admin.auth().getUser(caller.uid);
  if (!account.emailVerified) throw new Refuse(403, 'Verify your email first');
  const me = (await db.doc(`users/${caller.uid}`).get()).data();
  if (!me?.counselorId || !me?.counseleeDocId) throw new Refuse(404, 'No counselor yet');
  const { counselorId: cid, counseleeDocId: ceid } = me;
  const status = (await intakeRef(db, cid, ceid, 'status').get()).data();
  if (status?.uid !== caller.uid) throw new Refuse(404, 'Nothing has been sent to you');
  return { cid, ceid, status };
}

const PNG = /^data:image\/png;base64,[A-Za-z0-9+/]+=*$/;

async function sign(db, caller, body, mail) {
  const { cid, ceid } = await myIntake(db, caller);
  const contact = { name: text(body.name, 120), phone: text(body.phone, 40), email: text(body.email, 200) };
  if (!contact.name || !contact.phone || !isLikelyEmail(contact.email)) throw new Refuse(400, 'Name, phone and email are needed');
  if (body.agreed !== true) throw new Refuse(400, 'Please check the agreement box first.');
  if (body.version !== CONSENT_VERSION) throw new Refuse(409, 'The consent wording was updated. Reload the page and read it again.');
  const signature = String(body.signature || '');
  if (signature.length > 400000 || !PNG.test(signature)) throw new Refuse(400, 'Please sign in the box before continuing.');

  const statusRef = intakeRef(db, cid, ceid, 'status');
  const refId = newRef();
  await db.runTransaction(async (tx) => {
    const now = Timestamp.now();
    const waiver = (await tx.get(statusRef)).data()?.forms?.waiver;
    if (!waiver || waiver.state === 'done') throw new Refuse(409, 'This consent is already signed.');
    // create() fails rather than overwrites, so a signed waiver can never be replaced.
    tx.create(intakeRef(db, cid, ceid, `waiver_${refId}`), {
      refId, signerUid: caller.uid, accountEmail: caller.email || '', ...contact,
      signedAt: now, signature, agreement: CONSENT_AGREEMENT, version: CONSENT_VERSION,
      sections: CONSENT_SECTIONS.map(([title, words]) => ({ title, text: words })),
    });
    tx.update(statusRef, {
      'forms.waiver.state': 'done', 'forms.waiver.doneAt': now, 'forms.waiver.docId': `waiver_${refId}`,
      'forms.waiver.version': CONSENT_VERSION, prefill: contact,
    });
  });
  await finishIfAllDone(db, cid, ceid, mail);
  return { success: true, refId };
}

/** Submit reads the saved draft itself, so what the counselor sees is what was saved. */
async function submit(db, caller, _body, mail) {
  const { cid, ceid } = await myIntake(db, caller);
  const statusRef = intakeRef(db, cid, ceid, 'status');
  const draftRef = intakeRef(db, cid, ceid, 'draft');
  await db.runTransaction(async (tx) => {
    const [status, draft] = await Promise.all([tx.get(statusRef), tx.get(draftRef)]);
    const pdi = status.data()?.forms?.pdi;
    if (!pdi || pdi.state === 'done') throw new Refuse(409, 'These answers were already sent.');
    const answers = cleanAnswers(draft.data()?.answers);
    const missing = missingRequired(pdi.kind, answers).length;
    if (missing) throw new Refuse(400, `${missing} required question${missing === 1 ? ' still needs' : 's still need'} an answer.`);
    const now = Timestamp.now();
    tx.set(intakeRef(db, cid, ceid, 'pdi'), {
      kind: pdi.kind, answers: submittedAnswers(pdi.kind, answers), submittedAt: now,
      phone: status.data().prefill?.phone || '', email: status.data().prefill?.email || '',
    });
    tx.update(statusRef, { 'forms.pdi.state': 'done', 'forms.pdi.doneAt': now });
    // A Short PDI keeps its draft so Full, sent later, opens filled in. After Full it has no more use.
    if (pdi.kind === 'full') tx.delete(draftRef);
  });
  await finishIfAllDone(db, cid, ceid, mail);
  return { success: true };
}

async function firstLogin(db, caller, _body, mail) {
  const { cid, ceid } = await myIntake(db, caller);
  return { success: true, told: await tellFirstLogin(db, cid, ceid, mail) };
}

/** An existing account tapped Accept: connect any forms already sent, and tell the counselor. */
export async function onInviteAccepted(db, cid, ceid, uid, mail = sendIntakeMail) {
  if (cid === uid) return;
  await markAwaitingFirstLogin(db, cid, ceid, uid);
  await tellFirstLogin(db, cid, ceid, mail, 'accepted');
}

/* ---------- entry points ---------- */

const ACTIONS = { 'intake-send': send, 'intake-sign': sign, 'intake-submit': submit, 'intake-first-login': firstLogin };
export const isIntakeAction = (a) => typeof a === 'string' && Object.hasOwn(ACTIONS, a);

export async function handleIntake(db, caller, body, res, mail = sendIntakeMail) {
  try {
    return res.status(200).json(await ACTIONS[body.action](db, caller, body, mail));
  } catch (e) {
    if (e instanceof Refuse) return res.status(e.code).json({ error: e.message });
    console.error(`${body.action} error:`, e.message);   // never log the body: it can hold answers
    return res.status(500).json({ error: 'Something went wrong. Please try again.' });
  }
}

/**
 * From the 30-minute reminder cron: 3-day reminder to the person, 7-day heads-up to the counselor,
 * and a retry of a "finished" email that failed. Daytime only (Central 9 AM to 8 PM).
 */
export async function runIntakeReminders(db, { now = new Date(), centralHour, mail = sendIntakeMail } = {}) {
  if (centralHour < 9 || centralHour >= 20) return { ran: false };
  const count = { ran: true, remind: 0, headsUp: 0, done: 0 };
  for (const q of (await db.collection('intakeQueue').get()).docs) {
    try {
      const { counselorId: cid, counseleeDocId: ceid } = q.data();
      const [statusSnap, ctx] = await Promise.all([intakeRef(db, cid, ceid, 'status').get(), mailContext(db, cid, ceid)]);
      const status = statusSnap.data();
      if (!ctx.recordExists || !status?.send || ctx.graduated) { if (!ctx.graduated) await q.ref.delete(); continue; }
      for (const kind of dueEmails(status, now.getTime())) {
        if (kind === 'remind' && !(await mayRemind(db, status.uid))) continue;
        if (await sendOnce(db, cid, ceid, kind, now.getTime(), mail, ctx)) {
          count[kind]++;
          if (kind === 'done') await q.ref.delete();
        }
      }
    } catch (e) { console.error('intake reminder error:', e.message); }
  }
  return count;
}

/** Skip the reminder for someone who hasn't accepted the invite, or who turned reminder emails off. */
async function mayRemind(db, uid) {
  if (!uid) return false;
  const u = (await db.doc(`users/${uid}`).get()).data();
  if (!u) return false;
  // Before their first sign-in reminders read "off" only because nobody has turned them on yet.
  return u.emailReminders !== false || u.activateRemindersOnFirstLogin === true;
}

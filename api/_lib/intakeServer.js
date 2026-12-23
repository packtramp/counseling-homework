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
import { hasInk } from './signaturePng.js';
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

/**
 * Who to write to. `personUid` must come from something only the server writes (status.uid, or a binding
 * just checked), never from the counselor's card: the card's uid and email are the counselor's to edit.
 * Mail for the person goes only to that login's own confirmed address.
 */
async function mailContext(db, cid, ceid, personUid) {
  const [counselor, rec] = await Promise.all([db.doc(`users/${cid}`).get(), db.doc(recPath(cid, ceid)).get()]);
  // Login emails win over the email in a profile, which its owner can edit.
  const account = async (uid) => { try { return uid ? await admin.auth().getUser(uid) : null; } catch { return null; } };
  const person = await account(personUid);
  return {
    counselorEmail: (await account(cid))?.email || counselor.data()?.email || '', counselorName: counselor.data()?.name || '',
    personEmail: (person?.emailVerified && person.email) || '', personName: rec.data()?.name || '', counseleeDocId: ceid,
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
    const c = ctx || await mailContext(db, cid, ceid, claimed.uid);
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

/** Take someone off the cron's list if, looking again in the same transaction, `finished(status)` still holds. */
async function dequeue(db, cid, ceid, finished) {
  await db.runTransaction(async (tx) => {
    const status = (await tx.get(intakeRef(db, cid, ceid, 'status'))).data();
    if (finished(status)) tx.delete(queueRef(db, cid, ceid));
  });
}
const finishedEmailSent = (s) => allDone(s?.forms) && !!s.send?.notified?.done;

async function finishIfAllDone(db, cid, ceid, mail) {
  const status = (await intakeRef(db, cid, ceid, 'status').get()).data();
  if (!allDone(status?.forms)) return;
  // They may have left the list after the 7-day email. Back on it first, so a failed email is retried.
  await queueRef(db, cid, ceid).set({ counselorId: cid, counseleeDocId: ceid });
  await sendOnce(db, cid, ceid, 'done', Date.now(), mail);
  await dequeue(db, cid, ceid, finishedEmailSent);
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

  // The record alone proves nothing (the counselor writes it), so check the server-written side: their
  // account is bound to this counselor. An invite proves nothing either, since any signed-in user can
  // write a counseleeLinks doc for any address. So for an invite the forms are only recorded here, and
  // NO email goes out until that person accepts (onInviteAccepted).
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
      send: { id: sendId, at, atMs: at.toMillis(), notified: {}, ...(uid ? {} : { waitingAccept: true }) },
    });
    tx.set(queueRef(db, cid, ceid), { counselorId: cid, counseleeDocId: ceid });
  });

  if (!uid) return { success: true, emailed: false, waiting: true };
  return { success: true, emailed: await mailForms(db, cid, ceid, uid, mail) };
}

/** "Your counselor has some forms for you." Only ever after the forms are recorded as sent. */
async function mailForms(db, cid, ceid, uid, mail) {
  try {
    const c = await mailContext(db, cid, ceid, uid);
    if (!c.personEmail) return false;
    await mail('sent', c.personEmail, c);
    return true;
  } catch (e) { console.error('intake email sent failed:', e.message); return false; }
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

async function sign(db, caller, body, mail) {
  const { cid, ceid } = await myIntake(db, caller);
  const contact = { name: text(body.name, 120), phone: text(body.phone, 40), email: text(body.email, 200) };
  if (!contact.name || !contact.phone || !isLikelyEmail(contact.email)) throw new Refuse(400, 'Name, phone and email are needed');
  if (body.agreed !== true) throw new Refuse(400, 'Please check the agreement box first.');
  if (body.version !== CONSENT_VERSION) throw new Refuse(409, 'The consent wording was updated. Reload the page and read it again.');
  const signature = String(body.signature || '');
  if (signature.length > 400000 || !hasInk(signature)) throw new Refuse(400, 'Please sign in the box before continuing.');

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
  const pdiRef = intakeRef(db, cid, ceid, 'pdi');
  const keepAs = `pdi_${newRef()}`;
  await db.runTransaction(async (tx) => {
    const [status, draft, old] = await Promise.all([tx.get(statusRef), tx.get(draftRef), tx.get(pdiRef)]);
    const pdi = status.data()?.forms?.pdi;
    if (!pdi || pdi.state === 'done') throw new Refuse(409, 'These answers were already sent.');
    const answers = cleanAnswers(draft.data()?.answers);
    const missing = missingRequired(pdi.kind, answers).length;
    if (missing) throw new Refuse(400, `${missing} required question${missing === 1 ? ' still needs' : 's still need'} an answer.`);
    // Short asks for their phone and email itself, so what they confirmed there is the latest.
    const short = pdi.kind === 'short';
    const contact = short ? { name: text(answers.name, 120), phone: text(answers.phone, 40), email: text(answers.email, 200) } : status.data().prefill;
    if (short && !isLikelyEmail(contact.email)) throw new Refuse(400, 'Please check your email address on the first screen.');
    const now = Timestamp.now();
    // An earlier submission (Short) is kept whole under its own id: in Full they may have reworded or
    // emptied an answer. Goes by the doc itself, so forms sent before history was kept are covered too.
    const history = (pdi.history || []).filter((h) => h.docId !== 'pdi');
    if (old.exists) {
      tx.create(intakeRef(db, cid, ceid, keepAs), old.data());
      history.push({ docId: keepAs, kind: old.data().kind, doneAt: old.data().submittedAt });
    }
    tx.set(pdiRef, {
      kind: pdi.kind, answers: submittedAnswers(pdi.kind, answers), submittedAt: now,
      phone: contact?.phone || '', email: contact?.email || '',
    });
    tx.update(statusRef, { 'forms.pdi.state': 'done', 'forms.pdi.doneAt': now, ...(history.length && { 'forms.pdi.history': history }), ...(short && { prefill: contact }) });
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
  // Forms sent while the invite was waiting: now they may be emailed, and the 3 and 7 days start today.
  const ref = intakeRef(db, cid, ceid, 'status');
  const released = await db.runTransaction(async (tx) => {
    const s = (await tx.get(ref)).data();
    if (!s?.send?.waitingAccept) return false;
    const at = Timestamp.now();
    tx.update(ref, { 'send.waitingAccept': FieldValue.delete(), 'send.at': at, 'send.atMs': at.toMillis() });
    tx.set(queueRef(db, cid, ceid), { counselorId: cid, counseleeDocId: ceid });
    return true;
  });
  if (released) await mailForms(db, cid, ceid, uid, mail);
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
 * Someone leaves the list as soon as there is nothing left to send them; a new send puts them back.
 */
export async function runIntakeReminders(db, { now = new Date(), centralHour, mail = sendIntakeMail } = {}) {
  if (centralHour < 9 || centralHour >= 20) return { ran: false };
  const count = { ran: true, remind: 0, headsUp: 0, done: 0 };
  for (const q of (await db.collection('intakeQueue').get()).docs) {
    try {
      const { counselorId: cid, counseleeDocId: ceid } = q.data();
      const status = (await intakeRef(db, cid, ceid, 'status').get()).data();
      const ctx = await mailContext(db, cid, ceid, status?.uid);
      if (!ctx.recordExists || !status?.send || ctx.graduated) { await q.ref.delete(); continue; }
      const remindable = await mayRemind(db, cid, ceid, status.uid);
      for (const kind of dueEmails(status, now.getTime())) {
        if (kind === 'remind' && !remindable) continue;
        if (await sendOnce(db, cid, ceid, kind, now.getTime(), mail, ctx)) count[kind]++;
      }
      await dequeue(db, cid, ceid, (s) => {
        if (s?.send?.atMs !== status.send.atMs) return false;     // sent again, or accepted, just now
        const told = s.send.notified || {};
        return finishedEmailSent(s) || (!allDone(s?.forms) && !!told.headsUp && (!!told.remind || !remindable));
      });
    } catch (e) { console.error('intake reminder error:', e.message); }
  }
  return count;
}

/** Not for someone who hasn't accepted the invite, has since left this counselor, or turned reminder emails off. */
async function mayRemind(db, cid, ceid, uid) {
  if (!uid) return false;
  const u = (await db.doc(`users/${uid}`).get()).data();
  if (u?.counselorId !== cid || u.counseleeDocId !== ceid) return false;
  // Before their first sign-in reminders read "off" only because nobody has turned them on yet.
  return u.emailReminders !== false || u.activateRemindersOnFirstLogin === true;
}

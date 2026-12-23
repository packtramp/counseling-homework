// Intake (waiver + PDI): who can read and write what. Run inside the emulator: npm run test:rules
// FAKE data only. The person and their own counselor, nobody else; and neither can fake or change
// anything the server recorded.
import { describe, it, beforeAll, afterAll, beforeEach } from 'vitest';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { readFileSync } from 'node:fs';
import { doc, getDoc, setDoc, updateDoc, deleteDoc, collection, collectionGroup, getDocs, query, where, serverTimestamp, Timestamp } from 'firebase/firestore';
import { buildActiveLink } from '../../src/utils/partnerLinks.js';
import { writeDraft } from '../../src/utils/intakeDraftWrite.js';

let env;
const C = 'counselorAAA', C2 = 'counselorBBB';
const P = 'personPPP';       // the counselee
const P2 = 'personQQQ';      // another counselee of the same counselor
const S = 'strangerSSS';     // signed in, no connection
const READER = 'readerRRR';  // read-only partner, notes allowed
const AP = 'buddyAAA';       // accountability partner
const ce = 'ce1doc', ce2 = 'ce2doc';
const at = (id, c = C, e = ce) => `counselors/${c}/counselees/${e}/intake/${id}`;
const as = (uid) => env.authenticatedContext(uid, { email: `robdorsett+${uid}@gmail.com`, email_verified: true }).firestore();
const out = () => env.unauthenticatedContext().firestore();
const OTHERS = [C2, P2, S, READER, AP];
const DOCS = ['status', 'draft', 'progress', 'pdi', 'pdi_CD34', 'waiver_AB12'];
const draft = (x = {}) => ({ answers: { name: 'Test' }, page: 's1:you', updatedAt: serverTimestamp(), ...x });
const progress = (x = {}) => ({ pdiFor: 's1', step: 2, updatedAt: serverTimestamp(), ...x });
const seed = (fn) => env.withSecurityRulesDisabled((ctx) => fn(ctx.firestore()));

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-counseling-partners',
    firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: Number(process.env.FS_PORT || 8282) },
  });
});
afterAll(async () => { await env?.cleanup(); });

beforeEach(async () => {
  await env.clearFirestore();
  await seed(async (db) => {
    for (const u of [C, C2, S, READER, AP]) await setDoc(doc(db, `users/${u}`), { name: u, approved: true, isCounselor: true });
    await setDoc(doc(db, `users/${P}`), { name: 'P', counselorId: C, counseleeDocId: ce, accountabilityPartners: [{ uid: AP }], accountabilityPartnerUids: [AP] });
    await setDoc(doc(db, `users/${P2}`), { name: 'P2', counselorId: C, counseleeDocId: ce2 });
    await setDoc(doc(db, `counselors/${C}/counselees/${ce}`), { name: 'P', uid: P });
    await setDoc(doc(db, `counselors/${C}/counselees/${ce2}`), { name: 'P2', uid: P2 });
    await setDoc(doc(db, at('status')), { uid: P, forms: { waiver: { state: 'done', docId: 'waiver_AB12' }, pdi: { state: 'sent', kind: 'full', sendId: 's1' } }, send: { id: 's1', atMs: 1 } });
    await setDoc(doc(db, at('draft')), { answers: { problem: 'private' }, page: 's1:issue' });
    await setDoc(doc(db, at('progress')), { pdiFor: 's1', step: 1 });
    await setDoc(doc(db, at('pdi')), { kind: 'short', answers: { problem: 'private' } });
    await setDoc(doc(db, at('pdi_CD34')), { kind: 'short', answers: { problem: 'earlier' } });
    await setDoc(doc(db, at('waiver_AB12')), { signerUid: P, signedAt: Timestamp.fromMillis(1), signature: 'x', version: 'v' });
    await setDoc(doc(db, `intakeQueue/${C}_${ce}`), { counselorId: C, counseleeDocId: ce });
    const l = buildActiveLink({ reader: { uid: READER, name: 'R', email: 'robdorsett+r@gmail.com' }, counselorId: C, counselorName: 'C', counselee: { id: ce, name: 'P' }, notes: true });
    await setDoc(doc(db, `partnerLinks/${l.id}`), { ...l.data, createdAt: new Date() });
  });
});

describe('reading', () => {
  it('the person reads their own', async () => { for (const d of DOCS) await assertSucceeds(getDoc(doc(as(P), at(d)))); });
  it('their counselor reads everything but the unfinished draft', async () => {
    for (const d of DOCS.filter((x) => x !== 'draft')) await assertSucceeds(getDoc(doc(as(C), at(d))));
    await assertFails(getDoc(doc(as(C), at('draft'))));
  });
  it.each(OTHERS)('%s reads nothing', async (uid) => { for (const d of DOCS) await assertFails(getDoc(doc(as(uid), at(d)))); });
  it('signed out reads nothing', async () => { for (const d of DOCS) await assertFails(getDoc(doc(out(), at(d)))); });
  it('nobody lists or searches across people', async () => {
    for (const uid of [C, P, ...OTHERS]) {
      await assertFails(getDocs(collection(as(uid), `counselors/${C}/counselees/${ce}/intake`)));
      await assertFails(getDocs(collectionGroup(as(uid), 'intake')));
      await assertFails(getDocs(query(collectionGroup(as(uid), 'intake'), where('signerUid', '==', uid))));
    }
  });
  it('a missing status is quietly empty for the person and counselor, refused to others', async () => {
    await seed((db) => deleteDoc(doc(db, at('status'))));
    await assertSucceeds(getDoc(doc(as(P), at('status'))));
    await assertSucceeds(getDoc(doc(as(C), at('status'))));
    await assertFails(getDoc(doc(as(S), at('status'))));
  });
  it('a former person on a reused record loses access when the server rebinds it', async () => {
    await seed((db) => updateDoc(doc(db, at('status')), { uid: P2 }));
    await assertFails(getDoc(doc(as(P), at('pdi'))));
  });
});

describe('saving a draft', () => {
  it('the person can, while the form is out', async () => {
    await assertSucceeds(setDoc(doc(as(P), at('draft')), draft()));
    await seed((db) => deleteDoc(doc(db, at('draft'))));
    await assertSucceeds(setDoc(doc(as(P), at('draft')), draft()));
  });
  it('the app\'s own save (changed answers only) fits the rules, and leaves the other answers alone', async () => {
    const save = (x) => writeDraft(as(P), at('draft'), { answers: { age: '31', issue2: 'b' }, keys: ['age'], page: null, ...x });
    await assertSucceeds(save());
    await assertSucceeds(save({ keys: [], page: 's1:rel' }));
    await assertSucceeds(save({ isNew: true, fullPage: 'x' }));          // another tab created it first
    const now = (await getDoc(doc(as(P), at('draft')))).data();
    if (now.answers.problem !== 'private' || now.answers.age !== '31' || now.answers.issue2 || now.page !== 's1:rel') throw new Error(JSON.stringify(now));
    await seed((db) => deleteDoc(doc(db, at('draft'))));
    await assertSucceeds(save({ answers: {}, keys: [], page: 's1:you', fullPage: 's1:you', isNew: true }));
    await assertFails(writeDraft(as(C), at('draft'), { answers: { age: '1' }, keys: ['age'], page: null }));
  });
  it('nobody else can', async () => {
    for (const uid of [C, ...OTHERS]) await assertFails(setDoc(doc(as(uid), at('draft')), draft()));
    await assertFails(setDoc(doc(out(), at('draft')), draft()));
  });
  it('not after it is done, and not if only a waiver was sent', async () => {
    await seed((db) => updateDoc(doc(db, at('status')), { 'forms.pdi.state': 'done' }));
    await assertFails(setDoc(doc(as(P), at('draft')), draft()));
    await seed((db) => updateDoc(doc(db, at('status')), { forms: { waiver: { state: 'sent' } } }));
    await assertFails(setDoc(doc(as(P), at('draft')), draft()));
  });
  it('no extra fields, wrong shapes or made-up times', async () => {
    for (const bad of [{ extra: 1 }, { answers: 'x' }, { page: 5 }, { page: 'x'.repeat(41) }, { updatedAt: Timestamp.fromMillis(5) },
      { answers: Object.fromEntries(Array.from({ length: 151 }, (_, i) => [`k${i}`, 'x'])) }]) await assertFails(setDoc(doc(as(P), at('draft')), draft(bad)));
  });
  it('no deleting', async () => { for (const uid of [P, C]) await assertFails(deleteDoc(doc(as(uid), at('draft')))); });
});

describe('progress (step number only)', () => {
  it('the person can, nobody else', async () => {
    await assertSucceeds(setDoc(doc(as(P), at('progress')), progress(), { merge: true }));
    await assertSucceeds(setDoc(doc(as(P), at('progress')), { waiverFor: 's1', waiverPage: 3, updatedAt: serverTimestamp() }, { merge: true }));
    for (const uid of [C, ...OTHERS]) await assertFails(setDoc(doc(as(uid), at('progress')), progress()));
  });
  it('only a step number fits', async () => {
    for (const bad of [{ note: 'x' }, { step: 'three' }, { pdiFor: 'x'.repeat(41) }, { updatedAt: Timestamp.fromMillis(5) }]) await assertFails(setDoc(doc(as(P), at('progress')), progress(bad)));
  });
});

describe('what the server recorded cannot be faked or changed', () => {
  it.each([P, C, S, READER])('%s cannot write status, answers or a waiver', async (uid) => {
    const db = as(uid);
    await assertFails(updateDoc(doc(db, at('status')), { 'forms.pdi.state': 'done' }));
    await assertFails(updateDoc(doc(db, at('status')), { uid }));
    await assertFails(setDoc(doc(db, at('status')), { uid, forms: {} }));
    await assertFails(updateDoc(doc(db, at('pdi')), { answers: { problem: 'changed' } }));
    await assertFails(setDoc(doc(db, at('pdi_CD34')), { kind: 'short', answers: { problem: 'changed' } }));
    await assertFails(updateDoc(doc(db, at('waiver_AB12')), { signedAt: serverTimestamp() }));
    await assertFails(setDoc(doc(db, at('waiver_AB12')), { signerUid: P, signedAt: serverTimestamp() }));
    await assertFails(setDoc(doc(db, at('waiver_NEW')), { signerUid: P, signedAt: serverTimestamp(), signature: 'x' }));
    await assertFails(setDoc(doc(db, at('anything')), { x: 1 }));
    for (const d of ['status', 'pdi', 'pdi_CD34', 'waiver_AB12']) await assertFails(deleteDoc(doc(db, at(d))));
  });
  it('a counselor cannot plant a status in another counselor\'s record', async () => {
    await assertFails(setDoc(doc(as(C2), at('status')), { uid: C2 }));
    await assertFails(setDoc(doc(as(C2), at('status', C2, 'mine')), { uid: P }));
  });
  it('someone who makes their own record naming the person still sees nothing of theirs', async () => {
    await setDoc(doc(as(S), `counselors/${S}/counselees/fake`), { name: 'x', uid: P }).catch(() => {});
    await assertFails(getDoc(doc(as(S), at('pdi'))));
    await assertFails(getDoc(doc(as(S), at('waiver_AB12'))));
  });
  it('a person cannot point themselves at a counselor', async () => {
    await assertSucceeds(updateDoc(doc(as(S), `users/${S}`), { name: 'new name' })); // so the refusals below are about the field
    await assertFails(updateDoc(doc(as(S), `users/${S}`), { counselorId: C, counseleeDocId: ce }));
    await assertFails(updateDoc(doc(as(P2), `users/${P2}`), { counseleeDocId: ce }));
  });
  it('the reminder list is server-only', async () => {
    for (const uid of [C, P, S]) {
      await assertFails(getDoc(doc(as(uid), `intakeQueue/${C}_${ce}`)));
      await assertFails(getDocs(collection(as(uid), 'intakeQueue')));
      await assertFails(setDoc(doc(as(uid), 'intakeQueue/x'), { counselorId: uid }));
    }
  });
});

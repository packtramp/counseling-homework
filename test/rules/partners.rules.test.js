// Counselor-added READ-ONLY partners (12/15/26) — adversarial rules tests. Run inside the emulator:
//   npm run test:rules        (firebase emulators:exec … vitest run --config vitest.rules.config.js)
// FAKE data only. Proves: a partner READS homework + sessions (+ per-session notes only when the
// counselor allowed it) for the ONE counselee they're linked to; never the Overall Summary, journals,
// the counselee record, another counselee or another counselor's data; never writes anything; an
// unapproved account gets nothing; only the owning counselor creates / flips / deletes a link; a
// removed partner loses access at once.
import { describe, it, beforeAll, afterAll, beforeEach } from 'vitest';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { readFileSync } from 'node:fs';
import { doc, getDoc, setDoc, updateDoc, deleteDoc, collection, getDocs, query, where, orderBy, serverTimestamp } from 'firebase/firestore';
import { buildActiveLink, buildPendingLink, activeLinkId } from '../../src/utils/partnerLinks.js';

let env;
const C = 'counselorAAA';      // the counselor
const C2 = 'counselorBBB';     // another counselor
const R = 'readerRRR';         // partner, notes ON
const R2 = 'readerQQQ';        // partner, notes OFF
const U = 'readerUUU';         // linked but NOT approved
const S = 'strangerSSS';       // signed in, no link
const CEE = 'counseleeUID';    // the counselee's own login
const ce1 = 'ce1doc', ce2 = 'ce2doc', x1 = 'x1doc';
const base = (c, ce) => `counselors/${c}/counselees/${ce}`;
const as = (uid) => env.authenticatedContext(uid, { email: `robdorsett+${uid}@gmail.com` }).firestore();

const link = (reader, notes, ce = ce1, counselor = C) => buildActiveLink({
  reader: { uid: reader, name: `Name ${reader}`, email: `robdorsett+${reader}@gmail.com` },
  counselorId: counselor, counselorName: 'Counselor', counselee: { id: ce, name: 'Test Counselee' }, notes,
});

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-counseling-partners',
    firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: Number(process.env.FS_PORT || 8282) },
  });
});
afterAll(async () => { await env?.cleanup(); });

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    for (const u of [C, C2, R, R2, S, CEE]) await setDoc(doc(db, `users/${u}`), { name: `Name ${u}`, email: `robdorsett+${u}@gmail.com` });
    await setDoc(doc(db, `users/${U}`), { name: 'Unapproved', email: `robdorsett+${U}@gmail.com`, approved: false });
    await setDoc(doc(db, base(C, ce1)), { name: 'Test Counselee', phone: '5555550100', uid: CEE });
    await setDoc(doc(db, base(C, ce2)), { name: 'Other Counselee' });
    await setDoc(doc(db, base(C2, x1)), { name: 'Someone Else' });
    for (const [c, ce] of [[C, ce1], [C, ce2], [C2, x1]]) {
      await setDoc(doc(db, `${base(c, ce)}/homework/h1`), { title: 'Read Psalm 1', completions: [] });
      await setDoc(doc(db, `${base(c, ce)}/sessions/sess1`), { date: new Date('2026-12-01T18:00:00Z'), homeworkAssigned: [] });
      await setDoc(doc(db, `${base(c, ce)}/private/s_sess1`), { content: '<p>session note</p>' });
      await setDoc(doc(db, `${base(c, ce)}/private/overall`), { content: '<p>overall summary</p>' });
      await setDoc(doc(db, `${base(c, ce)}/journals/j1`), { text: 'journal' });
      await setDoc(doc(db, `${base(c, ce)}/heartJournals/hj1`), { text: 'heart journal' });
      await setDoc(doc(db, `${base(c, ce)}/thinkLists/t1`), { title: 'think' });
      await setDoc(doc(db, `${base(c, ce)}/activityLog/a1`), { type: 'x' });
    }
    for (const [r, notes] of [[R, true], [R2, false], [U, true]]) {
      const l = link(r, notes);
      await setDoc(doc(db, `partnerLinks/${l.id}`), { ...l.data, createdAt: new Date() });
    }
  });
});

describe('a linked partner can READ', () => {
  it('homework (list + doc) and sessions for their counselee', async () => {
    const db = as(R);
    await assertSucceeds(getDocs(collection(db, `${base(C, ce1)}/homework`)));
    await assertSucceeds(getDoc(doc(db, `${base(C, ce1)}/homework/h1`)));
    await assertSucceeds(getDocs(query(collection(db, `${base(C, ce1)}/sessions`), orderBy('date', 'desc'))));
  });
  it('per-session notes only when the counselor turned notes on', async () => {
    await assertSucceeds(getDoc(doc(as(R), `${base(C, ce1)}/private/s_sess1`)));
    await assertFails(getDoc(doc(as(R2), `${base(C, ce1)}/private/s_sess1`)));
    await assertSucceeds(getDocs(collection(as(R2), `${base(C, ce1)}/homework`)));
  });
  it('their own links (list by readerUid)', async () => {
    await assertSucceeds(getDocs(query(collection(as(R), 'partnerLinks'), where('readerUid', '==', R))));
  });
});

describe('a linked partner can NOT read', () => {
  const NO = ['private/overall', 'journals/j1', 'heartJournals/hj1', 'thinkLists/t1', 'activityLog/a1'];
  for (const p of NO) it(`${p}`, async () => { await assertFails(getDoc(doc(as(R), `${base(C, ce1)}/${p}`))); });
  it('the counselee record (contact info)', async () => { await assertFails(getDoc(doc(as(R), base(C, ce1)))); });
  it('the whole private collection (would include overall)', async () => {
    await assertFails(getDocs(collection(as(R), `${base(C, ce1)}/private`)));
  });
  it("another of the counselor's counselees", async () => {
    await assertFails(getDocs(collection(as(R), `${base(C, ce2)}/homework`)));
    await assertFails(getDoc(doc(as(R), `${base(C, ce2)}/private/s_sess1`)));
  });
  it("another counselor's data", async () => {
    await assertFails(getDocs(collection(as(R), `${base(C2, x1)}/homework`)));
    await assertFails(getDocs(collection(as(R), `${base(C2, x1)}/sessions`)));
  });
  it('anyone else’s links (list without the readerUid filter)', async () => {
    await assertFails(getDocs(collection(as(R), 'partnerLinks')));
  });
});

describe('a linked partner can NOT write', () => {
  it('homework, sessions, notes', async () => {
    const db = as(R);
    await assertFails(updateDoc(doc(db, `${base(C, ce1)}/homework/h1`), { completions: ['2026-12-15'] }));
    await assertFails(setDoc(doc(db, `${base(C, ce1)}/homework/h2`), { title: 'new' }));
    await assertFails(deleteDoc(doc(db, `${base(C, ce1)}/homework/h1`)));
    await assertFails(updateDoc(doc(db, `${base(C, ce1)}/sessions/sess1`), { endedAt: new Date() }));
    await assertFails(setDoc(doc(db, `${base(C, ce1)}/sessions/sess2`), { date: new Date() }));
    await assertFails(setDoc(doc(db, `${base(C, ce1)}/private/s_sess1`), { content: 'x' }));
  });
  it('their own link (notes switch, delete) or a new link for themselves', async () => {
    const db = as(R2);
    await assertFails(updateDoc(doc(db, `partnerLinks/${activeLinkId(R2, C, ce1)}`), { notes: true }));
    await assertFails(deleteDoc(doc(db, `partnerLinks/${activeLinkId(R2, C, ce1)}`)));
    const forged = link(R2, true, ce2);
    await assertFails(setDoc(doc(db, `partnerLinks/${forged.id}`), { ...forged.data, createdAt: serverTimestamp() }));
  });
});

describe('approval + removal', () => {
  it('an unapproved account with a link reads nothing', async () => {
    await assertFails(getDocs(collection(as(U), `${base(C, ce1)}/homework`)));
    await assertFails(getDoc(doc(as(U), `${base(C, ce1)}/private/s_sess1`)));
  });
  it('a removed partner loses access at once', async () => {
    await assertSucceeds(getDocs(collection(as(R), `${base(C, ce1)}/homework`)));
    await assertSucceeds(deleteDoc(doc(as(C), `partnerLinks/${activeLinkId(R, C, ce1)}`)));
    await assertFails(getDocs(collection(as(R), `${base(C, ce1)}/homework`)));
    await assertFails(getDoc(doc(as(R), `${base(C, ce1)}/private/s_sess1`)));
  });
  it('a stranger reads nothing and cannot see links', async () => {
    await assertFails(getDocs(collection(as(S), `${base(C, ce1)}/homework`)));
    await assertFails(getDocs(query(collection(as(S), 'partnerLinks'), where('readerUid', '==', R))));
    await assertFails(getDoc(doc(as(S), `partnerLinks/${activeLinkId(R, C, ce1)}`)));
  });
});

describe('only the owning counselor manages links', () => {
  it('creates an active link (exact id) and a pending link, flips notes, deletes', async () => {
    const db = as(C);
    const l = link(S, true, ce2);
    await assertSucceeds(setDoc(doc(db, `partnerLinks/${l.id}`), { ...l.data, createdAt: serverTimestamp() }));
    const p = buildPendingLink({ email: 'robdorsett+New.Person@gmail.com', name: 'New Person', counselorId: C, counselorName: 'Counselor', counselee: { id: ce1, name: 'Test Counselee' } });
    await assertSucceeds(setDoc(doc(db, `partnerLinks/${p.id}`), { ...p.data, createdAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(doc(db, `partnerLinks/${l.id}`), { notes: false }));
    await assertSucceeds(deleteDoc(doc(db, `partnerLinks/${l.id}`)));
    await assertSucceeds(getDocs(query(collection(db, 'partnerLinks'), where('counselorId', '==', C))));
  });
  it('a pending link grants nothing', async () => {
    const p = buildPendingLink({ email: `robdorsett+${S}@gmail.com`, counselorId: C, counselee: { id: ce1 } });
    await assertSucceeds(setDoc(doc(as(C), `partnerLinks/${p.id}`), { ...p.data, createdAt: serverTimestamp() }));
    await assertFails(getDocs(collection(as(S), `${base(C, ce1)}/homework`)));
  });
  it('refuses a wrong id, extra fields, someone else’s counselee, a forged counselorId, underscores', async () => {
    const db = as(C);
    const l = link(S, true);
    await assertFails(setDoc(doc(db, 'partnerLinks/anything'), { ...l.data, createdAt: serverTimestamp() }));
    await assertFails(setDoc(doc(db, `partnerLinks/${l.id}`), { ...l.data, createdAt: serverTimestamp(), isAdmin: true }));
    const theirs = link(S, true, x1, C);   // C claims C2's counselee x1 as his own
    await assertFails(setDoc(doc(db, `partnerLinks/${theirs.id}`), { ...theirs.data, createdAt: serverTimestamp() }));
    const forged = link(S, true, x1, C2);  // C writes a link "from" C2
    await assertFails(setDoc(doc(db, `partnerLinks/${forged.id}`), { ...forged.data, createdAt: serverTimestamp() }));
    const under = { ...l.data, readerUid: 'a_b' };
    await assertFails(setDoc(doc(db, `partnerLinks/a_b_${C}_${ce1}`), { ...under, createdAt: serverTimestamp() }));
    const p = buildPendingLink({ email: 'robdorsett+x@gmail.com', counselorId: C, counselee: { id: ce1 } });
    await assertFails(setDoc(doc(db, `partnerLinks/${p.id}`), { ...p.data, readerUid: S, createdAt: serverTimestamp() }));
    await assertFails(setDoc(doc(db, `partnerLinks/pending_${C}_${ce1}_wrong`), { ...p.data, createdAt: serverTimestamp() }));
  });
  it('flipping anything but notes is refused', async () => {
    await assertFails(updateDoc(doc(as(C), `partnerLinks/${activeLinkId(R, C, ce1)}`), { counseleeDocId: ce2 }));
    await assertFails(updateDoc(doc(as(C), `partnerLinks/${activeLinkId(R, C, ce1)}`), { readerUid: S }));
  });
  it("another counselor can't read, change or delete C's links", async () => {
    const db = as(C2);
    await assertFails(getDoc(doc(db, `partnerLinks/${activeLinkId(R, C, ce1)}`)));
    await assertFails(updateDoc(doc(db, `partnerLinks/${activeLinkId(R, C, ce1)}`), { notes: false }));
    await assertFails(deleteDoc(doc(db, `partnerLinks/${activeLinkId(R, C, ce1)}`)));
  });
  it('the counselee (own login) cannot add or remove partners', async () => {
    const l = link(S, true);
    await assertFails(setDoc(doc(as(CEE), `partnerLinks/${l.id}`), { ...l.data, createdAt: serverTimestamp() }));
    await assertFails(deleteDoc(doc(as(CEE), `partnerLinks/${activeLinkId(R, C, ce1)}`)));
  });
});

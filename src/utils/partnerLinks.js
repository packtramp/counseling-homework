// Counselor-added READ-ONLY partners (12/15/26). Pure helpers — the doc shapes here are mirrored
// by firestore.rules (match /partnerLinks/{linkId}); change both together.
//
// A counselor links someone (e.g. a CG leader) to ONE counselee so they can READ, never write:
//   - the counselee's homework (+ progress, computed from the homework docs)
//   - the session list (date / end time / duration / homework count)
//   - the counselor's per-session notes (private/s_<sessionId>) ONLY if the link has notes: true
// Never: the Overall Summary (private/overall), journals, heart journals, think lists, prayer
// requests, the counselee record itself (contact info), or any write.
//
// Two kinds of link doc, both in the top-level `partnerLinks` collection:
//   ACTIVE   id = <readerUid>_<counselorId>_<counseleeDocId>   — grants access (rules check exists())
//   PENDING  id = pending_<counselorId>_<counseleeDocId>_<emailKey> — grants NOTHING; it's the
//            counselor's reminder that they invited this email. Once that person has an account the
//            counselor taps "Link now", which writes the ACTIVE doc and deletes the pending one.
// There is no automatic conversion on signup on purpose: anyone can create an account with any
// email address, so a human (the counselor) confirms the match before access is granted.

export const normEmail = (e) => String(e || '').trim().toLowerCase();

/** Same key style the app already uses for pendingInvites / counseleeLinks: dots -> underscores. */
export const emailKey = (e) => normEmail(e).replace(/[.]/g, '_');

export const activeLinkId = (readerUid, counselorId, counseleeDocId) => `${readerUid}_${counselorId}_${counseleeDocId}`;
export const pendingLinkId = (counselorId, counseleeDocId, email) => `pending_${counselorId}_${counseleeDocId}_${emailKey(email)}`;

export const ACTIVE_KEYS = ['readerUid', 'readerName', 'readerEmail', 'counselorId', 'counselorName', 'counseleeDocId', 'counseleeName', 'notes', 'createdAt'];
export const PENDING_KEYS = ['readerName', 'readerEmail', 'counselorId', 'counselorName', 'counseleeDocId', 'counseleeName', 'notes', 'createdAt'];

const clip = (s, n = 120) => String(s || '').trim().slice(0, n);

/** The ACTIVE link doc (id + data). `createdAt` is filled by the caller (serverTimestamp). */
export function buildActiveLink({ reader, counselorId, counselorName, counselee, notes = true }) {
  if (!reader?.uid) throw new Error('No account found for that email yet.');
  if (!counselorId || !counselee?.id) throw new Error('Missing counselor or counselee.');
  if (reader.uid === counselorId) throw new Error("You can't add yourself as a partner.");
  if (counselee.uid && reader.uid === counselee.uid) throw new Error("That's the counselee's own account.");
  return {
    id: activeLinkId(reader.uid, counselorId, counselee.id),
    data: {
      readerUid: reader.uid,
      readerName: clip(reader.name) || normEmail(reader.email),
      readerEmail: normEmail(reader.email),
      counselorId,
      counselorName: clip(counselorName) || 'Counselor',
      counseleeDocId: counselee.id,
      counseleeName: clip(counselee.name) || 'Counselee',
      notes: notes === true,
    },
  };
}

/** The PENDING (invited, no account yet) doc. Grants nothing. */
export function buildPendingLink({ email, name, counselorId, counselorName, counselee, notes = true }) {
  const e = normEmail(email);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) throw new Error('Enter a valid email address.');
  if (!counselorId || !counselee?.id) throw new Error('Missing counselor or counselee.');
  return {
    id: pendingLinkId(counselorId, counselee.id, e),
    data: {
      readerName: clip(name) || e,
      readerEmail: e,
      counselorId,
      counselorName: clip(counselorName) || 'Counselor',
      counseleeDocId: counselee.id,
      counseleeName: clip(counselee.name) || 'Counselee',
      notes: notes === true,
    },
  };
}

export const isPendingLink = (l) => !l?.readerUid;

/** The counselor's panel: this counselee's links, active first (by name), then pending. */
export function linksForCounselee(links, counseleeDocId) {
  const mine = (links || []).filter((l) => l.counseleeDocId === counseleeDocId);
  const byName = (a, b) => String(a.readerName || '').localeCompare(String(b.readerName || ''));
  return [...mine.filter((l) => !isPendingLink(l)).sort(byName), ...mine.filter(isPendingLink).sort(byName)];
}

/** A user doc may be linked only if it's an approved account (public signups start approved:false). */
export const canLinkUser = (userData) => !!userData && userData.approved !== false;

/** The doc ids a partner may read for session notes: one private/s_<id> per session, never 'overall'. */
export const partnerNoteDocIds = (sessions) => (sessions || []).map((s) => `s_${s.id}`);

/** Sessions newest first, by date (Timestamp | Date | string). */
export function sortSessionsNewest(sessions) {
  const t = (d) => (d?.toDate ? d.toDate() : d ? new Date(d) : new Date(0)).getTime();
  return [...(sessions || [])].sort((a, b) => t(b.date) - t(a.date));
}

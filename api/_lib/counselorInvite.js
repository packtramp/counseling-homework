/**
 * Counselor invites for people who ALREADY have an account (Roby, 2026-11-23).
 *
 * Before this, "+ Counselee" could only CREATE a brand-new login (it demanded a temp
 * password), and the Accept prompt only fired for users with no profile yet — so a
 * self-managed user (e.g. a teen who signed up on her own) could not be added at all.
 *
 * Now: the counselor types the email → the app recognizes the account → "Send" →
 * the person sees an Accept prompt on their dashboard → on Accept their existing
 * self-managed data (homework + history) is COPIED under the counselor so nothing
 * disappears. The originals stay put as a backup and the old record is stamped
 * `migratedTo` so a second Accept can never double-copy.
 *
 * Pure helpers live here (unit-tested); the Firestore copy takes a db handle.
 */

export const emailKey = (email) => String(email || '').trim().toLowerCase().replace(/[.]/g, '_');

export const isLikelyEmail = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(s || '').trim());

/**
 * Should a user who ALREADY has a profile see the Accept prompt?
 * Only for invites made by the new "Send" flow (they carry `invitedAt`), so old
 * leftover link docs never start nagging existing users.
 */
export function shouldPromptExistingUser(link, uid, profile) {
  if (!link || !uid) return false;
  if (!link.invitedAt) return false;                 // legacy / provision-era links: ignore
  if (!link.counselorId || link.counselorId === uid) return false;
  if (profile?.counselorId) return false;            // already has a counselor — never hijack
  return true;
}

/** Fields worth carrying from the old self record onto the counselor's record. */
const CARRY = ['timezone', 'reminderSchedule', 'emailReminders', 'smsReminders', 'currentStreak',
  'lastSealedDate', 'behindCount', 'lastBehindCheck', 'onboardingStep', 'onboardingLastSeen'];

export function carryFields(selfData, destData = {}) {
  const out = {};
  for (const k of CARRY) {
    if (selfData?.[k] !== undefined && destData?.[k] === undefined) out[k] = selfData[k];
  }
  // The counselor's fresh record starts at streak 0 — keep the person's real streak.
  if (selfData?.currentStreak !== undefined && !destData?.currentStreak) out.currentStreak = selfData.currentStreak;
  return out;
}

/**
 * Copy every subcollection (homework, activityLog, journals, thinkLists, …) of the
 * person's self record onto the counselor's record, keeping document IDs so a re-run
 * overwrites instead of duplicating. Recurses into nested subcollections.
 * Returns { skipped, copied }.
 */
export async function copySelfData(db, uid, destPath, { now = new Date() } = {}) {
  const selfRef = db.doc(`counselors/${uid}/counselees/${uid}`);
  const selfSnap = await selfRef.get();
  if (!selfSnap.exists) return { skipped: 'no-self-record', copied: 0 };
  const selfData = selfSnap.data() || {};
  if (selfData.migratedTo) return { skipped: 'already-migrated', copied: 0 };

  const destRef = db.doc(destPath);
  let copied = 0;
  const copyTree = async (fromDocRef, toDocRef) => {
    for (const col of await fromDocRef.listCollections()) {
      const snap = await col.get();
      for (const d of snap.docs) {
        const target = toDocRef.collection(col.id).doc(d.id);
        await target.set(d.data());
        copied++;
        await copyTree(d.ref, target);
      }
    }
  };
  await copyTree(selfRef, destRef);

  const destSnap = await destRef.get();
  const extra = carryFields(selfData, destSnap.exists ? destSnap.data() : {});
  if (Object.keys(extra).length) await destRef.set(extra, { merge: true });

  await selfRef.set({ migratedTo: destPath, migratedAt: now }, { merge: true });
  return { skipped: null, copied };
}

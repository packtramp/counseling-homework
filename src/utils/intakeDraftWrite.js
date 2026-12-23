import { doc, FieldPath, runTransaction, serverTimestamp, updateDoc } from 'firebase/firestore';

/** Which answers differ between two copies of the answers map. */
export const changedKeys = (before = {}, after = {}) =>
  [...new Set([...Object.keys(before), ...Object.keys(after)])].filter((k) => before[k] !== after[k]);

/**
 * Save only what changed in this tab, field by field, so an old tab can't put stale answers back over
 * newer ones. `keys` = answer ids changed here; `page` = the new spot, or null if it didn't move.
 * `isNew` = no draft existed when this tab opened: the first save creates it, unless another tab just did.
 */
export async function writeDraft(db, path, { answers, page, keys, fullPage = '', isNew = false }) {
  const ref = doc(db, path);
  const fields = [new FieldPath('updatedAt'), serverTimestamp()];
  for (const k of keys) fields.push(new FieldPath('answers', k), answers[k] ?? '');
  if (page != null) fields.push(new FieldPath('page'), page);
  if (!isNew) return updateDoc(ref, ...fields);
  return runTransaction(db, async (tx) => {
    if ((await tx.get(ref)).exists()) tx.update(ref, ...fields);
    else tx.set(ref, { answers, page: fullPage, updatedAt: serverTimestamp() });
  });
}

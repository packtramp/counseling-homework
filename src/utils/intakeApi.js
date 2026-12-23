import { auth } from '../config/firebase';

/** Intake actions live inside /api/create-user (12-function cap). Throws the server's plain message. */
export async function intakeApi(action, body = {}) {
  const token = await auth.currentUser.getIdToken();
  const r = await fetch('/api/create-user', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ action, ...body }),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || 'Something went wrong. Please try again.');
  return data;
}

/** Where sign-in may send you back to. Only our own two kinds of page, never an outside address. */
export const safeNext = (next) =>
  /^\/(\?counselee=[\w-]+|intake(\/view\/[\w-]+\/[\w-]+)?)$/.test(next || '') ? next : '/';

export const shortDate = (ts) => {
  const d = ts?.toDate ? ts.toDate() : null;
  return d ? d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '';
};

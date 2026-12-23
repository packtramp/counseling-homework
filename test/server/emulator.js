// Point the real api/ handlers at the emulators. FAKE project, no credentials. Import this first.
import admin from 'firebase-admin';

process.env.FIRESTORE_EMULATOR_HOST ||= '127.0.0.1:8282';
process.env.FIREBASE_AUTH_EMULATOR_HOST ||= '127.0.0.1:9297';
export const PROJECT = 'demo-counseling-partners';
if (!admin.apps.length) admin.initializeApp({ projectId: PROJECT });
export const db = admin.firestore();
export { admin };

export async function wipe() {
  await Promise.all([
    fetch(`http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' }),
    fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE', headers: { Authorization: 'Bearer owner' } }),
  ]);
}

/** A real emulator sign-in, so the handlers verify a real (emulator) token. */
export async function tokenFor(email, password) {
  const r = await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }),
  });
  return (await r.json()).idToken;
}

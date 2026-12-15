import { collection, query, where, getDocs } from 'firebase/firestore';
import { db } from '../config/firebase';
import { normEmail, canLinkUser } from './partnerLinks';

/** Look up an account by email (same lookup the AP search uses). -> { uid, name, email, approved } | null */
export async function findAccountByEmail(email) {
  const e = normEmail(email);
  if (!e) return null;
  let snap = await getDocs(query(collection(db, 'users'), where('email', '==', e)));
  if (snap.empty) snap = await getDocs(query(collection(db, 'users'), where('email', '==', String(email).trim())));
  if (snap.empty) return null;
  const d = snap.docs[0];
  const u = d.data();
  return { uid: d.id, name: u.name || e, email: u.email || e, approved: canLinkUser(u) };
}


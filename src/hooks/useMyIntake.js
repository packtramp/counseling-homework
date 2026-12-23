import { useEffect, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '../config/firebase';
import { intakeApi } from '../utils/intakeApi';

/** The signed-in person's own forms. status: undefined = loading, null = nothing sent. */
export function useMyIntake(userProfile) {
  const { counselorId, counseleeDocId } = userProfile || {};
  const base = counselorId && counseleeDocId ? `counselors/${counselorId}/counselees/${counseleeDocId}/intake` : null;
  const [seen, setSeen] = useState({ base: null, status: undefined, error: false });

  useEffect(() => {
    if (!base) return undefined;
    let told = false;
    return onSnapshot(doc(db, `${base}/status`), (s) => {
      const status = s.exists() ? s.data() : null;
      setSeen({ base, status, error: false });
      // First sign-in of someone who was invited: the server emails their counselor, once.
      if (status?.firstLogin?.waiting && !status.firstLogin.toldAt && !told) {
        told = true;
        intakeApi('intake-first-login').catch(() => { /* tried again next visit */ });
      }
    }, () => setSeen({ base, status: null, error: true }));
  }, [base]);

  if (!base) return { base, status: null, error: false };
  return seen.base === base ? seen : { base, status: undefined, error: false };
}

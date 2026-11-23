import { createContext, useContext, useEffect, useState } from 'react';
import { auth, db } from '../config/firebase';
import { onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut } from 'firebase/auth';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { setDayTimezone } from '../utils/homeworkHelpers';
import { shouldPromptExistingUser } from '../../api/_lib/counselorInvite.js';

// The invite link's `name` is the COUNSELEE's name — look up who is actually asking.
async function counselorNameOf(counselorId) {
  try {
    const cDoc = await getDoc(doc(db, 'users', counselorId));
    if (cDoc.exists()) return cDoc.data().name || cDoc.data().email || '';
  } catch (e) { /* name is cosmetic; prompt still works without it */ }
  return '';
}

const AuthContext = createContext();

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [userProfile, setUserProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  // A counselor has invited this email, but the person has NOT accepted yet.
  // Nothing is bound until they do — see the security note in the auth listener.
  const [pendingCounselorInvite, setPendingCounselorInvite] = useState(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      if (firebaseUser) {
        setUser(firebaseUser);
        // Fetch user profile from Firestore
        const profileDoc = await getDoc(doc(db, 'users', firebaseUser.uid));
        if (profileDoc.exists()) {
          setDayTimezone(profileDoc.data().timezone || null);  // anchor day math to home tz (travel-proof)
          setUserProfile(profileDoc.data());
          // 11/23: someone who ALREADY has an account can now be sent a counselor
          // request ("Send" on + Counselee). Only links stamped `invitedAt` count, and
          // never for someone who already has a counselor.
          try {
            const emailKey = (firebaseUser.email || '').toLowerCase().replace(/[.]/g, '_');
            const linkDoc = emailKey ? await getDoc(doc(db, 'counseleeLinks', emailKey)) : null;
            if (linkDoc?.exists() && shouldPromptExistingUser(linkDoc.data(), firebaseUser.uid, profileDoc.data())) {
              setPendingCounselorInvite({ counselorId: linkDoc.data().counselorId, counselorName: await counselorNameOf(linkDoc.data().counselorId) });
            }
          } catch (e) { /* the prompt is optional — never block sign-in on it */ }
        } else {
          // No profile yet — check whether someone has invited this email to be their counselee.
          //
          // SECURITY (8/3): we used to AUTO-BIND here, writing counselorId/role/approved
          // straight from the invite. But anyone can create a counseleeLink for any email
          // address, so a stranger could pre-plant one and silently become this person's
          // counselor — which routes every journal they write into the stranger's subtree.
          // Now the invite only produces a PROMPT; nothing is bound until the person
          // accepts, and the binding itself happens server-side.
          const emailKey = firebaseUser.email.toLowerCase().replace(/[.]/g, '_');
          const linkDoc = await getDoc(doc(db, 'counseleeLinks', emailKey));

          // A minimal profile so the app is usable — deliberately NO privileged fields.
          const baseProfile = {
            email: firebaseUser.email,
            name: linkDoc.exists() ? linkDoc.data().name : (firebaseUser.displayName || ''),
            timezone: (typeof Intl !== 'undefined' && Intl.DateTimeFormat().resolvedOptions().timeZone) || 'America/Chicago',
            createdAt: new Date(),
            onboardingStep: 0
          };
          await setDoc(doc(db, 'users', firebaseUser.uid), baseProfile);
          setDayTimezone(baseProfile.timezone || null);
          setUserProfile(baseProfile);

          if (linkDoc.exists()) {
            // NOTE: the link's `name` is the COUNSELEE's name — look up the counselor's
            // own name so the prompt says who is actually asking.
            const counselorId = linkDoc.data().counselorId;
            let counselorName = '';
            try {
              const cDoc = await getDoc(doc(db, 'users', counselorId));
              if (cDoc.exists()) counselorName = cDoc.data().name || cDoc.data().email || '';
            } catch (e) { /* name is cosmetic; prompt still works without it */ }
            setPendingCounselorInvite({ counselorId, counselorName });
          }
        }
      } else {
        setUser(null);
        setUserProfile(null);
        setDayTimezone(null);
        setPendingCounselorInvite(null);
      }
      setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  const login = async (email, password) => {
    return signInWithEmailAndPassword(auth, email, password);
  };

  const signup = async (email, password) => {
    return createUserWithEmailAndPassword(auth, email, password);
  };

  const logout = async () => {
    return signOut(auth);
  };

  // The invitee CONSENTS to the counselor relationship. The privileged fields
  // (counselorId/counseleeDocId/role/approved) are written server-side, never here.
  const acceptCounselorInvite = async () => {
    const idToken = await auth.currentUser.getIdToken();
    const res = await fetch('/api/create-user', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
      body: JSON.stringify({ action: 'accept-counselor-invite' })
    });
    if (!res.ok) {
      const e = await res.json().catch(() => ({}));
      throw new Error(e.error || 'Could not accept the invitation');
    }
    const fresh = await getDoc(doc(db, 'users', auth.currentUser.uid));
    if (fresh.exists()) { setDayTimezone(fresh.data().timezone || null); setUserProfile(fresh.data()); }
    setPendingCounselorInvite(null);
  };

  // Declining removes the request (server-side) so it doesn't come back every sign-in,
  // and the counselor's card shows it was declined. No relationship is created.
  const declineCounselorInvite = async () => {
    setPendingCounselorInvite(null);
    try {
      const idToken = await auth.currentUser.getIdToken();
      await fetch('/api/create-user', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
        body: JSON.stringify({ action: 'decline-counselor-invite' })
      });
    } catch (e) { /* worst case the prompt shows again next sign-in */ }
  };

  const value = {
    user,
    userProfile,
    loading,
    login,
    signup,
    logout,
    pendingCounselorInvite,
    acceptCounselorInvite,
    declineCounselorInvite,
    // Support both old role-based system AND new flag-based system
    isCounselor: userProfile?.isCounselor === true || userProfile?.role === 'counselor',
    isSuperAdmin: userProfile?.isSuperAdmin === true,
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return context;
}

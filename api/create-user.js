import admin from 'firebase-admin';
import { Resend } from 'resend';
import { emailKey, isLikelyEmail, copySelfData } from './_lib/counselorInvite.js';
import { isIntakeAction, handleIntake, markAwaitingFirstLogin, onInviteAccepted } from './_lib/intakeServer.js';
import { readTicks, anyTicked } from './_lib/intakeLogic.js';

// Initialize Firebase Admin if not already done
if (!admin.apps.length) {
  const projectId = process.env.FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  let privateKey = process.env.FIREBASE_PRIVATE_KEY;

  // Handle various private key formats from Vercel env vars
  if (privateKey) {
    // Replace escaped newlines with actual newlines
    privateKey = privateKey.replace(/\\n/g, '\n');
    // Also handle double-escaped newlines
    privateKey = privateKey.replace(/\\\\n/g, '\n');
  }

  // Presence check only — NEVER log any part of the private key (it's the master
  // credential to the whole database). Booleans are enough to diagnose a missing env var.
  console.log('Firebase Admin init check:', {
    hasProjectId: !!projectId,
    hasClientEmail: !!clientEmail,
    hasPrivateKey: !!privateKey
  });

  if (!projectId || !clientEmail || !privateKey) {
    console.error('Missing Firebase Admin credentials');
  } else {
    try {
      admin.initializeApp({
        credential: admin.credential.cert({
          projectId,
          clientEmail,
          privateKey,
        }),
      });
      console.log('Firebase Admin initialized successfully');
    } catch (initError) {
      console.error('Firebase Admin init error:', initError.message);
    }
  }
}

/**
 * Server-side provisioning of a counselee's user profile + counseleeLink.
 *
 * WHY (2026-08-03 security review): these documents carry the PRIVILEGED fields
 * (`counselorId`, `counseleeDocId`, `role`, `approved`) that decide who may read a
 * person's counseling content. While the CLIENT writes them, the Firestore rules must
 * stay permissive enough to allow it — which is exactly what let a user self-grant
 * privileged fields. Moving the write here lets the rules lock the client out entirely.
 *
 * AUTHORIZATION: the caller must OWN the counselee record being provisioned —
 * `counselors/{callerUid}/counselees/{counseleeDocId}` must exist AND its `uid` must
 * match (or be unset). A caller cannot name someone else's counselee, nor invent a
 * binding with no record behind it.
 *
 * NOTE: deliberately does NOT auto-bind a self-signup to a counselor — that requires
 * the invitee's consent and is handled separately.
 */
const PRIVILEGED = ['role', 'counselorId', 'counseleeDocId', 'approved', 'isAdmin', 'isSuperAdmin', 'isCounselor'];

/** Made by create-user for this counselor, and never signed in to since. Marked with a claim only a server can set. */
async function isUnusedLoginMadeBy(uid, callerUid) {
  let login;
  try { login = await admin.auth().getUser(uid); }
  catch (e) { if (e.code === 'auth/user-not-found' || e.code === 'auth/invalid-uid') return false; throw e; }
  const { lastSignInTime, creationTime } = login.metadata;
  // Never signed in = empty; the emulator puts the creation time there instead.
  const used = !!lastSignInTime && Date.parse(lastSignInTime) > Date.parse(creationTime);
  return login.customClaims?.madeBy === callerUid && !used;
}

async function handleProvision(req, res) {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  let callerUid;
  try {
    callerUid = (await admin.auth().verifyIdToken(authHeader.split('Bearer ')[1])).uid;
  } catch (e) {
    return res.status(401).json({ error: 'Invalid token' });
  }

  const { counseleeUid, counseleeDocId, profile = {} } = req.body || {};
  if (!counseleeUid || !counseleeDocId) {
    return res.status(400).json({ error: 'Missing counseleeUid or counseleeDocId' });
  }

  try {
    const db = admin.firestore();

    // AUTHORIZATION: caller must own this counselee record, and it must point at the
    // user being provisioned. This is what makes the binding trustworthy.
    const recRef = db.doc(`counselors/${callerUid}/counselees/${counseleeDocId}`);
    const rec = await recRef.get();
    if (!rec.exists) {
      return res.status(403).json({ error: 'Not your counselee record' });
    }
    if (rec.data().uid && rec.data().uid !== counseleeUid) {
      return res.status(403).json({ error: 'Counselee record points at a different user' });
    }

    // The record above is written by the caller, so on its own it proves nothing about the
    // TARGET. A login made by create-user has no profile yet; anyone who already has one is
    // somebody's real account and can only be connected by accepting an invite themselves.
    const target = await db.collection('users').doc(counseleeUid).get();
    if (target.exists && target.data().counselorId !== callerUid) {
      return res.status(403).json({ error: 'That person already has an account. Send them a request instead.' });
    }
    // No profile is not proof on its own: someone can have signed up or signed in without one. So it must
    // be a login create-user made for THIS caller (its server-only mark) that nobody has signed in to yet.
    if (!target.exists && !(await isUnusedLoginMadeBy(counseleeUid, callerUid))) {
      return res.status(403).json({ error: 'That login is already in use. Send them a request instead.' });
    }

    // Strip anything privileged the client tried to send; the server sets those itself.
    const safeProfile = {};
    for (const [k, v] of Object.entries(profile)) {
      if (!PRIVILEGED.includes(k)) safeProfile[k] = v;
    }

    const email = (safeProfile.email || rec.data().email || '').toLowerCase();

    await db.collection('users').doc(counseleeUid).set({
      ...safeProfile,
      email,
      role: 'counselee',
      counselorId: callerUid,
      counseleeDocId,
      approved: true, // counselor-invited = already vetted
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    }, { merge: true });

    if (!target.exists) await admin.auth().setCustomUserClaims(counseleeUid, null); // the mark works once
    if (!rec.data().uid) await recRef.update({ uid: counseleeUid });

    if (email) {
      await db.collection('counseleeLinks').doc(email.replace(/[.]/g, '_')).set({
        counselorId: callerUid,
        counseleeDocId,
        email,
        name: safeProfile.name || rec.data().name || '',
      });
    }

    const callerRef = db.collection('users').doc(callerUid);
    const caller = await callerRef.get();
    if (caller.exists && !caller.data().isCounselor) {
      await callerRef.update({ isCounselor: true });
    }

    // The counselor gets one email the first time this person signs in.
    try { await markAwaitingFirstLogin(db, callerUid, counseleeDocId, counseleeUid); }
    catch (e) { console.error('first-login marker error:', e.message); }

    return res.status(200).json({ success: true, uid: counseleeUid });
  } catch (error) {
    console.error('provision error:', error.message);
    return res.status(500).json({ error: 'Failed to provision counselee' });
  }
}

/**
 * The invited person ACCEPTS a counselor relationship.
 *
 * WHY CONSENT (2026-08-03 review): `counseleeLinks` can be created by ANY signed-in user
 * for ANY email address (firestore.rules:88 only requires you name yourself as the
 * counselor), and the counselee record backing it lives in that same user's own subtree.
 * Both sides of any "is this invite real?" server check are therefore attacker-authored —
 * validation cannot fix it. Previously the app AUTO-BOUND on first login, so a stranger
 * could pre-plant a link for someone's email and silently become their counselor, which
 * puts every journal that person writes inside the stranger's subtree.
 *
 * The fix is consent: the invite does nothing until the invitee accepts it. A forged link
 * becomes a prompt they can decline, not a silent capture.
 *
 * The caller may only accept an invite addressed to THEIR OWN verified token email.
 */
async function handleAcceptCounselorInvite(req, res) {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  let decoded;
  try {
    decoded = await admin.auth().verifyIdToken(authHeader.split('Bearer ')[1]);
  } catch (e) {
    return res.status(401).json({ error: 'Invalid token' });
  }

  const callerEmail = (decoded.email || '').toLowerCase();
  if (!callerEmail) {
    return res.status(400).json({ error: 'No email on account' });
  }

  try {
    const db = admin.firestore();

    // The invite must be addressed to the CALLER'S OWN email — never a client-supplied one.
    const linkRef = db.collection('counseleeLinks').doc(callerEmail.replace(/[.]/g, '_'));
    const link = await linkRef.get();
    if (!link.exists) {
      return res.status(404).json({ error: 'No pending invite for your account' });
    }

    const { counselorId, counseleeDocId } = link.data();
    if (!counselorId || !counseleeDocId) {
      return res.status(400).json({ error: 'Invite is incomplete' });
    }

    // The counselee record must actually exist before we bind anyone to it.
    const recRef = db.doc(`counselors/${counselorId}/counselees/${counseleeDocId}`);
    const rec = await recRef.get();
    if (!rec.exists) {
      return res.status(404).json({ error: 'Invite no longer valid' });
    }
    if (rec.data().uid && rec.data().uid !== decoded.uid) {
      return res.status(409).json({ error: 'That invite already belongs to another account' });
    }

    const me = await db.collection('users').doc(decoded.uid).get();
    if (me.exists && me.data().counselorId && me.data().counselorId !== counselorId) {
      return res.status(409).json({ error: 'You already have a counselor' });
    }

    // Bind — these privileged fields are set ONLY here, server-side, after consent.
    await db.collection('users').doc(decoded.uid).set({
      role: 'counselee',
      counselorId,
      counseleeDocId,
      approved: true,
    }, { merge: true });

    await recRef.update({ uid: decoded.uid, invitePending: false, inviteAcceptedAt: admin.firestore.FieldValue.serverTimestamp() });

    // Existing self-managed user (11/23): bring their homework + history along so the
    // counselor can see and edit it. Copy, not move — originals stay as a backup.
    let migration = { skipped: 'self-counselor', copied: 0 };
    if (counselorId !== decoded.uid) {
      try {
        migration = await copySelfData(db, decoded.uid, `counselors/${counselorId}/counselees/${counseleeDocId}`);
      } catch (e) {
        // Binding already succeeded; a failed copy must not strand the user. Log loudly.
        console.error('accept-counselor-invite copy error:', e.message);
        migration = { skipped: 'copy-failed', copied: 0 };
      }
    }

    try { await onInviteAccepted(db, counselorId, counseleeDocId, decoded.uid); }
    catch (e) { console.error('intake on accept error:', e.message); }

    return res.status(200).json({ success: true, counselorId, migration });
  } catch (error) {
    console.error('accept-counselor-invite error:', error.message);
    return res.status(500).json({ error: 'Failed to accept invite' });
  }
}

/** Shared: verify the bearer token, return decoded token or send 401. */
async function verifyCaller(req, res) {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) { res.status(401).json({ error: 'Unauthorized' }); return null; }
  try { return await admin.auth().verifyIdToken(authHeader.split('Bearer ')[1]); }
  catch (e) { res.status(401).json({ error: 'Invalid token' }); return null; }
}

/**
 * "+ Counselee" email box (11/23): does this email already have an account?
 * Name is only revealed to counselors, so a random signed-in user can't use this to
 * look people up by email.
 */
async function handleLookupEmail(req, res) {
  const decoded = await verifyCaller(req, res); if (!decoded) return;
  const email = String(req.body?.email || '').trim().toLowerCase();
  if (!isLikelyEmail(email)) return res.status(200).json({ exists: false });
  try {
    let target;
    try { target = await admin.auth().getUserByEmail(email); }
    catch (e) { if (e.code === 'auth/user-not-found') return res.status(200).json({ exists: false }); throw e; }
    if (target.uid === decoded.uid) return res.status(200).json({ exists: true, isSelf: true });

    const db = admin.firestore();
    const [caller, prof] = await Promise.all([
      db.collection('users').doc(decoded.uid).get(),
      db.collection('users').doc(target.uid).get(),
    ]);
    const p = prof.exists ? prof.data() : {};
    const isCounselor = caller.exists && (caller.data().isCounselor || caller.data().isSuperAdmin);
    return res.status(200).json({
      exists: true,
      name: isCounselor ? (p.name || target.displayName || '') : undefined,
      alreadyYours: p.counselorId === decoded.uid,
      hasOtherCounselor: !!p.counselorId && p.counselorId !== decoded.uid,
    });
  } catch (error) {
    console.error('lookup-email error:', error.message);
    return res.status(500).json({ error: 'Lookup failed' });
  }
}

/**
 * "Send" (11/23): invite an EXISTING account. The client has just created the
 * counselee record (email, no uid, invitePending). We verify the caller owns it and
 * write the counseleeLink with `invitedAt` — that stamp is what makes the person's
 * dashboard show the Accept prompt. Nothing is bound until they accept.
 */
async function handleInviteExisting(req, res) {
  const decoded = await verifyCaller(req, res); if (!decoded) return;
  const { counseleeDocId } = req.body || {};
  if (!counseleeDocId) return res.status(400).json({ error: 'Missing counseleeDocId' });
  try {
    const db = admin.firestore();
    const recRef = db.doc(`counselors/${decoded.uid}/counselees/${counseleeDocId}`);
    const rec = await recRef.get();
    if (!rec.exists) return res.status(403).json({ error: 'Not your counselee record' });
    const email = String(rec.data().email || '').trim().toLowerCase();
    if (!isLikelyEmail(email)) return res.status(400).json({ error: 'That counselee has no email' });
    if (rec.data().uid) return res.status(409).json({ error: 'Already connected' });

    let target;
    try { target = await admin.auth().getUserByEmail(email); }
    catch (e) { return res.status(404).json({ error: 'No account with that email' }); }
    const prof = await db.collection('users').doc(target.uid).get();
    if (prof.exists && prof.data().counselorId) {
      return res.status(409).json({ error: prof.data().counselorId === decoded.uid ? 'Already your counselee' : 'They already have a counselor' });
    }

    await db.collection('counseleeLinks').doc(emailKey(email)).set({
      counselorId: decoded.uid,
      counseleeDocId,
      email,
      name: rec.data().name || '',
      invitedAt: admin.firestore.FieldValue.serverTimestamp(),
    });
    await recRef.update({ invitePending: true, inviteSentAt: admin.firestore.FieldValue.serverTimestamp() });
    return res.status(200).json({ success: true });
  } catch (error) {
    console.error('invite-existing error:', error.message);
    return res.status(500).json({ error: 'Failed to send the request' });
  }
}

/** The invitee says no: remove the link so the prompt stops, flag the counselor's record. */
async function handleDeclineCounselorInvite(req, res) {
  const decoded = await verifyCaller(req, res); if (!decoded) return;
  const email = (decoded.email || '').toLowerCase();
  if (!email) return res.status(400).json({ error: 'No email on account' });
  try {
    const db = admin.firestore();
    const linkRef = db.collection('counseleeLinks').doc(emailKey(email));
    const link = await linkRef.get();
    if (!link.exists) return res.status(200).json({ success: true });
    const { counselorId, counseleeDocId } = link.data();
    if (counselorId && counseleeDocId) {
      const recRef = db.doc(`counselors/${counselorId}/counselees/${counseleeDocId}`);
      const rec = await recRef.get();
      if (rec.exists && !rec.data().uid) {
        await recRef.update({ invitePending: false, inviteDeclinedAt: admin.firestore.FieldValue.serverTimestamp() });
      }
    }
    await linkRef.delete();
    return res.status(200).json({ success: true });
  } catch (error) {
    console.error('decline-counselor-invite error:', error.message);
    return res.status(500).json({ error: 'Failed to decline' });
  }
}

export default async function handler(req, res) {
  // Only allow POST
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  // Check if Firebase Admin was initialized
  if (!admin.apps.length) {
    return res.status(500).json({
      error: 'Firebase Admin not initialized',
      hint: 'Check FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, and FIREBASE_PRIVATE_KEY env vars in Vercel'
    });
  }

  // action:'provision' — write the counselee's user doc + counseleeLink SERVER-SIDE.
  // Folded into this endpoint rather than its own file because the Vercel Hobby plan
  // caps a deployment at 12 Serverless Functions and we are at the limit.
  if (req.body?.action === 'provision') {
    return handleProvision(req, res);
  }
  if (req.body?.action === 'accept-counselor-invite') {
    return handleAcceptCounselorInvite(req, res);
  }
  if (req.body?.action === 'lookup-email') return handleLookupEmail(req, res);
  if (req.body?.action === 'invite-existing') return handleInviteExisting(req, res);
  if (req.body?.action === 'decline-counselor-invite') return handleDeclineCounselorInvite(req, res);
  if (isIntakeAction(req.body?.action)) {
    const caller = await verifyCaller(req, res);
    return caller && handleIntake(admin.firestore(), caller, req.body, res);
  }

  const { email, password, counselorId, name } = req.body;
  const hasForms = anyTicked(readTicks(req.body.intake)); // forms ticked with the invite: one email, one link

  if (!email || !password || !counselorId) {
    return res.status(400).json({ error: 'Missing required fields', received: { email: !!email, password: !!password, counselorId: !!counselorId } });
  }

  // Verify the request is from an authenticated counselor
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Unauthorized - no bearer token' });
  }

  try {
    const token = authHeader.split('Bearer ')[1];
    console.log('Verifying token...');
    const decodedToken = await admin.auth().verifyIdToken(token);
    console.log('Token verified for:', decodedToken.uid);

    // Verify the caller is the counselor
    if (decodedToken.uid !== counselorId) {
      return res.status(403).json({ error: 'Forbidden - UID mismatch' });
    }

    // Verify caller exists — any authenticated user can add counselees
    const db = admin.firestore();
    const callerDoc = await db.collection('users').doc(decodedToken.uid).get();
    if (!callerDoc.exists) {
      return res.status(403).json({ error: 'Forbidden - user not found' });
    }

    // Auto-promote to counselor when adding first counselee
    if (!callerDoc.data().isCounselor) {
      await db.collection('users').doc(decodedToken.uid).update({ isCounselor: true });
      console.log('Auto-promoted user to counselor:', decodedToken.uid);
    }

    // Create the user
    console.log('Creating user:', email);
    const userRecord = await admin.auth().createUser({
      email: email,
      password: password,
    });

    console.log('User created:', userRecord.uid);

    // Auto-verify email for counselor-created accounts (they skip EmailVerifyGate)
    await admin.auth().updateUser(userRecord.uid, { emailVerified: true });
    // Lets provision prove this login is the one this counselor just made (see isUnusedLoginMadeBy).
    await admin.auth().setCustomUserClaims(userRecord.uid, { madeBy: decodedToken.uid });
    console.log('Email auto-verified for counselor-created account:', userRecord.uid);

    // Send welcome email with login credentials
    let emailSent = false;
    if (process.env.RESEND_API_KEY) {
      try {
        const resend = new Resend(process.env.RESEND_API_KEY);
        const greeting = name ? `Hi ${name},` : 'Hi,';
        await resend.emails.send({
          from: 'GCC Counseling <noreply@counselinghomework.com>',
          to: email,
          subject: 'Welcome to GCC Counseling Homework',
          html: `
            <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto;">
              <h2>Welcome to GCC Counseling Homework!</h2>
              <p>${greeting}</p>
              <p>An account has been created for you on the GCC Counseling Homework app.</p>
              <p><strong>Your login details:</strong></p>
              <ul>
                <li><strong>Email:</strong> ${email}</li>
                <li><strong>Temporary Password:</strong> ${password}</li>
              </ul>
              ${hasForms ? `<p><strong>Before you meet:</strong> your counselor has some forms for you to fill out. Sign in here to start: <a href="https://counselinghomework.com/intake">counselinghomework.com/intake</a>. It saves as you go.</p>` : ''}
              <p>Please log in at <a href="https://counselinghomework.com">counselinghomework.com</a> and change your password in Account Settings.</p>
              <p><strong>Reminders:</strong> Once you log in for the first time, email and text (SMS) homework reminders will turn on automatically. If you'd rather not receive them, you can turn off email and/or text reminders anytime in <strong>Account Settings</strong>.</p>
              <p>If you have any questions, please contact your counselor.</p>
              <p>Grace and peace,<br>GCC Counseling Team</p>
            </div>
          `
        });
        emailSent = true;
        console.log('Welcome email sent to:', email);
      } catch (emailError) {
        console.error('Failed to send welcome email:', emailError);
      }
    } else {
      console.warn('RESEND_API_KEY not set - skipping welcome email');
    }

    return res.status(200).json({
      success: true,
      uid: userRecord.uid,
      emailSent
    });
  } catch (error) {
    console.error('Error in create-user:', error.code, error.message);

    if (error.code === 'auth/email-already-exists') {
      return res.status(400).json({ error: 'Email already in use' });
    }

    if (error.code === 'auth/id-token-expired') {
      return res.status(401).json({ error: 'Token expired - please refresh' });
    }

    if (error.code === 'auth/argument-error') {
      return res.status(500).json({
        error: 'Firebase config error',
        code: error.code,
        message: error.message
      });
    }

    return res.status(500).json({
      error: error.message,
      code: error.code || 'unknown'
    });
  }
}

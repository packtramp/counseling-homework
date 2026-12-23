import { useEffect, useRef, useState } from 'react';
import { doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '../../config/firebase';
import { CONSENT_SECTIONS, CONSENT_VERSION, CONSENT_AGREEMENT } from '../../../api/_lib/consentText.js';
import { intakeApi } from '../../utils/intakeApi';
import { isLikelyEmail } from '../../../api/_lib/counselorInvite.js';
import SignaturePad from './SignaturePad';

const SIGN = CONSENT_SECTIONS.length + 1;
const DONE = SIGN + 1;

/** Consent to Counsel: details, the 10 sections one at a time, signature. The server stamps the time. */
export default function WaiverWizard({ base, status, user, profile, hold, onLeave }) {
  const [page, setPage] = useState(0);
  const [resumeAt, setResumeAt] = useState(1);
  const [contact, setContact] = useState(() => ({
    name: status.prefill?.name || '', phone: status.prefill?.phone || profile?.phone || '', email: status.prefill?.email || user.email || '',
  }));
  const [agreed, setAgreed] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const pad = useRef(null);
  const sendId = status.forms.waiver.sendId;
  const progress = `${base}/progress`;

  useEffect(() => {
    let live = true;
    getDoc(doc(db, progress)).then((s) => {
      const p = s.data();
      if (live && p?.waiverFor === sendId && p.waiverPage > 1) setResumeAt(Math.min(p.waiverPage, SIGN));
    }).catch(() => { /* they just start from the top */ });
    return () => { live = false; };
  }, [progress, sendId]);

  const go = (p) => {
    setPage(p); setErr(''); window.scrollTo(0, 0);
    if (p >= 1 && p <= SIGN) {
      setDoc(doc(db, progress), { waiverFor: sendId, waiverPage: p, updatedAt: serverTimestamp() }, { merge: true })
        .catch(() => { /* only the "started" mark and the resume spot */ });
    }
  };
  const begin = () => {
    if (!contact.name.trim() || !contact.phone.trim() || !isLikelyEmail(contact.email)) { setErr('Please fill in your name, phone and email.'); return; }
    go(resumeAt);
  };
  const cancel = () => { if (window.confirm('Leave without signing? Your consent is not signed.')) onLeave(); };
  const sign = async () => {
    if (!agreed) { setErr('Please check the agreement box first.'); return; }
    if (pad.current.isEmpty()) { setErr('Please sign in the box before continuing.'); return; }
    setBusy(true); setErr(''); hold('waiver');
    try {
      await intakeApi('intake-sign', { ...contact, agreed: true, version: CONSENT_VERSION, signature: pad.current.toPng() });
      setPage(DONE); window.scrollTo(0, 0);
    } catch (e) { setErr(e.message); hold(null); } finally { setBusy(false); }
  };

  const first = contact.name.trim().split(/\s+/)[0] || 'friend';
  const field = (id, label, type, placeholder) => (
    <>
      <label className="f" htmlFor={id}>{label} <span className="req">*</span></label>
      <input id={id} type={type} value={contact[id]} placeholder={placeholder} autoComplete={{ name: 'name', phone: 'tel', email: 'email' }[id]}
        onChange={(e) => setContact({ ...contact, [id]: e.target.value })} />
    </>
  );
  const section = CONSENT_SECTIONS[page - 1];
  const more = status.forms.pdi && status.forms.pdi.state !== 'done';

  return (
    <>
      <div className="progress"><i style={{ width: `${(page / DONE) * 100}%` }} /></div>
      <main><div className="card">
        {page === 0 && (
          <>
            <p className="step-tag">Grace Community Church · Counseling</p>
            <h1>Consent to Counsel</h1>
            <p className="lede">Before we begin, please confirm your details and read the consent. It&apos;s 10 short
              pages — please actually read them — and you&apos;ll sign at the end.</p>
            <div className="contact">
              {field('name', 'Name', 'text', 'First and last name')}
              {field('phone', 'Phone', 'tel', '(555) 123-4567')}
              {field('email', 'Email', 'email', 'you@email.com')}
              {status.forms.pdi && <p className="lede small">We&apos;ll carry these into the questions so you don&apos;t type them twice.</p>}
            </div>
            <p className="err" role="alert">{err}</p>
          </>
        )}
        {section && page < SIGN && (
          <>
            <p className="step-tag">Consent · {page} of {CONSENT_SECTIONS.length}</p>
            <h2 className="sec">{section[0]}</h2>
            <div className="body"><p>{section[1]}</p></div>
          </>
        )}
        {page === SIGN && (
          <>
            <p className="step-tag">Final step</p>
            <h2 className="sec">Sign the consent</h2>
            <p className="lede">By signing, {first} agrees to <strong>all ten sections above</strong> and is seeking this counsel voluntarily.</p>
            <div className="agreebox"><label>
              <input type="checkbox" checked={agreed} onChange={(e) => { setAgreed(e.target.checked); setErr(''); }} />
              <span><strong>{CONSENT_AGREEMENT}</strong></span>
            </label></div>
            <p className="f signhint">Sign with your finger or mouse:</p>
            <div onPointerDown={() => setErr('')}><SignaturePad ref={pad} caption={`${contact.name.trim()} · ${new Date().toLocaleDateString()}`} /></div>
            <p className="err" role="alert">{err}</p>
          </>
        )}
        {page === DONE && (
          <div className="done">
            <div className="check">✓</div>
            <h2 className="sec">Consent signed.</h2>
            <p className="lede">Thank you, {first}. Your signed consent is recorded.
              {more ? ' Next, a few questions so your counselor can help well.' : " That's everything for now."}</p>
          </div>
        )}
      </div></main>
      <div className="nav"><div className="nav-inner">
        {page === 0 && <><button className="btn ghost" onClick={onLeave}>Not now</button><button className="btn primary" onClick={begin}>{resumeAt > 1 ? 'Pick up where I left off' : 'Begin'}</button></>}
        {page >= 1 && page < DONE && (
          <>
            <button className="btn ghost" disabled={busy} onClick={() => go(page - 1)}>Back</button>
            <button className="btn danger" disabled={busy} onClick={cancel}>Cancel</button>
            {page < SIGN
              ? <button className="btn primary" onClick={() => go(page + 1)}>Agree</button>
              : <button className="btn primary" disabled={busy} onClick={sign}>{busy ? 'Signing…' : 'Sign & continue'}</button>}
          </>
        )}
        {page === DONE && <button className="btn primary wide" onClick={() => (more ? hold(null) : onLeave())}>{more ? 'Continue to the questions →' : 'Go to my homework'}</button>}
      </div></div>
    </>
  );
}

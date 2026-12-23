import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../config/firebase';
import { useAuth } from '../hooks/useAuth';
import { useIdleLogout } from '../hooks/useIdleLogout';
import { buildPrintModel } from '../utils/intakePrint';
import '../components/intake/print.css';

const day = (ts) => (ts?.toDate ? ts.toDate().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '');
const dayTime = (ts) => (ts?.toDate ? ts.toDate().toLocaleString('en-US', { dateStyle: 'long', timeStyle: 'long' }) : '');

function Box({ title, rows }) {
  return rows.length ? <div className="box"><h2>{title}</h2><dl>{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></div> : null;
}

function PdiSheet({ form, counselor }) {
  const m = buildPrintModel(form);
  const short = form.kind === 'short';
  const facts = [...m.bar, ...(form.phone ? [['Phone', form.phone]] : []), ...(form.email ? [['Email', form.email]] : [])];
  const checklist = m.checked.length > 0 && <div className="box list"><h2>Problem Checklist (checked only)</h2><div className="chips">{m.checked.map((c) => <span className="chip" key={c}>{c}</span>)}</div></div>;
  return (
    <>
      <div className="top"><h1>Personal Data Inventory{short ? ' (short)' : ''} — {m.name}</h1>
        <div className="meta">Grace Community Church · Counseling<br />Submitted {day(form.submittedAt)} · Counselor: {counselor}</div></div>
      {facts.length > 0 && <div className="box idbar"><h2>Personal Identification</h2>{facts.map(([k, v]) => <span key={k}><i>{k}</i> {v}</span>)}</div>}
      {!short && <div className="grid2"><Box title="Marriage & Family Information" rows={m.family} /><Box title="Health · Spiritual · Entertainment" rows={m.life} /></div>}
      {!short && checklist}
      <div className={`flow${short ? ' one' : ''}`}>{m.flow.map((g) => (
        <section key={g.tag}><h3>{g.tag}</h3>{g.items.map(([id, q, a]) => <div className="qa" key={id}><p className="ask">{q}</p><p className="a">{a}</p></div>)}</section>
      ))}</div>
      {short && checklist}
    </>
  );
}

function WaiverSheet({ form }) {
  return (
    <>
      <div className="top"><h1>Consent to Counsel — {form.name}</h1><div className="meta">Grace Community Church · Counseling<br />Ref {form.refId}</div></div>
      <div className="consent">{form.sections.map((s) => <section key={s.title}><h3>{s.title}</h3><p className="a">{s.text}</p></section>)}</div>
      <div className="box signed">
        <p><strong>✓ {form.agreement}</strong></p>
        <img src={form.signature} alt={`Signature of ${form.name}`} />
        <p><strong>{form.name}</strong> · {form.phone} · {form.email}</p>
        <p>Signed {dayTime(form.signedAt)}<br />Reference {form.refId} · consent wording {form.version} · signed in as {form.accountEmail}</p>
      </div>
    </>
  );
}

const PAGE_H = (11 - 0.56) * 96 * 0.985;   // letter page less margins, with a little room for print rounding

/** The counselor's copy of a finished form. Reads well on a phone; prints on one letter page when it fits. */
export default function IntakePrint() {
  useIdleLogout();
  const { counseleeId, docId } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { user, userProfile } = useAuth();
  const [form, setForm] = useState(undefined);
  const measure = useRef(null);
  const [fit, setFit] = useState(null);

  useEffect(() => {
    let live = true;
    getDoc(doc(db, `counselors/${user.uid}/counselees/${counseleeId}/intake/${docId}`))
      .then((s) => live && setForm(s.exists() ? s.data() : null)).catch(() => live && setForm(null));
    return () => { live = false; };
  }, [user.uid, counseleeId, docId]);

  // Auto-fit: 12pt, stepping down until it fits one letter page, never below 8pt (then it runs to page 2).
  // Measured on a hidden letter-width copy, so the result is the same from a phone.
  useLayoutEffect(() => {
    const el = measure.current;
    if (!form || !el) return;
    let pt = 12;
    for (; pt > 8; pt -= 0.25) { el.style.setProperty('--fs', `${pt}pt`); if (el.scrollHeight <= PAGE_H) break; }
    el.style.setProperty('--fs', `${pt}pt`);
    setFit({ pt, twoPages: el.scrollHeight > PAGE_H });
  }, [form]);

  const wantsPrint = params.get('print') === '1';
  useEffect(() => {
    if (!fit || !wantsPrint) return undefined;
    const t = setTimeout(() => window.print(), 300);
    return () => clearTimeout(t);
  }, [fit, wantsPrint]);

  const back = () => navigate(`/?counselee=${counseleeId}`);
  if (form === undefined) return <div className="loading">Loading...</div>;
  const sheet = form && (docId.startsWith('pdi') ? <PdiSheet form={form} counselor={userProfile?.name || ''} /> : <WaiverSheet form={form} />);
  return (
    <div className="pv-page">
      <div className="pv-bar"><button onClick={back}>&larr; Back</button>{form && <button onClick={() => window.print()}>Print</button>}</div>
      {form ? (
        <>
          <div className="pv" style={{ '--print-fs': `${fit?.pt || 10}pt` }}>{sheet}</div>
          <div className="pv measure" ref={measure} aria-hidden="true">{sheet}</div>
          {fit && <p className="fitnote">Prints at {fit.pt}pt{fit.twoPages ? ' on more than one page' : ' on one page'}</p>}
        </>
      ) : <p className="pv-none">This form isn&apos;t here, or it isn&apos;t yours to open.</p>}
    </div>
  );
}

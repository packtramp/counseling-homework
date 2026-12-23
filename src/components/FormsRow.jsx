import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { doc, getDoc, onSnapshot } from 'firebase/firestore';
import { db } from '../config/firebase';
import { anyTicked, canSend, formsRowText, formStates, needsOldPdi } from '../../api/_lib/intakeLogic.js';
import { intakeApi, shortDate } from '../utils/intakeApi';
import IntakeTicks from './IntakeTicks';

const NONE = { waiver: false, pdi: null };
const detail = (f) => ({
  sent: `Sent ${shortDate(f.form.sentAt)}, not opened yet`,
  started: `Started${f.step ? `, on step ${f.step}` : ''}. Sent ${shortDate(f.form.sentAt)}`,
  done: `${f.id === 'waiver' ? 'Signed' : 'Done'} ${shortDate(f.form.doneAt)}`,
}[f.state]);

/**
 * One slim "Forms" line on a counselee's page. Tap it for a sheet: each form's status, Open / Print when
 * it's finished, and the tick boxes to send more. Same on phone and desktop.
 */
export default function FormsRow({ counselorId, counselee }) {
  const navigate = useNavigate();
  const [docs, setDocs] = useState({});
  const [open, setOpen] = useState(false);
  const [ticks, setTicks] = useState(NONE);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState({ text: '', bad: false });
  const base = `counselors/${counselorId}/counselees/${counselee.id}/intake`;

  useEffect(() => {
    const watch = (id) => onSnapshot(doc(db, `${base}/${id}`), (s) => setDocs((d) => ({ ...d, [`${base}/${id}`]: s.data() || null })),
      (e) => console.error('intake', id, e.code));
    const stops = [watch('status'), watch('progress')];
    return () => stops.forEach((stop) => stop());
  }, [base]);

  useEffect(() => {
    if (!open) return undefined;
    const esc = (e) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', esc);
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', esc); document.body.style.overflow = ''; };
  }, [open]);

  const status = docs[`${base}/status`];
  const progress = docs[`${base}/progress`];
  // Forms sent before the server kept a pointer to an earlier submitted PDI: ask the submitted doc itself.
  const askOld = needsOldPdi(status);
  useEffect(() => {
    if (!askOld) return undefined;
    let live = true;
    getDoc(doc(db, `${base}/pdi`)).then((s) => live && setDocs((d) => ({ ...d, [`${base}/pdi`]: s.data() || null })))
      .catch((e) => console.error('intake', 'pdi', e.code));
    return () => { live = false; };
  }, [base, askOld]);
  const oldPdi = docs[`${base}/pdi`];
  const forms = formStates(status, progress, oldPdi);
  const connected = counselee.uid || counselee.invitePending;
  const left = canSend(status?.forms);

  const send = async () => {
    setBusy(true); setMsg({ text: '', bad: false });
    try {
      const r = await intakeApi('intake-send', { counseleeDocId: counselee.id, ...ticks });
      setTicks(NONE);
      setMsg(r.waiting ? { text: `Ready. ${counselee.name} gets an email with the link once they accept your invite.`, bad: false } : r.emailed ? { text: `Sent. ${counselee.name} has an email with the link.`, bad: false }
        : { text: "They're on their page, but the email didn't go out. Ask them to sign in and open Forms.", bad: true });
    } catch (e) { setMsg({ text: e.message, bad: true }); } finally { setBusy(false); }
  };
  const view = (docId, print) => navigate(`/intake/view/${counselee.id}/${docId}${print ? '?print=1' : ''}`);
  const buttons = (docId) => <div className="forms-item-btns"><button type="button" onClick={() => view(docId)}>Open</button><button type="button" className="plain" onClick={() => view(docId, true)}>Print</button></div>;

  return (
    <>
      <button type="button" className="forms-row" aria-haspopup="dialog" onClick={() => { setOpen(true); setMsg({ text: '', bad: false }); }}>
        <span className="forms-row-text"><strong>Forms:</strong> {status === undefined ? '…' : formsRowText(status, progress, oldPdi)}</span>
        <span className="forms-row-chevron" aria-hidden="true">›</span>
      </button>
      {open && (
        <div className="forms-sheet-back" onClick={(e) => e.target === e.currentTarget && setOpen(false)}>
          <div className="forms-sheet" role="dialog" aria-modal="true" aria-label={`Forms for ${counselee.name}`}>
            <div className="forms-sheet-head"><h2>Forms for {counselee.name}</h2><button type="button" onClick={() => setOpen(false)}>Close</button></div>
            <div className="forms-sheet-body">
              {forms.length === 0 && <p className="forms-none">Nothing sent yet.</p>}
              {forms.map((f) => (
                <div className="forms-item" key={f.id}>
                  <div className="forms-item-top"><strong>{f.name}</strong><span className={`forms-pill ${f.state}`}>{f.state}</span></div>
                  <p>{detail(f)}</p>
                  {f.state === 'done' && buttons(f.form.docId)}
                  {f.id === 'waiver' && [...(f.form.history || [])].reverse().map((h) => <div key={h.docId}><p>Signed earlier, {shortDate(h.doneAt)}</p>{buttons(h.docId)}</div>)}
                </div>
              ))}
              {!connected ? <p className="forms-none">Set up their login first (Activate Login), then you can send forms.</p>
                : (left.waiver || left.full || left.short) && (
                  <div className="forms-send">
                    <h3>{forms.length ? 'Send more' : 'Send forms'}</h3>
                    <IntakeTicks value={ticks} onChange={setTicks} forms={status?.forms} />
                    <button type="button" className="forms-send-btn" disabled={busy || !anyTicked(ticks)} onClick={send}>{busy ? 'Sending…' : 'Send forms'}</button>
                  </div>
                )}
              {msg.text && <div className={msg.bad ? 'error' : 'success'} role="status">{msg.text}</div>}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

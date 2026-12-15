import { useEffect, useState } from 'react';
import { collection, query, where, onSnapshot, setDoc, deleteDoc, updateDoc, doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { db, auth } from '../config/firebase';
import { buildActiveLink, buildPendingLink, linksForCounselee, isPendingLink } from '../utils/partnerLinks';
import { findAccountByEmail } from '../utils/partnerAccount';

/**
 * Counselor-only: READ-ONLY partners for one counselee (e.g. CG leaders walking alongside).
 * A partner reads this counselee's homework + sessions, plus your per-session notes if "Notes" is on.
 * Never the Overall Summary, journals or contact info; never edits anything (enforced in firestore.rules).
 */
export default function PartnersPanel({ counselorId, counselorName, counselee }) {
  const [links, setLinks] = useState([]);
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [notes, setNotes] = useState(true);
  const [found, setFound] = useState(undefined);   // undefined = not looked up, null = no account, object = account
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [ready, setReady] = useState({});          // pending link id -> account now found

  useEffect(() => {
    if (!counselorId || !counselee?.id) return undefined;
    const q = query(collection(db, 'partnerLinks'), where('counselorId', '==', counselorId), where('counseleeDocId', '==', counselee.id));
    return onSnapshot(q, (s) => setLinks(s.docs.map((d) => ({ id: d.id, ...d.data() }))), (e) => console.error('partner links:', e.code));
  }, [counselorId, counselee?.id]);

  // An invited person who has since signed up (and been approved) gets a "Link now" button.
  const pendingKey = links.filter(isPendingLink).map((l) => l.id).join(',');
  useEffect(() => {
    let live = true;
    (async () => {
      const out = {};
      for (const l of links.filter(isPendingLink)) {
        try { const a = await findAccountByEmail(l.readerEmail); if (a?.approved) out[l.id] = a; } catch { /* lookup only */ }
      }
      if (live) setReady(out);
    })();
    return () => { live = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingKey]);

  const reset = () => { setEmail(''); setName(''); setNotes(true); setFound(undefined); setErr(''); };
  const rows = linksForCounselee(links, counselee?.id);

  const lookUp = async () => {
    setErr(''); setMsg(''); setBusy(true);
    try {
      const a = await findAccountByEmail(email);
      if (a && a.uid === counselorId) throw new Error("That's your own account.");
      if (a && counselee.uid && a.uid === counselee.uid) throw new Error(`That's ${counselee.name}'s own account.`);
      if (a && rows.some((l) => l.readerUid === a.uid)) throw new Error(`${a.name} is already a partner.`);
      setFound(a);
    } catch (e) { setErr(e.message || 'Lookup failed'); } finally { setBusy(false); }
  };

  const addActive = async (account, notesOn, pendingId = null) => {
    const l = buildActiveLink({ reader: account, counselorId, counselorName, counselee, notes: notesOn });
    const b = writeBatch(db);
    b.set(doc(db, 'partnerLinks', l.id), { ...l.data, createdAt: serverTimestamp() });
    if (pendingId) b.delete(doc(db, 'partnerLinks', pendingId));
    await b.commit();
    return l;
  };

  const add = async () => {
    setErr(''); setBusy(true);
    try {
      if (found) {
        if (!found.approved) throw new Error(`${found.name}'s account is waiting for approval. Approve it first, then add them.`);
        await addActive(found, notes);
        setMsg(`${found.name} can now read ${counselee.name}'s homework${notes ? ' and your session notes' : ''}.`);
      } else {
        // No account yet: the app's existing invite email ("create your free account, then ask them to add
        // you"), plus a pending row here. The pending row grants nothing until you tap "Link now".
        const p = buildPendingLink({ email, name, counselorId, counselorName, counselee, notes });
        const token = await auth.currentUser.getIdToken();
        const r = await fetch('/api/send-invite', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ email: p.data.readerEmail, name: name.trim() || null, inviterName: counselorName || 'Your counselor' }),
        });
        const data = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(data.error || 'Could not send the invite');
        await setDoc(doc(db, 'partnerLinks', p.id), { ...p.data, createdAt: serverTimestamp() });
        setMsg(`Invite sent to ${p.data.readerEmail}. Once they sign up (and you approve the account), tap "Link now".`);
      }
      reset(); setOpen(false);
    } catch (e) { setErr(e.message || 'Could not add partner'); } finally { setBusy(false); }
  };

  const remove = async (l) => {
    if (!window.confirm(`Remove ${l.readerName}? They stop seeing ${counselee.name}'s homework and notes right away.`)) return;
    try { await deleteDoc(doc(db, 'partnerLinks', l.id)); } catch (e) { setErr(e.message || 'Could not remove'); }
  };
  const toggleNotes = async (l) => {
    try { await updateDoc(doc(db, 'partnerLinks', l.id), { notes: !l.notes }); } catch (e) { setErr(e.message || 'Could not change'); }
  };
  const linkNow = async (l) => {
    setErr(''); setBusy(true);
    try { const a = ready[l.id]; await addActive(a, l.notes === true, l.id); setMsg(`${a.name} is linked.`); }
    catch (e) { setErr(e.message || 'Could not link'); } finally { setBusy(false); }
  };

  return (
    <div className="partners-panel">
      <div className="partners-head">
        <span className="partners-title">Partners <span className="partners-sub">(read only)</span></span>
        {!open && <button className="slim-add-btn" onClick={() => { setOpen(true); setMsg(''); }}>+ Partner</button>}
      </div>
      {rows.length === 0 && !open && <p className="partners-empty">No partners. Add someone (e.g. their CG leader) to read along.</p>}
      {rows.length > 0 && (
        <ul className="partners-list">
          {rows.map((l) => (
            <li key={l.id} className="partners-row">
              <span className="partners-name">{l.readerName}<span className="partners-email">{l.readerEmail}</span></span>
              {isPendingLink(l) ? (
                ready[l.id]
                  ? <button className="partners-link-btn" disabled={busy} onClick={() => linkNow(l)}>Link now</button>
                  : <span className="partners-pill">Invited</span>
              ) : (
                <label className="partners-notes" title="Let them read your notes for each session (never the Overall Summary)">
                  <input type="checkbox" checked={l.notes === true} onChange={() => toggleNotes(l)} /> Notes
                </label>
              )}
              <button className="partners-x" title="Remove partner" onClick={() => remove(l)}>&times;</button>
            </li>
          ))}
        </ul>
      )}
      {open && (
        <div className="partners-form">
          <input type="email" placeholder="Partner's email" value={email} onChange={(e) => { setEmail(e.target.value); setFound(undefined); }} onKeyDown={(e) => e.key === 'Enter' && lookUp()} />
          {found === null && <input type="text" placeholder="Their name (for the invite)" value={name} onChange={(e) => setName(e.target.value)} />}
          <label className="partners-notes-opt"><input type="checkbox" checked={notes} onChange={(e) => setNotes(e.target.checked)} /> Can read your session notes</label>
          {found && <div className="partners-found">✓ Found {found.name}{!found.approved && ' (account waiting for approval)'}</div>}
          {found === null && <div className="partners-found">No account yet. Send them the sign-up invite.</div>}
          <div className="form-buttons">
            {found === undefined
              ? <button disabled={busy || !email.trim()} onClick={lookUp}>{busy ? 'Looking…' : 'Find'}</button>
              : <button disabled={busy} onClick={add}>{busy ? 'Saving…' : found ? 'Add partner' : 'Send invite'}</button>}
            <button type="button" onClick={() => { reset(); setOpen(false); }}>Cancel</button>
          </div>
          <p className="partners-help">They see {counselee?.name}'s homework and sessions, read only. Never your Overall Summary, journals or contact info.</p>
        </div>
      )}
      {err && <div className="error">{err}</div>}
      {msg && <div className="success">{msg}</div>}
    </div>
  );
}

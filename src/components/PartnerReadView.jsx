import { useEffect, useState } from 'react';
import { collection, query, onSnapshot, orderBy, getDoc, doc } from 'firebase/firestore';
import { db } from '../config/firebase';
import HomeworkTile from './HomeworkTile';
import SessionTile from './SessionTile';
import { partnerNoteDocIds, sortSessionsNewest } from '../utils/partnerLinks';

const dateLabel = (s) => {
  const d = s.date?.toDate ? s.date.toDate() : new Date(s.date || Date.now());
  return d.toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
};

/**
 * A counselor-added partner's view of ONE counselee: homework + progress and the session list, with the
 * counselor's per-session notes when the counselor allowed it. Read only — no check-offs, edits or
 * messages; firestore.rules refuse every write and everything else (Overall Summary, journals…).
 */
export default function PartnerReadView({ link, onBack }) {
  const [homework, setHomework] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [notes, setNotes] = useState({});
  const [openIds, setOpenIds] = useState([]);
  const base = `counselors/${link.counselorId}/counselees/${link.counseleeDocId}`;

  useEffect(() => {
    const u1 = onSnapshot(query(collection(db, `${base}/homework`)), (s) => setHomework(s.docs.map((d) => ({ id: d.id, ...d.data() }))),
      (e) => { console.error('partner homework:', e.code); setHomework([]); });
    const u2 = onSnapshot(query(collection(db, `${base}/sessions`), orderBy('date', 'desc')), (s) => setSessions(s.docs.map((d) => ({ id: d.id, ...d.data() }))),
      (e) => { console.error('partner sessions:', e.code); setSessions([]); });
    return () => { u1(); u2(); };
  }, [base]);

  // Notes: one get per session (private/s_<id>); never a collection read (that would include 'overall').
  const sessKey = sessions.map((s) => s.id).join(',');
  useEffect(() => {
    if (!link.notes) { setNotes({}); return undefined; }
    let live = true;
    (async () => {
      const out = {};
      for (const id of partnerNoteDocIds(sessions)) {
        try { const snap = await getDoc(doc(db, `${base}/private/${id}`)); if (snap.exists()) out[id.slice(2)] = snap.data().content || ''; } catch { /* not shared */ }
      }
      if (live) setNotes(out);
    })();
    return () => { live = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessKey, link.notes, base]);

  const ordered = sortSessionsNewest(sessions);
  return (
    <div className="dashboard">
      <header>
        <button className="back-btn" onClick={onBack}>&larr; Back</button>
        <h1>{link.counseleeName}</h1>
      </header>
      <main>
        <div className="accountability-view-header">
          <span className="accountability-badge partner-badge">Read only — partner</span>
          <span className="partner-from">Shared by {link.counselorName}</span>
        </div>
        <div className="b-dashboard-grid">
          <div className="b-dashboard-left">
            <HomeworkTile homework={homework} role="accountability" readOnly={true} />
          </div>
          <div className="b-dashboard-right">
            <div className="session-accordion-bar"><span className="session-accordion-title">Sessions ({ordered.length})</span></div>
            {!link.notes && <p className="partners-help">Session notes aren't shared with you.</p>}
            <div className="session-accordion">
              {ordered.length === 0 ? <p className="empty-list">No sessions yet.</p> : ordered.map((s) => (
                <SessionTile
                  key={s.id}
                  session={s}
                  readOnly
                  notesContent={notes[s.id] || ''}
                  isOpen={openIds.includes(s.id)}
                  onToggle={() => setOpenIds((p) => (p.includes(s.id) ? p.filter((x) => x !== s.id) : [...p, s.id]))}
                  hwCount={homework.filter((h) => h.sessionId === s.id).length}
                  dateLabel={dateLabel(s)}
                />
              ))}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}

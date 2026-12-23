import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { useIdleLogout } from '../hooks/useIdleLogout';
import { useMyIntake } from '../hooks/useMyIntake';
import { nextForm } from '../../api/_lib/intakeLogic.js';
import WaiverWizard from '../components/intake/WaiverWizard';
import PdiWizard from '../components/intake/PdiWizard';
import '../components/intake/intake.css';

function Message({ tag = 'Grace Community Church · Counseling', title, children, action, onAction, busy, check }) {
  return (
    <>
      <main><div className={`card${check ? ' done' : ''}`}>
        {check ? <div className="check">✓</div> : <p className="step-tag">{tag}</p>}
        <h1>{title}</h1>
        {children}
      </div></main>
      {action && <div className="nav"><div className="nav-inner end"><button className="btn primary" disabled={busy} onClick={onAction}>{action}</button></div></div>}
    </>
  );
}

/** /intake: the forms a counselor sent this person, waiver first. Never blocks homework. */
export default function IntakePage() {
  useIdleLogout();
  const navigate = useNavigate();
  const { user, userProfile, pendingCounselorInvite, acceptCounselorInvite } = useAuth();
  const { base, status, error } = useMyIntake(userProfile);
  // A finished form keeps its own "thank you" page up until they tap on, even though its status flipped.
  const [holding, setHolding] = useState(null);
  const [accept, setAccept] = useState({ busy: false, error: '' });
  const goHome = () => navigate('/');

  if (pendingCounselorInvite && !userProfile?.counselorId) {
    const who = pendingCounselorInvite.counselorName || 'A counselor';
    return (
      <div className="intake">
        <Message title={`${who} would like to be your counselor.`} action={accept.busy ? 'Accepting…' : 'Accept and continue'} busy={accept.busy}
          onAction={async () => {
            setAccept({ busy: true, error: '' });
            try { await acceptCounselorInvite(); setAccept({ busy: false, error: '' }); } catch (e) { setAccept({ busy: false, error: e.message }); }
          }}>
          <p className="lede">Accept to open the forms they sent. Your current homework and its history will be editable by your
            counselor, and they&apos;ll be able to see your journals and activity.</p>
          <p className="lede"><button className="link" onClick={goHome}>Not now</button></p>
          <p className="err">{accept.error}</p>
        </Message>
      </div>
    );
  }
  if (status === undefined) return <div className="loading">Loading...</div>;

  const form = holding || nextForm(status?.forms);
  const props = { base, status, user, profile: userProfile, hold: setHolding, onLeave: goHome };
  return (
    <div className="intake">
      {form === 'waiver' && <WaiverWizard {...props} />}
      {form === 'pdi' && <PdiWizard key={status.forms.pdi.sendId} {...props} />}
      {!form && (error
        ? <Message title="We couldn't open your forms." action="Try again" onAction={() => window.location.reload()}><p className="lede">Check your connection and try again. Nothing you saved is lost.</p></Message>
        : status?.forms
          ? <Message check title="You're all done." action="Go to my homework" onAction={goHome}><p className="lede">Your counselor has everything they sent you.</p></Message>
          : <Message title="Nothing to fill out right now." action="Go to my homework" onAction={goHome}><p className="lede">If you were expecting forms, ask your counselor to send them.</p></Message>)}
    </div>
  );
}

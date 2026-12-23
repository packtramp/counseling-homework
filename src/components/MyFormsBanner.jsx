import { useNavigate } from 'react-router-dom';
import { nextForm } from '../../api/_lib/intakeLogic.js';
import { useMyIntake } from '../hooks/useMyIntake';

/** On the person's own dashboard while something is unfinished. A nudge only: homework is never blocked. */
export default function MyFormsBanner({ userProfile }) {
  const navigate = useNavigate();
  const { status } = useMyIntake(userProfile);
  if (!nextForm(status?.forms)) return null;
  return (
    <button type="button" className="forms-row mine" onClick={() => navigate('/intake')}>
      <span className="forms-row-text"><strong>Your counselor sent you forms.</strong> Tap to fill them out.</span>
      <span className="forms-row-chevron" aria-hidden="true">›</span>
    </button>
  );
}

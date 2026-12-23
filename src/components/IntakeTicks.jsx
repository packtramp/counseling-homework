import { canSend, togglePdi } from '../../api/_lib/intakeLogic.js';

/** Waiver / Full PDI / Short PDI tick boxes. Full and Short are either/or. `forms` = what they already have. */
export default function IntakeTicks({ value, onChange, forms }) {
  const ok = canSend(forms);
  // An unfinished PDI can be switched to the other kind; say so, it isn't a second form.
  const swap = forms?.pdi && forms.pdi.state !== 'done' ? `Replaces the ${forms.pdi.kind === 'full' ? 'Full' : 'Short'} PDI they have now` : null;
  const row = (id, label, hint, checked, toggle) => (
    <label className={`intake-tick${ok[id] ? '' : ' off'}`}>
      <input type="checkbox" checked={checked} disabled={!ok[id]} onChange={toggle} />
      <span>{label}<small>{ok[id] ? hint : 'Already sent'}</small></span>
    </label>
  );
  return (
    <fieldset className="intake-ticks">
      {row('waiver', 'Waiver', 'Consent to Counsel, signed on their phone', value.waiver, () => onChange({ ...value, waiver: !value.waiver }))}
      {row('full', 'Full PDI', swap || 'All 6 steps, about 10 minutes', value.pdi === 'full', () => onChange(togglePdi(value, 'full')))}
      {row('short', 'Short PDI', swap || 'Their 3 main questions, about 3 minutes', value.pdi === 'short', () => onChange(togglePdi(value, 'short')))}
    </fieldset>
  );
}

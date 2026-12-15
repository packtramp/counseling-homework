// "End session" (12/15/26, Roby): one tap stamps the session's END time; the counselor can edit or clear it
// any time. Separate field `endedAt` on the session doc (the start stays in `date`). If the session has no
// duration yet, the tap also fills it from start -> end, rounded to the nearest choice in the duration list.
// Pure + tested (src/utils/__tests__/sessionEnd.test.js).

/** Minute values the duration picker offers (SessionTile DURATIONS, minus blank). */
export const DURATION_CHOICES = [30, 45, 60, 75, 90, 105, 120, 150, 180];

const toDate = (d) => (d?.toDate ? d.toDate() : d instanceof Date ? d : d ? new Date(d) : null);

/** Nearest duration choice (ties go up); null when the span isn't a plausible session (<= 0 or > 6 h). */
export function roundToDurationChoice(minutes) {
  if (!Number.isFinite(minutes) || minutes <= 0 || minutes > 360) return null;
  let best = DURATION_CHOICES[0];
  for (const c of DURATION_CHOICES) if (Math.abs(c - minutes) <= Math.abs(best - minutes)) best = c;
  return best;
}

/** The update for an End-session tap at `now`. */
export function endSessionPatch(session, now = new Date()) {
  const patch = { endedAt: now };
  const start = toDate(session?.date);
  if (!session?.duration && start) {
    const d = roundToDurationChoice((now.getTime() - start.getTime()) / 60000);
    if (d) patch.duration = d;
  }
  return patch;
}

/** <input type="datetime-local"> value in the device's time zone ('' for none). */
export function toLocalInputValue(d) {
  const x = toDate(d);
  if (!x || isNaN(x.getTime())) return '';
  const p = (n) => String(n).padStart(2, '0');
  return `${x.getFullYear()}-${p(x.getMonth() + 1)}-${p(x.getDate())}T${p(x.getHours())}:${p(x.getMinutes())}`;
}

/** "Ended 3:45 PM" (same day as the start) or "Ended Dec 15, 3:45 PM". '' when not ended. */
export function endedLabel(session) {
  const end = toDate(session?.endedAt);
  if (!end || isNaN(end.getTime())) return '';
  const start = toDate(session?.date);
  const sameDay = start && start.toDateString() === end.toDateString();
  const t = end.toLocaleString('en-US', sameDay ? { hour: 'numeric', minute: '2-digit' } : { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  return `Ended ${t}`;
}

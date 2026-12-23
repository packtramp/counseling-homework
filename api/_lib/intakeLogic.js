/**
 * Intake forms: the decisions, with no database or network in them (unit tested).
 * Shared by the server (api/_lib/intakeServer.js) and the counselor's screens.
 *
 * Where things live, all under counselors/{cid}/counselees/{ceid}/intake/ :
 *   status       server-written. What was sent, what is done, which emails went out.
 *   draft        the person's answers while they type. Only they can read or write it.
 *   progress     which step they are on ("3 of 6", or "2 of 3" for Short). They write it, the counselor reads it. No answers.
 *   pdi          the submitted answers. Server-written; nobody can edit it.
 *   waiver_<ref> a signed waiver. Server-written once; nobody can edit it.
 */
import { CONSENT_VERSION } from './consentText.js';
import { stepNames } from './intakeSchema.js';

export const DAY_MS = 24 * 60 * 60 * 1000;
export const REMIND_PERSON_DAYS = 3;
export const TELL_COUNSELOR_DAYS = 7;

/** Tidy what the tick boxes send. Full and Short are either/or: both at once is refused. */
export function readTicks(raw = {}) {
  const pdi = raw.pdi === 'full' || raw.pdi === 'short' ? raw.pdi : null;
  return { waiver: raw.waiver === true, pdi };
}
export const anyTicked = (t) => !!(t && (t.waiver || t.pdi));
/** Tap Full while Short is ticked: Short clears. Tap a ticked one again: neither. */
export const togglePdi = (ticks, kind) => ({ ...ticks, pdi: ticks.pdi === kind ? null : kind });

const isOut = (form) => !!form && form.state !== 'done';
/** Which boxes can still be ticked, given what this person already has. */
export function canSend(forms = {}) {
  const { waiver, pdi } = forms;
  return {
    waiver: !waiver || (waiver.state === 'done' && waiver.version !== CONSENT_VERSION),
    short: !pdi || (isOut(pdi) && pdi.kind !== 'short'),
    full: !pdi || pdi.kind !== 'full',
  };
}

/** Every waiver this person has signed so far, oldest first, once the current one is about to be replaced. */
const waiverHistory = (w) => (!w ? [] : [...(w.history || []), ...(w.docId ? [{ docId: w.docId, version: w.version, doneAt: w.doneAt }] : [])]);

/**
 * Work out the new `forms` map for a send. Throws a plain message if there is nothing new to send.
 * Short then Full later is allowed (their short answers stay filled in). While a PDI is unfinished
 * it can be switched between Short and Full.
 */
export function planSend(forms = {}, ticks, { sendId, at }) {
  const ok = canSend(forms);
  const next = { ...forms };
  let added = false;
  if (ticks.waiver && ok.waiver) {
    // Only a signed waiver can be sent again. Keep a pointer to it: a signed waiver is never lost.
    const history = waiverHistory(forms.waiver);
    next.waiver = { state: 'sent', version: CONSENT_VERSION, sendId, sentAt: at, ...(history.length && { history }) };
    added = true;
  }
  if (ticks.pdi && ok[ticks.pdi]) { next.pdi = { state: 'sent', kind: ticks.pdi, sendId, sentAt: at }; added = true; }
  if (!added) throw new Error('Those forms were already sent.');
  return next;
}

export const allDone = (forms = {}) => {
  const list = Object.values(forms).filter(Boolean);
  return list.length > 0 && list.every((f) => f.state === 'done');
};

/** What /intake opens next: the waiver first, then the questions. */
export function nextForm(forms = {}) {
  if (isOut(forms.waiver)) return 'waiver';
  if (isOut(forms.pdi)) return 'pdi';
  return null;
}

/**
 * Which email is due for one send. `send.notified` holds the ones already claimed, so each goes
 * out at most once per send. A new send starts a fresh record.
 */
export function dueEmails(status, nowMs) {
  const send = status?.send;
  if (!send) return [];
  const told = send.notified || {};
  if (allDone(status.forms)) return told.done ? [] : ['done'];
  const age = nowMs - send.atMs;
  const due = [];
  if (age >= REMIND_PERSON_DAYS * DAY_MS && !told.remind) due.push('remind');
  if (age >= TELL_COUNSELOR_DAYS * DAY_MS && !told.headsUp) due.push('headsUp');
  return due;
}

/** sent / started / done for each form, plus the short words for the counselor's "Forms" row. */
export function formStates(status, progress) {
  const { waiver, pdi } = status?.forms || {};
  const out = [];
  if (waiver) {
    const state = waiver.state === 'done' ? 'done' : progress?.waiverFor === waiver.sendId ? 'started' : 'sent';
    out.push({ id: 'waiver', name: 'Waiver', state, short: `Waiver ${state}`, form: waiver });
  }
  if (pdi) {
    const started = progress?.pdiFor === pdi.sendId;
    const state = pdi.state === 'done' ? 'done' : started ? 'started' : 'sent';
    const steps = stepNames(pdi.kind).length;
    const step = Math.min(steps, Math.max(1, Number(progress?.step) || 1));
    out.push({
      id: 'pdi', name: pdi.kind === 'short' ? 'Short PDI' : 'Full PDI', state, form: pdi,
      step: state === 'started' ? `${step} of ${steps}` : '',
      short: `PDI ${state === 'started' ? `${step} of ${steps}` : state}`,
    });
  }
  return out;
}
export const formsRowText = (status, progress) => formStates(status, progress).map((f) => f.short).join(', ') || 'none sent';

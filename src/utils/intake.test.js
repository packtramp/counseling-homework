import { describe, it, expect, vi } from 'vitest';
import { createHash } from 'node:crypto';
vi.mock('../config/firebase', () => ({ auth: {}, db: {} }));
import * as schema from '../../api/_lib/intakeSchema.js';
import { CONSENT_AGREEMENT, CONSENT_SECTIONS, CONSENT_VERSION } from '../../api/_lib/consentText.js';
import { DAY_MS, allDone, anyTicked, canSend, dueEmails, formStates, formsRowText, nextForm, planSend, readTicks, togglePdi } from '../../api/_lib/intakeLogic.js';
import { MAIL, escapeHtml } from '../../api/_lib/intakeMail.js';
import { safeNext } from './intakeApi';
import { buildPrintModel } from './intakePrint';

const { SECTIONS, applyAnswer, askedFields, cleanAnswers, missingRequired, resolve, sectionsFor, stepNames, submittedAnswers, visiblePages } = schema;
const ids = (kind, a) => askedFields(kind, a).map((x) => x.field.id);
const field = (id) => SECTIONS.flatMap((s) => s.fields).find((f) => f.id === id);
const STATUSES = ['Single', 'Dating', 'Married', 'Separated', 'Divorced', 'Widowed'];
const SPOUSE = ['spouseName', 'spouseWilling', 'spouseFavor', 'yearsMarried', 'howMet', 'mayContactSpouse', 'spousePrevMarried', 'everDivorceFiled'];

/** Answer everything on screen, the way a person would, until nothing required is left. */
function fillIn(kind, start = {}, pick = (f, opts) => opts[0]) {
  let a = { ...start };
  for (let i = 0; i < 20 && missingRequired(kind, a).length; i++) {
    for (const { field: f } of missingRequired(kind, a)) {
      const opts = resolve(f.options, a);
      a = applyAnswer(a, f, f.type === 'checkbox' ? [pick(f, opts)] : opts ? pick(f, opts) : f.type === 'number' ? '2' : `text for ${f.id}`);
    }
  }
  return a;
}

describe('PDI branching by marital status', () => {
  const rel = (marital, extra = {}) => ids('full', { marital, ...extra }).filter((id) => ['rel', 'spouse', 'spouse2'].includes(SECTIONS.find((s) => s.fields.some((f) => f.id === id)).page));

  it('Single: only "ever engaged", then its follow-ups', () => {
    expect(rel('Single')).toEqual(['everEngaged']);
    expect(rel('Single', { everEngaged: 'Yes' })).toEqual(['everEngaged', 'engagedWhen', 'engagedWhat', 'engagedCount']);
  });
  it('Dating: ever been + the person they are dating, no spouse questions', () => {
    expect(rel('Dating')).toEqual(['everBeen', 'partnerName', 'partnerWilling', 'partnerFavor']);
    expect(rel('Dating', { everBeen: ['Divorced', 'Widowed'] })).toEqual(expect.arrayContaining(['divorcedCount', 'widowedCount']));
  });
  it('Married: spouse questions; times married only after a past divorce or death', () => {
    expect(rel('Married')).toEqual(expect.arrayContaining(['everBeen', ...SPOUSE]));
    expect(rel('Married')).not.toContain('timesMarried');
    expect(rel('Married')).not.toContain('sepTimes');
    expect(rel('Married', { everBeen: ['Divorced'] })).toEqual(expect.arrayContaining(['divorcedWhen', 'timesMarried']));
    expect(rel('Married', { everBeen: ['Divorced'] })).not.toContain('divorcedCount');
  });
  it('Separated: spouse questions plus this separation, always', () => {
    expect(rel('Separated')).toEqual(expect.arrayContaining(['sepTimes', 'sepWhen', 'sepWhat', 'timesMarriedSep', 'livingTogether', ...SPOUSE]));
  });
  it.each(['Divorced', 'Widowed'])('%s: straight to when / what / times married', (m) => {
    expect(rel(m)).toEqual(['dwWhen', 'dwWhat', 'timesMarriedDW']);
    expect(resolve(field('dwWhen').label, { marital: m })).toMatch(m === 'Widowed' ? /pass away/ : /divorce/);
  });
  it('in-laws only for people who have been married', () => {
    for (const m of STATUSES) expect(ids('full', { marital: m }).includes('relInLaws')).toBe(!['Single', 'Dating'].includes(m));
  });
  it('"ever been" choices fit the status', () => {
    const opts = (m) => resolve(field('everBeen').options, { marital: m });
    expect(opts('Dating')).toContain('Engaged');
    expect(opts('Married')).toEqual(['Separated', 'Divorced', 'Widowed', 'None of these']);
    expect(opts('Separated')).toEqual(['Divorced', 'Widowed', 'None of these']);
  });
  it('changing status drops boxes the new status does not offer', () => {
    const before = { marital: 'Dating', everBeen: ['Engaged', 'Divorced'] };
    const after = applyAnswer(before, field('marital'), 'Married');
    expect(after.everBeen).toEqual(['Divorced']);
    expect(ids('full', after)).not.toContain('engagedWhen');
  });
  it('"None of these" and the others cancel each other', () => {
    const f = field('everBeen');
    expect(applyAnswer({ marital: 'Dating', everBeen: ['Divorced'] }, f, ['Divorced', 'None of these']).everBeen).toEqual(['None of these']);
    expect(applyAnswer({ marital: 'Dating', everBeen: ['None of these'] }, f, ['None of these', 'Widowed']).everBeen).toEqual(['Widowed']);
  });
});

describe('full and short', () => {
  it('has 6 steps or 3', () => {
    expect(stepNames('full')).toHaveLength(6);
    expect(stepNames('short')).toEqual(['Your details', 'What brings you here', 'Problem checklist (optional)']);
  });
  it('short = contact details, the 3 main questions, the checklist; nothing else, whatever was answered before', () => {
    for (const marital of [undefined, ...STATUSES]) {
      expect(visiblePages('short', { marital }).map((p) => [p.step, p.page])).toEqual([[0, 'you'], [1, 'issue'], [1, 'issue2'], [2, 'checklist']]);
      expect(ids('short', { marital, everBeen: ['Divorced'] })).toEqual(['name', 'phone', 'email', 'problem', 'doneAbout', 'wantUsToDo', 'checklist']);
    }
    expect(ids('short', { checklist: ['Other'] }).at(-1)).toBe('checklistOther');
  });
  it('short asks in the very words of full, and full never asks phone or email', () => {
    for (const s of sectionsFor('short')) for (const f of s.fields) {
      if (['phone', 'email'].includes(f.id)) expect(field(f.id)).toBeUndefined();
      else expect(f).toMatchObject({ label: field(f.id).label, type: field(f.id).type });
    }
    expect(field('problem').tall && sectionsFor('short')[1].fields[0].tall).toBe(true);
  });
  it('the checklist may be skipped in short, not in full', () => {
    const a = { name: 'T', phone: '1', email: 't@x.co', problem: 'p', doneAbout: 'd', wantUsToDo: 'w' };
    expect(missingRequired('short', a)).toEqual([]);
    expect(missingRequired('short', { ...a, checklist: ['Other'] })).toEqual([]);
    expect(missingRequired('short', {}).map((m) => m.field.id)).toEqual(Object.keys(a));
    expect(missingRequired('full', a).map((m) => m.field.id)).toContain('checklist');
    expect(buildPrintModel({ kind: 'short', answers: a })).toMatchObject({ bar: [], family: [], life: [], checked: [], flow: [{ items: [['problem', expect.any(String), 'p'], ['doneAbout', expect.any(String), 'd'], ['wantUsToDo', expect.any(String), 'w']] }] });
  });
  it('step numbers run 0..n-1 in order', () => {
    for (const kind of ['full', 'short']) {
      const steps = visiblePages(kind, { marital: 'Married' }).map((p) => p.step);
      expect(steps).toEqual([...steps].sort((a, b) => a - b));
      expect(new Set(steps).size).toBe(stepNames(kind).length);
    }
  });
  it.each(STATUSES)('%s can finish both, and every asked answer survives submit and print', (marital) => {
    for (const kind of ['full', 'short']) for (const pick of [(f, o) => o[0], (f, o) => o[o.length - 1]]) {
      const a = fillIn(kind, kind === 'full' ? { marital } : { checklist: ['Anger', 'Other'], checklistOther: 'more' }, (f, o) => pick(f, o));
      expect(missingRequired(kind, a)).toEqual([]);
      const sent = submittedAnswers(kind, cleanAnswers(a));
      expect(sent).toEqual(a);
      // phone and email print from the form itself, next to these
      const printed = JSON.stringify([buildPrintModel({ kind, answers: sent }), sent.phone, sent.email]);
      for (const [id, v] of Object.entries(sent)) for (const one of [].concat(v)) expect(printed, `${id} missing from print`).toContain(JSON.stringify(String(one)).slice(1, -1));
    }
  });
  it('lists skipped required questions, not optional ones', () => {
    const missing = missingRequired('full', { name: 'Test', occupation: '' }).map((m) => m.field.id);
    expect(missing).toContain('age');
    expect(missing).not.toContain('name');
    expect(missing).not.toContain('occupation');
    expect(missingRequired('short', { name: '   ' }).map((m) => m.field.id)).toContain('name');
  });
  it('keeps short answers when full is opened later', () => {
    const short = fillIn('short', { checklist: ['Anger'] });
    const stillMissing = missingRequired('full', short).map((m) => m.field.id);
    for (const id of Object.keys(short)) expect(stillMissing).not.toContain(id);
    expect(missingRequired('full', { ...short, marital: 'Married' }).map((m) => m.field.id)).toContain('spouseName');
  });
});

describe('what the server keeps', () => {
  it('drops unknown keys, wrong types and made-up choices', () => {
    expect(cleanAnswers({ name: 'T', hacked: 'x', age: { $gt: 1 }, sex: 'Robot', checklist: ['Anger', 'Nope', 'Anger', 7], problem: 'a'.repeat(9000) }))
      .toEqual({ name: 'T', checklist: ['Anger'], problem: 'a'.repeat(8000) });
    for (const junk of [null, 'x', 3, []]) expect(cleanAnswers(junk)).toEqual({});
  });
  it('does not submit leftovers from another branch', () => {
    const out = submittedAnswers('full', { marital: 'Single', spouseName: 'Old answer', everEngaged: 'No', engagedWhat: 'old' });
    expect(out).toEqual({ marital: 'Single', everEngaged: 'No' });
  });
  it('every section is on a page that belongs to a step', () => {
    for (const s of SECTIONS) expect(schema.STEP_OF[s.page]).toBeTypeOf('number');
  });
});

describe('tick boxes', () => {
  it('Full and Short are either/or', () => {
    let t = togglePdi({ waiver: true, pdi: null }, 'full');
    expect(t).toEqual({ waiver: true, pdi: 'full' });
    t = togglePdi(t, 'short'); expect(t.pdi).toBe('short');
    expect(togglePdi(t, 'short').pdi).toBe(null);
  });
  it('reads only real ticks', () => {
    expect(readTicks({ waiver: 'yes', pdi: 'both' })).toEqual({ waiver: false, pdi: null });
    expect(readTicks()).toEqual({ waiver: false, pdi: null });
    expect(anyTicked(readTicks({}))).toBe(false);
    expect(anyTicked({ waiver: true, pdi: null })).toBe(true);
  });
  const at = 'T', send = (forms, ticks, sendId = 's2') => planSend(forms, ticks, { sendId, at });
  it('short, then full later; full is final; nothing is sent twice', () => {
    const one = send({}, { waiver: true, pdi: 'short' }, 's1');
    expect(one.waiver).toMatchObject({ state: 'sent', version: CONSENT_VERSION, sendId: 's1' });
    expect(() => send(one, { waiver: true, pdi: 'short' })).toThrow('already sent');
    const signed = { waiver: { ...one.waiver, state: 'done' }, pdi: { ...one.pdi, state: 'done' } };
    expect(canSend(signed)).toEqual({ waiver: false, short: false, full: true });
    const two = send(signed, { waiver: false, pdi: 'full' });
    expect(two.pdi).toMatchObject({ kind: 'full', state: 'sent', sendId: 's2' });
    expect(two.waiver).toEqual(signed.waiver);
    expect(canSend({ pdi: { kind: 'full', state: 'done' } })).toMatchObject({ short: false, full: false });
  });
  it('sending full after short keeps a pointer to the submitted short one', () => {
    const forms = { pdi: { kind: 'short', state: 'done', sendId: 's1', doneAt: 'D1' } };
    const history = [{ docId: 'pdi', kind: 'short', doneAt: 'D1' }];
    const full = send(forms, { pdi: 'full' });
    expect(full.pdi).toEqual({ kind: 'full', state: 'sent', sendId: 's2', sentAt: at, history });
    expect(send(full, { pdi: 'short' }, 's3').pdi).toMatchObject({ kind: 'short', state: 'sent', history }); // switched before it was finished
    expect(send({ pdi: { kind: 'short', state: 'sent' } }, { pdi: 'full' }).pdi.history).toBeUndefined();   // nothing was submitted
  });
  it('a waiver signed on old wording can be sent again', () => {
    expect(canSend({ waiver: { state: 'done', version: 'old' } }).waiver).toBe(true);
    expect(canSend({ waiver: { state: 'sent', version: 'old' } }).waiver).toBe(false);
  });
  it('waiver comes first', () => {
    expect(nextForm({ waiver: { state: 'sent' }, pdi: { state: 'sent' } })).toBe('waiver');
    expect(nextForm({ waiver: { state: 'done' }, pdi: { state: 'sent' } })).toBe('pdi');
    expect(nextForm({ waiver: { state: 'done' } })).toBe(null);
    expect(nextForm()).toBe(null);
  });
});

describe('emails are due once', () => {
  const status = (days, forms, notified = {}) => [{ forms, send: { id: 's', atMs: 0, notified } }, days * DAY_MS];
  const open = { waiver: { state: 'done' }, pdi: { state: 'sent' } };
  const done = { waiver: { state: 'done' }, pdi: { state: 'done' } };
  it('only when ALL that was sent is done', () => {
    expect(allDone(open)).toBe(false); expect(allDone(done)).toBe(true); expect(allDone({})).toBe(false);
    expect(dueEmails(...status(1, open))).toEqual([]);
    expect(dueEmails(...status(1, done))).toEqual(['done']);
    expect(dueEmails(...status(9, done, { done: 1 }))).toEqual([]);
  });
  it('3 days for the person, 7 for the counselor, each once', () => {
    expect(dueEmails(...status(2.99, open))).toEqual([]);
    expect(dueEmails(...status(3, open))).toEqual(['remind']);
    expect(dueEmails(...status(6.99, open, { remind: 1 }))).toEqual([]);
    expect(dueEmails(...status(7, open, { remind: 1 }))).toEqual(['headsUp']);
    expect(dueEmails(...status(30, open, { remind: 1, headsUp: 1 }))).toEqual([]);
  });
  it('nothing sent, nothing due', () => { expect(dueEmails(null, 1)).toEqual([]); expect(dueEmails({ firstLogin: { waiting: true } }, 1)).toEqual([]); });
});

describe('the counselor\'s Forms row', () => {
  const forms = { waiver: { state: 'done', sendId: 'a' }, pdi: { state: 'sent', kind: 'full', sendId: 'a' } };
  it('says none / sent / step / done', () => {
    expect(formsRowText(null, null)).toBe('none sent');
    expect(formsRowText({ firstLogin: { waiting: true } })).toBe('none sent');
    expect(formsRowText({ forms }, null)).toBe('Waiver done, PDI sent');
    expect(formsRowText({ forms }, { pdiFor: 'a', step: 3 })).toBe('Waiver done, PDI 3 of 6');
    expect(formsRowText({ forms: { ...forms, pdi: { state: 'done', kind: 'short' } } })).toBe('Waiver done, PDI done');
  });
  it('counts a short PDI in its own 3 steps', () => {
    const short = { forms: { pdi: { state: 'sent', kind: 'short', sendId: 'a' } } };
    expect(formsRowText(short, { pdiFor: 'a', step: 2 })).toBe('PDI 2 of 3');
    expect(formStates(short, { pdiFor: 'a', step: 9 })[0]).toMatchObject({ name: 'Short PDI', step: '3 of 3' });
  });
  it('lists a submitted short PDI above the full one that is still out', () => {
    const pdi = { ...forms.pdi, history: [{ docId: 'pdi', kind: 'short', doneAt: 'D' }] };
    const say = (f, p, old) => formsRowText({ forms: { waiver: forms.waiver, pdi: f } }, p, old);
    expect(say(pdi)).toBe('Waiver done, Short PDI done, Full PDI sent');
    expect(say(pdi, { pdiFor: 'a', step: 2 })).toBe('Waiver done, Short PDI done, Full PDI 2 of 6');
    expect(say({ ...pdi, state: 'done' })).toBe('Waiver done, PDI done');
    // sent before the pointer existed: the submitted doc itself says so
    const old = { kind: 'short', submittedAt: 'D' };
    expect(say(forms.pdi, null, old)).toBe('Waiver done, Short PDI done, Full PDI sent');
    expect(formStates({ forms: { pdi } }, null, old).map((f) => [f.name, f.state])).toEqual([['Short PDI', 'done'], ['Full PDI', 'sent']]);
    expect(say({ ...forms.pdi, state: 'done' }, null, old)).toBe('Waiver done, PDI done');
  });
  it('ignores progress from an earlier send and silly step numbers', () => {
    expect(formsRowText({ forms }, { pdiFor: 'old', step: 5 })).toBe('Waiver done, PDI sent');
    expect(formStates({ forms }, { pdiFor: 'a', step: 99 })[1].step).toBe('6 of 6');
  });
});

describe('emails say who, never what', () => {
  it.each(Object.keys(MAIL))('%s', (kind) => {
    const { subject, html } = MAIL[kind]({ personName: 'Pat <b>Test</b>\r\nBcc: x', counselorName: 'Casey "Q"', counseleeDocId: 'abc', problem: 'SECRET' });
    expect(subject).not.toMatch(/[\r\n]/);
    expect(html).not.toContain('<b>Test');
    expect(html).not.toContain('SECRET');
    expect(html).toMatch(/href="https:\/\/counselinghomework\.com\/(intake|\?counselee=abc)"/);
  });
  it('escapes', () => expect(escapeHtml(`<a href="x">&'`)).toBe('&lt;a href=&quot;x&quot;&gt;&amp;&#39;'));
});

describe('sign-in return address', () => {
  it('allows only our own pages', () => {
    for (const ok of ['/intake', '/?counselee=abc123', '/intake/view/abc/waiver_1F']) expect(safeNext(ok)).toBe(ok);
    for (const bad of [null, '', '//evil.com', 'https://evil.com', '/intake/../x', '/\\evil.com', '/?counselee=a&x=//b', 'javascript:alert(1)', '/intake\n']) expect(safeNext(bad)).toBe('/');
  });
});

describe('consent wording', () => {
  it('is exactly the approved text (legal wording: change only with the church\'s approval, and bump the version)', () => {
    expect(CONSENT_SECTIONS).toHaveLength(10);
    const print = createHash('sha256').update(JSON.stringify([CONSENT_SECTIONS, CONSENT_AGREEMENT])).digest('hex');
    expect([CONSENT_VERSION, print]).toEqual(['GCC-2026-10-13', '59ab1e7aaa3f97a40ac17e78586fede9b4cccec1bdc90830ec1a633c3db5161d']);
  });
});

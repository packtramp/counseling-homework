import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
vi.mock('../config/firebase', () => ({ auth: {}, db: {} }));
vi.mock('firebase/firestore', () => import('../test/fakeFirestore.js'));
const { api } = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock('../utils/intakeApi', () => ({ intakeApi: api }));
import { release, resetStore, store } from '../test/fakeFirestore.js';
import { useIntakeDraft } from './useIntakeDraft';
import PdiWizard from '../components/intake/PdiWizard';
import { applyAnswer, missingRequired, resolve } from '../../api/_lib/intakeSchema.js';

const BASE = 'counselors/c/counselees/e/intake', DRAFT = `${BASE}/draft`;
const settle = (ms = 0) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const saved = () => store.docs[DRAFT];
/** One browser tab with the questions open. */
async function tab(name = 'Pat') {
  const { result, unmount } = renderHook(() => useIntakeDraft(BASE, { name }));
  await settle();
  return {
    get state() { return result.current.state; },
    get answers() { return result.current.draft.answers; },
    type: (change, page) => act(async () => { result.current.update({ answers: { ...result.current.draft.answers, ...change }, ...(page && { page }) }); }),
    goTo: (page) => act(async () => { result.current.update({ page }, true); }),
    save: () => result.current.save(),
    unmount,
  };
}
const watch = (promise) => { const w = { state: 'waiting' }; promise.then(() => { w.state = 'ok'; }, (e) => { w.state = 'failed'; w.error = e; }); return w; };

beforeEach(() => { vi.useFakeTimers(); resetStore(); api.mockReset().mockResolvedValue({}); window.scrollTo = () => {}; });
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('save() means the latest answers are really written', () => {
  beforeEach(() => { store.docs[DRAFT] = { answers: { name: 'Pat', problem: 'old' }, page: '' }; });

  it('waits for a write already on its way', async () => {
    const t = await tab(); store.hold = true;
    await t.type({ problem: 'new' }); await settle(900);        // autosave has started, not finished
    expect(store.writes).toBe(1);
    const w = watch(t.save()); await settle();
    expect(w.state).toBe('waiting');
    store.hold = false; release(); await settle();
    expect(w.state).toBe('ok');
    expect(saved().answers.problem).toBe('new');
  });
  it('an answer typed during that write is written too, before save() finishes', async () => {
    const t = await tab(); store.hold = true;
    await t.type({ problem: 'one' }); await settle(900);
    await t.type({ problem: 'two' });
    const w = watch(t.save()); await settle();
    release(); await settle();
    expect(w.state).toBe('waiting');
    release(); await settle();
    expect(w.state).toBe('ok');
    expect(saved().answers.problem).toBe('two');
  });
  it('a failed write fails save(), and the answers go out on the next try', async () => {
    const t = await tab(); store.hold = true;
    await t.type({ problem: 'new' }); await settle(900);
    const w = watch(t.save()); store.fail = 'permission-denied'; store.hold = false;
    release(); await settle();
    expect(w.state).toBe('failed');
    expect(t.state).toBe('offline');
    store.fail = null; await settle(6000);
    expect(t.state).toBe('saved');
    expect(saved().answers.problem).toBe('new');
  });
  it('says "slow" after 8 seconds without starting a second write, and recovers when it lands', async () => {
    const t = await tab(); store.hold = true;
    await t.type({ problem: 'new' }); await settle(900);
    const w = watch(t.save()); await settle(8100);
    expect(w.error?.message).toBe('slow');
    await settle(20000);
    expect(store.writes).toBe(1);
    store.hold = false; release(); await settle();
    expect(t.state).toBe('saved');
  });
});

describe('two tabs', () => {
  it('a stale tab does not wipe answers typed in the other one', async () => {
    store.docs[DRAFT] = { answers: { name: 'Pat', problem: 'old', age: '30' }, page: '' };
    const a = await tab(), b = await tab();
    await a.type({ problem: 'typed in tab A' }); await settle(900);
    await b.type({ age: '31' }); await settle(900);
    expect(saved().answers).toEqual({ name: 'Pat', problem: 'typed in tab A', age: '31' });
    await b.goTo('s1:issue'); await settle();
    expect(saved()).toMatchObject({ page: 's1:issue', answers: { problem: 'typed in tab A' } });
  });
  it('not even when both opened before anything was ever saved', async () => {
    const a = await tab(), b = await tab();
    await a.type({ name: 'Patricia', problem: 'typed in tab A' }); await settle(900);
    await b.goTo('s1:you'); await b.type({ age: '31' }); await settle(900);
    expect(saved().answers).toEqual({ name: 'Patricia', problem: 'typed in tab A', age: '31' });
  });
  it('the first save of a brand new draft has every part the rules ask for', async () => {
    const a = await tab(''); await a.goTo('s1:you'); await settle();
    expect(saved()).toEqual({ answers: {}, page: 's1:you', updatedAt: 'now' });
    const b = await tab('Pat'); await b.save();          // the name filled in for them counts as an answer
    expect(saved().answers).toEqual({ name: 'Pat' });
  });
});

describe('Submit', () => {
  const status = { prefill: { name: 'Pat', phone: '5555550100', email: 'pat@example.com' }, forms: { pdi: { kind: 'short', sendId: 's1', state: 'sent' } } };
  const full = () => {
    let a = { name: 'Pat', marital: 'Single' };
    for (let i = 0; i < 20 && missingRequired('short', a).length; i++) for (const { field: f } of missingRequired('short', a)) {
      const o = resolve(f.options, a); a = applyAnswer(a, f, f.type === 'checkbox' ? [o[0]] : o ? o[0] : '2');
    }
    return a;
  };
  const openReview = async () => {
    store.docs[DRAFT] = { answers: full(), page: 's1:issue' };
    render(<PdiWizard base={BASE} status={status} hold={() => {}} onLeave={() => {}} />);
    await settle();
    fireEvent.click(screen.getByText('Pick up where I left off')); await settle();
  };
  const toReview = async () => { for (let i = 0; i < 9 && !screen.queryByText('Submit'); i++) { fireEvent.click(screen.getByText('Continue')); await act(async () => {}); } };

  it('holds until the last autosave has landed', async () => {
    await openReview(); store.hold = true;
    fireEvent.change(document.querySelector('textarea'), { target: { value: 'my latest words' } });
    await toReview(); await settle(10);
    fireEvent.click(screen.getByText('Submit')); await settle(10);
    expect(api).not.toHaveBeenCalled();
    store.hold = false; while (store.gates.length) { release(); await settle(10); }
    expect(api).toHaveBeenCalledWith('intake-submit');
    expect(JSON.stringify(saved().answers)).toContain('my latest words');
  });
  it('opens a Short draft begun under the old questions, fills in phone and email, and keeps the extra answers', async () => {
    store.docs[DRAFT] = { answers: { name: 'Pat', age: '40', marital: 'Married', problem: 'p', doneAbout: 'd', wantUsToDo: 'w' }, page: 's1:you' };
    render(<PdiWizard base={BASE} status={status} hold={() => {}} onLeave={() => {}} />);
    await settle();
    expect(screen.getByText('3 short steps, about 3 minutes.')).toBeTruthy();
    fireEvent.click(screen.getByText('Pick up where I left off')); await settle();
    expect([...document.querySelectorAll('.q input')].map((x) => [x.id, x.value])).toEqual([['name', 'Pat'], ['phone', '5555550100'], ['email', 'pat@example.com']]);
    await toReview();
    expect(document.querySelector('.skipped')).toBeNull();
    fireEvent.click(screen.getByText('Submit')); await settle(10);
    expect(api).toHaveBeenCalledWith('intake-submit');
    expect(saved().answers).toEqual({ name: 'Pat', phone: '5555550100', email: 'pat@example.com', age: '40', marital: 'Married', problem: 'p', doneAbout: 'd', wantUsToDo: 'w' });
  });
  it('does not submit when the save failed, and says so plainly', async () => {
    await openReview(); store.fail = 'PERMISSION_DENIED: raw words';
    fireEvent.change(document.querySelector('textarea'), { target: { value: 'my latest words' } });
    await toReview();
    fireEvent.click(screen.getByText('Submit')); await settle(10);
    expect(api).not.toHaveBeenCalled();
    expect(screen.getByText(/Your answers haven't saved yet/)).toBeTruthy();
  });
});

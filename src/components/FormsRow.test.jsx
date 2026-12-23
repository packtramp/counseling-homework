import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
const { api, go } = vi.hoisted(() => ({ api: vi.fn(), go: vi.fn() }));
vi.mock('../config/firebase', () => ({ auth: {}, db: {} }));
vi.mock('firebase/firestore', () => import('../test/fakeFirestore.js'));
vi.mock('react-router-dom', () => ({ useNavigate: () => go }));
vi.mock('../utils/intakeApi', () => ({ intakeApi: api, shortDate: (d) => d }));
import { resetStore, store } from '../test/fakeFirestore.js';
import FormsRow from './FormsRow';

const show = (counselee, forms) => {
  store.docs['counselors/c/counselees/e/intake/status'] = forms && { forms };
  render(<FormsRow counselorId="c" counselee={{ id: 'e', name: 'Pat', ...counselee }} />);
  fireEvent.click(screen.getByRole('button', { name: /Forms:/ }));
};
beforeEach(() => { resetStore(); api.mockReset(); go.mockReset(); });
afterEach(cleanup);

describe('Forms sheet', () => {
  it('opens every earlier signed waiver, also while a newer one waits to be signed', () => {
    show({ uid: 'p' }, { waiver: { state: 'sent', sentAt: 'Dec 20', history: [{ docId: 'waiver_A', doneAt: 'Oct 1' }, { docId: 'waiver_B', doneAt: 'Nov 1' }] } });
    expect(screen.getAllByText(/Signed earlier/).map((x) => x.textContent)).toEqual(['Signed earlier, Nov 1', 'Signed earlier, Oct 1']);
    fireEvent.click(screen.getAllByRole('button', { name: 'Open' })[1]);
    expect(go).toHaveBeenCalledWith('/intake/view/e/waiver_A');
  });
  const shortThenFull = async () => {
    await screen.findByRole('button', { name: /Forms: Short PDI done, Full PDI sent/ });
    expect([...document.querySelectorAll('.forms-item')].map((x) => x.querySelector('.forms-item-top').textContent)).toEqual(['Short PDIdone', 'Full PDIsent']);
    expect(screen.getByText('Done Dec 23')).toBeTruthy();
    expect(screen.queryByText(/Signed earlier/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));
    expect(go).toHaveBeenLastCalledWith('/intake/view/e/pdi');
    fireEvent.click(screen.getByRole('button', { name: 'Print' }));
    expect(go).toHaveBeenLastCalledWith('/intake/view/e/pdi?print=1');
  };
  it('a submitted Short PDI still opens and prints while Full is out', async () => {
    const pdi = { kind: 'full', state: 'sent', sendId: 's2', sentAt: 'Dec 24', history: [{ docId: 'pdi', kind: 'short', doneAt: 'Dec 23' }] };
    show({ uid: 'p' }, { pdi });
    await shortThenFull();
  });
  it('also when Full was sent before the pointer was kept', async () => {
    store.docs['counselors/c/counselees/e/intake/pdi'] = { kind: 'short', submittedAt: 'Dec 23' };
    const pdi = { kind: 'full', state: 'sent', sendId: 's2', sentAt: 'Dec 24' };
    show({ uid: 'p' }, { pdi });
    await shortThenFull();
  });
  it('after Full is in, both open, each from its own copy', () => {
    show({ uid: 'p' }, { pdi: { kind: 'full', state: 'done', doneAt: 'Dec 25', history: [{ docId: 'pdi_A', kind: 'short', doneAt: 'Dec 23' }] } });
    const open = screen.getAllByRole('button', { name: 'Open' });
    open.forEach((b) => fireEvent.click(b));
    expect(go.mock.calls.map(([to]) => to)).toEqual(['/intake/view/e/pdi_A', '/intake/view/e/pdi']);
  });
  it('says the email waits for Accept when the invite has not been accepted', async () => {
    api.mockResolvedValue({ success: true, emailed: false, waiting: true });
    show({ invitePending: true });
    fireEvent.click(screen.getByLabelText(/Waiver/)); fireEvent.click(screen.getByRole('button', { name: 'Send forms' }));
    expect(await screen.findByText('Ready. Pat gets an email with the link once they accept your invite.')).toBeTruthy();
  });
});

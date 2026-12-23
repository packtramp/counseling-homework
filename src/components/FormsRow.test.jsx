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
  it('says the email waits for Accept when the invite has not been accepted', async () => {
    api.mockResolvedValue({ success: true, emailed: false, waiting: true });
    show({ invitePending: true });
    fireEvent.click(screen.getByLabelText(/Waiver/)); fireEvent.click(screen.getByRole('button', { name: 'Send forms' }));
    expect(await screen.findByText('Ready. Pat gets an email with the link once they accept your invite.')).toBeTruthy();
  });
});

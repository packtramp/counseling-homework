import { describe, it, expect } from 'vitest';
import { emailKey, isLikelyEmail, shouldPromptExistingUser, carryFields, copySelfData } from './counselorInvite.js';

describe('emailKey / isLikelyEmail', () => {
  it('lowercases, trims and swaps dots like the existing counseleeLinks keys', () => {
    expect(emailKey(' Patty.Dorsett2012@Gmail.com ')).toBe('patty_dorsett2012@gmail_com');
  });
  it('spots an email-shaped string', () => {
    expect(isLikelyEmail('a@b.co')).toBe(true);
    expect(isLikelyEmail('a@b')).toBe(false);
    expect(isLikelyEmail('')).toBe(false);
  });
});

describe('shouldPromptExistingUser', () => {
  const link = { counselorId: 'roby', counseleeDocId: 'rec1', invitedAt: 123 };
  it('prompts a self-managed user who was sent an invite', () => {
    expect(shouldPromptExistingUser(link, 'patty', {})).toBe(true);
  });
  it('ignores old links without invitedAt (no surprise nags)', () => {
    expect(shouldPromptExistingUser({ counselorId: 'roby', counseleeDocId: 'rec1' }, 'patty', {})).toBe(false);
  });
  it('never prompts someone who already has a counselor', () => {
    expect(shouldPromptExistingUser(link, 'patty', { counselorId: 'other' })).toBe(false);
  });
  it('never prompts a counselor about their own link', () => {
    expect(shouldPromptExistingUser({ ...link, counselorId: 'patty' }, 'patty', {})).toBe(false);
  });
  it('no link, no prompt', () => {
    expect(shouldPromptExistingUser(null, 'patty', {})).toBe(false);
  });
});

describe('carryFields', () => {
  it('keeps their real streak and settings over the fresh record defaults', () => {
    const out = carryFields(
      { currentStreak: 12, timezone: 'America/Chicago', emailReminders: true, name: 'X' },
      { currentStreak: 0, emailReminders: false }
    );
    expect(out).toEqual({ currentStreak: 12, timezone: 'America/Chicago' });
  });
});

// Tiny in-memory Firestore stand-in: just enough for copySelfData.
function fakeDb(seed) {
  const store = new Map(Object.entries(seed)); // path -> data
  const docRef = (path) => ({
    path,
    id: path.split('/').pop(),
    get: async () => ({ exists: store.has(path), data: () => store.get(path) }),
    set: async (data, opts) => { store.set(path, opts?.merge ? { ...(store.get(path) || {}), ...data } : { ...data }); },
    collection: (name) => colRef(`${path}/${name}`),
    listCollections: async () => {
      const names = new Set();
      for (const p of store.keys()) {
        if (p.startsWith(path + '/')) {
          const rest = p.slice(path.length + 1).split('/');
          if (rest.length >= 2) names.add(rest[0]);
        }
      }
      return [...names].map((n) => colRef(`${path}/${n}`));
    },
  });
  const colRef = (path) => ({
    id: path.split('/').pop(),
    doc: (id) => docRef(`${path}/${id}`),
    get: async () => ({
      docs: [...store.keys()]
        .filter((p) => p.startsWith(path + '/') && p.slice(path.length + 1).split('/').length === 1)
        .map((p) => ({ id: p.split('/').pop(), ref: docRef(p), data: () => store.get(p) })),
    }),
  });
  return { store, doc: docRef };
}

describe('copySelfData', () => {
  const SELF = 'counselors/patty/counselees/patty';
  const DEST = 'counselors/roby/counselees/rec1';
  const seed = () => ({
    [SELF]: { name: 'Patty', currentStreak: 4, timezone: 'America/Chicago' },
    [`${SELF}/homework/h1`]: { title: 'Read Psalms', completions: [1, 2, 3] },
    [`${SELF}/homework/h2`]: { title: 'Pray', completions: [] },
    [`${SELF}/activityLog/a1`]: { action: 'homework_completed' },
    [`${SELF}/journals/j1`]: { text: 'entry' },
    [`${SELF}/journals/j1/comments/c1`]: { text: 'nested' },
    [DEST]: { name: 'Patty Dorsett', currentStreak: 0 },
  });

  it('copies homework WITH its check-off history, plus every other subcollection', async () => {
    const db = fakeDb(seed());
    const r = await copySelfData(db, 'patty', DEST);
    expect(r.copied).toBe(5);
    expect(db.store.get(`${DEST}/homework/h1`)).toEqual({ title: 'Read Psalms', completions: [1, 2, 3] });
    expect(db.store.get(`${DEST}/activityLog/a1`)).toBeTruthy();
    expect(db.store.get(`${DEST}/journals/j1/comments/c1`)).toEqual({ text: 'nested' });
    expect(db.store.get(DEST).currentStreak).toBe(4);
  });

  it('leaves the originals in place as a backup and stamps migratedTo', async () => {
    const db = fakeDb(seed());
    await copySelfData(db, 'patty', DEST);
    expect(db.store.get(`${SELF}/homework/h1`)).toBeTruthy();
    expect(db.store.get(SELF).migratedTo).toBe(DEST);
  });

  it('a second Accept never double-copies', async () => {
    const db = fakeDb(seed());
    await copySelfData(db, 'patty', DEST);
    const again = await copySelfData(db, 'patty', DEST);
    expect(again).toEqual({ skipped: 'already-migrated', copied: 0 });
  });

  it('brand-new user with no self record: nothing to copy, no error', async () => {
    const db = fakeDb({ [DEST]: {} });
    expect(await copySelfData(db, 'newbie', DEST)).toEqual({ skipped: 'no-self-record', copied: 0 });
  });
});

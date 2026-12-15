// Counselor-added READ-ONLY partners (12/15) — the pure link helpers. Rules side: test/rules/partners.rules.test.js
import { describe, it, expect } from 'vitest';
import { emailKey, activeLinkId, pendingLinkId, buildActiveLink, buildPendingLink, linksForCounselee, isPendingLink, canLinkUser, partnerNoteDocIds, sortSessionsNewest, ACTIVE_KEYS, PENDING_KEYS } from '../partnerLinks';

const counselee = { id: 'ce1', name: 'Test Counselee' };
const reader = { uid: 'r1', name: 'Pat Partner', email: ' Robdorsett+Pat@Gmail.com ' };

describe('partner link ids', () => {
  it('active = reader_counselor_counselee; pending = pending_counselor_counselee_emailKey', () => {
    expect(activeLinkId('r1', 'c1', 'ce1')).toBe('r1_c1_ce1');
    expect(emailKey(' A.B@Gmail.com ')).toBe('a_b@gmail_com');
    expect(pendingLinkId('c1', 'ce1', 'A.B@gmail.com')).toBe('pending_c1_ce1_a_b@gmail_com');
  });
});

describe('buildActiveLink', () => {
  it('builds the exact doc the rules accept (fields + id), email normalised, notes on by default', () => {
    const l = buildActiveLink({ reader, counselorId: 'c1', counselorName: 'Roby', counselee });
    expect(l.id).toBe('r1_c1_ce1');
    expect(l.data).toEqual({ readerUid: 'r1', readerName: 'Pat Partner', readerEmail: 'robdorsett+pat@gmail.com', counselorId: 'c1', counselorName: 'Roby', counseleeDocId: 'ce1', counseleeName: 'Test Counselee', notes: true });
    expect(Object.keys(l.data).every((k) => ACTIVE_KEYS.includes(k))).toBe(true);
  });
  it('notes only when explicitly true', () => {
    expect(buildActiveLink({ reader, counselorId: 'c1', counselee, notes: false }).data.notes).toBe(false);
    expect(buildActiveLink({ reader, counselorId: 'c1', counselee, notes: 'yes' }).data.notes).toBe(false);
  });
  it('refuses no account, yourself, the counselee themselves', () => {
    expect(() => buildActiveLink({ reader: { email: 'x@y.z' }, counselorId: 'c1', counselee })).toThrow(/No account/);
    expect(() => buildActiveLink({ reader: { uid: 'c1', email: 'x@y.z' }, counselorId: 'c1', counselee })).toThrow(/yourself/);
    expect(() => buildActiveLink({ reader: { uid: 'u9', email: 'x@y.z' }, counselorId: 'c1', counselee: { ...counselee, uid: 'u9' } })).toThrow(/own account/);
  });
  it('clips long names', () => {
    const l = buildActiveLink({ reader: { ...reader, name: 'x'.repeat(500) }, counselorId: 'c1', counselee });
    expect(l.data.readerName.length).toBe(120);
  });
});

describe('buildPendingLink', () => {
  it('has no readerUid (grants nothing) and the rules-checked id', () => {
    const p = buildPendingLink({ email: 'New.Person@Gmail.com', name: 'New Person', counselorId: 'c1', counselorName: 'Roby', counselee });
    expect(p.id).toBe('pending_c1_ce1_new_person@gmail_com');
    expect(p.data.readerUid).toBeUndefined();
    expect(p.data.readerEmail).toBe('new.person@gmail.com');
    expect(Object.keys(p.data).every((k) => PENDING_KEYS.includes(k))).toBe(true);
    expect(isPendingLink(p.data)).toBe(true);
  });
  it('refuses a bad email', () => {
    expect(() => buildPendingLink({ email: 'nope', counselorId: 'c1', counselee })).toThrow(/valid email/);
  });
});

describe('panel + view helpers', () => {
  it('lists one counselee: active by name, then pending', () => {
    const links = [
      { id: 'p', readerName: 'Aaron', counseleeDocId: 'ce1' },
      { id: 'b', readerUid: 'u2', readerName: 'Zed', counseleeDocId: 'ce1' },
      { id: 'a', readerUid: 'u1', readerName: 'Bea', counseleeDocId: 'ce1' },
      { id: 'o', readerUid: 'u3', readerName: 'Other', counseleeDocId: 'ce2' },
    ];
    expect(linksForCounselee(links, 'ce1').map((l) => l.id)).toEqual(['a', 'b', 'p']);
  });
  it('only approved accounts can be linked (public signups start approved:false)', () => {
    expect(canLinkUser({ approved: false })).toBe(false);
    expect(canLinkUser({ approved: true })).toBe(true);
    expect(canLinkUser({})).toBe(true);
    expect(canLinkUser(null)).toBe(false);
  });
  it("note doc ids are per session (s_<id>), never 'overall'", () => {
    expect(partnerNoteDocIds([{ id: 'a' }, { id: 'b' }])).toEqual(['s_a', 's_b']);
    expect(partnerNoteDocIds([{ id: 'a' }])).not.toContain('overall');
  });
  it('sorts sessions newest first across Timestamp / Date / string', () => {
    const ts = (iso) => ({ toDate: () => new Date(iso) });
    const out = sortSessionsNewest([{ id: 'old', date: '2026-01-01' }, { id: 'new', date: ts('2026-12-01') }, { id: 'mid', date: new Date('2026-06-01') }]);
    expect(out.map((s) => s.id)).toEqual(['new', 'mid', 'old']);
  });
});

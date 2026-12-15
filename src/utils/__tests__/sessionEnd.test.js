import { describe, it, expect } from 'vitest';
import { roundToDurationChoice, endSessionPatch, toLocalInputValue, endedLabel } from '../sessionEnd';

const at = (h, m) => new Date(2026, 11, 15, h, m);   // local time
const ts = (d) => ({ toDate: () => d });

describe('End session', () => {
  it('stamps endedAt = now', () => {
    const now = at(15, 45);
    expect(endSessionPatch({ date: ts(at(14, 0)), duration: 60 }, now)).toEqual({ endedAt: now });
  });
  it('fills a blank duration from start -> end, rounded to a picker choice', () => {
    expect(endSessionPatch({ date: ts(at(14, 0)) }, at(14, 52)).duration).toBe(45);
    expect(endSessionPatch({ date: ts(at(14, 0)) }, at(14, 54)).duration).toBe(60);
    expect(endSessionPatch({ date: at(14, 0), duration: null }, at(15, 40)).duration).toBe(105);
  });
  it('never overwrites a duration already set; skips silly spans', () => {
    expect(endSessionPatch({ date: ts(at(14, 0)), duration: 90 }, at(14, 30)).duration).toBeUndefined();
    expect(endSessionPatch({ date: ts(at(16, 0)) }, at(15, 0)).duration).toBeUndefined();          // ended before start
    expect(endSessionPatch({ date: ts(new Date(2026, 11, 1)) }, at(15, 0)).duration).toBeUndefined(); // days later
    expect(endSessionPatch({}, at(15, 0))).toEqual({ endedAt: at(15, 0) });
  });
  it('rounds to the nearest choice', () => {
    expect(roundToDurationChoice(10)).toBe(30);
    expect(roundToDurationChoice(67)).toBe(60);
    expect(roundToDurationChoice(68)).toBe(75);
    expect(roundToDurationChoice(400)).toBeNull();
    expect(roundToDurationChoice(0)).toBeNull();
  });
  it('editable value + label', () => {
    expect(toLocalInputValue(at(9, 5))).toBe('2026-12-15T09:05');
    expect(toLocalInputValue(null)).toBe('');
    expect(endedLabel({ date: ts(at(14, 0)), endedAt: ts(at(15, 45)) })).toBe('Ended 3:45 PM');
    expect(endedLabel({ date: ts(new Date(2026, 11, 14, 14, 0)), endedAt: ts(at(15, 45)) })).toBe('Ended Dec 15, 3:45 PM');
    expect(endedLabel({ date: ts(at(14, 0)) })).toBe('');
  });
});

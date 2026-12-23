// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { hasInk } from '../../api/_lib/signaturePng.js';
import { makePng, squiggle } from '../test/png.js';

describe('is there really a signature in the picture?', () => {
  it.each([0, 1, 2, 3, 4])('reads ink with PNG row filter %i, with and without transparency', (filter) => {
    for (const channels of [3, 4]) {
      expect(hasInk(makePng({ ink: squiggle, filter, channels }))).toBe(true);
      expect(hasInk(makePng({ filter, channels }))).toBe(false);
    }
  });
  it('a small set of initials counts', () => expect(hasInk(makePng({ ink: (x, y) => x > 20 && x < 40 && Math.abs(y - x) < 2 }))).toBe(true));
  it('a blank, see-through, or barely touched box does not', () => {
    expect(hasInk(makePng())).toBe(false);
    expect(hasInk(makePng({ paper: [0, 0, 0, 0] }))).toBe(false);
    expect(hasInk(makePng({ ink: (x, y) => x > 50 && x < 54 && y > 50 && y < 54 }))).toBe(false);
  });
  it('a solid dark rectangle is not a signature', () => expect(hasInk(makePng({ ink: () => true }))).toBe(false));
  it('junk, cut-off files and lies about the size are refused, not crashed on', () => {
    const good = makePng({ ink: squiggle });
    for (const bad of ['', 'data:image/png;base64,iVBORw0KGgo=', 'data:image/svg+xml;base64,AAAA', `${good.slice(0, 300)}`, good.replace('png', 'gif'), null, 5,
      makePng({ ink: squiggle, claim: { width: 60000, height: 60000 } }), makePng({ ink: squiggle, claim: { height: 10 } }), makePng({ ink: squiggle, claim: { width: 0 } })]) expect(hasInk(bad)).toBe(false);
  });
});

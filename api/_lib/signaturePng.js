import { Buffer } from 'node:buffer';
import { inflateSync } from 'node:zlib';

/**
 * Is there ink in this signature picture? Opens the PNG and counts dark dots, so an empty box is refused
 * even when the browser's own check is skipped. It cannot tell a real signature from a scribble.
 * Reads what a browser canvas produces (8-bit RGB or RGBA, not interlaced); anything else is "no".
 */
const MAX_DOTS = 4_000_000;    // the box is about 600 x 180, doubled for sharp screens
const MIN_INK = 30;            // a tap that slipped leaves about 10 dark dots, short initials a few hundred
const MIN_REACH = 10;          // and the ink has to go somewhere
const HEAD = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

export function hasInk(dataUrl) {
  try {
    const m = /^data:image\/png;base64,([A-Za-z0-9+/]+=*)$/.exec(String(dataUrl ?? ''));
    if (!m) return false;
    const png = Buffer.from(m[1], 'base64');
    if (!png.subarray(0, 8).equals(HEAD) || png.toString('latin1', 12, 16) !== 'IHDR') return false;
    const width = png.readUInt32BE(16), height = png.readUInt32BE(20);
    const size = { 2: 3, 6: 4 }[png[25]];                       // bytes per dot
    if (!width || !height || width * height > MAX_DOTS || png[24] !== 8 || !size || png[28] !== 0) return false;

    const parts = [];
    for (let at = 8; at + 12 <= png.length;) {
      const length = png.readUInt32BE(at), type = png.toString('latin1', at + 4, at + 8);
      if (type === 'IDAT') parts.push(png.subarray(at + 8, at + 8 + length));
      if (type === 'IEND') break;
      at += length + 12;
    }
    const row = width * size, total = (row + 1) * height;
    const raw = inflateSync(Buffer.concat(parts), { maxOutputLength: total });   // never unpacks more than the size it claims
    if (raw.length !== total) return false;

    let above = Buffer.alloc(row), ink = 0, left = width, right = -1, top = height, bottom = -1;
    for (let y = 0; y < height; y++) {
      const filter = raw[y * (row + 1)], line = raw.subarray(y * (row + 1) + 1, (y + 1) * (row + 1));
      if (filter > 4) return false;
      for (let i = 0; filter && i < row; i++) {                 // undo the PNG row filter
        const a = i >= size ? line[i - size] : 0, b = above[i], c = i >= size ? above[i - size] : 0;
        line[i] += filter === 1 ? a : filter === 2 ? b : filter === 3 ? (a + b) >> 1 : paeth(a, b, c);
      }
      for (let x = 0; x < width; x++) {
        const i = x * size;
        if ((size === 4 && line[i + 3] < 128) || line[i] + line[i + 1] + line[i + 2] > 384) continue;
        ink++;
        if (x < left) left = x;
        if (x > right) right = x;
        if (y < top) top = y;
        bottom = y;
      }
      above = line;
    }
    return ink >= MIN_INK && ink < (width * height) / 2 && Math.max(right - left, bottom - top) >= MIN_REACH;
  } catch { return false; }      // cut off, corrupt, or bigger than it says
}

function paeth(a, b, c) {
  const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

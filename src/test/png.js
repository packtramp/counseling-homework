// Make small PNGs like the signature box does (white paper, dark ink), for tests.
import { crc32, deflateSync } from 'node:zlib';

const chunk = (type, data) => {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0); body.copy(out, 4); out.writeUInt32BE(crc32(body) >>> 0, body.length + 4);
  return out;
};
/** ink(x, y) -> true for a dark dot. `filter` = PNG row filter 0-4, `channels` = 3 or 4. */
export function makePng({ width = 300, height = 120, ink = () => false, filter = 0, channels = 4, paper = [255, 255, 255, 255], claim = {} } = {}) {
  const row = width * channels, px = Buffer.alloc(row * height), raw = Buffer.alloc((row + 1) * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const c = ink(x, y) ? [17, 17, 17, 255] : paper;
    for (let k = 0; k < channels; k++) px[y * row + x * channels + k] = c[k];
  }
  for (let y = 0; y < height; y++) {
    raw[y * (row + 1)] = filter;
    for (let i = 0; i < row; i++) {
      const a = i >= channels ? px[y * row + i - channels] : 0, b = y ? px[(y - 1) * row + i] : 0, c = y && i >= channels ? px[(y - 1) * row + i - channels] : 0;
      const p = a + b - c, near = [a, b, c].reduce((m, v) => (Math.abs(p - v) < Math.abs(p - m) ? v : m), a);
      raw[y * (row + 1) + 1 + i] = px[y * row + i] - [0, a, b, (a + b) >> 1, near][filter];
    }
  }
  const head = Buffer.alloc(13);
  head.writeUInt32BE(claim.width ?? width, 0); head.writeUInt32BE(claim.height ?? height, 4); head[8] = 8; head[9] = channels === 4 ? 6 : 2;
  const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
  return `data:image/png;base64,${png.toString('base64')}`;
}
/** A wavy line, about what a quick finger signature leaves. */
export const squiggle = (x, y) => x > 40 && x < 200 && Math.abs(y - (60 + 25 * Math.sin(x / 9))) < 2;

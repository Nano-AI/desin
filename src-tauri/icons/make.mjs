// Draws source.png, desin's app icon: a black rounded square on the macOS icon grid (824 px of 1024, corners of 185)
// with a filled #ff3ea5 circle, edges smoothed. Then `npx tauri icon src-tauri/icons/source.png` makes the icon set.
import { writeFileSync } from 'node:fs';
import { crc32, deflateSync } from 'node:zlib';

const N = 1024, HALF = 412, R = 185, DOT = 236;
// how much of a pixel lies inside, from its centre's signed distance to the edge
const cover = (d) => Math.min(1, Math.max(0, 0.5 - d));
const row = 1 + N * 4, px = Buffer.alloc(N * row);   // each row: filter byte 0, then RGBA
for (let y = 0; y < N; y++) {
  for (let x = 0; x < N; x++) {
    const dx = x + 0.5 - N / 2, dy = y + 0.5 - N / 2;
    const qx = Math.abs(dx) - (HALF - R), qy = Math.abs(dy) - (HALF - R);
    const square = cover(Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - R);
    const dot = cover(Math.hypot(dx, dy) - DOT);
    px.set([0xff * dot, 0x3e * dot, 0xa5 * dot, 0xff * square].map(Math.round), y * row + 1 + x * 4);
  }
}
const chunk = (type, data) => {
  const b = Buffer.alloc(12 + data.length);
  b.writeUInt32BE(data.length, 0); b.write(type, 4, 'latin1'); data.copy(b, 8);
  b.writeUInt32BE(crc32(b.subarray(4, 8 + data.length)), 8 + data.length);
  return b;
};
const head = Buffer.alloc(13);
head.writeUInt32BE(N, 0); head.writeUInt32BE(N, 4); head[8] = 8; head[9] = 6;   // 8 bits a channel, RGBA
writeFileSync(new URL('source.png', import.meta.url), Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', head), chunk('IDAT', deflateSync(px)), chunk('IEND', Buffer.alloc(0)),
]));

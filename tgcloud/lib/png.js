/**
 * Writes a black-and-white picture as a PNG file, without any library and without compressing it.
 *
 * Telegram Serverless has no function for compressing, so a bot that shall run there can't use one. A QR code is small
 * enough without: one bit per point is about 20 kB for a picture of 400 x 400 points.
 */

/** A table for the checksum that PNG wants after every part of the file (CRC-32). */
const CRC = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});

/** One part of a PNG file: its length, its name, its content and its checksum. */
function chunk(name, content) {
  const bytes = new Uint8Array(content.length + 12);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, content.length);
  for (let i = 0; i < 4; i += 1) bytes[4 + i] = name.charCodeAt(i);
  bytes.set(content, 8);
  let crc = 0xffffffff;
  for (let i = 4; i < content.length + 8; i += 1) crc = CRC[(crc ^ bytes[i]) & 255] ^ (crc >>> 8);
  view.setUint32(content.length + 8, (crc ^ 0xffffffff) >>> 0);
  return bytes;
}

/** Pack bytes in the "zlib" form that PNG wants, but uncompressed, in blocks of up to 65,535 bytes. */
function stored(bytes) {
  const MOST = 65535;
  const blocks = Math.ceil(bytes.length / MOST);
  const out = new Uint8Array(bytes.length + blocks * 5 + 6);
  out[0] = 0x78; out[1] = 0x01;
  let at = 2;
  for (let i = 0; i < blocks; i += 1) {
    const part = bytes.subarray(i * MOST, (i + 1) * MOST);
    out[at] = i === blocks - 1 ? 1 : 0; // 1 marks the last block
    out[at + 1] = part.length & 255; out[at + 2] = part.length >> 8;
    out[at + 3] = ~part.length & 255; out[at + 4] = (~part.length >> 8) & 255;
    out.set(part, at + 5);
    at += part.length + 5;
  }
  // Another checksum (Adler-32) over the content.
  let a = 1;
  let b = 0;
  for (let i = 0; i < bytes.length;) {
    // Dividing is slow. The numbers stay small enough for 3,800 bytes, so we divide only that often.
    for (const end = Math.min(i + 3800, bytes.length); i < end; i += 1) { a += bytes[i]; b += a; }
    a %= 65521;
    b %= 65521;
  }
  new DataView(out.buffer).setUint32(at, ((b << 16) | a) >>> 0);
  return out;
}

/**
 * Draw a QR code as a PNG file.
 * @param {{ width: number, dark: Uint8Array }} code from qr.js
 * @param {number} [scale] how many points wide each field becomes. Normally so many that the picture is about 400 points
 *   wide. 600 points took twice as long, and a phone needs no more than this
 * @param {number} [border] light fields around the code. The standard asks for four; without them, phones can't find it
 */
export function qrPng({ width, dark }, scale = Math.max(3, Math.min(16, Math.floor(400 / (width + 8)))), border = 4) {
  const points = (width + border * 2) * scale;
  const rowBytes = Math.ceil(points / 8) + 1; // the first byte of each row says "not filtered"
  const rows = new Uint8Array(points * rowBytes);
  for (let y = 0; y < width + border * 2; y += 1) {
    const row = new Uint8Array(rowBytes).fill(255); // a set bit is a light point
    row[0] = 0;
    for (let x = 0; x < width; x += 1) {
      if (y < border || y >= width + border || !dark[(y - border) * width + x]) continue;
      for (let p = (x + border) * scale; p < (x + border + 1) * scale; p += 1) row[1 + (p >> 3)] &= ~(128 >> (p & 7));
    }
    for (let copy = 0; copy < scale; copy += 1) rows.set(row, (y * scale + copy) * rowBytes);
  }
  const head = new Uint8Array(13);
  const view = new DataView(head.buffer);
  view.setUint32(0, points); view.setUint32(4, points);
  head[8] = 1; // one bit per point, and the kind 0: grey, here only black and white
  const parts = [Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10), chunk('IHDR', head), chunk('IDAT', stored(rows)), chunk('IEND', new Uint8Array(0))];
  return join(parts);
}

/** Put pieces of bytes together. */
export function join(parts) {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) { out.set(part, at); at += part.length; }
  return out;
}

/**
 * Turns a text into a QR code, without any library.
 *
 * A QR code is a square of dark and light fields. It holds the text as bytes, plus extra bytes from which a phone can repair
 * dirt and scratches. The rules are in the standard ISO/IEC 18004. This file covers what a link needs: texts as bytes, the
 * second of four repair levels ("M", which survives about 15 % of damage), and all 40 sizes.
 *
 * The code comes from experiment 11 of OpenTgBots, which also measured how long it takes on Cloudflare.
 */

/** Repair bytes per block, for the sizes 1 to 40 at level M. From the standard's table. */
const REPAIR = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28];
/** Into how many blocks the bytes are split, for the sizes 1 to 40 at level M. From the same table. */
const BLOCKS = [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49];

/** How many fields can hold data in a code of this size, after all the fixed patterns have taken theirs. */
function dataFields(size) {
  let fields = (16 * size + 128) * size + 64;
  if (size >= 2) {
    const marks = Math.floor(size / 7) + 2;
    fields -= (25 * marks - 10) * marks - 55;
    if (size >= 7) fields -= 36;
  }
  return fields;
}
const allBytes = (size) => Math.floor(dataFields(size) / 8);
const textBytes = (size) => allBytes(size) - REPAIR[size] * BLOCKS[size];

// The repair bytes are computed with numbers from 0 to 255 that follow their own rules for multiplying. Two tables make
// that quick: multiplying becomes adding the logarithms.
const POWER = new Uint8Array(512);
const LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i += 1) {
  POWER[i] = x;
  POWER[i + 255] = x; // a second copy, so that adding two logarithms never leaves the table
  LOG[x] = i;
  x = (x << 1) ^ (x & 128 ? 0x11d : 0);
}
const times = (a, b) => (a && b ? POWER[LOG[a] + LOG[b]] : 0);

/** The formula ("generator polynomial") for a number of repair bytes. */
function formula(count) {
  const result = new Uint8Array(count);
  result[count - 1] = 1;
  for (let i = 0; i < count; i += 1) {
    for (let j = 0; j < count; j += 1) result[j] = times(result[j], POWER[i]) ^ (result[j + 1] ?? 0);
  }
  return result;
}

/** The repair bytes for one block: what is left after dividing it by the formula. */
function repairBytes(block, by) {
  const rest = new Uint8Array(by.length);
  for (const byte of block) {
    const factor = byte ^ rest[0];
    rest.copyWithin(0, 1);
    rest[rest.length - 1] = 0;
    for (let i = 0; i < by.length; i += 1) rest[i] ^= times(by[i], factor);
  }
  return rest;
}

/**
 * Turn a text into bytes, in the usual way for the internet (UTF-8).
 *
 * Browsers and Cloudflare have TextEncoder for this. Telegram Serverless doesn't mention it, so we use something that is part of
 * JavaScript itself: encodeURIComponent writes all special characters as "%" and two digits for each byte.
 */
export function bytesOf(text) {
  const encoded = encodeURIComponent(text);
  const bytes = [];
  for (let i = 0; i < encoded.length; i += 1) {
    if (encoded[i] !== '%') { bytes.push(encoded.charCodeAt(i)); continue; }
    bytes.push(parseInt(encoded.slice(i + 1, i + 3), 16));
    i += 2;
  }
  return Uint8Array.from(bytes);
}

/** Write the text as the code's bytes: a short header, the text, filling, and the repair bytes, mixed as the standard says. */
function codeBytes(text, size) {
  const room = textBytes(size);
  const bytes = new Uint8Array(room);
  let at = 0; // counted in bits
  const put = (value, bits) => {
    for (let i = bits - 1; i >= 0; i -= 1, at += 1) if ((value >>> i) & 1) bytes[at >> 3] |= 128 >> (at & 7);
  };
  put(4, 4); // "what follows are bytes"
  put(text.length, size < 10 ? 8 : 16);
  for (const byte of text) put(byte, 8);
  at = Math.min(at + 4, room * 8); // the end of the text: up to four zeros
  for (let i = Math.ceil(at / 8), filling = 0xec; i < room; i += 1, filling ^= 0xec ^ 0x11) bytes[i] = filling;

  // Cut into blocks. If they can't be equally long, the later ones get one byte more.
  const count = BLOCKS[size];
  const short = Math.floor(room / count);
  const shorter = count - (room % count);
  const by = formula(REPAIR[size]);
  const blocks = [];
  for (let i = 0, start = 0; i < count; i += 1) {
    const block = bytes.subarray(start, start += short + (i < shorter ? 0 : 1));
    blocks.push({ block, repair: repairBytes(block, by) });
  }
  // Mix them: the first byte of every block, then the second of every block, and so on. One scratch then hurts each block a
  // little, instead of destroying one completely.
  const mixed = [];
  for (let i = 0; i <= short; i += 1) for (const { block } of blocks) if (i < block.length) mixed.push(block[i]);
  for (let i = 0; i < REPAIR[size]; i += 1) for (const { repair } of blocks) mixed.push(repair[i]);
  return mixed;
}

/** The eight patterns that can be laid over the data, so that the code has no large areas of one colour. */
const MASKS = [
  (x, y) => (x + y) % 2 === 0,
  (x, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

/** Points for everything that makes a code hard to read. The mask with the fewest points wins. */
function penalty(dark, width) {
  let points = 0;
  let total = 0;
  for (const across of [true, false]) {
    for (let a = 0; a < width; a += 1) {
      let run = 0;
      let last = -1;
      let recent = 0; // the last eleven fields of this line, as bits
      for (let b = 0; b < width; b += 1) {
        const field = across ? dark[a * width + b] : dark[b * width + a];
        if (across) total += field;
        // Long runs of one colour: 3 points for five fields, and one more for each further field.
        if (field === last) {
          run += 1;
          if (run === 5) points += 3;
          else if (run > 5) points += 1;
        } else { run = 1; last = field; }
        // Something that looks like one of the three corner squares, with light fields beside it: 40 points.
        recent = ((recent << 1) & 0x7ff) | field;
        if (b >= 10 && (recent === 0x05d || recent === 0x5d0)) points += 40;
      }
    }
  }
  // Squares of 2 x 2 fields in one colour: 3 points.
  for (let y = 0; y < width - 1; y += 1) {
    for (let x = 0; x < width - 1; x += 1) {
      const i = y * width + x;
      const sum = dark[i] + dark[i + 1] + dark[i + width] + dark[i + width + 1];
      if (sum === 0 || sum === 4) points += 3;
    }
  }
  // Far more dark than light fields, or the other way round: 10 points for each 5 % away from half.
  return points + Math.floor(Math.abs((total * 20) / dark.length - 10)) * 10;
}

/**
 * Make the QR code of a text.
 * @param {string} text up to 2,331 bytes
 * @returns {{ width: number, dark: Uint8Array }} the fields row by row, 1 for dark. Without the light border around it
 */
export function qrCode(text) {
  const bytes = bytesOf(text);
  // The smallest size in which the text fits. The header needs 12 bits, or 20 in large codes.
  let size = 1;
  while (size <= 40 && bytes.length + (size < 10 ? 2 : 3) > textBytes(size)) size += 1;
  if (size > 40) throw new RangeError('This text is too long for a QR code');

  const width = size * 4 + 17;
  const dark = new Uint8Array(width * width);
  const fixed = new Uint8Array(width * width); // 1 where a pattern of the standard is, so no data
  const set = (x, y, value) => {
    if (x < 0 || y < 0 || x >= width || y >= width) return;
    dark[y * width + x] = value ? 1 : 0;
    fixed[y * width + x] = 1;
  };

  // The dotted lines that let a phone count the fields.
  for (let i = 0; i < width; i += 1) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  // The three large squares in the corners, with a light line around them.
  for (const [cx, cy] of [[3, 3], [width - 4, 3], [3, width - 4]]) {
    for (let dy = -4; dy <= 4; dy += 1) {
      for (let dx = -4; dx <= 4; dx += 1) {
        const ring = Math.max(Math.abs(dx), Math.abs(dy));
        set(cx + dx, cy + dy, ring !== 2 && ring !== 4);
      }
    }
  }
  // The small squares that help with bent or tilted codes. Their places follow from the size.
  if (size >= 2) {
    const count = Math.floor(size / 7) + 2;
    const step = Math.floor((size * 8 + count * 3 + 5) / (count * 4 - 4)) * 2;
    const places = [6];
    for (let place = width - 7; places.length < count; place -= step) places.splice(1, 0, place);
    places.forEach((cx, i) => places.forEach((cy, j) => {
      const inCorner = (i === 0 && j === 0) || (i === 0 && j === count - 1) || (i === count - 1 && j === 0);
      if (inCorner) return;
      for (let dy = -2; dy <= 2; dy += 1) for (let dx = -2; dx <= 2; dx += 1) set(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }));
  }
  // Large codes name their size twice, with repair bits of its own.
  if (size >= 7) {
    let rest = size;
    for (let i = 0; i < 12; i += 1) rest = (rest << 1) ^ ((rest >>> 11) * 0x1f25);
    const bits = (size << 12) | rest;
    for (let i = 0; i < 18; i += 1) {
      const a = width - 11 + (i % 3);
      const b = Math.floor(i / 3);
      set(a, b, (bits >>> i) & 1);
      set(b, a, (bits >>> i) & 1);
    }
  }
  /** Beside the corner squares, every code says twice which repair level and which mask it uses. */
  const drawFormat = (mask) => {
    let rest = mask; // level M is written as 00, so only the mask is left
    for (let i = 0; i < 10; i += 1) rest = (rest << 1) ^ ((rest >>> 9) * 0x537);
    const bits = ((mask << 10) | rest) ^ 0x5412;
    const bit = (i) => (bits >>> i) & 1;
    for (let i = 0; i <= 5; i += 1) set(8, i, bit(i));
    set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8));
    for (let i = 9; i < 15; i += 1) set(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i += 1) set(width - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i += 1) set(8, width - 15 + i, bit(i));
    set(8, width - 8, 1); // always dark
  };
  drawFormat(0); // keeps the places free; the real one follows below

  // Fill in the data in a snake: two columns at a time, from the right, up and down in turn.
  const data = codeBytes(bytes, size);
  let at = 0;
  for (let right = width - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5; // the dotted line has this column for itself
    for (let step = 0; step < width; step += 1) {
      for (const x of [right, right - 1]) {
        const y = (right + 1) & 2 ? step : width - 1 - step;
        if (fixed[y * width + x] || at >= data.length * 8) continue;
        dark[y * width + x] = (data[at >> 3] >>> (7 - (at & 7))) & 1;
        at += 1;
      }
    }
  }

  /** Lay a mask over the data. Doing it a second time takes it away again. */
  const lay = (mask) => {
    for (let y = 0, i = 0; y < width; y += 1) for (let x = 0; x < width; x += 1, i += 1) if (!fixed[i] && MASKS[mask](x, y)) dark[i] ^= 1;
  };
  // Every mask gives a correct code, some are only easier to read. Comparing all eight takes most of the time in a large code,
  // so there we compare two.
  const masks = size < 7 ? 8 : 2;
  let best = 0;
  let fewest = Infinity;
  for (let mask = 0; mask < masks; mask += 1) {
    lay(mask); drawFormat(mask);
    const points = penalty(dark, width);
    if (points < fewest) { best = mask; fewest = points; }
    lay(mask);
  }
  lay(best); drawFormat(best);
  return { width, dark };
}

/**
 * Reads a QR code from a PNG file, so that the tests can check what a phone would see.
 *
 * It is written separately from the bot's code and shares nothing with it, because a mistake in shared code would go unnoticed.
 * It follows the standard, ISO/IEC 18004, from the reader's side. It is strict: a phone repairs small faults, but this reader
 * reports every single wrong byte.
 *
 * It covers what the bot makes: texts as bytes, repair level M, straight pictures without damage.
 */

import assert from 'node:assert/strict';
import { crc32, inflateSync } from 'node:zlib';

/**
 * Level M for the sizes 1 to 20, from the standard's table: repair bytes for each block, then pairs of
 * (number of blocks, data bytes in each).
 */
const BLOCKS = [null,
  [10, 1, 16], [16, 1, 28], [26, 1, 44], [18, 2, 32], [24, 2, 43],
  [16, 4, 27], [18, 4, 31], [22, 2, 38, 2, 39], [22, 3, 36, 2, 37], [26, 4, 43, 1, 44],
  [30, 1, 50, 4, 51], [22, 6, 36, 2, 37], [22, 8, 37, 1, 38], [24, 4, 40, 5, 41], [24, 5, 41, 5, 42],
  [28, 7, 45, 3, 46], [28, 10, 46, 1, 47], [26, 9, 43, 4, 44], [26, 3, 44, 11, 45], [26, 3, 41, 13, 42]];
/** Where the small squares are, for the sizes 1 to 20. Also a table of the standard. */
const SQUARES = [null, [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50], [6, 30, 54],
  [6, 32, 58], [6, 34, 62], [6, 26, 46, 66], [6, 26, 48, 70], [6, 26, 50, 74], [6, 30, 54, 78], [6, 30, 56, 82], [6, 30, 58, 86], [6, 34, 62, 90]];

/** Unpack a black-and-white PNG file. Returns the points row by row, true for dark. Node's own zlib checks the packing. */
export function readPng(bytes) {
  const file = Buffer.from(bytes);
  assert.equal(file.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  const parts = {};
  for (let at = 8; at < file.length;) {
    const length = file.readUInt32BE(at);
    const name = file.toString('latin1', at + 4, at + 8);
    parts[name] = file.subarray(at + 8, at + 8 + length);
    assert.equal(file.readUInt32BE(at + 8 + length), crc32(file.subarray(at + 4, at + 8 + length)), `checksum of ${name}`);
    at += length + 12;
  }
  const [width, height] = [parts.IHDR.readUInt32BE(0), parts.IHDR.readUInt32BE(4)];
  assert.deepEqual([...parts.IHDR.subarray(8)], [1, 0, 0, 0, 0]); // one bit for each point, grey, nothing special
  const rows = inflateSync(parts.IDAT);
  const rowBytes = Math.ceil(width / 8) + 1;
  assert.equal(rows.length, rowBytes * height);
  // Plain loops, because a picture has up to 160,000 points and the tests read hundreds of pictures.
  const points = [];
  for (let y = 0; y < height; y += 1) {
    const start = y * rowBytes;
    if (rows[start] !== 0) assert.fail('the row is filtered');
    const row = new Array(width);
    for (let x = 0; x < width; x += 1) row[x] = ((rows[start + 1 + (x >> 3)] >> (7 - (x & 7))) & 1) === 0; // a set bit is light
    points.push(row);
  }
  return points;
}

/** Find the code in the picture and measure its fields. Returns them row by row, true for dark. */
export function fieldsOf(points) {
  const top = points.findIndex((row) => row.includes(true));
  const left = points[top].indexOf(true);
  // The first dark line belongs to a corner square, which is seven fields wide.
  const scale = (points[top].indexOf(false, left) - left) / 7;
  assert.ok(Number.isInteger(scale) && scale >= 3, `a field is ${scale} points wide`);
  assert.ok(top >= 4 * scale && left >= 4 * scale, 'the light border has at least four fields');
  const width = (points.length - 2 * top) / scale;
  const fields = Array.from({ length: width }, (_, y) => Array.from({ length: width }, (_, x) => points[top + y * scale][left + x * scale]));
  // Every single point must belong to its field. This also checks the right and the lower border.
  for (let y = 0; y < points.length; y += 1) {
    const row = fields[Math.floor((y - top) / scale)];
    for (let x = 0; x < points[y].length; x += 1) {
      const expected = row?.[Math.floor((x - left) / scale)] ?? false;
      if (points[y][x] !== expected) assert.fail(`point ${x}, ${y} has the wrong colour`);
    }
  }
  return fields;
}

/** Multiply in the arithmetic of the repair bytes: like on paper, bit by bit, but adding without carrying. */
function times(a, b) {
  let result = 0;
  for (let i = 7; i >= 0; i -= 1) {
    result = (result << 1) ^ (result & 128 ? 0x11d : 0);
    if ((b >> i) & 1) result ^= a;
  }
  return result;
}

/** Does this block fit its repair bytes? Read as a formula, it must give zero at as many places as it has repair bytes. */
function isWhole(block, repair) {
  for (let i = 0, place = 1; i < repair; i += 1, place = times(place, 2)) {
    if (block.reduce((sum, byte) => times(sum, place) ^ byte, 0) !== 0) return false;
  }
  return true;
}

/**
 * Read the fields of a code.
 * @returns {{ text: string, size: number, mask: number }}
 */
export function readFields(fields) {
  const width = fields.length;
  const size = (width - 17) / 4;
  assert.ok(BLOCKS[size], `size ${size}`);
  const bit = (x, y) => (fields[y][x] ? 1 : 0);

  // The three corner squares, and the dotted lines between them.
  const corner = ['1111111', '1000001', '1011101', '1011101', '1011101', '1000001', '1111111'];
  for (const [left, top] of [[0, 0], [width - 7, 0], [0, width - 7]]) {
    corner.forEach((row, y) => assert.equal([...row].map((_, x) => bit(left + x, top + y)).join(''), row));
  }
  for (let i = 8; i < width - 8; i += 1) assert.deepEqual([bit(i, 6), bit(6, i)], [(i + 1) % 2, (i + 1) % 2]);

  // Fifteen bits beside the corner squares name the repair level and the mask. They are there twice.
  const around = [[0, 8], [1, 8], [2, 8], [3, 8], [4, 8], [5, 8], [7, 8], [8, 8], [8, 7], [8, 5], [8, 4], [8, 3], [8, 2], [8, 1], [8, 0]];
  const second = Array.from({ length: 15 }, (_, i) => (i < 7 ? [8, width - 1 - i] : [width - 15 + i, 8]));
  const [one, two] = [around, second].map((places) => places.reduce((sum, [x, y]) => sum * 2 + bit(x, y), 0) ^ 0b101010000010010);
  assert.equal(one, two);
  // These bits have their own protection: divided by this number, nothing may be left.
  let rest = one;
  for (let i = 14; i >= 10; i -= 1) if ((rest >> i) & 1) rest ^= 0b10100110111 << (i - 10);
  assert.equal(rest, 0);
  assert.equal(one >> 13, 0b00, 'repair level M');
  const mask = (one >> 10) & 7;
  if (size >= 7) {
    // Large codes also name their size.
    const named = Array.from({ length: 6 }, (_, i) => bit(width - 9 - (i % 3), 5 - Math.floor(i / 3))).reduce((sum, value) => sum * 2 + value, 0);
    assert.equal(named, size);
  }

  /** Is this one of the fixed fields, which hold no data? */
  const squares = SQUARES[size];
  const last = squares.at(-1);
  const isFixed = (x, y) => (x < 9 && y < 9) || (x >= width - 8 && y < 9) || (x < 9 && y >= width - 8) || x === 6 || y === 6
    || (size >= 7 && ((x < 6 && y >= width - 11) || (y < 6 && x >= width - 11)))
    || squares.some((cx) => squares.some((cy) => !((cx === 6 && (cy === 6 || cy === last)) || (cx === last && cy === 6))
      && Math.abs(x - cx) <= 2 && Math.abs(y - cy) <= 2));
  /** The eight masks in the order of the standard, which counts rows (i) first. */
  const isTurned = [(i, j) => (i + j) % 2, (i) => i % 2, (i, j) => j % 3, (i, j) => (i + j) % 3,
    (i, j) => (Math.floor(i / 2) + Math.floor(j / 3)) % 2, (i, j) => ((i * j) % 2) + ((i * j) % 3),
    (i, j) => (((i * j) % 2) + ((i * j) % 3)) % 2, (i, j) => (((i + j) % 2) + ((i * j) % 3)) % 2][mask];

  // Walk through the fields: pairs of columns from the right, first up, then down, and so on. Column 6 isn't counted.
  const bits = [];
  const columns = Array.from({ length: width }, (_, i) => width - 1 - i).filter((x) => x !== 6);
  for (let pair = 0; pair < columns.length / 2; pair += 1) {
    for (let step = 0; step < width; step += 1) {
      const y = pair % 2 ? step : width - 1 - step;
      for (const x of columns.slice(pair * 2, pair * 2 + 2)) if (!isFixed(x, y)) bits.push(bit(x, y) ^ (isTurned(y, x) === 0 ? 1 : 0));
    }
  }
  const bytes = Array.from({ length: Math.floor(bits.length / 8) }, (_, i) => parseInt(bits.slice(i * 8, i * 8 + 8).join(''), 2));

  // The bytes of all blocks are mixed. Sort them, and check each block against its repair bytes.
  const [repair, ...groups] = BLOCKS[size];
  const blocks = [];
  for (let i = 0; i < groups.length; i += 2) for (let n = 0; n < groups[i]; n += 1) blocks.push({ room: groups[i + 1], data: [] });
  let at = 0;
  for (let i = 0; i < blocks.at(-1).room; i += 1) for (const block of blocks) if (i < block.room) block.data.push(bytes[at++]);
  for (let i = 0; i < repair; i += 1) for (const block of blocks) block.data.push(bytes[at++]);
  assert.equal(at, bytes.length, 'every byte belongs to a block');
  for (const { data } of blocks) assert.ok(isWhole(data, repair), 'a block doesn\'t fit its repair bytes');

  // Read the text: 4 bits for "these are bytes", then how many, then the bytes.
  const stream = blocks.flatMap(({ room, data }) => data.slice(0, room)).map((byte) => byte.toString(2).padStart(8, '0')).join('');
  assert.equal(stream.slice(0, 4), '0100');
  const counter = size < 10 ? 8 : 16;
  const length = parseInt(stream.slice(4, 4 + counter), 2);
  const text = Uint8Array.from({ length }, (_, i) => parseInt(stream.slice(4 + counter + i * 8, 12 + counter + i * 8), 2));
  return { text: new TextDecoder('utf-8', { fatal: true }).decode(text), size, mask };
}

/** Read the text in a PNG file with a QR code. */
export const readQr = (png) => readFields(fieldsOf(readPng(png)));

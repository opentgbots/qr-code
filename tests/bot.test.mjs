/** Tests for the bot. Run them with: npm test */

import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { beforeEach, test } from 'node:test';
import { MOST_BYTES, byteLength } from '../tgcloud/lib/content.js';
import { qrPng } from '../tgcloud/lib/png.js';
import { bytesOf, qrCode } from '../tgcloud/lib/qr.js';
import { PROBLEMS } from '../tgcloud/lib/texts.js';
import { calls } from './fake-sdk.mjs';
import { readQr } from './read-qr.mjs';

// The bot imports 'sdk', which doesn't exist on this computer. This tells Node to use our stand-in instead.
registerHooks({
  resolve: (name, context, next) => next(name === 'sdk' ? new URL('./fake-sdk.mjs', import.meta.url).href : name, context),
});
// The bot has to be loaded after that, so this can't be a normal import line at the top.
const { default: onMessage } = await import('../tgcloud/handlers/message.js');

beforeEach(() => { calls.length = 0; });

/** Send the bot a message from Ann, and return its only answer. */
async function write(message) {
  await onMessage({ from: { id: 1, first_name: 'Ann' }, chat: { id: 1, type: 'private' }, ...message });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].parameters.chat_id, 1);
  return calls[0];
}
/** Mark a part of a text as a link, as Telegram does. */
const withLinks = (text, ...links) => ({ text, entities: links.map((link) => ({ type: 'url', offset: text.indexOf(link), length: link.length })) });
/** Send a message, expect a picture, and read the code in it. */
async function scan(message) {
  const { method, parameters } = await write(message);
  assert.equal(method, 'sendPhoto');
  assert.deepEqual([parameters.photo.name, parameters.photo.type], ['qr-code.png', 'image/png']);
  const { text } = readQr(parameters.photo.bytes);
  assert.ok(parameters.caption.endsWith(`\n${text}`), 'the caption says what is in the code');
  assert.ok(parameters.caption.length <= 1024, 'Telegram allows no longer caption');
  return { text, caption: parameters.caption };
}

test('greets the owner, and answers other commands in the same way', async () => {
  for (const text of ['/start', '/start abc', '/help']) {
    calls.length = 0;
    const { method, parameters } = await write({ text });
    assert.equal(method, 'sendMessage');
    assert.match(parameters.text, /^Hello, Ann!.*link/);
  }
});

test('a link becomes a code with exactly this link', async () => {
  const link = 'https://example.com/a?b=1&c=ü#d';
  const { text, caption } = await scan(withLinks(link, link));
  assert.equal(text, link);
  assert.match(caption, /^This code opens:/);
});

test('a link among other words is found, also after an emoji', async () => {
  assert.equal((await scan(withLinks('😀 Look at this: https://example.com/x !', 'https://example.com/x'))).text, 'https://example.com/x');
});

test('a link behind words is found', async () => {
  const message = { text: 'our menu', entities: [{ type: 'bold', offset: 0, length: 3 }, { type: 'text_link', offset: 4, length: 4, url: 'https://example.com/menu' }] };
  assert.equal((await scan(message)).text, 'https://example.com/menu');
});

test('a website without https:// gets it, so that phones open it', async () => {
  const cases = { 'example.com': 'https://example.com', 'example.com:8080/a': 'https://example.com:8080/a', 'tg://resolve?domain=x': 'tg://resolve?domain=x', 'HTTP://EXAMPLE.COM': 'HTTP://EXAMPLE.COM' };
  for (const [written, expected] of Object.entries(cases)) {
    calls.length = 0;
    assert.equal((await scan(withLinks(written, written))).text, expected);
  }
});

test('a text without a link goes in as it is', async () => {
  const { text, caption } = await scan({ text: ' Grüße 😀\nTisch 5 ' });
  assert.equal(text, 'Grüße 😀\nTisch 5');
  assert.match(caption, /^This code contains:/);
});

test('says plainly why there is no code', async () => {
  const [a, b] = ['https://a.example', 'https://b.example'];
  const cases = [
    [{ sticker: {} }, 'nothing'], [{ photo: [], caption: a }, 'nothing'], [withLinks(`${a} ${b}`, a, b), 'many'],
    [{ text: 'x'.repeat(MOST_BYTES + 1) }, 'long'], [{ text: 'ü'.repeat(MOST_BYTES / 2 + 1) }, 'long'],
  ];
  for (const [message, problem] of cases) {
    calls.length = 0;
    assert.deepEqual(await write(message), { method: 'sendMessage', parameters: { chat_id: 1, text: PROBLEMS[problem] } });
  }
  calls.length = 0;
  assert.equal((await scan(withLinks(`${a} ${a}`, a, a))).text, a); // the same link twice is no problem
});

test('codes of every length that the bot accepts can be read', () => {
  // All eight masks and all sizes up to the largest one must appear. Otherwise this test would prove less than it seems to.
  const seen = { size: new Set(), mask: new Set() };
  for (let length = 1; length <= MOST_BYTES; length += 1) {
    const text = Array.from({ length }, (_, i) => String.fromCharCode(33 + ((i * 7 + length * 13 + i * i) % 94))).join('');
    const { text: read, size, mask } = readQr(qrPng(qrCode(text)));
    assert.equal(read, text);
    seen.size.add(size);
    seen.mask.add(mask);
  }
  assert.deepEqual([...seen.mask].sort(), [0, 1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual([...seen.size], Array.from({ length: Math.max(...seen.size) }, (_, i) => i + 1));
});

test('the reader notices a single wrong field', () => {
  const code = qrCode('https://example.com');
  for (const field of [code.width * 12 + 12, code.dark.length - 1]) {
    const dark = code.dark.slice();
    dark[field] ^= 1;
    assert.throws(() => readQr(qrPng({ ...code, dark })));
  }
});

test('texts become the same bytes as everywhere else', () => {
  for (const text of ['', 'a%b+c', 'ü€😀', '\u0000\n~']) {
    assert.deepEqual(bytesOf(text), new TextEncoder().encode(text));
    assert.equal(byteLength(text), bytesOf(text).length);
  }
});

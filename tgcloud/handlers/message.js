/**
 * Runs for every message the owner sends to the bot.
 *
 * The app has already checked who is writing, so only the owner's messages arrive here. When someone becomes the owner, the
 * first message is "/start".
 */

// `sdk` is provided by the place where the bot runs. `api` talks to Telegram, `InputFile` holds a file that we want to send.
import { api, InputFile } from 'sdk';
import { readMessage } from '../lib/content.js';
import { textsFor } from '../lib/language.js';
import { qrPng } from '../lib/png.js';
import { qrCode } from '../lib/qr.js';

/**
 * @param {object} message what Telegram sent: https://core.telegram.org/bots/api#message
 */
export default async function (message) {
  const chat = { chat_id: message.chat.id };
  const { PROBLEMS, caption, greeting } = textsFor(message.from); // in the language of the person's Telegram app

  // Telegram sends "/start" when someone presses the Start button. Any other command, such as "/help", gets the same answer.
  if (message.text?.startsWith('/')) {
    await api.sendMessage({ ...chat, text: greeting(message.from.first_name) });
    return;
  }

  const { content, isLink, problem } = readMessage(message);
  if (problem) {
    await api.sendMessage({ ...chat, text: PROBLEMS[problem] });
    return;
  }

  // First the pattern of dark and light fields, then a picture of it. We send it as a photo, so that it is visible at once.
  const picture = qrPng(qrCode(content));
  await api.sendPhoto({
    ...chat,
    photo: new InputFile(picture, 'qr-code.png', { type: 'image/png' }),
    caption: caption(content, isLink),
  });
}

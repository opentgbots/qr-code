/** Decides what goes into the QR code: the link in a message, or otherwise the whole text. */

/** How long the content may be, in bytes. A plain letter is one byte, "ü" is two, and an emoji is four. */
export const MOST_BYTES = 500;

/**
 * Count the bytes of a text. encodeURIComponent writes every byte that isn't a plain character as "%" and two digits, so each
 * of those groups counts as one.
 */
export const byteLength = (text) => encodeURIComponent(text).replace(/%../g, '_').length;

/** Does it begin with something like "https:" or "tel:"? Without that, a phone may only show the text instead of opening it. */
const hasScheme = (link) => /^[a-z][a-z0-9+.-]*:/i.test(link) && !/^[^/:]+:\d+(\/|$)/.test(link); // not "example.com:8080"

/**
 * Find all links in a message. Telegram has already marked them for us, in "entities": each says where something special begins
 * and how long it is. Telegram and JavaScript count characters in the same way, so the numbers fit.
 * https://core.telegram.org/bots/api#messageentity
 */
function linksIn({ text, entities = [] }) {
  const links = entities.flatMap(({ type, offset, length, url }) => {
    if (type === 'text_link') return [url]; // a link behind other words
    if (type !== 'url') return [];
    const link = text.slice(offset, offset + length);
    return [hasScheme(link) ? link : `https://${link}`]; // people write "example.com" and mean the website
  });
  return [...new Set(links)]; // the same link twice is one link
}

/**
 * Read a message.
 *
 * @param {object} message what Telegram sent: https://core.telegram.org/bots/api#message
 * @returns {{ content?: string, isLink?: boolean, problem?: 'nothing' | 'many' | 'long' }} what goes into the code, or why there
 *   can't be one
 */
export function readMessage(message) {
  const text = message.text?.trim();
  if (!text) return { problem: 'nothing' }; // for example a photo or a sticker
  const links = linksIn(message);
  if (links.length > 1) return { problem: 'many' };
  // Other apps often share a link together with its title. Then only the link is wanted.
  const content = links[0] ?? text;
  if (byteLength(content) > MOST_BYTES) return { problem: 'long' };
  return { content, isLink: links.length === 1 };
}

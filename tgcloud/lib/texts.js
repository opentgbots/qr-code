/** Everything the bot says. Keeping the texts in one file makes them easy to change or translate. */

/** The first message, after pressing Start. */
export const greeting = (name) => `Hello, ${name}! Send me a link, and I'll turn it into a QR code. `
  + 'Whoever points a phone\'s camera at the code can open the link.\n\nA text without a link works too.';

/** Below the picture. It shows what is really inside, so that nobody has to scan the code to find out. */
export const caption = (content, isLink) => `${isLink ? 'This code opens:' : 'This code contains:'}\n${content}`;

/** What to say if there can't be a code. The names come from content.js. */
export const PROBLEMS = {
  nothing: 'I can only turn text into a QR code. Send me a link.',
  many: 'There are several links in your message. Please send me one at a time.',
  long: 'That is too long. The code would be too fine for many phones. Please send me something with up to about 500 letters.',
};

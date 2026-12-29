/**
 * Picks the language in which the bot answers.
 *
 * English is in texts.js, and every other language has a file of its own with the same names in it. To add one, copy texts.js, for example to
 * texts-fr.js, translate it, and add it to the list below. A test then checks that nothing is missing.
 */

// `* as` collects everything that a file exports in one object.
import * as english from './texts.js';
import * as italian from './texts-it.js';

/** The languages apart from English, by their short international names. */
const OTHERS = new Map([['it', italian]]);

/**
 * All texts in the language of a person's Telegram app. If we don't have that language, or Telegram doesn't tell it, they are in English.
 *
 * @param {object} person as Telegram describes them: https://core.telegram.org/bots/api#user. `language_code` is for example "it", or "pt-br"
 *   for the Portuguese of Brazil. We only look at the part before the "-"
 */
export const textsFor = ({ language_code: code }) => OTHERS.get(code?.split('-')[0]) ?? english;

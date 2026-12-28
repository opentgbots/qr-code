/**
 * A stand-in for `sdk`, so that the bot can be tested on your computer without Telegram. `api` writes down every call instead of
 * making it.
 */

/** Every call to Telegram, for example { method: 'sendMessage', parameters: { chat_id: 1, text: 'hi' } }. */
export const calls = [];

// A Proxy makes up its properties on request, so api.anything(…) works and is written down.
export const api = new Proxy({}, {
  get: (_, method) => async (parameters) => {
    calls.push({ method, parameters });
    return {};
  },
});

/** The real one holds the same three things. */
export class InputFile {
  constructor(bytes, name, { type } = {}) {
    Object.assign(this, { bytes, name, type });
  }
}

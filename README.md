# QR Code

[![Tests](https://github.com/opentgbots/qr-code/actions/workflows/tests.yml/badge.svg)](https://github.com/opentgbots/qr-code/actions/workflows/tests.yml)

A Telegram bot that turns a link into a QR code. Send it a link, and it answers with a picture that any phone can scan. A text
without a link works too.

- **Your own copy.** The bot runs in your own free Cloudflare account and answers only you.
- **English and Italian.** The bot answers in Italian if your Telegram app is set to Italian, and otherwise in English.
- **It stores nothing that you send.** The only thing kept is what every [OpenTgBots](https://github.com/opentgbots) bot needs: the
  Telegram number of its owner, and for two days the numbers of the messages it has handled, but not their text.
- **It asks nobody else.** The code is computed inside the bot. No other website sees your link.
- **The code never expires**, because the link itself is inside, and not an address of ours that leads there.

## Install it

Open-Source Bots, the Telegram bot that installs this one, is in development. Until it is public, a command installs the bot from
a computer: see [the steps](https://github.com/opentgbots/app/blob/main/docs/INSTALL.md), and use the folder of this repo.

## What is in here

| File | What it does |
| --- | --- |
| `bot.json` | Describes the bot: what it stores, which websites it contacts, who can use it |
| `tgcloud/handlers/message.js` | Runs for every message |
| `tgcloud/lib/content.js` | Finds the link in a message |
| `tgcloud/lib/qr.js` | Computes the QR code, without any library |
| `tgcloud/lib/png.js` | Draws it as a PNG picture, without any library |
| `tgcloud/lib/texts.js` | Everything the bot says |
| `tgcloud/lib/texts-it.js` | The same in Italian |
| `tgcloud/lib/language.js` | Picks the language of the person's Telegram app. Here you add another one |
| `tests/` | Tests that run without Telegram. `read-qr.mjs` reads the codes back from the pictures |

## Limits

- Up to about 500 letters. Longer texts give a code that is too fine for many phones, and take too much computing time.
- One link for each message.

## Change it

You need [Node.js](https://nodejs.org) 22.15 or newer, and nothing else.

    npm test
    node ../app/shared/contract/check.mjs .      # with the app repo next to this one

The rules for bots are in [the bot contract](https://github.com/opentgbots/app/blob/main/shared/contract/CONTRACT.md).

## Licence

AGPL-3.0-or-later. If you change the bot and let other people use it, you must offer them your changed code.

"QR Code" is a registered trademark of DENSO WAVE INCORPORATED.

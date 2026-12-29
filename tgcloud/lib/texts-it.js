/** Everything the bot says, in Italian. The names are the same as in texts.js, and language.js picks the right file. */

/** The first message, after pressing Start. */
export const greeting = (name) => `Ciao, ${name}! Mandami un link e lo trasformo in un codice QR. `
  + 'Chi inquadra il codice con la fotocamera del telefono può aprire il link.\n\nFunziona anche con un testo senza link.';

/** Below the picture. It shows what is really inside, so that nobody has to scan the code to find out. */
export const caption = (content, isLink) => `${isLink ? 'Questo codice apre:' : 'Questo codice contiene:'}\n${content}`;

/** What to say if there can't be a code. The names come from content.js. */
export const PROBLEMS = {
  nothing: 'Posso trasformare in codice QR solo un testo. Mandami un link.',
  many: 'Nel tuo messaggio ci sono più link. Mandamene uno alla volta.',
  long: 'È troppo lungo. Il codice sarebbe troppo fitto per molti telefoni. Mandami un testo di circa 500 lettere al massimo.',
};

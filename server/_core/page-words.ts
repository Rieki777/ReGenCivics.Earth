/**
 * A page's words, in the page itself (ADR-106).
 *
 * The words stand once, as ordinary text, in front of the app's #root.
 * Programs, text extractors and people without JavaScript read them there. In
 * a browser that runs scripts, one line ahead of the words sets a class that
 * folds them before they are drawn, so the loading screen is all there is to
 * see, and client/src/main.tsx takes the block away as the app starts.
 *
 * Nothing but that class folds them, and nothing but a script sets it: words
 * that no script has folded are there to read. `{{NONCE}}` is filled in for
 * each request by server/_core/vite.ts, as in the rest of the shell.
 *
 * Who is served the block: the page handler in server/_core/vite.ts decides,
 * for a page that gives its `words` (server/_core/crawler-content.ts).
 */

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * A "{{" in a page's words is written as two character references, so it reads
 * as the text it is, in text and in an attribute's value.
 */
export const keepBraces = (html: string): string => html.replaceAll("{{", "&#123;&#123;");

/** The same for structured data. In JSON, "{{" can only stand inside a string. */
export const keepJsonBraces = (json: string): string => json.replaceAll("{{", "\\u007b\\u007b");

/** PAGE_WORDS=off serves every page with the wrapping of crawler-content.ts. Anything else leaves the words in the open. */
export const pageWordsOn = (): boolean => process.env.PAGE_WORDS?.trim().toLowerCase() !== "off";

const WORDS = "#__crawler_content__";

// A plain reading page on the body's own green. A wide table scrolls inside
// its figure and a list of nothing but links is easy to press. Printed words
// are dark on a white of their own, because a browser can print the green too.
const RULES = [
  `${WORDS}{box-sizing:border-box;max-width:44rem;margin:0 auto;padding:2rem 1.25rem 4rem;color:#e8f5e8;font:400 1.0625rem/1.65 Georgia,"Times New Roman",serif;overflow-wrap:break-word}`,
  `${WORDS} h1{font-size:1.9rem;line-height:1.2;margin:0 0 1rem}`,
  `${WORDS} h2{font-size:1.4rem;line-height:1.3;margin:2rem 0 .5rem}`,
  `${WORDS} h3{font-size:1.1rem;margin:1.5rem 0 .5rem}`,
  `${WORDS} p,${WORDS} ul,${WORDS} ol,${WORDS} figure{margin:0 0 1rem}`,
  `${WORDS} ul,${WORDS} ol{padding-left:1.25rem}`,
  `${WORDS} ul{list-style:disc}`,
  `${WORDS} ol{list-style:decimal}`,
  `${WORDS} li{margin:0 0 .4rem}`,
  `${WORDS} a{color:#9de89d;text-decoration:underline}`,
  `${WORDS} ul.links{list-style:none;padding:0}`,
  `${WORDS} ul.links a{display:block;padding:.2rem 0}`,
  `@media (pointer:coarse){${WORDS} ul.links a{padding:.6rem 0}}`,
  `${WORDS} figure{overflow-x:auto}`,
  `${WORDS} table{min-width:36rem;border-collapse:collapse}`,
  `${WORDS} caption{text-align:left;padding:0 0 .5rem}`,
  `${WORDS} td,${WORDS} th{padding:.5rem .75rem;border-top:1px solid #7dd87d55;text-align:left;vertical-align:top}`,
  `@media print{${WORDS},${WORDS} a{color:#1a2e1a;background:#fff}}`,
  `html.words-wait ${WORDS}{display:none}`,
];

// For words that hold a quotation, a small heading, a line across or a picture. The rest do without.
const MORE = /<(?:blockquote|h4|hr|img)\b/;
const MORE_RULES = [
  `${WORDS} blockquote{margin:0 0 1rem;padding-left:1rem;border-left:3px solid #7dd87d}`,
  `${WORDS} h4{font-weight:700;margin:1.25rem 0 .5rem}`,
  `${WORDS} hr{margin:1.5rem 0;border-top:1px solid #7dd87d55}`,
  `${WORDS} img{display:block;max-width:100%;height:auto;margin:0 0 1rem}`,
];

const styleFor = (words: string) => `<style>${[...RULES, ...(MORE.test(words) ? MORE_RULES : [])].join("")}</style>`;

// Without scripts the app never comes, so its loading screen leaves the room to
// the words. The id is for client/src/main.tsx, which takes this away with the
// words: a page somebody saved shows what the app had drawn.
const NO_ROOT = '<noscript id="__words_noscript__"><style>#root{display:none}</style>';
const NO_SCRIPTS = `${NO_ROOT}</noscript>`;
const FOLD = `<script nonce="{{NONCE}}">document.documentElement.classList.add("words-wait")</script>`;

/** The block that stands in front of <div id="root">. `words` is finished HTML, its text already escaped. */
export function pageWords(words: string): string {
  return `${styleFor(words)}${NO_SCRIPTS}${FOLD}<div id="__crawler_content__">${keepBraces(words)}</div>`;
}

/** Asks for a page that waits for its words as long as a program does (waitsForWords in server/_core/vite.ts). */
export const WAIT_FOR_WORDS = "words=wait";

/**
 * For a page whose words come from the database and were not there in the
 * moment a browser is given. With scripts the app draws the page and none of
 * this is looked at. Without them the browser asks once more, by itself, for
 * the page that waits, and until that is there the page says that the thread is
 * on its way. On the page that waited: the words the app has for a thread that
 * did not come, and a way to ask again.
 *
 * `path` is the page's address without its query.
 */
export function wordsNotHere(path: string, { waited }: { waited: boolean }): string {
  const again = `${keepBraces(escapeHtml(path))}?${WAIT_FOR_WORDS}`;
  const [refresh, line, press] = waited
    ? ["", "This thread didn't load.", "Try again"]
    : [`<meta http-equiv="refresh" content="0;url=${again}">`, "This thread is on its way.", "Open it"];
  return `${NO_ROOT}${refresh}<p style="margin:0;padding:2rem 1.25rem;color:#e8f5e8;font:400 1.0625rem/1.65 Georgia,serif">${line} <a href="${again}" style="color:#9de89d;text-decoration:underline">${press}</a></p></noscript>`;
}

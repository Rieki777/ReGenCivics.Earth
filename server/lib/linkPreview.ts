/**
 * The card under a link in the forum: the page's own title, words and picture.
 *
 * A small reader of our own, with the manners of the other ones that fetch an
 * outside page (network-feed.ts, frame-check.ts): the address is checked before
 * it is asked (_core/ssrf.ts), the wait is five seconds, and it stops reading
 * where the head ends. Links do move, to https or to www, so it follows up to
 * three moves and checks each address like the first.
 *
 * It replaced a package that brought a whole HTML parser and an HTTP client
 * along for four lines of a page's head (2026-12-25).
 *
 * A film on YouTube has its own way: YouTube keeps robots out with an empty
 * page, "- YouTube", for most films when a server asks, and has a door for
 * cards beside it.
 */
import { extractYoutubeVideoId } from "../../shared/youtubeVideoId";
import { assertSafeExternalUrl } from "../_core/ssrf";

export type LinkPreview = {
  title: string | null;
  description: string | null;
  image: string | null;
  siteName: string | null;
  /** The address somebody wrote. A page may claim another; the card opens this one. */
  url: string;
};

const WAIT_MS = 5_000;
const MOST_MOVES = 3;
/** YouTube's head is the longest met, 825,000 letters. Nearly all others end within 140,000 (December 2026). */
const MOST_LETTERS = 1_500_000;
/** Tags read in one head, and the letters of one tag. */
const MOST_TAGS = 400;
const MOST_TAG = 8_000;

const nothing = (url: string): LinkPreview => ({ title: null, description: null, image: null, siteName: null, url });

/** Asks for the page. Null when it moves on and on. */
async function ask(first: string, signal: AbortSignal): Promise<{ res: Response; at: string } | null> {
  let at = first;
  for (let moves = 0; moves <= MOST_MOVES; moves++) {
    await assertSafeExternalUrl(at);
    const res = await fetch(at, {
      signal,
      redirect: "manual",
      headers: { accept: "text/html,application/xhtml+xml", "user-agent": "ReGenCivicsLinkPreview/1.0" },
    });
    const to = res.status >= 300 && res.status < 400 ? res.headers.get("location") : null;
    if (!to) return { res, at };
    void res.body?.cancel().catch(() => {});
    at = new URL(to, at).href;
  }
  return null;
}

/** The page as text, as far as its head goes. */
async function readHead(res: Response): Promise<string> {
  const reader = res.body?.getReader();
  if (!reader) return "";
  const named = /charset=["']?([\w-]+)/i.exec(res.headers.get("content-type") ?? "")?.[1];
  let decoder: TextDecoder;
  try { decoder = new TextDecoder(named ?? "utf-8"); } catch { decoder = new TextDecoder(); }
  let text = "";
  while (text.length < MOST_LETTERS) {
    const { done, value } = await reader.read();
    if (done) break;
    const from = Math.max(0, text.length - 7);
    text += decoder.decode(value, { stream: true });
    if (/<\/head>/i.test(text.slice(from))) break;
  }
  void reader.cancel().catch(() => {});
  return text.slice(0, MOST_LETTERS);
}

const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", hellip: "…", ndash: "–", mdash: "—", lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”", bull: "•", middot: "·", copy: "©", reg: "®", trade: "™", eacute: "é" };

/** One line of plain words: entities read once, spaces closed up, no longer than a card can use. */
function words(raw: string | undefined, most: number): string | null {
  if (!raw) return null;
  const text = raw
    .slice(0, most * 8)
    .replace(/&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|([a-z]{2,8}));/gi, (whole, ten, hex, name) => {
      if (name) return NAMED[name.toLowerCase()] ?? whole;
      const code = ten ? Number(ten) : parseInt(hex, 16);
      return code > 31 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : " ";
    })
    .replace(/\s+/g, " ")
    .trim();
  return text ? text.slice(0, most) : null;
}

/** Where a tag that begins at `from` ends, minding quoted values that hold a ">". -1 when it doesn't, within reason. */
function tagEnd(html: string, from: number): number {
  let quote = "";
  for (let i = from; i < Math.min(html.length, from + MOST_TAG); i++) {
    const c = html[i]!;
    if (quote) { if (c === quote) quote = ""; }
    else if (c === '"' || c === "'") quote = c;
    else if (c === ">") return i;
  }
  return -1;
}

/** What the head says about the page: its meta tags by name, and its title. The first of a name counts. */
function readTags(html: string): { meta: Map<string, string>; title: string | undefined } {
  const lower = html.toLowerCase();
  const meta = new Map<string, string>();
  let at = 0;
  for (let n = 0; n < MOST_TAGS; n++) {
    at = lower.indexOf("<meta", at);
    if (at < 0) break;
    const end = tagEnd(html, at);
    if (end < 0) { at += 5; continue; }
    const has: Record<string, string> = {};
    for (const m of html.slice(at + 5, end).matchAll(/([a-z:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/gi)) {
      has[m[1]!.toLowerCase()] ??= m[2] ?? m[3] ?? m[4] ?? "";
    }
    const name = (has.property ?? has.name ?? "").toLowerCase();
    if (name && has.content && !meta.has(name)) meta.set(name, has.content);
    at = end;
  }
  const open = lower.indexOf("<title");
  const from = open < 0 ? -1 : lower.indexOf(">", open) + 1;
  const to = from > 0 ? lower.indexOf("</title", from) : -1;
  return { meta, title: to > 0 ? html.slice(from, to) : undefined };
}

/** The picture's whole address, if it is one a browser would load as a picture. */
function pictureAt(raw: string | undefined, page: string): string | null {
  const text = words(raw, 2_000);
  if (!text) return null;
  try {
    const url = new URL(text, page);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : null;
  } catch { return null; }
}

/** What a page's head says, as a card. `page` is where it was read, for a picture without a host. */
export function previewFrom(html: string, url: string, page: string = url): LinkPreview {
  const { meta, title } = readTags(html);
  const first = (...names: string[]) => names.map((n) => meta.get(n)).find((v) => v?.trim());
  return {
    title: words(first("og:title", "twitter:title"), 300) ?? words(title, 300),
    description: words(first("og:description", "twitter:description", "description"), 500),
    image: pictureAt(first("og:image:secure_url", "og:image", "og:image:url", "twitter:image", "twitter:image:src"), page),
    siteName: words(first("og:site_name", "application-name"), 100),
    url,
  };
}

/** Title, channel and still, from YouTube's own service for cards. Null for a film that is private or gone. */
async function filmCard(film: string, url: string, signal: AbortSignal): Promise<LinkPreview | null> {
  const page = encodeURIComponent(`https://www.youtube.com/watch?v=${film}`);
  const res = await fetch(`https://www.youtube.com/oembed?format=json&url=${page}`, { signal, redirect: "error", headers: { accept: "application/json" } });
  if (!res.ok) return null;
  const card = (await res.json()) as { title?: unknown; author_name?: unknown; thumbnail_url?: unknown };
  const text = (v: unknown) => (typeof v === "string" ? v : undefined);
  const title = words(text(card.title), 300);
  return title ? { title, description: words(text(card.author_name), 100), image: pictureAt(text(card.thumbnail_url), url), siteName: "YouTube", url } : null;
}

/** Never throws: a page that can't be read has an empty card, and the forum shows none. */
export async function readLinkPreview(url: string): Promise<LinkPreview> {
  try {
    const signal = AbortSignal.timeout(WAIT_MS);
    const film = extractYoutubeVideoId(url);
    if (film) return (await filmCard(film, url, signal)) ?? nothing(url);
    const answer = await ask(url, signal);
    if (!answer) return nothing(url);
    const { res, at } = answer;
    if (!res.ok || !/\b(?:text\/html|application\/xhtml\+xml)\b/i.test(res.headers.get("content-type") ?? "")) {
      void res.body?.cancel().catch(() => {});
      return nothing(url);
    }
    return previewFrom(await readHead(res), url, at);
  } catch {
    return nothing(url);
  }
}

const KEEP_MS = 24 * 60 * 60 * 1000;
/** A page that couldn't be read is asked again sooner. */
const KEEP_EMPTY_MS = 60 * 60 * 1000;
const MOST_KEPT = 500;
const kept = new Map<string, { preview: LinkPreview; until: number }>();

/** The card, kept for a day. The oldest goes when there are too many. */
export async function linkPreview(url: string, now: number = Date.now()): Promise<LinkPreview> {
  const hit = kept.get(url);
  if (hit && hit.until > now) return hit.preview;
  const preview = await readLinkPreview(url);
  kept.delete(url);
  kept.set(url, { preview, until: now + (preview.title ? KEEP_MS : KEEP_EMPTY_MS) });
  if (kept.size > MOST_KEPT) kept.delete(kept.keys().next().value!);
  return preview;
}

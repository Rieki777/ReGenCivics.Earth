/**
 * The words of a forum post and its replies as HTML, as /community/post/:id
 * shows them to a signed-out visitor: where it stands, the title, who wrote
 * it, the post, then the replies in the page's order.
 * client/src/pages/CommunityPost.words.test.tsx holds the two together.
 *
 * Members wrote this text. It goes through the page's own steps
 * (client/src/utils/forumText.ts) and the page's markdown parser
 * (markdown-words.tsx), and every link in it says so to search engines. A
 * film at a film service is a link by the name its box carries on the page.
 * Pictures are left out. A text that cannot be drawn is served as it was
 * written.
 *
 * No database and no request in here.
 */
import type { ReactNode } from "react";
import type { ExtraProps } from "react-markdown";
import { filmPlace, parseVideoUrl } from "../../client/src/components/VideoEmbed";
import { forumMarkdown, safeForumHref } from "../../client/src/utils/forumText";
import { decodeEntities } from "../../client/src/utils/sanitize";
import { markdownWords, type LinkAndPicture } from "./markdown-words";
import { escapeHtml } from "./page-words";

/** A post is served whole up to this many characters, and a longer one to the end of a paragraph before it, or of a word. */
export const POST_TEXT_SERVED = 20_000;
/** The first replies, as many as the structured data carries, as long as all of them together stay within as much. */
export const REPLIES_SERVED = 50;

export type ForumReplyWords = { authorName: string; isOp: boolean; content: string };
export type ForumPostWords = {
  title: string;
  authorName: string;
  category?: { name: string; slug: string } | null;
  content: string;
  /** Every reply the page shows, in its order. */
  replies: readonly ForumReplyWords[];
};

const textOf = (node: ReactNode): string =>
  typeof node === "string" || typeof node === "number" ? String(node) : Array.isArray(node) ? node.map(textOf).join("") : "";

const FILM_SERVICE = /(^|\.)(youtube\.com|youtu\.be|youtube-nocookie\.com|vimeo\.com|loom\.com|wistia\.com|wistia\.net)$/;

/** The word a film's box carries on the page, for a film file or for an address at the film service itself. */
function filmName(to: string): string | null {
  const { type, embedUrl } = parseVideoUrl(to);
  if (!to.startsWith("http") || type === "unknown" || !embedUrl) return null;
  return type === "mp4" || FILM_SERVICE.test(new URL(to, "https://regencivics.earth").hostname) ? filmPlace(type) : null;
}

type Part = { type: string; value?: string; children?: Part[] };
const holdsText = (part: Part): boolean => (part.type === "text" ? !!part.value?.trim() : !!part.children?.some(holdsText));

const membersText: LinkAndPicture = {
  a: ({ href, children, node }: { href?: string; children?: ReactNode } & ExtraProps) => {
    const to = safeForumHref(href);
    if (!to || to.startsWith("#")) return <>{children}</>;
    const film = [to, ""].includes(textOf(children).trim()) ? filmName(to) : null;
    // A link around a picture, or around nothing, has no words to press.
    if (!film && !(node && holdsText(node as Part))) return null;
    return <a href={to} rel="ugc nofollow">{film ?? children}</a>;
  },
  img: () => null,
};

/** The HTML of a text is at most this many times as long as the text, and a little. */
const MOST_PER_CHARACTER = 20;

/** A text is drawn with up to this many markdown marks in it. One with more is served as it was written. */
export const MARKS_DRAWN = 2_000;
const MARK = /[*_~`[\]<>|&]/g;

/** One text, drawn by itself. */
function written(content: string): string {
  try {
    if ((content.match(MARK)?.length ?? 0) > MARKS_DRAWN) throw new Error("as it was written");
    const html = markdownWords(forumMarkdown(content), membersText);
    if (html.length <= content.length * MOST_PER_CHARACTER + 1_000) return html;
  } catch {
    // As it was written.
  }
  return `<p>${escapeHtml(decodeEntities(content))}</p>`;
}

function firstPart(content: string): string {
  if (content.length <= POST_TEXT_SERVED) return content;
  let end = content.lastIndexOf("\n\n", POST_TEXT_SERVED);
  if (end <= 0) for (end = POST_TEXT_SERVED; end > 0 && !/\s/.test(content[end]!); ) end--;
  return content.slice(0, end);
}

/** The replies that are served, of all the page shows. */
function firstReplies(replies: readonly ForumReplyWords[]): readonly ForumReplyWords[] {
  let length = 0;
  const past = replies.findIndex((reply) => (length += reply.content.length) > POST_TEXT_SERVED);
  return replies.slice(0, past < 0 ? REPLIES_SERVED : Math.min(past, REPLIES_SERVED));
}

export function forumPostWords(post: ForumPostWords): string {
  const { category, replies } = post;
  const place = category
    ? `<li><a href="/community/c/${escapeHtml(encodeURIComponent(category.slug))}">${escapeHtml(category.name)}</a></li>`
    : "";
  return `
    <article>
      <ul class="links"><li><a href="/community">Forum</a></li>${place}</ul>
      <h1>${escapeHtml(decodeEntities(post.title))}</h1>
      <p><strong>${escapeHtml(post.authorName)}</strong> Author</p>
      ${written(firstPart(post.content))}
      ${replies.length ? `<h2>Replies (${replies.length})</h2>` : ""}
      ${firstReplies(replies)
        .map((r) => `<section>
        <p><strong>${escapeHtml(r.authorName)}</strong>${r.isOp ? " OP" : ""}</p>
        ${written(r.content)}
      </section>`)
        .join("\n      ")}
    </article>
  `;
}

/**
 * The words of a forum post and its replies as HTML, as /community/post/:id
 * shows them to a signed-out visitor: where it stands, the title, who wrote
 * it, the post, then the replies in the page's order.
 * client/src/pages/CommunityPost.words.test.tsx holds the two together.
 *
 * Members wrote this text. It goes through the page's own steps
 * (client/src/utils/forumText.ts) and the page's markdown parser
 * (markdown-words.tsx), and every link in it says so to search engines. A
 * film is a link by the name its box carries on the page. Pictures are left
 * out.
 *
 * No database and no request in here.
 */
import type { ReactNode } from "react";
import { filmPlace, parseVideoUrl } from "../../client/src/components/VideoEmbed";
import { forumMarkdown, safeForumHref } from "../../client/src/utils/forumText";
import { decodeEntities } from "../../client/src/utils/sanitize";
import { markdownWords, type LinkAndPicture } from "./markdown-words";
import { escapeHtml } from "./page-words";

/** A post is served whole up to this many characters, and a longer one to the end of a paragraph before it. */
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

const membersText: LinkAndPicture = {
  a: ({ href, children }) => {
    const to = safeForumHref(href);
    if (!to || to.startsWith("#")) return <>{children}</>;
    const film = parseVideoUrl(to);
    const isFilm = to.startsWith("http") && film.type !== "unknown" && !!film.embedUrl;
    const label = isFilm && [to, ""].includes(textOf(children).trim()) ? filmPlace(film.type) : children;
    return <a href={to} rel="ugc nofollow">{label}</a>;
  },
  img: () => null,
};

const written = (content: string) => markdownWords(forumMarkdown(content), membersText);

function firstPart(content: string): string {
  if (content.length <= POST_TEXT_SERVED) return content;
  const end = content.lastIndexOf("\n\n", POST_TEXT_SERVED);
  return content.slice(0, end > 0 ? end : POST_TEXT_SERVED);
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

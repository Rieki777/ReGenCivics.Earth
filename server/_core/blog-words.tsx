/**
 * The words of a blog post as HTML: its title, its date, the time it takes and
 * who wrote it, then the article. Both are read from where the page reads them
 * (client/src/data/blogPosts.ts and components/blog/articleParts.tsx), and a
 * designed block is the page's own component with its dress taken off.
 * client/src/pages/BlogPost.words.test.tsx holds every post to its page.
 *
 * The file the build writes for a post carries its words in the wrapping
 * (scripts/prerender-blog.mjs). withBlogWords puts these in their place.
 *
 * No database and no request in here.
 */
import { renderToStaticMarkup } from "react-dom/server";
import sanitizeHtml from "sanitize-html";
import { Route, Router } from "wouter";
import { SPECIAL_MARKERS, articleParts } from "../../client/src/components/blog/articleParts";
import { getBlogPost } from "../../client/src/data/blogPosts";
import { formatPostDate, postDateTime } from "../../client/src/lib/postDate";
import { markdownWords, type LinkAndPicture } from "./markdown-words";
import { escapeHtml, pageWords } from "./page-words";

const ours: LinkAndPicture = {
  a: ({ href, children }) => (href ? <a href={href}>{children}</a> : <>{children}</>),
  // Lazy, so a browser that folds the words asks for no picture twice.
  img: ({ src, alt }) => (typeof src === "string" && src ? <img src={src} alt={alt ?? ""} loading="lazy" /> : null),
};

/** What is left of a block: its headings, paragraphs, lists, tables and links. */
const UNDRESSED: sanitizeHtml.IOptions = {
  allowedTags: ["h3", "p", "ul", "ol", "li", "strong", "em", "blockquote", "table", "thead", "tbody", "tr", "th", "td", "a", "br"],
  allowedAttributes: { a: ["href"] },
  nonTextTags: ["svg", "script", "style"],
};

/** A box that holds words and no other box is a paragraph, and two labels or two links side by side are two words. */
function undressed(html: string): string {
  const paragraphs = html
    .replace(/<div[^>]*>((?:[^<]|<\/?(?:span|strong|em|br)\b[^>]*>)*)<\/div>/g, "<p>$1</p>")
    // The number in a circle, which the list says itself.
    .replace(/<span[^>]*>\d+<\/span>/g, "")
    .replace(/<\/span>\s*(?=<span)/g, "</span> ")
    .replace(/<\/a>(?=<a\b)/g, "</a> ");
  return sanitizeHtml(paragraphs, UNDRESSED).replace(/<p>\s*<\/p>/g, "").replace(/<table>[\s\S]*?<\/table>/g, "<figure>$&</figure>");
}

function blockWords(key: string, slug: string): string {
  return undressed(
    renderToStaticMarkup(
      <Router ssrPath={`/blog/${slug}`}>
        <Route path="/blog/:slug">{SPECIAL_MARKERS[key]}</Route>
      </Router>,
    ),
  );
}

const kept = new Map<string, string>();

/** A post's words, or null for a post that is in no file of ours. */
export function blogPostWords(slug: string): string | null {
  const post = getBlogPost(slug);
  if (!post) return null;
  let words = kept.get(slug);
  if (words === undefined) {
    words = `
    <article>
      <h1>${escapeHtml(post.title)}</h1>
      <p><time datetime="${escapeHtml(postDateTime(post.date) ?? post.date)}">${escapeHtml(formatPostDate(post.date))}</time><br>${escapeHtml(post.readTime)}<br>By ${escapeHtml(post.author)}</p>
      ${articleParts(post.content)
        .map((part) => (part.type === "component" ? blockWords(part.key, slug) : markdownWords(part.text, ours)))
        .join("\n      ")}
    </article>
  `;
    kept.set(slug, words);
  }
  return words;
}

/** The wrapping as scripts/prerender-blog.mjs writes it, in front of the app's root. */
const WRAPPING = /<noscript>\s*<article>[\s\S]*?<div id="__prerendered_blog_post__"[\s\S]*?<\/article>\s*<\/div>\s*(?=<div id="root">)/;

/** A post's file with its words in the open, or the file as it is when it holds no wrapping to take their place. */
export function withBlogWords(html: string, words: string): string {
  return html.replace(WRAPPING, () => pageWords(words));
}

/**
 * Markdown as the words of a page (ADR-106): the parser and the plugin the
 * pages use, and nothing on an element but what makes it that element. No
 * class, no style, no id and no raw HTML: a tag somebody typed is text, as it
 * is on the page.
 *
 * Whoever calls it says what a link and a picture become.
 */
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";

const BARE = ["p", "h2", "h3", "h4", "h5", "h6", "ul", "ol", "li", "blockquote", "strong", "em", "del", "code", "thead", "tbody", "tr", "th", "td"] as const;

const bare = Object.fromEntries(
  BARE.map((Tag) => [Tag, ({ children }: { children?: ReactNode }) => <Tag>{children}</Tag>]),
) as Components;

const components: Components = {
  ...bare,
  // The page's own title is the one h1.
  h1: ({ children }) => <h2>{children}</h2>,
  br: () => <br />,
  hr: () => <hr />,
  // A figure scrolls inside itself (page-words.ts).
  pre: ({ children }) => <figure><pre>{children}</pre></figure>,
  table: ({ children }) => <figure><table>{children}</table></figure>,
};

const ALLOWED = [...BARE, "h1", "br", "hr", "pre", "table", "a", "img"];

type Part = { type: string; children?: Part[]; align?: readonly unknown[] | null };

/** A row of a table holds the cells that were written in it, as far as the header goes. Nothing is filled up. */
const cellsAsWritten = () => (tree: unknown) => {
  const parts = [tree as Part];
  for (const part of parts) {
    if (part.type === "table" && part.align) {
      for (const row of part.children ?? []) row.children?.splice(part.align.length);
      part.align = null;
    }
    for (const child of part.children ?? []) parts.push(child);
  }
};

const PLUGINS = [remarkGfm, cellsAsWritten];

export type LinkAndPicture = Required<Pick<Components, "a" | "img">>;

export function markdownWords(markdown: string, drawn: LinkAndPicture): string {
  return renderToStaticMarkup(
    // What is not in the list, such as a checkbox or the box around footnotes, leaves its words.
    <ReactMarkdown remarkPlugins={PLUGINS} allowedElements={ALLOWED} unwrapDisallowed components={{ ...components, ...drawn }}>
      {markdown}
    </ReactMarkdown>,
  );
}

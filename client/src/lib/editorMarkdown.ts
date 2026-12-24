/**
 * The forum editor's markdown, both ways (components/RichEditor.tsx).
 *
 * The editor keeps a TipTap document and hands the page markdown. Until
 * 2026-12-23 it took markdown back as if it were HTML: Preview and then Edit,
 * or any value the page set, flattened a post into one paragraph and lost its
 * headings, lists and line breaks. markdownToEditorHtml reads exactly the
 * markdown serializeDocToMarkdown writes, so a post comes back as it was.
 */

type Node = { type: string; text?: string; attrs?: Record<string, any>; marks?: { type: string; attrs?: Record<string, any> }[]; content?: Node[] };

/** The editor's document as markdown. */
export function serializeDocToMarkdown(doc: Node): string {
  function nodeToMarkdown(node: Node | undefined, ctx: { listType?: "bullet" | "ordered"; orderedIndex?: number } = {}): string {
    if (!node) return "";

    if (node.type === "text") {
      let text = node.text || "";
      for (const mark of node.marks ?? []) {
        if (mark.type === "bold") text = `**${text}**`;
        else if (mark.type === "italic") text = `*${text}*`;
        else if (mark.type === "link") text = `[${text}](${mark.attrs?.href || ""})`;
        else if (mark.type === "code") text = `\`${text}\``;
      }
      return text;
    }

    if (node.type === "bulletList") {
      return (node.content || []).map((child) => nodeToMarkdown(child, { listType: "bullet" })).join("") + "\n";
    }
    if (node.type === "orderedList") {
      const start = node.attrs?.start ?? 1;
      return (node.content || []).map((child, i) => nodeToMarkdown(child, { listType: "ordered", orderedIndex: start + i })).join("") + "\n";
    }

    const children = (node.content || []).map((c) => nodeToMarkdown(c)).join("");

    switch (node.type) {
      case "doc": return children;
      case "paragraph": return children ? `${children}\n\n` : "\n";
      case "heading": return `${"#".repeat(node.attrs?.level || 1)} ${children}\n\n`;
      case "listItem": {
        const body = children.trim();
        if (ctx.listType === "ordered" && ctx.orderedIndex) return `${ctx.orderedIndex}. ${body}\n`;
        return `- ${body}\n`;
      }
      case "blockquote": return `> ${children.trim()}\n\n`;
      case "codeBlock": return `\`\`\`\n${children}\n\`\`\`\n\n`;
      case "hardBreak": return "\n";
      case "horizontalRule": return "---\n\n";
      case "image": return `![${node.attrs?.alt || ""}](${node.attrs?.src || ""})\n\n`;
      default: return children;
    }
  }
  return nodeToMarkdown(doc).trimEnd();
}

const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Links the editor keeps: the web, mail, and the site's own paths. */
const SAFE_HREF = /^(https?:\/\/|mailto:|\/(?!\/)|#)/i;

function inline(md: string): string {
  const codes: string[] = [];
  let s = escapeHtml(md).replace(/`([^`\n]+)`/g, (_m, code: string) => {
    codes.push(code);
    return `%%code${codes.length - 1}%%`;
  });
  s = s.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (m, alt: string, src: string) => (SAFE_HREF.test(src) ? `<img src="${src}" alt="${alt}">` : m));
  // A link to anywhere else stays as the words typed (already escaped):
  // dropping the address turned "note [1](p.12)" into "note 1".
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, text: string, href: string) => (SAFE_HREF.test(href) ? `<a href="${href}">${text}</a>` : m));
  s = s.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");
  s = s.replace(/\*([^*\n]+)\*/g, "<em>$1</em>");
  return s.replace(/%%code(\d+)%%/g, (_m, i: string) => `<code>${codes[Number(i)]}</code>`);
}

const BULLET = /^[-*] (.*)$/;
const ORDERED = /^(\d+)\. (.*)$/;
const HEADING = /^(#{1,6}) (.*)$/;
const IMAGE_LINE = /^!\[([^\]]*)\]\(([^)\s]+)\)$/;
/** A line that carries on the quote or list item above it: a line break typed there (Shift+Enter). */
const carriesOn = (l: string | undefined): l is string =>
  l !== undefined && l.trim() !== "" && !/^(```|---\s*$|\*\*\*\s*$|> |>$)/.test(l) && !HEADING.test(l) && !BULLET.test(l) && !ORDERED.test(l) && !IMAGE_LINE.test(l.trim());

/** Markdown as the editor writes it, as HTML the editor reads into the same document. */
export function markdownToEditorHtml(md: string): string {
  const lines = (md ?? "").replace(/\r\n?/g, "\n").split("\n");
  const out: string[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (line.trim() === "") { i++; continue; }

    if (line.startsWith("```")) {
      const code: string[] = [];
      i++;
      while (i < lines.length && !lines[i].startsWith("```")) code.push(lines[i++]);
      i++; // the closing fence
      out.push(`<pre><code>${escapeHtml(code.join("\n"))}</code></pre>`);
      continue;
    }
    const heading = HEADING.exec(line);
    if (heading) {
      out.push(`<h${heading[1].length}>${inline(heading[2])}</h${heading[1].length}>`);
      i++;
      continue;
    }
    if (/^(---|\*\*\*)\s*$/.test(line)) { out.push("<hr>"); i++; continue; }
    const image = IMAGE_LINE.exec(line.trim());
    if (image && SAFE_HREF.test(image[2])) {
      out.push(`<img src="${escapeHtml(image[2])}" alt="${escapeHtml(image[1])}">`);
      i++;
      continue;
    }
    if (line.startsWith("> ") || line === ">") {
      const quote: string[] = [];
      while (i < lines.length && (lines[i].startsWith("> ") || lines[i] === ">" || carriesOn(lines[i]))) quote.push(lines[i++].replace(/^> ?/, ""));
      out.push(`<blockquote><p>${quote.map(inline).join("<br>")}</p></blockquote>`);
      continue;
    }
    if (BULLET.test(line)) {
      const items: string[] = [];
      while (i < lines.length && BULLET.test(lines[i])) {
        const item = [BULLET.exec(lines[i++])![1]];
        while (carriesOn(lines[i])) item.push(lines[i++]);
        items.push(`<li><p>${item.map(inline).join("<br>")}</p></li>`);
      }
      out.push(`<ul>${items.join("")}</ul>`);
      continue;
    }
    const ordered = ORDERED.exec(line);
    if (ordered) {
      const start = Number(ordered[1]);
      const items: string[] = [];
      while (i < lines.length && ORDERED.test(lines[i])) {
        const item = [ORDERED.exec(lines[i++])![2]];
        while (carriesOn(lines[i])) item.push(lines[i++]);
        items.push(`<li><p>${item.map(inline).join("<br>")}</p></li>`);
      }
      out.push(`<ol${start !== 1 ? ` start="${start}"` : ""}>${items.join("")}</ol>`);
      continue;
    }
    // A paragraph runs to the next blank line or block; its single line
    // breaks are the editor's hard breaks.
    const para: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== "" &&
      !lines[i].startsWith("```") &&
      !HEADING.test(lines[i]) &&
      !BULLET.test(lines[i]) &&
      !ORDERED.test(lines[i]) &&
      !lines[i].startsWith("> ")
    ) para.push(lines[i++]);
    out.push(`<p>${para.map(inline).join("<br>")}</p>`);
  }
  return out.join("");
}

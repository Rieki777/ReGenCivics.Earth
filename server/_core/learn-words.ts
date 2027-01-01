/**
 * The words of the Learn pages as HTML, from the objects the React pages draw
 * (shared/learnContent.ts, client/src/pages/Learn.tsx and LearnArticle.tsx).
 * One source and two renderers, held together in both directions by
 * client/src/pages/Learn.words.test.tsx.
 *
 * No database and no request in here, so the UI harness can draw them too.
 */
import {
  LEARN_ARTICLES,
  LEARN_INDEX,
  getLearnArticle,
  learnSummary,
  parseInline,
  stripInline,
  type LearnArticle,
  type LearnSection,
} from "@shared/learnContent";
import { escapeHtml } from "./page-words";

function inlineToHtml(text: string): string {
  return parseInline(text)
    .map((t) =>
      t.type === "link"
        ? `<a href="${escapeHtml(t.href)}">${escapeHtml(t.label)}</a>`
        : escapeHtml(t.value),
    )
    .join("");
}

function sectionToHtml(s: LearnSection): string {
  const paras = (s.paragraphs || []).map((p) => `<p>${inlineToHtml(p)}</p>`).join("\n");
  const bullets = s.bullets?.length
    ? `<ul>${s.bullets.map((b) => `<li>${inlineToHtml(b)}</li>`).join("")}</ul>`
    : "";
  const table = s.table
    ? `<figure>
        <table>
          <caption>${escapeHtml(s.table.caption)}</caption>
          <thead><tr>${s.table.columns.map((c) => `<th>${escapeHtml(c)}</th>`).join("")}</tr></thead>
          <tbody>${s.table.rows
            .map((r) => `<tr>${r.map((cell) => `<td>${escapeHtml(cell)}</td>`).join("")}</tr>`)
            .join("")}</tbody>
        </table>
        <figcaption>Source: ${
          s.table.sourceUrl
            ? `<a href="${escapeHtml(s.table.sourceUrl)}">${escapeHtml(s.table.source)}</a>`
            : escapeHtml(s.table.source)
        }</figcaption>
      </figure>`
    : "";
  const figure = s.figure
    ? `<figure>
        <p><strong>${escapeHtml(s.figure.value)}</strong> ${escapeHtml(s.figure.label)}</p>
        <figcaption>Source: ${
          s.figure.sourceUrl
            ? `<a href="${escapeHtml(s.figure.sourceUrl)}">${escapeHtml(s.figure.source)}</a>`
            : escapeHtml(s.figure.source)
        }</figcaption>
      </figure>`
    : "";
  return `<section>
      <h2>${escapeHtml(s.heading)}</h2>
      ${paras}
      ${bullets}
      ${table}
      ${figure}
    </section>`;
}

export function learnArticleWords(a: LearnArticle): string {
  const related = a.related
    .map((slug) => getLearnArticle(slug))
    .filter((x): x is LearnArticle => Boolean(x));

  return `
    <article>
      <h1>${escapeHtml(a.title)}</h1>
      <p><strong>${escapeHtml(stripInline(a.answer))}</strong></p>
      <p>By ${escapeHtml(a.author)}, ${escapeHtml(a.authorTitle)}.
        Published <time datetime="${a.published}">${a.published}</time>.
        Updated <time datetime="${a.updated}">${a.updated}</time>.</p>
      ${a.sections.map(sectionToHtml).join("\n")}
      <section>
        <h2>Questions people ask</h2>
        ${a.faqs.map((f) => `<h3>${escapeHtml(f.question)}</h3><p>${escapeHtml(f.answer)}</p>`).join("\n")}
      </section>
      <section>
        <h2>Next step</h2>
        <ul>${a.nextSteps
          .map(
            (n) =>
              `<li><a href="${escapeHtml(n.href)}">${escapeHtml(n.label)}</a>: ${escapeHtml(n.blurb)}</li>`,
          )
          .join("")}</ul>
      </section>
      ${
        related.length
          ? `<section><h2>Related</h2><ul class="links">${related
              .map((r) => `<li><a href="/learn/${r.slug}">${escapeHtml(r.title)}</a></li>`)
              .join("")}</ul></section>`
          : ""
      }
    </article>
  `;
}

export function learnIndexWords(): string {
  return `
    <article>
      <h1>${escapeHtml(LEARN_INDEX.heading)}</h1>
      <p>${inlineToHtml(LEARN_INDEX.opening)}</p>
      <ul>
        ${LEARN_ARTICLES.map(
          (a) => `<li><a href="/learn/${a.slug}">${escapeHtml(a.title)}</a>: ${escapeHtml(learnSummary(a))}</li>`,
        ).join("\n")}
      </ul>
      <p>${inlineToHtml(LEARN_INDEX.closing)}</p>
    </article>
  `;
}

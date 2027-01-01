/**
 * JsonLD - Structured data for one page, drawn where the page puts it.
 * Used for rich results in search engines.
 *
 * Every page's code already carries ReGen Civics and its website, each under
 * one address (client/index.html, held to shared/entities.ts). So no builder
 * here describes either: an entry that names a publisher, an organizer or the
 * site points at that address with ORG_REF or WEBSITE_REF.
 *
 * Security note: JSON.stringify by itself does NOT escape `</script>` or
 * Unicode separators that can break out of an inline <script> tag. Author-
 * controlled fields (blog title, excerpt) flow through here, so we replace
 * the dangerous sequences with their \uXXXX escapes before injecting.
 */

import { ORG_REF } from "@shared/entities";
import { SITE_ORIGIN } from "@shared/siteContext";

interface JsonLDProps {
  data: Record<string, unknown>;
}

/** Escape characters that can break out of a <script> tag context. */
function safeJsonForScript(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

export function JsonLD({ data }: JsonLDProps) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: safeJsonForScript(data) }}
    />
  );
}

// ─── Common schema builders ───────────────────────────────────────────────────

export const schemas = {
  // investmentFund was removed 2026-08-30. It declared a FinancialProduct,
  // named after a fund that does not exist under a name nothing else used, and
  // described as open to accredited investors, to every search engine and AI
  // crawler that loaded /fund. Since 2026-09-27 /fund describes a cooperative
  // in formation that is not a legal entity, so there is no financial product to
  // describe, and it gets no schema. Facts live in shared/fund.ts (COOP).

  /**
   * The questions one page asks and answers, under that page's address. The
   * set in every page's code is the home page's, under its own
   * (client/index.html), so a reader can tell the two apart. A page adds a set
   * only for questions the home page's set does not answer.
   */
  faqPage: (path: `/${string}`, faqs: Array<{ question: string; answer: string }>) => ({
    "@context": "https://schema.org",
    "@type": "FAQPage",
    "@id": `${SITE_ORIGIN}${path}#faq`,
    url: `${SITE_ORIGIN}${path}`,
    mainEntity: faqs.map((faq) => ({
      "@type": "Question",
      name: faq.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: faq.answer,
      },
    })),
  }),

  breadcrumb: (items: Array<{ name: string; url: string }>) => ({
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: item.url,
    })),
  }),

  event: (event: {
    name: string;
    description: string;
    startDate: string;
    url: string;
  }) => ({
    "@context": "https://schema.org",
    "@type": "Event",
    name: event.name,
    description: event.description,
    startDate: event.startDate,
    url: event.url,
    organizer: ORG_REF,
    eventAttendanceMode: "https://schema.org/OnlineEventAttendanceMode",
    eventStatus: "https://schema.org/EventScheduled",
  }),

  /** BlogPosting, for individual blog post pages. Enables Google Article rich results. */
  blogPosting: (post: {
    title: string;
    excerpt: string;
    author: string;
    date: string;
    image: string;
    url: string;
    tags?: string[];
  }) => ({
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: post.title,
    description: post.excerpt,
    datePublished: post.date,
    dateModified: post.date,
    author: {
      "@type": "Person",
      name: post.author,
    },
    publisher: ORG_REF,
    image: post.image.startsWith("http") ? post.image : `https://regencivics.earth${post.image}`,
    url: post.url,
    mainEntityOfPage: { "@type": "WebPage", "@id": post.url },
    keywords: post.tags?.join(", "),
  }),
};

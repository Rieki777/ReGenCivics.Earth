/**
 * What becomes of a forum post's text before it is drawn. The page
 * (components/ForumMarkdown.tsx) and the server, which puts a post's words in
 * the page itself (server/_core/forum-words.tsx), both read it from here, so a
 * post says the same in both.
 */
import { sanitizeForClient } from '@/utils/sanitize';

/**
 * Convert bare URLs to markdown links so they render as clickable links.
 * Skips URLs already inside a markdown link [text](url) or angle-bracket <url>.
 *
 * Uses a capture-group approach instead of a negative lookbehind because
 * lookbehind (?<! ... ) was not supported in Safari until 16.4 (March 2023)
 * and throws a SyntaxError at module-evaluation time on earlier iOS versions,
 * which white-screens the forum for those users.
 */
function linkifyBareUrls(text: string): string {
  // Capture the character before each URL. If it is "](" or "<" the URL
  // is already inside a link construct, so re-emit it unchanged.
  return text.replace(
    /(]\(|<)?(https?:\/\/[^\s\)\]>]+)/g,
    (_, prefix, url) => {
      if (prefix) return prefix + url;
      return `[${url}](${url})`;
    }
  );
}

/** The markdown a post or a reply is drawn from. */
export function forumMarkdown(content: string): string {
  return linkifyBareUrls(sanitizeForClient(content));
}

/** URL protocol validation: only http, https and mailto lead anywhere; javascript:, data: and the rest become "#". */
export function safeForumHref(href: string | undefined): string | undefined {
  if (!href) return href;
  try {
    const parsed = new URL(href, typeof window !== 'undefined' ? window.location.href : 'https://regencivics.earth');
    return ['http:', 'https:', 'mailto:'].includes(parsed.protocol) ? href : '#';
  } catch {
    return '#';
  }
}

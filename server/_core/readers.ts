/**
 * The programs that read pages and say who they are.
 *
 * AI_READERS is the list the log names them by ("[ai-crawler]"), and robots.txt
 * welcomes them by the same names. Nothing here is refused anything: it decides
 * what a page is served with, such as no loading quote (first-sign.tsx).
 */
export const AI_READERS = /(GPTBot|ChatGPT-User|OAI-SearchBot|ClaudeBot|Claude-User|Claude-SearchBot|Claude-Web|Anthropic-AI|PerplexityBot|Perplexity-User|Google-Extended|CCBot|Bytespider|Meta-ExternalAgent|Meta-ExternalFetcher|Applebot|cohere-ai|MistralAI-User|Amazonbot|DuckAssistBot|YouBot)/i;

/** Search engines, link previews and the like. */
const OTHER_READERS = /bot\b|crawl|spider|slurp|GPT|Claude|Perplexity|facebookexternalhit|preview|google-|googleother|yeti|qwantify|archiver/i;

export const isReader = (userAgent: string): boolean => AI_READERS.test(userAgent) || OTHER_READERS.test(userAgent);

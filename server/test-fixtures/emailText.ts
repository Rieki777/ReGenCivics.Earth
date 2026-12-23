/**
 * An email's body as a reader without HTML gets it. sendEmail passes no text
 * part, so Resend writes one from the HTML: words in order, one block per
 * line, each link's address after its label.
 */
import { decodeBasicEntities } from "@shared/htmlText";

export function emailText(html: string): string {
  return decodeBasicEntities(
    html
      .replace(/<a\b[^>]*\bhref="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, "$2 [$1]")
      .replace(/<\/(?:p|h[1-6]|li|div|ul|ol)>|<br\s*\/?>/gi, "\n")
      .replace(/<[^>]+>/g, ""),
  )
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
}

/**
 * Full letter HTML for announcement and one-pager layouts.
 * Inner HTML is produced by the markdown converter. Chrome lives here so
 * preview and send use the same document. sendEmail must skip its branded
 * wrap for these layouts or the header would appear twice.
 */

import { EMAIL_BANNER_BG, EMAIL_BODY_TEXT, EMAIL_HEADER_TEXT, EMAIL_MUTED_TEXT, emailColorSchemeHead } from "./emailChrome";
import { LETTER_LOGO_URL, NEWSLETTER_POSTAL_ADDRESS, type LetterLayout } from "./letterLayout";
import { markdownToEmailHtml, wrapEmailHtml } from "./emailMarkdown";

export type LetterDocumentExtras = {
  /** Canonical signed prefs URL. Footer CTA is always Manage email preferences. */
  managePreferencesUrl?: string;
  /**
   * Href alias used by Outbound compose. Same destination as
   * managePreferencesUrl. The visible label stays Manage email preferences.
   */
  unsubscribeUrl?: string;
  postalAddress?: string;
  /**
   * List mail (campaign email followers, the crowdpool waitlist). Replaces
   * the newsletter footer: says why this person gets the letter and links
   * their own token unsubscribe page. Never the newsletter prefs link.
   */
  listFooter?: ListFooter;
};

export type ListFooter = {
  /** e.g. "You asked for news about Harmony Valley on regencivics.earth." */
  reason: string;
  /** e.g. "Stop these emails" */
  linkLabel: string;
  url: string;
};

function escapeAttr(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
}

/**
 * Canonical CAN-SPAM footer for community / newsletter mail.
 * The only footer CTA is Manage email preferences. Unsubscribe-from-all
 * lives on that page. Do not add a separate Unsubscribe link here.
 */
export function newsletterLegalFooterHtml(
  prefsUrl: string,
  postalAddress = NEWSLETTER_POSTAL_ADDRESS,
): string {
  const href = prefsUrl.trim();
  if (!href) return "";
  const postal = postalAddress.trim() || NEWSLETTER_POSTAL_ADDRESS;
  return `<p class="rc-legal" style="color:${EMAIL_MUTED_TEXT};font-size:11px;margin:16px 0 0 0;line-height:1.6;font-family:Georgia,'Times New Roman',serif;">
    You are receiving this because you subscribed to ReGen Civics community mail.
    <a href="${escapeAttr(href)}" style="color:${EMAIL_MUTED_TEXT};">Manage email preferences</a><br/>
    ${escapeAttr(postal)}
  </p>`;
}

/** @deprecated Use newsletterLegalFooterHtml. Same helper, same wording. */
export const managePreferencesFooterHtml = newsletterLegalFooterHtml;

function escapeText(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** CAN-SPAM footer for list mail: the reason, the person's own stop link, the postal address. */
export function listLegalFooterHtml(footer: ListFooter, postalAddress = NEWSLETTER_POSTAL_ADDRESS): string {
  const href = footer.url.trim();
  if (!href) return "";
  const postal = postalAddress.trim() || NEWSLETTER_POSTAL_ADDRESS;
  return `<p class="rc-legal" style="color:${EMAIL_MUTED_TEXT};font-size:11px;margin:16px 0 0 0;line-height:1.6;font-family:Georgia,'Times New Roman',serif;">
    ${escapeText(footer.reason)}
    <a href="${escapeAttr(href)}" style="color:${EMAIL_MUTED_TEXT};text-decoration:underline;">${escapeText(footer.linkLabel || "Stop these emails")}</a><br/>
    ${escapeAttr(postal)}
  </p>`;
}

function prefsHref(extras?: LetterDocumentExtras): string {
  return (extras?.managePreferencesUrl || extras?.unsubscribeUrl || "").trim();
}

/** The footer a letter carries: the list footer for list mail, else the newsletter prefs footer. */
export function letterLegalFooter(extras?: LetterDocumentExtras): string {
  if (extras?.listFooter) return listLegalFooterHtml(extras.listFooter, extras.postalAddress);
  const href = prefsHref(extras);
  return href ? newsletterLegalFooterHtml(href, extras?.postalAddress) : "";
}

function letterHeader(): string {
  return `
    <tr>
      <td class="rc-banner" bgcolor="${EMAIL_BANNER_BG}" style="background-color:${EMAIL_BANNER_BG};padding:28px 20px;text-align:center;">
        <img src="${LETTER_LOGO_URL}" width="72" height="72" alt="ReGen Civics" style="display:block;margin:0 auto 10px auto;background:#ffffff;border-radius:12px;padding:4px;" />
        <p class="rc-banner-title" style="color:${EMAIL_HEADER_TEXT};margin:0;font-family:Georgia,'Times New Roman',serif;font-size:24px;font-weight:bold;">ReGen Civics</p>
        <p class="rc-banner-eyebrow" style="color:${EMAIL_HEADER_TEXT};margin:6px 0 0 0;font-size:12px;font-family:Georgia,'Times New Roman',serif;">An Infinite Game for the ReGenerative Renaissance</p>
      </td>
    </tr>`;
}

function letterFooter(compact: boolean, legalFooter = ""): string {
  if (compact) {
    return `
    <tr>
      <td class="rc-card" style="background:#f4f7f4;padding:18px 20px;border-top:3px solid ${EMAIL_BANNER_BG};text-align:center;">
        <p class="rc-text" style="color:${EMAIL_BODY_TEXT};font-size:12px;margin:0;font-family:Georgia,'Times New Roman',serif;">
          <a href="https://regencivics.earth" style="color:${EMAIL_BODY_TEXT};">regencivics.earth</a>
        </p>
        ${legalFooter}
      </td>
    </tr>`;
  }
  return `
    <tr>
      <td class="rc-card" style="background:#f4f7f4;padding:22px 20px;border-top:3px solid ${EMAIL_BANNER_BG};">
        <p class="rc-text" style="color:${EMAIL_BODY_TEXT};font-size:13px;margin:0 0 10px 0;text-align:center;font-family:Georgia,'Times New Roman',serif;">
          Questions or want to talk? We don't respond to emails directly. Use the Connect form and we'll route it.
        </p>
        <p style="text-align:center;margin:0 0 12px 0;">
          <a class="rc-button" href="https://regencivics.earth/connect?path=something_else" style="display:inline-block;background:${EMAIL_BANNER_BG};color:${EMAIL_HEADER_TEXT};text-decoration:none;padding:10px 20px;border-radius:6px;font-size:13px;font-weight:bold;font-family:Georgia,'Times New Roman',serif;">Open the Connect form</a>
        </p>
        <p class="rc-text" style="color:${EMAIL_BODY_TEXT};font-size:12px;margin:0;text-align:center;font-family:Georgia,'Times New Roman',serif;">
          <a href="https://regencivics.earth" style="color:${EMAIL_BODY_TEXT};">regencivics.earth</a>
        </p>
        ${legalFooter}
      </td>
    </tr>`;
}

export function brandedLetterDocument(
  inner: string,
  layout: LetterLayout,
  extras?: LetterDocumentExtras,
): string {
  const width = layout === "one_pager" ? 680 : 600;
  const pad = layout === "one_pager" ? "22px 22px" : "30px 25px";
  const signed = /regen civics team/i.test(inner);
  const signature = signed
    ? ""
    : `<div style="margin-top:25px;padding-top:20px;border-top:1px solid #e0e0e0;"><p class="rc-text" style="color:${EMAIL_BODY_TEXT};font-weight:bold;font-family:Georgia,'Times New Roman',serif;margin:0;">The ReGen Civics Team</p></div>`;
  const legal = letterLegalFooter(extras);

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  ${emailColorSchemeHead()}
  <title>ReGen Civics</title>
</head>
<body style="margin:0;padding:0;background-color:#f5f5f5;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f5f5f5;">
    <tr>
      <td align="center" style="padding:20px 8px;">
        <table role="presentation" width="${width}" cellspacing="0" cellpadding="0" border="0" style="max-width:${width}px;width:100%;background:#ffffff;border-radius:8px;">
          ${letterHeader()}
          <tr>
            <td style="padding:${pad};font-family:Georgia,'Times New Roman',serif;">
              ${inner}${signature}
            </td>
          </tr>
          ${letterFooter(layout === "one_pager", legal)}
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function markdownLetterDocument(
  markdown: string,
  layout: LetterLayout = "plain",
  extras?: LetterDocumentExtras,
): string {
  const inner = markdownToEmailHtml(markdown, layout);
  if (layout === "plain") {
    return wrapEmailHtml(inner, letterLegalFooter(extras));
  }
  return brandedLetterDocument(inner, layout, extras);
}

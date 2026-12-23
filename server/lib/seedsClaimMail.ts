/**
 * The email and the in-app notice a claimant gets when a person decides their
 * SEEDS claim. The claim page promises updates at the address they gave, and
 * until ADR-86 nothing sent one.
 */
import { textForEmail } from "../../shared/htmlText";

export type ClaimDecision = "approved" | "denied" | "flagged";

const tokens = (n: number) => Math.round(n).toLocaleString("en-US");
const usd = (n: number) =>
  n.toLocaleString("en-US", { style: "currency", currency: "USD" });

export function seedsClaimDecisionMail(input: {
  decision: ClaimDecision;
  seedsAccount: string;
  claimedUsdAmount: number;
  regenAmount: number;
  /** $ReGen on their profile for this claim after the decision. */
  credited: boolean;
  /** $ReGen taken back by a denial. */
  reversed: number;
  message?: string | null;
  claimUrl: string;
  profileUrl: string;
  connectUrl: string;
}): { subject: string; html: string; title: string; summary: string } {
  const account = input.seedsAccount;
  const amount = `${tokens(input.regenAmount)} $ReGen`;

  let subject: string;
  let paragraphs: string[];
  let link: { href: string; label: string };

  if (input.decision === "approved") {
    subject = `Your SEEDS claim for ${account} is approved`;
    paragraphs = [
      `We checked your claim for ${account} and approved it at ${usd(input.claimedUsdAmount)}, which is ${amount}.`,
      input.credited
        ? "The tokens are on your ReGen Civics profile now."
        : "Sign in with this email address and open the claim page to link the claim to your profile.",
    ];
    link = input.credited
      ? { href: input.profileUrl, label: "See them on your profile" }
      : { href: input.claimUrl, label: "Open the claim page" };
  } else if (input.decision === "flagged") {
    subject = `We need more from you on your SEEDS claim for ${account}`;
    paragraphs = [
      `We looked at your claim for ${account} at ${usd(input.claimedUsdAmount)} and could not confirm it with what you sent.`,
      "Open the claim page, look up the same account and send the claim again with more proof. The new version replaces the old one, so include everything you want us to see.",
    ];
    link = { href: input.claimUrl, label: "Add more proof" };
  } else {
    subject = `Your SEEDS claim for ${account} was denied`;
    paragraphs = [
      `We checked your claim for ${account} against the Telos blockchain and your evidence, and we denied it. A denial covers the whole claim, including the purchases we had on record.`,
      ...(input.reversed > 0
        ? [`The ${tokens(input.reversed)} $ReGen it had put on your profile has been taken back.`]
        : []),
      "If we got this wrong, write to us and tell us what we missed.",
    ];
    link = { href: input.connectUrl, label: "Write to us" };
  }

  const p = (html: string) => `<p style="color:#333;font-size:15px;line-height:1.6;margin:0 0 14px 0;">${html}</p>`;
  const note = input.message?.trim();
  const html = [
    ...paragraphs.map((text) => p(textForEmail(text))),
    ...(note
      ? [
          p("<strong>From the person who reviewed it:</strong>"),
          `<blockquote style="margin:0 0 14px 0;padding:10px 14px;border-left:3px solid #4a7c59;color:#333;font-size:15px;line-height:1.6;white-space:pre-wrap;">${textForEmail(note)}</blockquote>`,
        ]
      : []),
    p(`<a href="${textForEmail(link.href)}" style="color:#1a472a;font-weight:600;">${textForEmail(link.label)}</a>`),
  ].join("\n");

  return {
    subject,
    html,
    title: subject,
    summary: note ? `${paragraphs[0]} ${note}` : paragraphs[0],
  };
}

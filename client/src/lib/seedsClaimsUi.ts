/**
 * Shared mapping between the public SEEDS claim form, the stored row, and
 * the admin list/detail UI. The form, schema, and admin tab drifted onto
 * different field names; these helpers are the contract that keeps them
 * aligned so a submitted answer cannot vanish between submit and review.
 */
import {
  SEEDS_CLAIM_MAX_USD,
  SEEDS_EVIDENCE_MAX_LINKS,
  extractEvidenceLinks,
} from "@shared/seedsClaims";

export { parseEvidenceUrls } from "@shared/seedsClaims";

export type SeedsClaimEvidenceFile = {
  name: string;
  url: string;
  size: number;
  type: string;
};

/**
 * What the claimant says about the total we show them.
 *   all     it is right and they still hold all of it
 *   less    they sold, spent or sent some of it
 *   custom  their own total, with proof; the only choice without records
 */
export type SeedsClaimChoice = "all" | "less" | "custom";

export type SeedsClaimFormData = {
  seedsAccount: string;
  /** Whether we have purchases on record for the account. */
  found: boolean;
  totalUsd: number;
  transactions: Array<{ transactionId: string; date: string; usdValue: number }>;
  /** Status of the claim already filed for this account, when there is one. */
  existingStatus: string | null;
  choice: SeedsClaimChoice;
  /** Money fields keep the text as typed, so "0.5" and "1.500,00" can be typed at all. */
  spentText: string;
  customText: string;
  disputeExplanation: string;
  disputeEvidence: SeedsClaimEvidenceFile[];
  /** Links as typed, one per line. */
  evidenceLinks: string;
  baseWalletAddress: string;
  email: string;
  confirmedAccurate: boolean;
};

export const EMPTY_SEEDS_CLAIM: SeedsClaimFormData = {
  seedsAccount: "",
  found: false,
  totalUsd: 0,
  transactions: [],
  existingStatus: null,
  choice: "all",
  spentText: "",
  customText: "",
  disputeExplanation: "",
  disputeEvidence: [],
  evidenceLinks: "",
  baseWalletAddress: "",
  email: "",
  confirmedAccurate: false,
};

const DIGITS_AND_MARKS = /^[0-9.,]+$/;

/**
 * Read a USD amount the way people write one: "1500", "$1,500.50", "1.500,50",
 * "1 500". Null when it isn't an amount.
 *
 * The number inputs this replaces wiped a typed "0", so "0.50" could not be
 * entered, and dropped commas without a word. One separator followed by exactly
 * three digits groups thousands, because nobody pays in tenths of a cent. The
 * page shows the amount it read beside the field either way.
 */
export function parseUsdInput(text: string): number | null {
  const s = text.replace(/usd/gi, "").replace(/[$€'’\s]/g, "");
  if (!DIGITS_AND_MARKS.test(s) || !/[0-9]/.test(s)) return null;

  const lastDot = s.lastIndexOf(".");
  const lastComma = s.lastIndexOf(",");
  const at = Math.max(lastDot, lastComma);
  if (at < 0) return Number(s);

  const before = s.slice(0, at);
  const after = s.slice(at + 1);
  const bothKinds = lastDot >= 0 && lastComma >= 0;
  const markCount = s.split(s[at]).length - 1;
  const groupsThousands = !bothKinds && after.length === 3 && /^[1-9][0-9]{0,2}$/.test(before);
  // A mark used twice can only be grouping ("1,000,000").
  const isDecimal = markCount === 1 && !groupsThousands;

  const whole = (isDecimal ? before : s).replace(/[.,]/g, "") || "0";
  const n = Number(isDecimal && after ? `${whole}.${after}` : whole);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
}

/** The USD this form is asking for, by the choice made. */
export function seedsClaimUsd(form: SeedsClaimFormData): number {
  if (form.choice === "custom") return parseUsdInput(form.customText) ?? 0;
  if (form.choice === "less") {
    return Math.max(0, form.totalUsd - (parseUsdInput(form.spentText) ?? 0));
  }
  return form.totalUsd;
}

export type SeedsClaimField =
  | "spentText"
  | "customText"
  | "disputeExplanation"
  | "disputeEvidence";

/** What is still missing on the review step, by field. Empty when it can go on. */
export function seedsClaimProblems(
  form: SeedsClaimFormData,
  signedIn: boolean,
): Partial<Record<SeedsClaimField, string>> {
  const problems: Partial<Record<SeedsClaimField, string>> = {};
  if (form.choice === "less") {
    const spent = parseUsdInput(form.spentText);
    if (spent == null || spent <= 0) {
      problems.spentText = "Enter the USD value you sold, spent or sent, for example 250.";
    } else if (spent >= form.totalUsd) {
      problems.spentText = `That is all of the $${formatClaimUsd(form.totalUsd)} on record, so there is nothing left to claim. If you put in more than our records show, choose "My total is different".`;
    }
  }
  if (form.choice === "custom") {
    const total = parseUsdInput(form.customText);
    if (total == null || total <= 0) {
      problems.customText = "Enter your total in USD, for example 1500.";
    } else if (total > SEEDS_CLAIM_MAX_USD) {
      problems.customText = `That is above $${SEEDS_CLAIM_MAX_USD.toLocaleString("en-US")}. Check it for an extra digit.`;
    }
    if (!form.disputeExplanation.trim()) {
      problems.disputeExplanation = "Tell us how you got to your total.";
    }
    if (!signedIn) {
      problems.disputeEvidence = "Sign in to add your proof. What you have typed stays here.";
    } else if (
      form.disputeEvidence.length === 0 &&
      extractEvidenceLinks(form.evidenceLinks).length === 0
    ) {
      problems.disputeEvidence = "Add at least one screenshot, file or link we can check.";
    }
  }
  return problems;
}

/** Payload `seedsClaims.submit` expects. */
export function buildSeedsClaimSubmitInput(
  form: SeedsClaimFormData,
  regenPerUsd: number,
) {
  const custom = form.choice === "custom";
  const claimedUsdAmount = seedsClaimUsd(form);
  const evidence = custom
    ? [
        ...form.disputeEvidence.map((f) => f.url),
        ...extractEvidenceLinks(form.evidenceLinks).slice(0, SEEDS_EVIDENCE_MAX_LINKS),
      ]
    : [];
  return {
    seedsAccount: form.seedsAccount.trim(),
    email: form.email.trim(),
    originalUsdTotal: form.totalUsd,
    spentUsdAmount: form.choice === "less" ? parseUsdInput(form.spentText) ?? 0 : 0,
    claimedUsdAmount,
    regenAmount: claimedUsdAmount * regenPerUsd,
    baseWalletAddress: form.baseWalletAddress.trim(),
    isDispute: custom,
    disputeReason: custom ? form.disputeExplanation.trim() || undefined : undefined,
    evidenceUrls: evidence.length > 0 ? JSON.stringify(evidence) : undefined,
  };
}

const text = (v: unknown): string => (typeof v === "string" ? v : "");

/**
 * Bring a saved draft back, whatever version of the page wrote it.
 *
 * Drafts from before 2026-12-22 kept a custom total in `spentAmount` and marked
 * it with `isOnDisputePath`. The page restored those onto step 1, which showed
 * nothing for them, so anyone who was sent to sign in halfway came back to an
 * empty page.
 */
export function readSeedsClaimDraft(
  raw: string | null,
): { form: SeedsClaimFormData; step: number } | null {
  if (!raw) return null;
  let saved: any;
  try {
    saved = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!saved || typeof saved !== "object") return null;

  const form: SeedsClaimFormData = {
    ...EMPTY_SEEDS_CLAIM,
    seedsAccount: text(saved.seedsAccount),
    disputeExplanation: text(saved.disputeExplanation),
    evidenceLinks: text(saved.evidenceLinks),
    baseWalletAddress: text(saved.baseWalletAddress),
    email: text(saved.email),
    totalUsd: Number(saved.totalUsd) || 0,
    existingStatus: text(saved.existingStatus) || null,
    disputeEvidence: (Array.isArray(saved.disputeEvidence) ? saved.disputeEvidence : [])
      .filter((f: any) => f && typeof f.url === "string" && typeof f.name === "string")
      .map((f: any) => ({ name: f.name, url: f.url, size: Number(f.size) || 0, type: text(f.type) })),
    transactions: (Array.isArray(saved.transactions) ? saved.transactions : [])
      .filter((t: any) => t && typeof t.transactionId === "string")
      .map((t: any) => ({
        transactionId: t.transactionId,
        date: String(t.date ?? ""),
        usdValue: Number(t.usdValue ?? t.usdAmount) || 0,
      })),
  };
  // Only an email is what the page fills in by itself. That is not a draft.
  if (!form.seedsAccount && !form.baseWalletAddress && !form.disputeExplanation) return null;

  let step = Number(saved.step) || 1;
  if (typeof saved.choice === "string") {
    form.found = saved.found === true;
    form.choice = saved.choice === "less" || saved.choice === "custom" ? saved.choice : "all";
    form.spentText = text(saved.spentText);
    form.customText = text(saved.customText);
  } else {
    const amount = Number(saved.spentAmount) > 0 ? String(saved.spentAmount) : "";
    form.found = saved.isOnDisputePath !== true && form.totalUsd > 0;
    if (saved.isOnDisputePath === true) {
      form.customText = amount;
      step = 2;
    } else if (saved.hasSpentTokens === true) {
      form.choice = "less";
      form.spentText = amount;
    }
  }
  if (!form.seedsAccount) step = 1;
  // Without records on file, a custom total is the only way to claim.
  if (!form.found && step > 1) form.choice = "custom";
  return { form, step: Math.min(Math.max(Math.trunc(step), 1), 4) };
}

/**
 * The admin list UI is 1-indexed ("Page 1 of N"). The tRPC procedure is
 * 0-indexed (`offset = page * limit`). Sending the UI page through unchanged
 * skipped the first page of claims.
 */
export function adminListPageToApiPage(uiPage: number): number {
  if (!Number.isFinite(uiPage) || uiPage < 1) return 0;
  return Math.floor(uiPage) - 1;
}

export function formatClaimUsd(amount: number | null | undefined): string {
  const n = Number(amount);
  if (!Number.isFinite(n)) return "-";
  return n.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function formatClaimTokens(amount: number | null | undefined): string {
  const n = Number(amount);
  if (!Number.isFinite(n)) return "-";
  return n.toLocaleString("en-US", {
    maximumFractionDigits: 2,
  });
}

/** Whether an evidence link is a picture the admin tab can show in place. */
export function isEvidenceImage(url: string): boolean {
  return /\.(jpe?g|png|webp|gif)$/i.test(url.split(/[?#]/)[0]);
}

/** Title-case a claim status for badges (pending → Pending). */
export function formatClaimStatus(status: string | null | undefined): string {
  if (!status) return "Unknown";
  return String(status)
    .replace(/_/g, " ")
    .trim()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

/**
 * "Filed by" line: prefer account-holder name when known, always show email.
 * Name may come from a users join; SEEDS account is a last-resort label.
 */
export function formatClaimFiledBy(claim: {
  email?: string | null;
  filerName?: string | null;
  seedsAccount?: string | null;
}): { name: string; email: string; line: string } {
  const email = (claim.email || "").trim() || "—";
  const name =
    (claim.filerName || "").trim() ||
    (claim.seedsAccount || "").trim() ||
    "";
  if (name && name !== email) {
    return { name, email, line: `${name} · ${email}` };
  }
  return { name: name || email, email, line: email };
}

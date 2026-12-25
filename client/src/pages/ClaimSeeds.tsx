/**
 * ClaimSeeds.tsx
 * Multi-step form for SEEDS token holders to claim $ReGen tokens.
 *
 * Step 1: look up the SEEDS account
 * Step 2: say whether our total is right. Three answers: it is, some of it was
 *         sold or spent, or my own total with proof (a custom claim). An
 *         account we have no records for goes straight to the custom form.
 * Step 3: Base wallet and email
 * Step 4: confirm and send
 *
 * A plain claim for what our records show is approved on the spot for a
 * signed-in member. A custom claim waits for a person (ADR-86).
 */

import { useEffect, useRef, useState } from "react";
import { PageWrapper } from "@/components/PageWrapper";
import { useAuth } from "@/_core/hooks/useAuth";
import { useGameMechanics } from "@/hooks/useGameMechanics";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Checkbox } from "@/components/ui/checkbox";
import { CustomClaimFields, FieldProblem, TruthNotice } from "@/components/claim/CustomClaimFields";
import { quietly } from "@/lib/pressFailed";
import { trpc } from "@/lib/trpc";
import {
  ArrowRight,
  ArrowLeft,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  ExternalLink,
  Save,
  HelpCircle,
  Info,
} from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { pictureSet } from "@/lib/utils";
import { Link } from "wouter";
import {
  EMPTY_SEEDS_CLAIM,
  buildSeedsClaimSubmitInput,
  formatClaimTokens,
  formatClaimUsd,
  readSeedsClaimDraft,
  seedsClaimProblems,
  seedsClaimUsd,
  type SeedsClaimChoice,
  type SeedsClaimField,
  type SeedsClaimFormData,
} from "@/lib/seedsClaimsUi";
import { SEEDS_ACCOUNT_PATTERN, extractEvidenceLinks, seedsClaimsWindowText, telosAccountUrl } from "@shared/seedsClaims";

const LS_KEY = "seeds-claim-draft";
const STEPS = ["Account", "Review", "Wallet", "Confirm"];
/** Where the first problem on the review step lives, in reading order. */
const PROBLEM_ORDER: Array<[SeedsClaimField, string]> = [
  ["spentText", "spentText"],
  ["customText", "customText"],
  ["disputeExplanation", "disputeExplanation"],
  ["disputeEvidence", "evidenceLinks"],
];

function loadDraft() {
  try {
    return readSeedsClaimDraft(localStorage.getItem(LS_KEY));
  } catch {
    return null;
  }
}

function saveDraft(form: SeedsClaimFormData, step: number) {
  try {
    // The tick is a promise about this version, so it is made fresh each time.
    localStorage.setItem(LS_KEY, JSON.stringify({ ...form, confirmedAccurate: false, step }));
  } catch {
    // storage quota exceeded, ignore
  }
}

function formatPurchaseDate(raw: string): string {
  const d = new Date(raw);
  return Number.isNaN(d.getTime())
    ? raw
    : d.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" });
}

const isBaseWallet = (address: string) => /^0x[a-fA-F0-9]{40}$/.test(address.trim());
const isEmail = (email: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());

const EXISTING_CLAIM_NOTE: Record<string, string> = {
  approved: "You already have an approved claim for this account. Sending a new one replaces it.",
  pending: "You already have a claim for this account waiting for review. Sending a new one replaces it, so include everything.",
  flagged: "We asked for more proof on your claim for this account. Send it again here with everything you want us to see. The new version replaces the old one.",
};

type Blocked = { reason: "closed" | "sign_in" | "other_owner"; message: string };
type Outcome = { claimId: string; status: "credited" | "approved" | "review" | "guest" };

function SummaryRow({ label, children, strong }: { label: string; children: React.ReactNode; strong?: boolean }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2.5">
      <dt className={`text-sm ${strong ? "font-semibold text-foreground" : "text-muted-foreground"}`}>{label}</dt>
      <dd className={`min-w-0 break-words text-right text-sm ${strong ? "text-lg font-bold text-[#7dd87d]" : "text-foreground"}`}>
        {children}
      </dd>
    </div>
  );
}

export default function ClaimSeeds() {
  const { isAuthenticated, loading: authLoading, user } = useAuth();
  // Live SEEDS -> $ReGen rate from the server (seeds.regen_per_usd game
  // variable). Display and the submitted amount both use it, so what the
  // claimant is shown always matches what the server credits.
  const { mechanics } = useGameMechanics();
  const regenPerUsd = mechanics?.rewards.seedsRegenPerUsd ?? 10;
  const [draft] = useState(loadDraft);
  const [step, setStep] = useState(draft?.step ?? 1);
  const [form, setForm] = useState<SeedsClaimFormData>(draft?.form ?? EMPTY_SEEDS_CLAIM);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [blocked, setBlocked] = useState<Blocked | null>(null);
  /** Problems show once somebody has tried to go on, and clear as they fix them. */
  const [showProblems, setShowProblems] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);

  const isCustom = form.choice === "custom";
  const problems = showProblems ? seedsClaimProblems(form, isAuthenticated) : {};
  const claimUsd = seedsClaimUsd(form);

  // Pre-fill the email field from the signed-in account so users do not have
  // to retype it. Only fills when the field is currently empty.
  useEffect(() => {
    if (isAuthenticated && user?.email) {
      setForm((f) => (f.email ? f : { ...f, email: user.email ?? "" }));
    }
  }, [isAuthenticated, user?.email]);

  // Autosave to localStorage (debounced)
  useEffect(() => {
    if (outcome) return;
    const timer = setTimeout(() => saveDraft(form, step), 1000);
    return () => clearTimeout(timer);
  }, [form, step, outcome]);

  // Each step starts at its top, and a screen reader hears where it is.
  const shownStep = useRef(step);
  useEffect(() => {
    if (shownStep.current === step && !outcome) return;
    shownStep.current = step;
    window.scrollTo({ top: 0 });
    cardRef.current?.focus({ preventScroll: true });
  }, [step, outcome]);

  const lookupMutation = trpc.seedsClaims.lookup.useMutation(quietly);
  const submitMutation = trpc.seedsClaims.submit.useMutation({
    onSuccess: (result) => {
      setOutcome({
        claimId: String(result.claimId),
        status: result.autoApproved
          ? result.tokensOnProfile
            ? "credited"
            : "approved"
          : isAuthenticated
            ? "review"
            : "guest",
      });
      // Signed out, the draft stays: they are asked to sign in and send it again.
      if (!isAuthenticated) return;
      try {
        localStorage.removeItem(LS_KEY);
      } catch {
        // ignore
      }
    },
    onError: (err) => {
      setSubmitError(err?.message || "Your claim did not go through. Please try again.");
      window.scrollTo({ top: 0, behavior: "smooth" });
    },
  });

  const updateField = <K extends keyof SeedsClaimFormData>(field: K, value: SeedsClaimFormData[K]) => {
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  /** Save first: signing in leaves the page, and the draft brings them back here. */
  const goSignIn = () => {
    saveDraft(form, step);
    window.location.href = "/sign-in?returnTo=%2Fclaim-seeds";
  };

  const handleLookup = async () => {
    const seedsAccount = form.seedsAccount.trim();
    setBlocked(null);
    if (!SEEDS_ACCOUNT_PATTERN.test(seedsAccount)) {
      setSubmitError(
        seedsAccount
          ? "SEEDS account names use up to 12 lowercase letters, numbers and dots. Check it in your wallet."
          : "Please enter your SEEDS account name",
      );
      return;
    }

    setSubmitError(null);
    let result;
    try {
      result = await lookupMutation.mutateAsync({ seedsAccount });
    } catch (err: any) {
      // A genuine server/network error (distinct from "account not found",
      // which returns found:false below). Surface it instead of failing silent.
      setSubmitError(err?.message || "We couldn't look up that account. Please try again.");
      return;
    }

    if (result.blocked) {
      setBlocked(result.blocked);
      return;
    }

    const found = result.found === true;
    setForm((prev) => ({
      ...prev,
      seedsAccount,
      found,
      totalUsd: found ? result.totalUsd : 0,
      transactions: found
        ? result.transactions.map((t) => ({
            transactionId: t.transactionId,
            date: new Date(t.date).toISOString(),
            usdValue: t.usdValue,
          }))
        : [],
      existingStatus: result.existingClaim?.status ?? null,
      // A new lookup asks again, except that a custom total already typed stays.
      choice: !found || prev.customText ? "custom" : "all",
    }));
    setShowProblems(false);
    setStep(2);
  };

  const walletProblem = isBaseWallet(form.baseWalletAddress)
    ? undefined
    : "Enter your Base address. It starts with 0x and has 42 characters.";
  const emailProblem = isEmail(form.email) ? undefined : "Enter the email address we should write to.";

  const continueFromWallet = () => {
    if (walletProblem || emailProblem) {
      setShowProblems(true);
      document.getElementById(walletProblem ? "baseWallet" : "email")?.focus();
      return;
    }
    setShowProblems(false);
    setStep(4);
  };

  const send = () => {
    if (!form.confirmedAccurate) {
      setShowProblems(true);
      document.getElementById("confirm")?.focus();
      return;
    }
    setSubmitError(null);
    submitMutation.mutate(buildSeedsClaimSubmitInput(form, regenPerUsd));
  };

  const continueFromReview = () => {
    const missing = seedsClaimProblems(form, isAuthenticated);
    const first = PROBLEM_ORDER.find(([field]) => missing[field]);
    if (first) {
      setShowProblems(true);
      document.getElementById(first[1])?.focus();
      return;
    }
    setShowProblems(false);
    setStep(3);
  };

  if (outcome) {
    const reviewed = outcome.status === "review" || outcome.status === "guest";
    return (
      <PageWrapper>
        <div className="min-h-screen bg-background py-12 px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl mx-auto">
            <Card ref={cardRef} tabIndex={-1} className="border-primary/30 shadow-lg outline-none">
              <CardHeader className="text-center space-y-3">
                <div className="flex justify-center">
                  <CheckCircle2 className="w-16 h-16 text-primary" aria-hidden="true" />
                </div>
                <CardTitle className="text-3xl">
                  {reviewed ? "We have your claim" : "Your claim is approved"}
                </CardTitle>
                <CardDescription className="text-lg">
                  {reviewed
                    ? `$${formatClaimUsd(claimUsd)} for ${form.seedsAccount}, waiting for review.`
                    : `${formatClaimTokens(claimUsd * regenPerUsd)} $ReGen for ${form.seedsAccount}.`}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-6 min-w-0">
                <div className="bg-muted border border-border rounded-lg p-4 space-y-2">
                  <p className="text-sm font-medium text-foreground">Claim ID</p>
                  <p className="font-mono text-lg text-[#7dd87d]">{outcome.claimId}</p>
                </div>

                <div className="space-y-3 text-sm text-foreground">
                  {outcome.status === "credited" && (
                    <p>The tokens are on your profile now. We still check claims against the Telos blockchain, and a claim that turns out false is reversed.</p>
                  )}
                  {outcome.status === "approved" && (
                    <p>If the tokens are not on your profile yet, write to us with your claim ID and we will put them there.</p>
                  )}
                  {outcome.status === "review" && (
                    <p>A person will check your claim and your proof against the Telos blockchain within 7 to 10 business days. Nothing changes on your profile until then.</p>
                  )}
                  {outcome.status === "guest" && (
                    <p>You sent this without signing in, so it is not on a profile yet. Sign in with the same email address and send it again to link it to your profile.</p>
                  )}
                  {reviewed && (
                    <p>
                      We will email you the decision at{" "}
                      <span className="font-medium break-words">{form.email}</span>.
                    </p>
                  )}
                </div>

                {outcome.status === "guest" ? (
                  <Button onClick={() => { window.location.href = "/sign-in?returnTo=%2Fclaim-seeds"; }} className="w-full min-h-11">
                    Sign in or make an account
                  </Button>
                ) : (
                  <Button asChild className="w-full min-h-11">
                    <Link href={reviewed ? "/play" : "/profile"}>
                      {reviewed ? "Continue to ReGen Civics" : "See your profile"}
                    </Link>
                  </Button>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      </PageWrapper>
    );
  }

  return (
    <PageWrapper>
      <div className="min-h-screen bg-background py-12 px-4 sm:px-6 lg:px-8">
        <div className="max-w-2xl mx-auto">
          {/* Step Indicator */}
          <ol className="flex justify-between mb-8 px-2">
            {STEPS.map((name, i) => {
              const s = i + 1;
              return (
                <li key={name} className="flex flex-col items-center" aria-current={s === step ? "step" : undefined}>
                  <div
                    className={`w-10 h-10 rounded-full flex items-center justify-center font-medium transition-colors ${
                      s === step
                        ? "bg-amber-400 text-[#1a1a0a]"
                        : s < step
                          ? "bg-primary text-primary-foreground"
                          : "border border-border bg-muted text-foreground"
                    }`}
                  >
                    {s < step ? "✓" : s}
                  </div>
                  <p className={`text-xs mt-2 text-center w-16 ${s === step ? "font-semibold text-foreground" : "text-muted-foreground"}`}>
                    {name}
                  </p>
                </li>
              );
            })}
          </ol>

          {/* Error Message */}
          {submitError && (
            <div role="alert" className="mb-6 p-4 bg-red-500/15 border border-red-300/50 rounded-lg flex gap-3">
              <AlertTriangle className="w-5 h-5 text-red-200 flex-shrink-0 mt-0.5" aria-hidden="true" />
              <p className="text-sm text-red-100">{submitError}</p>
            </div>
          )}

          {/* Draft Restored Notice */}
          {draft && step === draft.step && (
            <div className="mb-6 p-4 bg-muted border border-border rounded-lg flex gap-2">
              <Save className="w-4 h-4 text-primary mt-0.5 flex-shrink-0" aria-hidden="true" />
              <p className="text-sm text-foreground">
                Your draft is back. You can continue where you left off.
              </p>
            </div>
          )}

          {/* STEP 1: Account Lookup */}
          {step === 1 && (
            <Card ref={cardRef} tabIndex={-1} className="border-primary/30 outline-none">
              <CardHeader>
                <CardTitle className="text-2xl">Claim Your SEEDS Contributions</CardTitle>
                <CardDescription className="safe-prose">
                  Your financial contributions to SEEDS are being honored in ReGen Civics.
                  Enter your SEEDS account name to see what we have on record. If your own
                  total is different, you can enter it on the next step and show us proof.
                </CardDescription>
                <p className="text-sm font-medium text-foreground">{seedsClaimsWindowText()}</p>
              </CardHeader>
              <CardContent>
                <form
                  className="space-y-6"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleLookup();
                  }}
                >
                  <div className="space-y-3">
                    <Label htmlFor="seedsAccount" className="text-base font-medium">
                      SEEDS Account Name
                    </Label>
                    <Input
                      id="seedsAccount"
                      placeholder="your12charname"
                      maxLength={12}
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      value={form.seedsAccount}
                      onChange={(e) => {
                        updateField("seedsAccount", e.target.value.toLowerCase());
                        setBlocked(null);
                      }}
                      aria-describedby="seedsAccount-help"
                      className="text-lg"
                    />
                    <p id="seedsAccount-help" className="text-sm text-muted-foreground">
                      This is the account name you created when you signed up for SEEDS. Check
                      your SEEDS wallet profile to find it.
                    </p>
                  </div>

                  {blocked && (
                    <div role="alert" className="space-y-3 rounded-lg border border-amber-400/50 bg-amber-500/10 p-4">
                      <p className="text-sm text-foreground">{blocked.message}</p>
                      {blocked.reason === "sign_in" ? (
                        <Button type="button" onClick={goSignIn} className="min-h-11">
                          Sign in
                        </Button>
                      ) : (
                        <Button asChild variant="outline" className="min-h-11">
                          <Link href="/connect">Write to us</Link>
                        </Button>
                      )}
                    </div>
                  )}

                  <a
                    href="https://explorer.telos.net/token/SEEDS"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex min-h-11 w-fit items-center gap-2 text-sm text-primary underline"
                  >
                    <ExternalLink className="w-4 h-4 flex-shrink-0" aria-hidden="true" />
                    Look up SEEDS on the Telos explorer
                  </a>

                  <Button type="submit" disabled={lookupMutation.isPending} className="w-full min-h-11">
                    {lookupMutation.isPending ? (
                      <>
                        <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                        Looking up...
                      </>
                    ) : (
                      "Look Up My Account"
                    )}
                  </Button>
                </form>
              </CardContent>
            </Card>
          )}

          {/* STEP 2: Review the total, or make a custom claim */}
          {step === 2 && (
            <Card ref={cardRef} tabIndex={-1} className="border-primary/30 outline-none">
              <CardHeader>
                <CardTitle>{form.found ? "Review Your Contributions" : "Make a custom claim"}</CardTitle>
                <CardDescription className="safe-prose">
                  {form.found
                    ? `What we have on record for ${form.seedsAccount}. Tell us if your own total is different.`
                    : `We have no purchases on record for ${form.seedsAccount}. If you put money into SEEDS, enter your own total and show us proof. A person will check it.`}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-8">
                {form.existingStatus && EXISTING_CLAIM_NOTE[form.existingStatus] && (
                  <div className="flex gap-3 rounded-lg border border-border bg-muted p-4">
                    <Info className="mt-0.5 h-5 w-5 flex-shrink-0 text-primary" aria-hidden="true" />
                    <p className="min-w-0 text-sm text-foreground">{EXISTING_CLAIM_NOTE[form.existingStatus]}</p>
                  </div>
                )}

                {form.found && (
                  <>
                    {/* Contribution Summary */}
                    <div className="bg-muted border border-border rounded-lg p-4 space-y-2">
                      <p className="text-sm font-medium text-foreground">On record in USD</p>
                      <p className="text-3xl font-bold text-[#7dd87d]">${formatClaimUsd(form.totalUsd)}</p>
                      <p className="text-sm text-foreground">
                        That is {formatClaimTokens(form.totalUsd * regenPerUsd)} $ReGen tokens
                      </p>
                    </div>

                    {/* Transaction Table */}
                    {form.transactions.length > 0 && (
                      <div className="space-y-2">
                        <table className="w-full text-sm">
                          <caption className="sr-only">Purchases we have on record</caption>
                          <thead>
                            <tr className="border-b border-border">
                              <th scope="col" className="text-left py-2 font-medium text-foreground">Date</th>
                              <th scope="col" className="text-left py-2 font-medium text-foreground">Transaction</th>
                              <th scope="col" className="text-right py-2 font-medium text-foreground">Amount</th>
                            </tr>
                          </thead>
                          <tbody>
                            {form.transactions.map((tx, idx) => (
                              <tr key={`${tx.transactionId}-${idx}`} className="border-b border-border/50">
                                <td className="py-3 pr-3 text-foreground">{formatPurchaseDate(tx.date)}</td>
                                <td className="py-3 pr-3 font-mono text-xs text-foreground">{tx.transactionId}</td>
                                <td className="py-3 text-right text-foreground">${formatClaimUsd(tx.usdValue)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                        <a
                          href={telosAccountUrl(form.seedsAccount)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex min-h-11 w-fit items-center gap-1.5 text-sm text-primary underline"
                        >
                          See every transfer on the Telos explorer
                          <ExternalLink className="h-4 w-4" aria-hidden="true" />
                        </a>
                      </div>
                    )}

                    <fieldset className="space-y-4 border-t border-border pt-6">
                      <legend className="sr-only">Is this total right?</legend>
                      <p className="font-medium text-foreground" aria-hidden="true">Is this total right?</p>
                      <RadioGroup
                        aria-label="Is this total right?"
                        value={form.choice}
                        onValueChange={(value) => {
                          updateField("choice", value as SeedsClaimChoice);
                          setShowProblems(false);
                        }}
                      >
                        {(
                          [
                            ["all", "Yes, and I still hold all my SEEDS", null],
                            ["less", "I sold, spent or sent some of it", "We take that part off."],
                            ["custom", "My total is different", "Enter your own total and show us proof. A person checks it."],
                          ] as const
                        ).map(([value, label, hint]) => (
                          <div key={value} className="flex min-h-11 items-start gap-3">
                            <RadioGroupItem
                              value={value}
                              id={`choice-${value}`}
                              className="mt-1 size-5 border-foreground/70"
                              aria-describedby={hint ? `choice-${value}-hint` : undefined}
                            />
                            <Label htmlFor={`choice-${value}`} className="block min-h-11 flex-1 cursor-pointer pt-1 font-normal leading-snug">
                              {label}
                              {hint && (
                                <span id={`choice-${value}-hint`} className="block text-sm text-muted-foreground">
                                  {hint}
                                </span>
                              )}
                            </Label>
                          </div>
                        ))}
                      </RadioGroup>
                    </fieldset>

                    {/* Spent Amount Input */}
                    {form.choice === "less" && (
                      <div className="space-y-3 rounded-lg border border-primary/30 p-4 sm:p-5">
                        <Label htmlFor="spentText" className="text-base font-medium">
                          About how much, in USD
                        </Label>
                        <Input
                          id="spentText"
                          type="text"
                          inputMode="decimal"
                          autoComplete="off"
                          placeholder="250"
                          value={form.spentText}
                          onChange={(e) => updateField("spentText", e.target.value)}
                          aria-invalid={!!problems.spentText || undefined}
                          aria-describedby="spentText-read spentText-problem"
                          className="text-lg"
                        />
                        <p id="spentText-read" className="text-sm text-foreground" aria-live="polite">
                          That leaves ${formatClaimUsd(claimUsd)}, which is {formatClaimTokens(claimUsd * regenPerUsd)} $ReGen.
                        </p>
                        <FieldProblem id="spentText-problem">{problems.spentText}</FieldProblem>
                        <p className="text-sm text-muted-foreground safe-prose">
                          Your account's full history is public on Telos, and we check claims against it. A claim
                          that doesn't match is denied, and this SEEDS account can't claim again.
                        </p>
                      </div>
                    )}
                  </>
                )}

                {isCustom && (
                  <CustomClaimFields
                    form={form}
                    update={updateField}
                    problems={problems}
                    signedIn={isAuthenticated}
                    authLoading={authLoading}
                    onSignIn={goSignIn}
                    regenPerUsd={regenPerUsd}
                  />
                )}

                {/* Navigation */}
                <div className="flex gap-3 pt-6 border-t border-border">
                  <Button variant="outline" className="min-h-11" onClick={() => setStep(1)}>
                    <ArrowLeft className="w-4 h-4 mr-2" />
                    Back
                  </Button>
                  <Button onClick={continueFromReview} className="flex-1 min-h-11">
                    Continue
                    <ArrowRight className="w-4 h-4 ml-2" />
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}

          {/* STEP 3: Base Wallet */}
          {step === 3 && (
            <Card ref={cardRef} tabIndex={-1} className="border-primary/30 outline-none">
              <CardHeader>
                <CardTitle>Base Wallet Address</CardTitle>
                <CardDescription className="safe-prose">
                  ReGen Civics runs on Base (Coinbase's blockchain). Your $ReGen tokens
                  will be sent to your Base wallet address.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                <div className="bg-primary/10 border border-primary/20 rounded-lg p-4">
                  <p className="text-sm text-foreground">
                    If you don't have one yet, go to{" "}
                    <a
                      href="https://app.hypha.earth"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-medium text-primary underline"
                    >
                      app.hypha.earth
                    </a>{" "}
                    to create a free Base blockchain account.
                  </p>
                </div>

                <div className="space-y-3">
                  <div className="flex items-center gap-2">
                    <Label htmlFor="baseWallet" className="text-base font-medium">
                      Base Wallet Address
                    </Label>
                    {/* Where-do-I-find-this tooltip. Mirrors the Hypha address
                        popover on the profile (PlayerProfile step 2). */}
                    <Popover>
                      <PopoverTrigger asChild>
                        <button
                          type="button"
                          aria-label="Where do I find my Base wallet address?"
                          className="inline-flex size-11 items-center justify-center rounded-md text-primary hover:text-foreground transition-colors"
                        >
                          <HelpCircle className="w-5 h-5" />
                        </button>
                      </PopoverTrigger>
                      <PopoverContent className="w-80 p-0 bg-white" align="start">
                        <div className="p-3 border-b border-[#7dd87d]/20">
                          <h4 className="font-semibold text-[#1a472a] text-sm">Where do I find this?</h4>
                        </div>
                        <div className="p-3">
                          <img
                            {...pictureSet("https://assets.regencivics.earth/KAyoJaDXiKUFGzWz.png", { phone: "100vw", computer: "600px" })}
                            alt="Hypha profile showing account address with copy icon"
                            className="w-full rounded-lg border border-[#1a472a]/10 mb-3"
                            width={600}
                            height={400}
                            loading="lazy"
                          />
                          <ol className="text-sm text-[#1a472a]/85 space-y-2 list-decimal list-inside">
                            <li>Go to <a href="https://app.hypha.earth/en/dho/regen-games/" target="_blank" rel="noopener noreferrer" className="text-[#1a472a] underline">app.hypha.earth/en/dho/regen-games/</a></li>
                            <li>Look at the top right of the page</li>
                            <li>Find your account address (e.g., 0xaAaF…354e)</li>
                            <li>Click the <strong>copy icon</strong> next to your address</li>
                            <li>Paste it here!</li>
                          </ol>
                        </div>
                      </PopoverContent>
                    </Popover>
                  </div>
                  <Input
                    id="baseWallet"
                    placeholder="0x..."
                    autoComplete="off"
                    spellCheck={false}
                    value={form.baseWalletAddress}
                    onChange={(e) => updateField("baseWalletAddress", e.target.value)}
                    aria-invalid={(showProblems && !!walletProblem) || undefined}
                    aria-describedby="baseWallet-problem"
                    className="font-mono"
                  />
                  <FieldProblem id="baseWallet-problem">
                    {showProblems ? walletProblem : undefined}
                  </FieldProblem>
                </div>

                <div className="space-y-3">
                  <Label htmlFor="email" className="text-base font-medium">
                    Email Address
                  </Label>
                  <Input
                    id="email"
                    type="email"
                    autoComplete="email"
                    placeholder="you@example.com"
                    value={form.email}
                    onChange={(e) => updateField("email", e.target.value)}
                    aria-invalid={(showProblems && !!emailProblem) || undefined}
                    aria-describedby="email-help email-problem"
                  />
                  <p id="email-help" className="text-sm text-muted-foreground">
                    We email you here when your claim is decided.
                  </p>
                  <FieldProblem id="email-problem">{showProblems ? emailProblem : undefined}</FieldProblem>
                </div>

                {isAuthenticated ? (
                  <div className="rounded-lg border border-primary/50 bg-primary/10 p-4">
                    <p className="text-sm text-foreground">
                      <span className="font-semibold text-primary">Signed in</span>
                      {user?.email ? <> as <span className="break-words font-mono">{user.email}</span></> : null}.
                      This claim goes to your player profile.
                    </p>
                  </div>
                ) : (
                  <div className="rounded-lg border border-border bg-muted p-4 space-y-3">
                    <p className="text-sm text-foreground">
                      Sign in to put the tokens on your player profile as soon as the claim is
                      approved. Your draft stays here. You can also send this claim signed out
                      and link it later.
                    </p>
                    <Button type="button" onClick={goSignIn} className="min-h-11">
                      Sign in or make an account
                    </Button>
                  </div>
                )}

                {/* Navigation */}
                <div className="flex gap-3 pt-6 border-t border-border">
                  <Button variant="outline" className="min-h-11" onClick={() => setStep(2)}>
                    <ArrowLeft className="w-4 h-4 mr-2" />
                    Back
                  </Button>
                  <Button onClick={continueFromWallet} className="flex-1 min-h-11">
                    Continue
                    <ArrowRight className="w-4 h-4 ml-2" />
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}

          {/* STEP 4: Confirm & Submit */}
          {step === 4 && (
            <Card ref={cardRef} tabIndex={-1} className="border-primary/30 outline-none">
              <CardHeader>
                <CardTitle>Confirm & Submit Claim</CardTitle>
                <CardDescription>
                  Check this before you send it.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-8">
                {/* Summary */}
                <div className="space-y-4">
                  <dl className="divide-y divide-border rounded-lg bg-muted px-4 py-1.5">
                    <SummaryRow label="SEEDS account">{form.seedsAccount}</SummaryRow>
                    <SummaryRow label="On record in USD">
                      {form.found ? `$${formatClaimUsd(form.totalUsd)}` : "Nothing on record"}
                    </SummaryRow>
                    {form.choice === "less" && (
                      <SummaryRow label="Sold, spent or sent">
                        -${formatClaimUsd(form.totalUsd - claimUsd)}
                      </SummaryRow>
                    )}
                    <SummaryRow label={isCustom ? "Your total in USD" : "Your claim in USD"} strong>
                      ${formatClaimUsd(claimUsd)}
                    </SummaryRow>
                    <SummaryRow label="$ReGen tokens">{formatClaimTokens(claimUsd * regenPerUsd)}</SummaryRow>
                    <SummaryRow label="Base wallet">
                      <span className="break-all font-mono text-xs">{form.baseWalletAddress.trim()}</span>
                    </SummaryRow>
                    <SummaryRow label="Email">{form.email.trim()}</SummaryRow>
                  </dl>

                  {isCustom && (
                    <div className="space-y-4 rounded-lg bg-muted p-4">
                      <div className="space-y-1">
                        <h3 className="text-sm font-medium text-foreground">How you got to this total</h3>
                        <p className="safe-prose whitespace-pre-wrap text-sm text-foreground">{form.disputeExplanation.trim()}</p>
                      </div>
                      <div className="space-y-1">
                        <h3 className="text-sm font-medium text-foreground">Your proof</h3>
                        <ul className="list-inside list-disc text-sm text-foreground">
                          {form.disputeEvidence.map((file) => (
                            <li key={file.url} className="break-words">{file.name}</li>
                          ))}
                          {extractEvidenceLinks(form.evidenceLinks).map((link) => (
                            <li key={link} className="break-all">{link}</li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  )}
                </div>

                {isCustom && <TruthNotice />}

                {/* Confirmation Checkbox */}
                <div className="space-y-2 border-y border-border py-4">
                <div className="flex items-start gap-3">
                  <Checkbox
                    id="confirm"
                    className="mt-1 size-5 border-foreground/70"
                    aria-invalid={(showProblems && !form.confirmedAccurate) || undefined}
                    aria-describedby="confirm-problem"
                    checked={form.confirmedAccurate}
                    onCheckedChange={(checked) => updateField("confirmedAccurate", checked === true)}
                  />
                  <label htmlFor="confirm" className="min-h-11 flex-1 cursor-pointer text-sm leading-relaxed text-foreground">
                    {isCustom
                      ? "This SEEDS account is mine, and everything I am sending is true. I understand that if any of it is false, my whole claim is denied, including the purchases on record."
                      : "This SEEDS account is mine and this information is accurate. I understand that claims are checked against the blockchain, and a false claim is denied for good."}
                  </label>
                </div>
                  <FieldProblem id="confirm-problem">
                    {showProblems && !form.confirmedAccurate ? "Read this and tick the box before you send." : undefined}
                  </FieldProblem>
                </div>

                {/* Submit */}
                <div className="flex gap-3">
                  <Button variant="outline" className="min-h-11" onClick={() => setStep(3)}>
                    <ArrowLeft className="w-4 h-4 mr-2" />
                    Back
                  </Button>
                  <Button onClick={send} disabled={submitMutation.isPending} className="flex-1 min-h-11">
                    {submitMutation.isPending ? (
                      <>
                        <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                        Submitting...
                      </>
                    ) : isCustom ? (
                      "Send for review"
                    ) : (
                      "Submit Claim"
                    )}
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </PageWrapper>
  );
}

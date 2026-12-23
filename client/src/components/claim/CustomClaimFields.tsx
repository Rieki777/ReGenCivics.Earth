/**
 * The custom half of a SEEDS claim: somebody's own total, how they got to it,
 * and the proof a person will check (ADR-86).
 *
 * Until 2026-12-22 this form only appeared for accounts we had no records for.
 * Anyone we did have records for could only lower their total, with nowhere to
 * raise it and nowhere to attach anything.
 */
import { AlertTriangle, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FileUpload } from "@/components/FileUpload";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  formatClaimTokens,
  formatClaimUsd,
  parseUsdInput,
  type SeedsClaimField,
  type SeedsClaimFormData,
} from "@/lib/seedsClaimsUi";
import {
  SEEDS_EVIDENCE_ACCEPT,
  SEEDS_EVIDENCE_MAX_FILES,
  SEEDS_EVIDENCE_MAX_FILE_MB,
  telosAccountUrl,
} from "@shared/seedsClaims";

export function FieldProblem({ id, children }: { id: string; children?: string }) {
  if (!children) return null;
  return (
    <p id={id} className="flex items-start gap-2 text-sm text-red-200">
      <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0" aria-hidden="true" />
      <span className="min-w-0">{children}</span>
    </p>
  );
}

/** What the page read from a money field, so a comma never surprises anybody. */
export function AmountReadback({
  id,
  text,
  regenPerUsd,
  empty,
}: {
  id: string;
  text: string;
  regenPerUsd: number;
  empty: string;
}) {
  const usd = parseUsdInput(text);
  return (
    <p id={id} className="text-sm text-foreground" aria-live="polite">
      {usd != null && usd > 0
        ? `$${formatClaimUsd(usd)} is ${formatClaimTokens(usd * regenPerUsd)} $ReGen`
        : empty}
    </p>
  );
}

export function CustomClaimFields({
  form,
  update,
  problems,
  signedIn,
  authLoading,
  onSignIn,
  regenPerUsd,
}: {
  form: SeedsClaimFormData;
  update: <K extends keyof SeedsClaimFormData>(field: K, value: SeedsClaimFormData[K]) => void;
  problems: Partial<Record<SeedsClaimField, string>>;
  signedIn: boolean;
  authLoading: boolean;
  onSignIn: () => void;
  regenPerUsd: number;
}) {
  return (
    <div className="space-y-6 rounded-lg border border-primary/30 p-4 sm:p-5">
      <div className="space-y-2">
        <Label htmlFor="customText" className="text-base font-medium">
          Your total in USD
        </Label>
        <p id="customText-help" className="text-sm text-muted-foreground">
          {form.found
            ? `The full amount, including the $${formatClaimUsd(form.totalUsd)} we have on record. Leave out anything you sold, spent or sent away.`
            : "Everything you put into SEEDS, in USD. Leave out anything you sold, spent or sent away."}
        </p>
        <Input
          id="customText"
          type="text"
          inputMode="decimal"
          autoComplete="off"
          placeholder="1500"
          value={form.customText}
          onChange={(e) => update("customText", e.target.value)}
          aria-invalid={!!problems.customText || undefined}
          aria-describedby="customText-help customText-read customText-problem"
          className="text-lg"
        />
        <AmountReadback
          id="customText-read"
          text={form.customText}
          regenPerUsd={regenPerUsd}
          empty={`Each $1 is ${formatClaimTokens(regenPerUsd)} $ReGen`}
        />
        <FieldProblem id="customText-problem">{problems.customText}</FieldProblem>
      </div>

      <div className="space-y-2">
        <Label htmlFor="disputeExplanation" className="text-base font-medium">
          How you got to this total
        </Label>
        <p id="disputeExplanation-help" className="text-sm text-muted-foreground">
          List each part: when you bought or received the SEEDS, how, and what it was worth in USD.
        </p>
        <Textarea
          id="disputeExplanation"
          rows={5}
          maxLength={5000}
          placeholder="March 2021: bought $400 of SEEDS from a community member, paid by bank transfer."
          value={form.disputeExplanation}
          onChange={(e) => update("disputeExplanation", e.target.value)}
          aria-invalid={!!problems.disputeExplanation || undefined}
          aria-describedby="disputeExplanation-help disputeExplanation-problem"
        />
        <FieldProblem id="disputeExplanation-problem">{problems.disputeExplanation}</FieldProblem>
      </div>

      <div className="space-y-3">
        <h3 className="text-base font-medium text-foreground">Your proof</h3>
        <p className="text-sm text-foreground">
          A person checks every piece against the blockchain. Clear proof gets a faster yes. Send what you have:
        </p>
        <ul className="list-disc space-y-2 pl-5 text-sm text-foreground">
          <li>
            A screenshot of your SEEDS account on the Telos explorer, with the account name and balance showing.
            <a
              href={telosAccountUrl(form.seedsAccount)}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-1 flex min-h-11 w-fit items-center gap-1.5 text-primary underline"
            >
              Open {form.seedsAccount || "your account"} on the explorer
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
            </a>
          </li>
          <li>Screenshots of the transfers you are claiming, from your wallet or the explorer.</li>
          <li>Receipts for what you paid: a bank transfer, an exchange, or messages with the person who sold to you.</li>
        </ul>
        <p className="text-sm text-foreground">
          Cover bank and card numbers first. Leave out private keys, seed phrases and passwords. We will never ask for them.
        </p>

        {signedIn ? (
          <FileUpload
            value={form.disputeEvidence}
            onChange={(files) => update("disputeEvidence", files)}
            maxFiles={SEEDS_EVIDENCE_MAX_FILES}
            maxSizeMB={SEEDS_EVIDENCE_MAX_FILE_MB}
            accept={SEEDS_EVIDENCE_ACCEPT}
            label="Screenshots and files"
            helperText="Choose files, or drop them here"
            tone="dark"
            invalid={!!problems.disputeEvidence}
            describedBy="disputeEvidence-problem"
          />
        ) : (
          <div className="space-y-3 rounded-lg border border-border bg-muted p-4">
            <p className="text-sm text-foreground">
              {authLoading
                ? "Checking whether you are signed in..."
                : "Sign in to add files. The tokens go to the profile you sign in with, and what you have typed stays on this page."}
            </p>
            {!authLoading && (
              <Button type="button" onClick={onSignIn} className="min-h-11">
                Sign in or make an account
              </Button>
            )}
          </div>
        )}

        <div className="space-y-2">
          <Label htmlFor="evidenceLinks" className="text-sm font-medium">
            Links to transactions (optional)
          </Label>
          <Textarea
            id="evidenceLinks"
            rows={2}
            maxLength={4000}
            placeholder="https://explorer.telos.net/transaction/..."
            value={form.evidenceLinks}
            onChange={(e) => update("evidenceLinks", e.target.value)}
            aria-describedby="evidenceLinks-help"
          />
          <p id="evidenceLinks-help" className="text-sm text-muted-foreground">
            One link per line.
          </p>
        </div>
        <FieldProblem id="disputeEvidence-problem">{problems.disputeEvidence}</FieldProblem>
      </div>

      <TruthNotice />
    </div>
  );
}

/** Said before somebody fills this in, and again beside the box they tick. */
export function TruthNotice() {
  return (
    <div className="flex gap-3 rounded-lg border border-amber-400/50 bg-amber-500/10 p-4">
      <AlertTriangle className="mt-0.5 h-5 w-5 flex-shrink-0 text-amber-300" aria-hidden="true" />
      <div className="min-w-0 space-y-1 text-sm text-foreground">
        <p className="font-semibold">Claim only what is true.</p>
        <p>
          We check your proof by hand. If any of it is false, we deny your whole claim, including the purchases
          already on our record, and this SEEDS account can't claim again.
        </p>
      </div>
    </div>
  );
}

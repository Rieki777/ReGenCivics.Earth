/**
 * A single bounty on the board: provenance, evidence, the transparent reward,
 * role/circle badge, effort, freshness, and a claim action per open role.
 *
 * Integrity note: claiming is gated server-side (claim limits, consent before
 * payout, the flywheel releases stale claims). This card only surfaces open
 * work; it bypasses no gate.
 */
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ExternalLink, GitPullRequest, Loader2, Sparkles, Clock, Quote } from "lucide-react";
import { RewardAmount } from "./RewardAmount";
import { RoleBadge } from "./RoleBadge";
import { type BoardBounty, TIER_EFFORT, claimSignInHref, closesIn, freshness, headlineReward, provenanceLink } from "./types";

interface Props {
  bounty: BoardBounty;
  isAuthenticated: boolean;
  mine: boolean; // viewer holds this bounty's role
  claimingRoleId: number | null;
  onClaim: (roleId: number) => void;
}

export function BountyCard({ bounty, isAuthenticated, mine, claimingRoleId, onClaim }: Props) {
  const closing = closesIn(bounty.expiresAt);
  const provenance = provenanceLink(bounty.recordingVideoId, bounty.evidenceTs);

  return (
    <div className="group flex flex-col rounded-xl border border-white/12 bg-[#0d2818]/70 p-4 transition-all hover:border-[#7dd87d]/40 hover:shadow-[0_0_24px_-6px_rgba(125,216,125,0.35)]">
      {/* Provenance */}
      {bounty.recordingTitle ? (
        <div className="mb-2 text-xs text-white/75">
          {provenance ? (
            <a href={provenance} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-6 items-center gap-1 text-[#7dd87d] hover:underline pointer-coarse:min-h-11" onClick={(e) => e.stopPropagation()}>
              From: {bounty.recordingTitle} <ExternalLink className="w-3 h-3" />
            </a>
          ) : (
            <span>From: {bounty.recordingTitle}</span>
          )}
        </div>
      ) : null}

      {/* Title + reward */}
      <div className="flex items-start justify-between gap-3">
        <Link href={`/bounties/${bounty.id}`} className="inline-flex min-h-7 min-w-0 items-center pointer-coarse:min-h-11">
          <h3 className="font-bold text-white leading-snug hover:text-[#7dd87d] transition-colors line-clamp-2">{bounty.title}</h3>
        </Link>
      </div>
      <div className="mt-2">
        <RewardAmount amount={headlineReward(bounty)} tokenType={bounty.tokenType} breakdown={bounty.valuationBreakdown} />
      </div>

      {/* Evidence quote */}
      {bounty.evidenceQuote ? (
        <p className="mt-2 flex gap-1.5 text-xs italic text-white/80 line-clamp-2">
          <Quote className="w-3 h-3 shrink-0 mt-0.5 text-white/60" aria-hidden />
          {bounty.evidenceQuote}
        </p>
      ) : (
        <p className="mt-2 text-sm text-white/80 line-clamp-2">{bounty.body}</p>
      )}

      {/* Badges */}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <RoleBadge name={bounty.roleName} circle={bounty.roleCircle} color={bounty.roleColor} />
        {bounty.tier ? (
          <Badge className="bg-white/8 text-white/80 border-white/15 text-xs">{TIER_EFFORT[bounty.tier] ?? bounty.tier}</Badge>
        ) : null}
        {mine ? (
          <Badge className="bg-[#7dd87d]/20 text-[#7dd87d] border-[#7dd87d]/40 text-xs">For your role</Badge>
        ) : null}
      </div>

      {/* Footer: freshness + claim */}
      <div className="mt-4 flex items-end justify-between gap-3 pt-3 border-t border-white/8">
        <div className="text-[11px] text-white/75 space-y-0.5">
          <div>{freshness(bounty.createdAt)}</div>
          {closing ? <div className="inline-flex items-center gap-1 text-amber-300"><Clock className="w-3 h-3" />{closing}</div> : null}
        </div>
        <div className="flex flex-col items-end gap-1.5">
          {bounty.openRoles.length === 0 ? <span className="text-xs text-white/80">Someone is on this</span> : null}
          {bounty.openRoles.map((role) => (
            <div key={role.id} className="inline-flex items-center gap-2">
              {bounty.openRoles.length > 1 ? <span className="text-[11px] text-white/75 capitalize">{role.role}</span> : null}
              {isAuthenticated ? (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => onClaim(role.id)}
                  disabled={claimingRoleId === role.id}
                  className="bg-[#7dd87d] text-[#1a472a] hover:bg-[#9de89d] text-xs px-3"
                >
                  {claimingRoleId === role.id ? (
                    <Loader2 className="w-3 h-3 animate-spin mr-1" />
                  ) : bounty.sourceType === "contribution" ? (
                    <GitPullRequest className="w-3 h-3 mr-1" />
                  ) : (
                    <Sparkles className="w-3 h-3 mr-1" />
                  )}
                  Claim
                </Button>
              ) : (
                <Link href={claimSignInHref(bounty.id)} aria-label={`Sign in to claim ${bounty.title}`} className="inline-flex min-h-8 items-center text-xs font-semibold pointer-coarse:min-h-11 text-[#7dd87d] underline underline-offset-4">Sign in to claim</Link>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

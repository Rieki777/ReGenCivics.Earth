import React, { memo, useRef, useState } from "react";
import { DidNotLoad } from "@/components/DidNotLoad";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Download,
  Search,
  Filter,
  DollarSign,
  ExternalLink,
  AlertTriangle,
  Loader2,
  Check,
  X,
  Flag,
  Unlock,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import { toast } from "sonner";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { trpc } from "@/lib/trpc";
import { usePersistFn } from "@/hooks/usePersistFn";
import { DebouncedSearchInput, type DebouncedSearchHandle } from "@/components/DebouncedSearchInput";
import { pressable } from "@/lib/pressable";
import {
  adminListPageToApiPage,
  formatClaimFiledBy,
  formatClaimStatus,
  formatClaimTokens,
  formatClaimUsd,
  isEvidenceImage,
  parseEvidenceUrls,
} from "@/lib/seedsClaimsUi";
import { cdnImg } from "@/lib/utils";
import { telosAccountUrl } from "@shared/seedsClaims";

export type SeedsClaimRow = {
  id: number;
  seedsAccount: string;
  email: string;
  /** Optional display name from users join (no migration). */
  filerName?: string | null;
  originalUsdTotal: number;
  spentUsdAmount: number;
  claimedUsdAmount: number;
  regenAmount: number;
  baseWalletAddress: string;
  isDispute: boolean;
  disputeReason: string | null;
  evidenceUrls: string | null;
  status: string;
  adminNotes: string | null;
  reviewedAt: string | Date | null;
  reviewedBy: number | null;
  createdAt: string | Date;
  updatedAt: string | Date;
  /** Who filed it. Null when it was sent signed out. */
  userId?: number | null;
  /** $ReGen this claim has on a profile right now. */
  creditedRegen?: number;
};

type ClaimAction = "approve" | "deny" | "flag" | "release";

/** An upload of ours, so its picture can load without telling another site who is reviewing. */
function isOwnImage(url: string): boolean {
  return isEvidenceImage(url) && /^https:\/\/assets\.regencivics\.earth\//.test(url);
}

function DetailField({
  label,
  children,
  mono,
}: {
  label: string;
  children: React.ReactNode;
  mono?: boolean;
}) {
  return (
    <div className="min-w-0">
      <div className="text-[#1a472a]/75 text-xs font-medium">{label}</div>
      <div className={`text-[#1a472a] text-sm mt-0.5 break-words ${mono ? "font-mono text-xs" : ""}`}>
        {children}
      </div>
    </div>
  );
}

function formatClaimDate(date: string | Date | null | undefined): string {
  if (!date) return "-";
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return "-";
  return d.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function SeedsClaimDetail({
  claim,
  onAction,
}: {
  claim: SeedsClaimRow;
  onAction: (claim: SeedsClaimRow, action: ClaimAction) => void;
}) {
  const evidence = parseEvidenceUrls(claim.evidenceUrls);
  const difference = claim.claimedUsdAmount - claim.originalUsdTotal;
  const credited = claim.creditedRegen ?? 0;
  // Denied, and already opened to a new claim (adminRelease clears both).
  const released = claim.status === "denied" && claim.userId == null && !claim.email;

  return (
    <div className="p-6 bg-[#f0ebe3]/20 border-t border-[#1a472a]/10 space-y-6">
      <div className="grid md:grid-cols-2 gap-6">
        <div className="space-y-3">
          <h4 className="font-medium text-[#1a472a] text-sm">Our Records</h4>
          <div className="space-y-2 p-3 bg-white rounded-lg border border-[#1a472a]/10">
            <div>
              <div className="text-[#1a472a]/75 text-xs">Original USD Total</div>
              <div className="text-xl font-bold text-[#1a472a]">
                ${formatClaimUsd(claim.originalUsdTotal)}
              </div>
            </div>
          </div>
        </div>

        <div className="space-y-3">
          <h4 className="font-medium text-[#1a472a] text-sm">Their Claim</h4>
          <div className="space-y-2 p-3 bg-white rounded-lg border border-[#1a472a]/10">
            <div>
              <div className="text-[#1a472a]/75 text-xs">Claimed Amount</div>
              <div className="text-xl font-bold text-[#1a472a]">
                ${formatClaimUsd(claim.claimedUsdAmount)}
              </div>
            </div>
            {Math.abs(difference) >= 0.01 && (
              <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded px-2 py-1">
                <AlertTriangle className="w-3 h-3 inline mr-1" />
                ${formatClaimUsd(Math.abs(difference))} {difference > 0 ? "more" : "less"} than our records
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="p-4 bg-white rounded-lg border border-[#1a472a]/10 space-y-4">
        <h4 className="font-medium text-[#1a472a] text-sm">Submitted answers</h4>
        <div className="grid sm:grid-cols-2 gap-4">
          <DetailField label="Claim ID">{claim.id}</DetailField>
          <DetailField label="Status">{formatClaimStatus(claim.status)}</DetailField>
          <DetailField label="SEEDS Account Name" mono>
            {claim.seedsAccount || "-"}
          </DetailField>
          <DetailField label="Filed by">{formatClaimFiledBy(claim).line}</DetailField>
          <DetailField label="Email Address">{claim.email || "-"}</DetailField>
          <DetailField label="Base Wallet Address" mono>
            {claim.baseWalletAddress || "-"}
          </DetailField>
          <DetailField label="Original USD Contribution">
            ${formatClaimUsd(claim.originalUsdTotal)}
          </DetailField>
          <DetailField label="Spent, sold, or transferred USD">
            ${formatClaimUsd(claim.spentUsdAmount)}
          </DetailField>
          <DetailField label="Claimed USD">
            ${formatClaimUsd(claim.claimedUsdAmount)}
          </DetailField>
          <DetailField label="$ReGen tokens">
            {formatClaimTokens(claim.regenAmount)}
          </DetailField>
          <DetailField label="On their profile from this claim">
            {formatClaimTokens(credited)} $ReGen
          </DetailField>
          <DetailField label="Signed in when they sent it">
            {claim.userId != null ? `Yes, user #${claim.userId}` : "No, so there is no profile to credit"}
          </DetailField>
          <DetailField label="Custom claim">
            {claim.isDispute ? "Yes" : "No"}
          </DetailField>
          <DetailField label="Sold, spent, or transferred any SEEDS?">
            {claim.isDispute
              ? "They sent their own total"
              : Number(claim.spentUsdAmount) > 0
                ? "Yes"
                : "No, still holds all SEEDS"}
          </DetailField>
        </div>

        <DetailField label="Explanation">
          {claim.disputeReason ? (
            <p className="whitespace-pre-wrap">{claim.disputeReason}</p>
          ) : (
            <span className="text-[#1a472a]/60">None</span>
          )}
        </DetailField>

        <DetailField label="Supporting Evidence">
          {evidence.length > 0 ? (
            <ul className="mt-1 flex flex-wrap items-start gap-3">
              {evidence.map((url, i) => {
                const name = evidence.length === 1 ? "View evidence" : `Evidence ${i + 1}`;
                return (
                  <li key={`${url}-${i}`} className="max-w-full">
                    <a
                      href={url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-11 max-w-full flex-col justify-center gap-1 text-[#1a472a] underline"
                    >
                      {isOwnImage(url) && (
                        <img
                          src={cdnImg(url)}
                          alt=""
                          loading="lazy"
                          className="h-40 w-40 rounded-lg border border-[#1a472a]/20 bg-white object-cover object-top"
                        />
                      )}
                      <span className="inline-flex items-center gap-1 break-all">
                        {name}
                        <ExternalLink className="w-3 h-3 flex-shrink-0" aria-hidden="true" />
                      </span>
                      {!url.startsWith("https://assets.regencivics.earth/") && (
                        <span className="break-all text-xs text-[#1a472a]/80">{url}</span>
                      )}
                    </a>
                  </li>
                );
              })}
            </ul>
          ) : (
            <span className="text-[#1a472a]/60">None</span>
          )}
        </DetailField>
      </div>

      {claim.isDispute && (
        <div className="p-4 bg-amber-50 border border-amber-200 rounded-lg">
          <div className="flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-700 mt-0.5 flex-shrink-0" />
            <div className="min-w-0 space-y-1 text-sm text-amber-900">
              <h4 className="font-medium">This is a custom claim</h4>
              <p>
                They entered their own total, and nothing is credited until you approve it. Check the account
                on the explorer against the evidence. If any of it is false, deny the claim: that covers the
                whole claim, the purchases on record included.
              </p>
            </div>
          </div>
        </div>
      )}

      <div>
        <a
          href={telosAccountUrl(claim.seedsAccount)}
          target="_blank"
          rel="noopener noreferrer"
          className="text-sm text-[#1a472a] underline inline-flex min-h-11 items-center gap-1"
        >
          Check {claim.seedsAccount} on the Telos explorer
          <ExternalLink className="w-3 h-3" />
        </a>
      </div>

      <div className="space-y-2">
        <h4 className="text-sm font-medium text-[#1a472a]">Team notes and history</h4>
        <p className="max-h-60 overflow-y-auto whitespace-pre-wrap break-words rounded-lg border border-[#1a472a]/20 bg-white p-3 text-sm text-[#1a472a]">
          {claim.adminNotes || "Nothing yet."}
        </p>
      </div>

      <div className="text-xs text-[#1a472a]/75 space-y-1">
        <div>Submitted: {formatClaimDate(claim.createdAt)}</div>
        <div>Updated: {formatClaimDate(claim.updatedAt)}</div>
        {claim.reviewedAt && (
          <div>
            Reviewed: {formatClaimDate(claim.reviewedAt)}
            {claim.reviewedBy != null ? ` (admin #${claim.reviewedBy})` : ""}
          </div>
        )}
      </div>

      {released ? (
        <p className="border-t border-[#1a472a]/10 pt-4 text-sm text-[#1a472a]">
          This SEEDS account is open. The next person to claim it gets reviewed here.
        </p>
      ) : (
        // Every decision but the one it already has. Until ADR-86 only pending
        // claims had buttons, so a flagged claim could never be decided and an
        // approved one that turned out false could not be denied.
        <div className="flex flex-wrap gap-2 pt-4 border-t border-[#1a472a]/10">
          {claim.status !== "approved" && (
            <Button
              className="min-h-11 bg-green-700 hover:bg-green-800 text-white"
              onClick={() => onAction(claim, "approve")}
            >
              <Check className="w-4 h-4 mr-2" />
              Approve
            </Button>
          )}
          {claim.status !== "denied" && (
            <Button
              variant="outline"
              className="min-h-11 border-red-700 bg-white text-red-700 hover:bg-red-50 hover:text-red-800"
              onClick={() => onAction(claim, "deny")}
            >
              <X className="w-4 h-4 mr-2" />
              Deny
            </Button>
          )}
          {claim.status !== "flagged" && (
            <Button
              variant="outline"
              className="min-h-11 border-amber-700 bg-white text-amber-800 hover:bg-amber-50 hover:text-amber-900"
              onClick={() => onAction(claim, "flag")}
            >
              <Flag className="w-4 h-4 mr-2" />
              Ask for more proof
            </Button>
          )}
          {claim.status === "denied" && (
            <Button
              variant="outline"
              className="min-h-11 border-[#1a472a]/60 bg-white text-[#1a472a] hover:bg-[#f0ebe3] hover:text-[#1a472a]"
              onClick={() => onAction(claim, "release")}
            >
              <Unlock className="w-4 h-4 mr-2" />
              Open this account to its real owner
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

function csvRow(cells: any[]) {
  return cells
    .map(
      (c: any) =>
        `"${String(c ?? "")
          .replace(/"/g, '""')
          .replace(/[\n\r]/g, " ")}"`
    )
    .join(",");
}

function downloadCSV(content: string, filename: string) {
  const blob = new Blob(["\uFEFF" + content], { type: "text/csv;charset=utf-8;" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `${filename}_${new Date().toISOString().split("T")[0]}.csv`;
  link.click();
  URL.revokeObjectURL(link.href);
}

function exportToCSV(data: any[], filename: string) {
  if (!data.length) {
    toast.error("No data to export");
    return;
  }
  const headers = Object.keys(data[0]);
  const rows = data.map((row) => csvRow(headers.map((h) => row[h])));
  downloadCSV([csvRow(headers), ...rows].join("\n"), filename);
}

const truncateWallet = (wallet: string) => {
  if (!wallet) return "-";
  return `${wallet.slice(0, 6)}...${wallet.slice(-4)}`;
};

const getStatusColor = (status: string) => {
  switch (status) {
    case "pending":
      return "bg-blue-50 border-blue-200 text-blue-800";
    case "approved":
      return "bg-green-50 border-green-200 text-green-800";
    case "denied":
      return "bg-red-50 border-red-200 text-red-800";
    case "flagged":
      return "bg-amber-50 border-amber-200 text-amber-800";
    default:
      return "bg-gray-50 border-gray-200 text-gray-800";
  }
};

// Shown until the stats load. One object, so the memoized grid skips while
// the tab re-renders during loading.
const EMPTY_STATS = {
  total: 0,
  pending: 0,
  approved: 0,
  denied: 0,
  flagged: 0,
  disputes: 0,
  totalRegenCommitted: "0",
};

// The parts of the tab below are memoized with stable props (STEERING.md
// section 13). When the search settles, a filter changes or a row opens, the
// tab re-renders and each of them skips unless its own data changed. A closed
// Radix Select still renders every item, so the status filter sits here too.

const ClaimStatsGrid = memo(function ClaimStatsGrid({
  stats,
}: {
  stats: { totalRegenCommitted: unknown };
}) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      <Card className="bg-gradient-to-br from-[#1a472a]/5 to-transparent border-[#1a472a]/10">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-medium text-[#1a472a]/75">
            Total Claims
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="text-2xl font-bold text-[#1a472a]">{(stats as any).totalClaims ?? (stats as any).total ?? 0}</div>
        </CardContent>
      </Card>

      <Card className="bg-gradient-to-br from-blue-50 to-transparent border-blue-200">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-medium text-blue-700">Pending</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="text-2xl font-bold text-blue-800">{(stats as any).pendingCount ?? 0}</div>
        </CardContent>
      </Card>

      <Card className="bg-gradient-to-br from-green-50 to-transparent border-green-200">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-medium text-green-700">Approved</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="text-2xl font-bold text-green-800">{(stats as any).approvedCount ?? 0}</div>
        </CardContent>
      </Card>

      <Card className="bg-gradient-to-br from-amber-50 to-transparent border-amber-200">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-medium text-amber-800">
            Custom claims
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="text-2xl font-bold text-amber-800">{(stats as any).disputeCount ?? 0}</div>
        </CardContent>
      </Card>

      <Card className="bg-gradient-to-br from-red-50 to-transparent border-red-200">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-medium text-red-700">Denied</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="text-2xl font-bold text-red-800">{(stats as any).deniedCount ?? 0}</div>
        </CardContent>
      </Card>

      <Card className="bg-gradient-to-br from-amber-50/50 to-transparent border-amber-200">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-medium text-amber-800">Flagged</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="text-2xl font-bold text-amber-800">{(stats as any).flaggedCount ?? 0}</div>
        </CardContent>
      </Card>

      <Card className="bg-gradient-to-br from-[#7dd87d]/10 to-transparent border-[#7dd87d]/20 sm:col-span-2">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-medium text-[#1a472a]">
            Total $ReGen Committed
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="text-2xl font-bold text-[#1a472a]">
            ${parseFloat(String(stats.totalRegenCommitted)).toLocaleString("en-US", {
              minimumFractionDigits: 0,
              maximumFractionDigits: 0,
            })}
          </div>
        </CardContent>
      </Card>
    </div>
  );
});

const ClaimFilterControls = memo(function ClaimFilterControls({
  statusFilter,
  onStatusChange,
  showDisputes,
  onDisputesChange,
}: {
  statusFilter: string;
  onStatusChange: (value: string) => void;
  showDisputes: boolean;
  onDisputesChange: (checked: boolean | "indeterminate") => void;
}) {
  return (
    <>
      <Select value={statusFilter} onValueChange={onStatusChange}>
        <SelectTrigger className="sm:w-44 h-9 text-sm">
          <Filter className="w-3 h-3 mr-1" />
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All Statuses</SelectItem>
          <SelectItem value="pending">Pending</SelectItem>
          <SelectItem value="approved">Approved</SelectItem>
          <SelectItem value="denied">Denied</SelectItem>
          <SelectItem value="flagged">Flagged</SelectItem>
        </SelectContent>
      </Select>
      <label className="flex items-center gap-2 px-3 py-2 text-sm border border-[#1a472a]/20 rounded-lg bg-white hover:bg-[#f0ebe3]/30 cursor-pointer">
        <Checkbox
          checked={showDisputes}
          onCheckedChange={onDisputesChange}
        />
        <span className="text-[#1a472a]">Custom claims only</span>
      </label>
    </>
  );
});

// One claim in the list. Opening a row re-renders that row and the one that
// closes, not all of them.
const ClaimListRow = memo(function ClaimListRow({
  claim,
  expanded,
  onToggle,
  onAction,
}: {
  claim: SeedsClaimRow;
  expanded: boolean;
  onToggle: (claimId: number) => void;
  onAction: (claim: SeedsClaimRow, action: ClaimAction) => void;
}) {
  return (
    <div>
      <div
        className="p-4 hover:bg-[#f0ebe3]/50 cursor-pointer"
        {...pressable(() => onToggle(claim.id))}
        aria-expanded={expanded}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex-1 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-4 text-sm">
            <div>
              <div className="text-[#1a472a]/75 text-xs font-medium">Filed by</div>
              {(() => {
                const filed = formatClaimFiledBy(claim);
                return (
                  <div className="min-w-0">
                    <div className="text-[#1a472a] font-medium text-sm truncate" title={filed.line}>
                      {filed.name}
                    </div>
                    {filed.name !== filed.email && (
                      <div className="text-[#1a472a]/75 text-xs truncate">{filed.email}</div>
                    )}
                  </div>
                );
              })()}
            </div>
            <div>
              <div className="text-[#1a472a]/75 text-xs font-medium">SEEDS Account</div>
              <div className="text-[#1a472a] font-medium text-sm truncate">
                {claim.seedsAccount || "-"}
              </div>
            </div>
            <div>
              <div className="text-[#1a472a]/75 text-xs font-medium">Original USD</div>
              <div className="text-[#1a472a] font-medium">
                ${formatClaimUsd(claim.originalUsdTotal)}
              </div>
            </div>
            <div>
              <div className="text-[#1a472a]/75 text-xs font-medium">Claimed USD</div>
              <div className="text-[#1a472a] font-medium">
                ${formatClaimUsd(claim.claimedUsdAmount)}
              </div>
            </div>
            <div>
              <div className="text-[#1a472a]/75 text-xs font-medium">$ReGen</div>
              <div className="text-[#1a472a] font-medium">
                {formatClaimTokens(claim.regenAmount)}
              </div>
            </div>
            <div className="hidden lg:block">
              <div className="text-[#1a472a]/75 text-xs font-medium">Wallet</div>
              <div className="text-[#1a472a] font-mono text-xs">
                {truncateWallet(claim.baseWalletAddress)}
              </div>
            </div>
            <div>
              <div className="text-[#1a472a]/75 text-xs font-medium">Status</div>
              <Badge variant="outline" className={`text-xs ${getStatusColor(claim.status)}`}>
                {formatClaimStatus(claim.status)}
              </Badge>
              {claim.isDispute && (
                <Badge variant="outline" className="ml-1 border-amber-300 bg-amber-50 text-xs text-amber-900">
                  Custom
                </Badge>
              )}
            </div>
          </div>
          {expanded ? (
            <ChevronUp className="w-5 h-5 text-[#1a472a]/80" />
          ) : (
            <ChevronDown className="w-5 h-5 text-[#1a472a]/80" />
          )}
        </div>
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[#1a472a]/75">
          <span>Submitted {formatClaimDate(claim.createdAt)}</span>
          {claim.reviewedAt ? (
            <span>Reviewed {formatClaimDate(claim.reviewedAt)}</span>
          ) : (
            <span>Not reviewed yet</span>
          )}
        </div>
      </div>

      {expanded && (
        <SeedsClaimDetail claim={claim} onAction={onAction} />
      )}
    </div>
  );
});

/**
 * One of the dialog's text boxes. It holds the text it shows, so a keystroke
 * re-renders this box alone, not the dialog around it. Each change is also
 * written to textRef in the same event, before any click can run.
 */
function DialogTextField({
  id,
  textRef,
  maxLength,
}: {
  id: string;
  textRef: { current: string };
  maxLength: number;
}) {
  const [text, setText] = useState<string>(() => textRef.current);

  return (
    <textarea
      id={id}
      value={text}
      onChange={(e) => {
        textRef.current = e.target.value;
        setText(e.target.value);
      }}
      rows={3}
      maxLength={maxLength}
      className="w-full mt-1 p-2 text-sm border border-[#1a472a]/60 rounded-lg bg-white text-[#1a472a] resize-none"
    />
  );
}

const ACTION_COPY: Record<ClaimAction, { title: string; button: string; className: string }> = {
  approve: { title: "Approve this claim", button: "Approve", className: "bg-green-700 hover:bg-green-800 text-white" },
  deny: { title: "Deny the whole claim", button: "Deny", className: "bg-red-700 hover:bg-red-800 text-white" },
  flag: { title: "Ask for more proof", button: "Ask for more proof", className: "bg-amber-800 hover:bg-amber-900 text-white" },
  release: { title: "Open this account to its real owner", button: "Open the account", className: "bg-[#1a472a] hover:bg-[#0d2818] text-white" },
};

/** What pressing the button does, with this claim's own numbers. */
function actionEffect(claim: SeedsClaimRow, action: ClaimAction): string {
  const credited = claim.creditedRegen ?? 0;
  if (action === "approve") {
    if (claim.userId == null) {
      return "They sent this signed out, so there is no profile to put tokens on. It joins the approved export.";
    }
    const move = Math.round(claim.regenAmount) - credited;
    if (move === 0) return "Their profile already holds this amount, so no tokens move.";
    return move > 0
      ? `This puts ${formatClaimTokens(move)} $ReGen on their profile now.`
      : `This takes ${formatClaimTokens(-move)} $ReGen off their profile, down to the amount claimed.`;
  }
  if (action === "deny") {
    const lock = "This SEEDS account can't claim again unless you open it.";
    return credited > 0
      ? `This takes back the ${formatClaimTokens(credited)} $ReGen this claim put on their profile, the purchases on record included. ${lock}`
      : `This covers the whole claim, the purchases on record included. ${lock}`;
  }
  if (action === "flag") return "No tokens move. They can send a new version with more proof, and you will see it here.";
  return "Use this when the person who claimed was not the owner. Somebody else can then file for this SEEDS account, and you review what they send.";
}

/**
 * The decision dialog, with its mutations. Memoized, so the tab's re-renders
 * skip it. The two texts live in refs: this component stays mounted while the
 * dialog is closed (its content does not), so text typed before a Cancel is
 * still there when it opens again for the same claim. It clears after a review
 * succeeds, or when a different claim opens, because the message goes to
 * whoever filed the claim on screen. DialogTextField writes every keystroke
 * into its ref as it happens, so the confirm click sends exactly the text shown.
 */
const ClaimActionDialog = memo(function ClaimActionDialog({
  open,
  onOpenChange,
  selectedClaimForAction,
  actionType,
  onReviewed,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  selectedClaimForAction: SeedsClaimRow | null;
  actionType: ClaimAction | null;
  onReviewed: () => void;
}) {
  const adminNotesRef = useRef<string>("");
  const messageRef = useRef<string>("");
  const textsAreFor = useRef<number | null>(null);
  const reviewMutation = trpc.seedsClaims.adminReview.useMutation();
  const releaseMutation = trpc.seedsClaims.adminRelease.useMutation();
  const busy = reviewMutation.isPending || releaseMutation.isPending;

  if (selectedClaimForAction && textsAreFor.current !== selectedClaimForAction.id) {
    textsAreFor.current = selectedClaimForAction.id;
    adminNotesRef.current = "";
    messageRef.current = "";
  }

  const executeAction = async () => {
    if (!selectedClaimForAction || !actionType) return;

    try {
      if (actionType === "release") {
        await releaseMutation.mutateAsync({ claimId: selectedClaimForAction.id });
        toast.success(`${selectedClaimForAction.seedsAccount} is open to a new claim`);
      } else {
        const result = await reviewMutation.mutateAsync({
          claimId: selectedClaimForAction.id,
          status: actionType === "approve" ? "approved" : actionType === "deny" ? "denied" : "flagged",
          adminNotes: adminNotesRef.current || undefined,
          claimantMessage: messageRef.current || undefined,
          expectedUpdatedAt: new Date(selectedClaimForAction.updatedAt),
        });
        const moved =
          result?.credited > 0
            ? ` ${formatClaimTokens(result.credited)} $ReGen is on their profile.`
            : result?.reversed > 0
              ? ` ${formatClaimTokens(result.reversed)} $ReGen was taken back.`
              : "";
        toast.success(
          `Claim ${actionType === "approve" ? "approved" : actionType === "deny" ? "denied" : "sent back for more proof"}.${moved}`
        );
        if (result?.balanceBelowZero != null) {
          toast.warning(
            `Their private balance is now ${formatClaimTokens(result.balanceBelowZero)} $ReGen, because some of these tokens had already moved to Base.`
          );
        }
        if (result?.emailStatus && result.emailStatus !== "sent") {
          toast.warning("The decision is saved, but the email to the claimant did not go out. Write to them yourself.");
        }
      }
      onOpenChange(false);
      adminNotesRef.current = "";
      messageRef.current = "";
      onReviewed();
    } catch (error) {
      toast.error(error instanceof Error && error.message ? error.message : "Failed to update claim");
    }
  };

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{actionType ? ACTION_COPY[actionType].title : ""}</AlertDialogTitle>
          <AlertDialogDescription>
            {selectedClaimForAction && actionType
              ? `${selectedClaimForAction.seedsAccount}, $${formatClaimUsd(selectedClaimForAction.claimedUsdAmount)}. ${actionEffect(selectedClaimForAction, actionType)}`
              : ""}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {selectedClaimForAction && actionType && actionType !== "release" && (
          <div className="space-y-4 text-left">
            <div>
              <Label htmlFor="claimantMessage" className="text-sm font-medium">
                Message to the claimant (optional)
              </Label>
              <p className="text-sm">
                {actionType === "flag"
                  ? "Say what proof is missing. It goes in the email we send them."
                  : "It goes in the email we send them."}
              </p>
              <DialogTextField id="claimantMessage" textRef={messageRef} maxLength={2000} />
            </div>
            <div>
              <Label htmlFor="adminNotes" className="text-sm font-medium">
                Team note (optional)
              </Label>
              <p className="text-sm">Only admins see this.</p>
              <DialogTextField id="adminNotes" textRef={adminNotesRef} maxLength={4000} />
            </div>
          </div>
        )}
        <AlertDialogFooter className="flex-col">
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            onClick={(e) => {
              // Stay open until the server answers, so an error keeps the text.
              e.preventDefault();
              void executeAction();
            }}
            className={actionType ? ACTION_COPY[actionType].className : undefined}
            disabled={busy}
          >
            {busy && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
            {actionType ? ACTION_COPY[actionType].button : ""}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
});

interface Props {
  // Stats will be fetched via TRPC
}

export function AdminSeedsClaimsTab({}: Props) {
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [searchTerm, setSearchTerm] = useState<string>("");
  const searchBox = useRef<DebouncedSearchHandle>(null);
  const [showDisputes, setShowDisputes] = useState<boolean>(false);
  const [page, setPage] = useState<number>(1);
  const [expandedClaimId, setExpandedClaimId] = useState<number | null>(null);
  const [selectedClaimForAction, setSelectedClaimForAction] = useState<SeedsClaimRow | null>(null);
  const [actionDialogOpen, setActionDialogOpen] = useState<boolean>(false);
  const [actionType, setActionType] = useState<ClaimAction | null>(null);
  const [exportLoading, setExportLoading] = useState<boolean>(false);

  const PAGE_SIZE = 20;

  // Fetch stats
  const statsQuery = trpc.seedsClaims.adminStats.useQuery();

  // Fetch claims list
  const claimsQuery = trpc.seedsClaims.adminList.useQuery(
    {
      status: statusFilter === "all" ? undefined : (statusFilter as any),
      search: searchTerm || undefined,
      isDispute: showDisputes || undefined,
      page: adminListPageToApiPage(page),
      limit: PAGE_SIZE,
    },
    { enabled: true }
  );

  // Export (the review mutation lives in ClaimActionDialog, with the notes)
  const exportQuery = trpc.seedsClaims.adminExport.useQuery(
    undefined,
    { enabled: false }
  );

  const stats = statsQuery.data || EMPTY_STATS;

  const claims = (claimsQuery.data?.claims || []) as SeedsClaimRow[];
  const totalClaims = claimsQuery.data?.total || 0;
  const totalPages = Math.ceil(totalClaims / PAGE_SIZE);

  // Stable handlers for the memoized rows, filters and dialog. Each call runs
  // the closure of the tab's newest render, so a click never acts on old state.
  const handleAction = usePersistFn(async (claim: SeedsClaimRow, action: ClaimAction) => {
    setSelectedClaimForAction(claim);
    setActionType(action);
    setActionDialogOpen(true);
  });

  const toggleClaim = usePersistFn((claimId: number) =>
    setExpandedClaimId(expandedClaimId === claimId ? null : claimId)
  );

  const onStatusChange = usePersistFn((v: string) => { setStatusFilter(v); setPage(1); });

  const onDisputesChange = usePersistFn((checked: boolean | "indeterminate") => {
    setShowDisputes(checked as boolean);
    setPage(1);
  });

  // After a review succeeds: clear the selection, reload the list and counts.
  const onReviewed = usePersistFn(() => {
    setSelectedClaimForAction(null);
    setActionType(null);
    claimsQuery.refetch();
    statsQuery.refetch();
  });

  const handleExport = async () => {
    setExportLoading(true);
    try {
      const result = await exportQuery.refetch();
      if (result.data) {
        const rows = (result.data as any[]).map((claim: any) => ({
          seedsAccount: claim.seedsAccount,
          email: claim.email,
          baseWalletAddress: claim.baseWalletAddress,
          originalUsdTotal: claim.originalUsdTotal,
          spentUsdAmount: claim.spentUsdAmount,
          claimedUsdAmount: claim.claimedUsdAmount,
          regenAmount: claim.regenAmount,
          regenAlreadyOnProfile: claim.creditedRegen,
          regenStillToSend: Math.round(claim.regenAmount) - (claim.creditedRegen ?? 0),
          userId: claim.userId,
          isCustomClaim: claim.isDispute,
          status: claim.status,
        }));
        exportToCSV(rows, "approved_seeds_claims");
      }
    } catch (error) {
      toast.error("Failed to export claims");
    } finally {
      setExportLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Stats Dashboard */}
      <ClaimStatsGrid stats={stats} />

      {/* Main Table Card */}
      <Card className="bg-white border-2 border-[#1a472a]/10">
        <CardHeader>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <CardTitle
                className="text-[#1a472a] flex items-center gap-2"
                style={{ fontFamily: "var(--font-display)" }}
              >
                <DollarSign className="w-5 h-5 text-[#4a7c59]" />
                SEEDS Token Claims
              </CardTitle>
              <CardDescription className="mt-1">
                {totalClaims} claims total
                {showDisputes && <span> · Custom claims only</span>}
              </CardDescription>
            </div>
            <Button
              variant="outline"
              size="sm"
              className="border-[#7dd87d] text-[#1a472a] w-fit"
              onClick={handleExport}
              disabled={exportLoading}
            >
              <Download className="w-4 h-4 mr-2" />
              {exportLoading ? "Exporting..." : "Export Approved"}
            </Button>
          </div>

          {/* Search & Filter Row */}
          <div className="flex flex-col sm:flex-row gap-2 pt-4">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#1a472a]/75" />
              {/* Keeps its own text and tells the tab once typing pauses, so
                  a keystroke re-renders the box and not the claim list. */}
              <DebouncedSearchInput
                handle={searchBox}
                type="text"
                aria-label="Search by SEEDS account or email"
                placeholder="SEEDS account or email"
                value={searchTerm}
                onChange={(value) => {
                  setSearchTerm(value);
                  setPage(1);
                }}
                className="w-full pointer-coarse:min-h-11 pl-9 pr-4 py-2 text-sm border border-[#1a472a]/60 rounded-lg bg-white text-[#1a472a] placeholder:text-[#1a472a]/75 focus:outline-none focus:ring-2 focus:ring-[#1a472a]"
              />
            </div>
            <ClaimFilterControls
              statusFilter={statusFilter}
              onStatusChange={onStatusChange}
              showDisputes={showDisputes}
              onDisputesChange={onDisputesChange}
            />
          </div>

          {claims.length !== totalClaims && (
            <p className="text-xs text-[#1a472a]/75 pt-2">
              Showing {claims.length} of {totalClaims} claims
            </p>
          )}
        </CardHeader>

        <CardContent className="p-0">
          {claimsQuery.isLoading ? (
            <div className="p-8 text-center text-[#1a472a]/75">
              <Loader2 className="w-6 h-6 mx-auto mb-3 animate-spin opacity-50" />
              <p>Loading claims</p>
            </div>
          ) : claimsQuery.isError && !claimsQuery.data ? (
            <DidNotLoad onRetry={() => claimsQuery.refetch()} retrying={claimsQuery.isFetching}>The claims didn't load, so there may be some waiting.</DidNotLoad>
          ) : claims.length > 0 ? (
            <div className="divide-y divide-[#1a472a]/10">
              {claims.map((claim) => (
                <ClaimListRow
                  key={claim.id}
                  claim={claim}
                  expanded={expandedClaimId === claim.id}
                  onToggle={toggleClaim}
                  onAction={handleAction}
                />
              ))}
            </div>
          ) : (
            <div className="p-8 text-center text-[#1a472a]/75">
              <Search className="w-10 h-10 mx-auto mb-3 opacity-30" />
              <p>No claims match your search</p>
              <button
                onClick={() => {
                  searchBox.current?.reset();
                  setSearchTerm("");
                  setStatusFilter("all");
                  setShowDisputes(false);
                  setPage(1);
                }}
                className="text-[#7dd87d] text-sm mt-2 hover:underline"
              >
                Clear filters
              </button>
            </div>
          )}
        </CardContent>

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="p-4 border-t border-[#1a472a]/10 flex items-center justify-between">
            <div className="text-sm text-[#1a472a]/75">
              Page {page} of {totalPages}
            </div>
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="outline"
                disabled={page === 1}
                onClick={() => setPage(page - 1)}
              >
                Previous
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={page === totalPages}
                onClick={() => setPage(page + 1)}
              >
                Next
              </Button>
            </div>
          </div>
        )}
      </Card>

      {/* Action Dialog */}
      <ClaimActionDialog
        open={actionDialogOpen}
        onOpenChange={setActionDialogOpen}
        selectedClaimForAction={selectedClaimForAction}
        actionType={actionType}
        onReviewed={onReviewed}
      />
    </div>
  );
}

/**
 * Admin Citizenship Tiers Panel
 * 4-column comparison grid, override buttons, grace period dashboard, run nightly job.
 */
import { memo, useState } from "react";
import { DidNotLoad } from "@/components/DidNotLoad";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Play, AlertTriangle, Users, Shield, Clock, TrendingUp } from "lucide-react";
import { toast } from "sonner";
import { CitizenshipBadge } from "@/components/game/TierBadge";
import { spring, amber, forest } from "@/lib/design-tokens";

const TIERS = [
  { key: "explorer", label: "Explorer", emoji: "🧭", color: spring.soft },
  { key: "co_creator", label: "Co-Creator", emoji: "🔥", color: amber.tan },
  { key: "steward", label: "Steward", emoji: "🏔️", color: forest.moss },
  { key: "sage", label: "Sage", emoji: "✨", color: amber.gold },
];

// The tier picker sits beside the User ID field. A closed Radix Select still
// renders every item, so it is memoized with a stable handler and skips the
// field's keystrokes (STEERING.md section 13).
const OverrideTierSelect = memo(function OverrideTierSelect({
  value,
  onChange,
}: {
  value: string;
  onChange: (tier: string) => void;
}) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className="w-40 bg-white/5 border-white/45 text-white">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {TIERS.map((t) => (
          <SelectItem key={t.key} value={t.key}>{t.label}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
});

// The override row owns its two fields and its mutation, so typing a User ID
// re-renders this row and not the tier grid, the job history and the grace
// list above it. The Override button re-renders with every keystroke, so its
// click reads the ID and tier on screen.
const ManualTierOverrideForm = memo(function ManualTierOverrideForm() {
  const [overrideUserId, setOverrideUserId] = useState("");
  const [overrideTier, setOverrideTier] = useState<string>("explorer");

  const overrideMutation = trpc.batchJobs.overrideTier.useMutation({
    onSuccess: () => {
      toast.success("Tier overridden");
      setOverrideUserId("");
    },
    onError: (err) => toast.error("Override failed", { description: err.message }),
  });

  return (
    <div className="flex gap-3">
      <Input
        value={overrideUserId}
        onChange={(e) => setOverrideUserId(e.target.value)}
        placeholder="User ID"
        className="w-32 bg-white/5 border-white/45 text-white"
      />
      <OverrideTierSelect value={overrideTier} onChange={setOverrideTier} />
      <Button
        onClick={() => overrideMutation.mutate({ userId: parseInt(overrideUserId), tier: overrideTier as any })}
        disabled={!overrideUserId || overrideMutation.isPending}
        className="bg-amber-500 text-white hover:bg-amber-600"
      >
        Override
      </Button>
    </div>
  );
});

export function AdminCitizenshipTiers() {
  const { data: graceList = [], isError: graceFailed, isFetching: graceTrying, refetch: graceAgain } = trpc.batchJobs.getGracePeriodPlayers.useQuery();
  const { data: jobHistory = [], isError: jobsFailed, isFetching: jobsTrying, refetch: jobsAgain } = trpc.batchJobs.getJobHistory.useQuery({ limit: 5 });

  const runJobMutation = trpc.batchJobs.runNightly.useMutation({
    onSuccess: (result) => {
      toast.success(`Nightly job completed: ${result.playersProcessed} players, ${result.promotions} promotions, ${result.demotions} demotions`);
    },
    onError: (err) => toast.error("Job failed", { description: err.message }),
  });

  return (
    <div className="space-y-6">
      {/* Tier Comparison Grid */}
      <Card className="bg-[#0d2818] border-[#7dd87d]/20">
        <CardHeader>
          <CardTitle className="text-white text-lg">Citizenship Tiers</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {TIERS.map((tier) => (
              <div
                key={tier.key}
                className="rounded-xl p-4 border"
                style={{ borderColor: `${tier.color}30`, backgroundColor: `${tier.color}08` }}
              >
                <div className="flex items-center gap-2 mb-3">
                  <CitizenshipBadge tier={tier.key} size="md" />
                  <span className="text-white font-bold text-sm">{tier.label}</span>
                </div>
                <div className="space-y-1 text-white/60 text-xs">
                  {tier.key === "explorer" && <p>Entry level. All new players start here.</p>}
                  {tier.key === "co_creator" && <p>15th percentile + gratitude sent to 5 people + 2 seasons</p>}
                  {tier.key === "steward" && <p>50th percentile + 1 epic + 1 project endorsement + 10 gratitude + 3 seasons</p>}
                  {tier.key === "sage" && <p>90th percentile + 100 contributions + 10 endorsements + 6 seasons</p>}
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Nightly Job Controls */}
      <Card className="bg-[#0d2818] border-[#7dd87d]/20">
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="text-white text-lg flex items-center gap-2">
            <Clock className="w-5 h-5 text-[#7dd87d]" />
            Nightly Job
          </CardTitle>
          <Button
            onClick={() => runJobMutation.mutate()}
            disabled={runJobMutation.isPending}
            className="bg-[#7dd87d] text-[#1a472a] hover:bg-[#9de89d]"
          >
            <Play className="w-4 h-4 mr-1" />
            {runJobMutation.isPending ? "Running..." : "Run Now"}
          </Button>
        </CardHeader>
        <CardContent>
          {jobsFailed && jobHistory.length === 0 ? (
            <DidNotLoad className="text-white" onRetry={() => jobsAgain()} retrying={jobsTrying}>The jobs didn't load.</DidNotLoad>
          ) : jobHistory.length > 0 ? (
            <div className="space-y-2">
              {(jobHistory as any[]).map((job: any) => (
                <div key={job.id} className="flex items-center justify-between text-sm px-3 py-2 bg-white/5 rounded-lg">
                  <span className="text-white/60">{new Date(job.startedAt).toLocaleString()}</span>
                  <Badge variant={job.status === "success" ? "default" : "destructive"} className="text-xs">
                    {job.status}
                  </Badge>
                  <span className="text-white/60 text-xs">
                    {job.playersProcessed} players, {job.promotions}↑ {job.demotions}↓
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-white/60 text-sm text-center py-4">No jobs run yet</p>
          )}
        </CardContent>
      </Card>

      {/* Grace Period Dashboard */}
      <Card className="bg-[#0d2818] border-[#7dd87d]/20">
        <CardHeader>
          <CardTitle className="text-white text-lg flex items-center gap-2">
            <AlertTriangle className="w-5 h-5 text-amber-400" />
            Grace Period Players ({graceList.length})
          </CardTitle>
        </CardHeader>
        <CardContent>
          {graceFailed && graceList.length === 0 ? (
            <DidNotLoad className="text-white" onRetry={() => graceAgain()} retrying={graceTrying}>The players in their grace period didn't load.</DidNotLoad>
          ) : (graceList as any[]).length > 0 ? (
            <div className="space-y-2">
              {(graceList as any[]).map((p: any) => (
                <div key={p.userId} className="flex items-center justify-between text-sm px-3 py-2 bg-white/5 rounded-lg">
                  <span className="text-white">{p.displayName ?? `User #${p.userId}`}</span>
                  <CitizenshipBadge tier={p.citizenshipTier ?? "explorer"} showLabel />
                  <span className="text-amber-400/70 text-xs">
                    Since {new Date(p.graceStartedAt).toLocaleDateString()}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-white/60 text-sm text-center py-4">No players in grace period</p>
          )}
        </CardContent>
      </Card>

      {/* Manual Override */}
      <Card className="bg-[#0d2818] border-[#7dd87d]/20">
        <CardHeader>
          <CardTitle className="text-white text-lg flex items-center gap-2">
            <Shield className="w-5 h-5 text-[#7dd87d]" />
            Manual Tier Override
          </CardTitle>
        </CardHeader>
        <CardContent>
          <ManualTierOverrideForm />
        </CardContent>
      </Card>
    </div>
  );
}

/**
 * The bounties on /bounties: filters, sort and a card grid, with work someone
 * has already claimed listed apart. The page fetches the board and says what to
 * show when it is empty or didn't load.
 */
import { useMemo, useState } from "react";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { BountyCard } from "./BountyCard";
import { BOUNTY_FIELD, type BoardBounty } from "./types";

export type BountySort = "newest" | "reward" | "closing";

const NO_FILTERS = { sourceType: "", tier: "", circle: "" };
const GRID = "grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3";

interface Props {
  open: BoardBounty[];
  claimed: BoardBounty[];
  sort: BountySort;
  onSort: (sort: BountySort) => void;
}

export function BountyBoard({ open, claimed, sort, onSort }: Props) {
  const { isAuthenticated } = useAuth();
  const utils = trpc.useUtils();
  const [filters, setFilters] = useState(NO_FILTERS);
  const [claimingRoleId, setClaimingRoleId] = useState<number | null>(null);

  const myRoles = trpc.bounties.myRoles.useQuery(undefined, { enabled: isAuthenticated, staleTime: 60_000 });
  const mySlugs = useMemo(() => new Set(myRoles.data ?? []), [myRoles.data]);

  const claim = trpc.bounties.claimRole.useMutation({
    onMutate: (vars) => setClaimingRoleId(vars.roleId),
    onSuccess: () => {
      toast.success("Claimed. Find it under your Profile, Tasks.");
      utils.bounties.listBoard.invalidate();
    },
    onError: (e) => toast.error(e.message),
    onSettled: () => setClaimingRoleId(null),
  });

  // The board is one small page, so it is filtered here: every circle stays on
  // the list, and choosing a filter never waits on the server.
  const circles = useMemo(() => [...new Set(open.map((b) => b.roleCircle).filter((c): c is string => !!c))].sort(), [open]);
  const shown = open.filter((b) =>
    (!filters.sourceType || b.sourceType === filters.sourceType)
    && (!filters.tier || b.tier === filters.tier)
    && (!filters.circle || b.roleCircle === filters.circle));

  const card = (b: BoardBounty) => (
    <li key={b.id} className="grid">
      <BountyCard
        bounty={b}
        isAuthenticated={isAuthenticated}
        mine={b.roleSlug ? mySlugs.has(b.roleSlug) : false}
        claimingRoleId={claimingRoleId}
        onClaim={(roleId) => claim.mutate({ roleId })}
      />
    </li>
  );
  const filter = (key: keyof typeof NO_FILTERS) => ({
    value: filters[key],
    onChange: (e: React.ChangeEvent<HTMLSelectElement>) => setFilters((f) => ({ ...f, [key]: e.target.value })),
    className: `${BOUNTY_FIELD} min-w-0`,
  });

  return (
    <div>
      {open.length > 0 && (
        <section aria-label="Open bounties">
          <div className="mb-6 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
            <select aria-label="Type" {...filter("sourceType")}>
              <option value="">All types</option>
              <option value="call_task">Session task</option>
              <option value="contribution">Code contribution</option>
            </select>
            <select aria-label="Size" {...filter("tier")}>
              <option value="">All sizes</option>
              <option value="trivial">Trivial</option>
              <option value="small">Small</option>
              <option value="medium">Medium</option>
              <option value="large">Large</option>
            </select>
            {circles.length > 1 && (
              <select aria-label="Circle" {...filter("circle")}>
                <option value="">All circles</option>
                {circles.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            )}
            <select aria-label="Sort" value={sort} onChange={(e) => onSort(e.target.value as BountySort)} className={`${BOUNTY_FIELD} min-w-0 sm:ml-auto`}>
              <option value="newest">Newest</option>
              <option value="reward">Highest reward</option>
              <option value="closing">Closing soon</option>
            </select>
          </div>
          {shown.length > 0 ? (
            <ul className={GRID}>{shown.map(card)}</ul>
          ) : (
            <div className="rounded-2xl border border-white/20 bg-[#0d2818] px-4 py-10 text-center">
              <p role="status" className="text-white">No bounty matches these filters.</p>
              <Button type="button" onClick={() => setFilters(NO_FILTERS)} className="mt-4 bg-[#7dd87d] text-[#1a472a] hover:bg-[#9de89d]">Clear filters</Button>
            </div>
          )}
        </section>
      )}

      {claimed.length > 0 && (
        <section aria-labelledby="claimed-bounties" className="mt-12">
          <h2 id="claimed-bounties" className="mb-4 text-xl font-bold text-white" style={{ fontFamily: "var(--font-display)" }}>Already claimed</h2>
          <ul className={GRID}>{claimed.map(card)}</ul>
        </section>
      )}
    </div>
  );
}

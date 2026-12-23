/**
 * Admin, Crowdpooling: the village campaigns the hub shows (ADR-87).
 *
 * The links listed here are the hub's whole allow-list for village fetches:
 * the server dials no village an admin has not linked. Linking pins the
 * village's identity and signing key; a later key change pauses the link until
 * an admin accepts it here. No names and no document body reach this panel.
 */
import { useState, type FormEvent } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LINK_REFUSAL_WORDS, LINK_STATE_WORDS, SHARE_PROBLEM_WORDS, VILLAGE_ADMIN, ageWords, linkProblemWords } from "@shared/villageShareCopy";
import type { LinkState, ShareProblem } from "@shared/villageShare";

export interface AdminVillageLink {
  id: number;
  origin: string;
  slug: string;
  title: string | null;
  villageName: string | null;
  state: LinkState;
  lastProblem: string | null;
  kid: string;
  pendingKid: string | null;
  docFetchedAt: string | null;
  lastAttemptAt: string | null;
  linkedAt: string | null;
  stale: boolean;
}

function LinkRow({ link, now }: { link: AdminVillageLink; now: Date }) {
  const utils = trpc.useUtils();
  const [confirming, setConfirming] = useState(false);
  const done = () => {
    utils.villageCampaigns.adminList.invalidate();
    utils.villageCampaigns.list.invalidate();
  };
  const refresh = trpc.villageCampaigns.refresh.useMutation({ onSettled: done });
  const accept = trpc.villageCampaigns.acceptKey.useMutation({ onSettled: done });
  const unlink = trpc.villageCampaigns.unlink.useMutation({ onSettled: done });
  const problem = linkProblemWords(link.lastProblem);
  const age = (iso: string | null) => (iso ? ageWords(now.getTime() - Date.parse(iso)) : null);
  const checked = age(link.lastAttemptAt);
  const copy = age(link.docFetchedAt);
  const busy = refresh.isPending || accept.isPending || unlink.isPending;

  return (
    <li data-testid="admin-village-link" className="rounded-xl border border-[#1a472a]/20 bg-white p-4">
      <p className="font-semibold text-[#1a472a] break-words">{link.title ?? link.slug}</p>
      <p className="text-sm text-[#1a472a] break-words">{`${link.villageName ? `${link.villageName}, ` : ""}${link.origin}/crowdpool/${link.slug}`}</p>
      <p className="mt-1 text-sm font-semibold text-[#1a472a]">{LINK_STATE_WORDS[link.state]}</p>
      {problem && <p className="text-sm text-[#7a2e0e]">{problem}</p>}
      <p className="mt-1 text-xs text-[#1a472a]/85">
        {[checked ? VILLAGE_ADMIN.lastChecked(checked) : VILLAGE_ADMIN.neverChecked, copy && link.state !== "ok" ? VILLAGE_ADMIN.copyFrom(copy) : null].filter(Boolean).join(". ")}
      </p>
      {link.state === "paused-key-changed" && <p className="mt-2 rounded-lg bg-[#fff8e6] p-2 text-sm text-[#5c3d00]">{VILLAGE_ADMIN.acceptKeyNote}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        {link.state !== "paused-key-changed" && (
          <Button type="button" variant="outline" size="sm" className="min-h-11 pointer-coarse:min-h-11" disabled={busy} onClick={() => refresh.mutate({ id: link.id })}>
            {VILLAGE_ADMIN.checkNow}
          </Button>
        )}
        {link.state === "paused-key-changed" && link.pendingKid && (
          <Button type="button" size="sm" className="min-h-11 pointer-coarse:min-h-11" disabled={busy} onClick={() => accept.mutate({ id: link.id })}>
            {VILLAGE_ADMIN.acceptKey}
          </Button>
        )}
        {!confirming ? (
          <Button type="button" variant="outline" size="sm" className="min-h-11 pointer-coarse:min-h-11" disabled={busy} onClick={() => setConfirming(true)}>
            {VILLAGE_ADMIN.remove}
          </Button>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm text-[#1a472a]">{VILLAGE_ADMIN.removeConfirm}</p>
            <Button type="button" variant="destructive" size="sm" className="min-h-11 pointer-coarse:min-h-11" disabled={busy} onClick={() => unlink.mutate({ id: link.id })}>
              {VILLAGE_ADMIN.remove}
            </Button>
          </div>
        )}
      </div>
    </li>
  );
}

export function AdminVillageCampaigns({ now }: { now?: Date }) {
  const utils = trpc.useUtils();
  const list = trpc.villageCampaigns.adminList.useQuery();
  const [address, setAddress] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const link = trpc.villageCampaigns.link.useMutation({
    onSuccess: (res) => {
      if (res.ok) {
        setAddress("");
        setMessage(VILLAGE_ADMIN.linked);
      } else {
        const extra = res.problem ? ` ${SHARE_PROBLEM_WORDS[res.problem as ShareProblem] ?? ""}` : "";
        setMessage(`${LINK_REFUSAL_WORDS[res.refusal]}${extra}`);
      }
    },
    onSettled: () => {
      utils.villageCampaigns.adminList.invalidate();
      utils.villageCampaigns.list.invalidate();
    },
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setMessage(null);
    link.mutate({ address });
  };
  const at = now ?? new Date();
  const links = (list.data ?? []) as AdminVillageLink[];

  return (
    <section aria-labelledby="admin-village-campaigns" className="rounded-2xl border border-[#1a472a]/20 bg-[#f7faf5] p-4 sm:p-6">
      <h2 id="admin-village-campaigns" className="text-lg font-bold text-[#1a472a]">
        {VILLAGE_ADMIN.heading}
      </h2>
      <p className="mt-1 max-w-prose text-sm text-[#1a472a]">{VILLAGE_ADMIN.intro}</p>
      <form onSubmit={submit} className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-end">
        <div className="flex-1">
          <Label htmlFor="village-campaign-address" className="text-[#1a472a]">
            {VILLAGE_ADMIN.addressLabel}
          </Label>
          <Input
            id="village-campaign-address"
            type="url"
            inputMode="url"
            autoComplete="off"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            aria-describedby={message ? "village-campaign-hint village-campaign-message" : "village-campaign-hint"}
            className="mt-1 text-base md:text-sm"
          />
          <p id="village-campaign-hint" className="mt-1 text-xs text-[#1a472a]/85 break-words">
            {VILLAGE_ADMIN.addressHint}
          </p>
        </div>
        <Button type="submit" className="min-h-11 pointer-coarse:min-h-11" disabled={link.isPending || address.trim().length < 10}>
          {link.isPending ? VILLAGE_ADMIN.linking : VILLAGE_ADMIN.linkButton}
        </Button>
      </form>
      {message && (
        <p id="village-campaign-message" role="status" className="mt-2 text-sm text-[#1a472a]">
          {message}
        </p>
      )}
      {links.length === 0 ? (
        <p className="mt-4 text-sm text-[#1a472a]/85">{list.isLoading ? "" : VILLAGE_ADMIN.none}</p>
      ) : (
        <ul className="mt-4 space-y-3">
          {links.map((l) => (
            <LinkRow key={l.id} link={l} now={at} />
          ))}
        </ul>
      )}
    </section>
  );
}

/**
 * A village's own campaign in the hub's gallery (ADR-87, share-contract
 * section 9). Marked as the village's, from its own site, and set in its own
 * section apart from hub-run campaigns. Counts only: no money on the card and
 * no names anywhere in the gallery. Its figures never join the hub's own
 * totals, rings or impact strip.
 */
import { memo } from "react";
import { Link } from "wouter";
import { Globe } from "lucide-react";
import { MODE_WORDS, STATUS_WORDS, TIER_WORDS, VILLAGE_GALLERY, VILLAGE_PAGE, ageWords } from "@shared/villageShareCopy";
import type { CampaignMode, CampaignStatus, TallyTier } from "@shared/villageShare";

export interface VillageCampaignCardData {
  id: number;
  villageName: string;
  originHost: string;
  title: string;
  summary: string;
  mode: CampaignMode;
  status: CampaignStatus;
  closesOn: string | null;
  tiers: Array<{ tier: TallyTier; offers: number; places: number | null }>;
  places: number;
  asOf: string;
  stale: boolean;
}

export const VillageCampaignCard = memo(function VillageCampaignCard({ campaign, now }: { campaign: VillageCampaignCardData; now?: Date }) {
  const age = ageWords((now ?? new Date()).getTime() - Date.parse(campaign.asOf));
  return (
    <article
      data-testid="village-campaign-card"
      className="group relative flex h-full min-w-0 flex-col gap-3 overflow-hidden rounded-2xl border-2 border-[#7dd87d]/60 bg-white/95 p-4 shadow-xl light-form-island sm:p-5"
    >
      <p className="flex min-w-0 items-center gap-1.5 text-xs font-semibold text-[#1a472a]">
        <Globe className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span className="truncate">{`${campaign.villageName} · ${VILLAGE_GALLERY.fromHost(campaign.originHost)}`}</span>
      </p>
      <h3 className="text-lg font-bold text-[#1a472a] break-words" style={{ fontFamily: "var(--font-display)" }}>
        <Link
          href={`/campaigns/village/${campaign.id}`}
          className="inline-flex min-h-11 items-center after:absolute after:inset-0 after:rounded-2xl focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-[#4a7c59] focus-visible:after:ring-offset-2"
        >
          {campaign.title}
        </Link>
      </h3>
      {campaign.summary && <p className="text-sm text-[#1a472a]/85 line-clamp-2 break-words">{campaign.summary}</p>}
      {campaign.tiers.length > 0 && (
        <ul className="flex flex-wrap gap-x-3 gap-y-1 text-sm text-[#1a472a]">
          {campaign.tiers.map((t) => (
            <li key={t.tier}>
              <span className="font-semibold">{t.offers}</span> {TIER_WORDS[t.tier].toLowerCase()}
            </li>
          ))}
        </ul>
      )}
      <div className="mt-auto flex flex-wrap items-center gap-2 pt-1 text-xs text-[#1a472a]">
        <span className="inline-flex items-center rounded-full border border-[#1a472a]/40 px-2.5 py-0.5 font-semibold">{VILLAGE_PAGE.badge}</span>
        <span>{[MODE_WORDS[campaign.mode], STATUS_WORDS[campaign.status], VILLAGE_PAGE.closes(campaign.closesOn)].join(" · ")}</span>
      </div>
      <p className="text-xs text-[#1a472a]/85">{VILLAGE_PAGE.updated(age)}</p>
    </article>
  );
});

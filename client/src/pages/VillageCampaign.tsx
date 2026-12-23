/**
 * A village's own crowdpool campaign, shown from its signed document
 * (/campaigns/village/:id, ADR-87, share-contract section 9).
 *
 * The village is the record. This page shows what the village shares and
 * nothing else, and its one action is the join button, which opens the
 * village's own page (`joinUrl`) in this tab. There is no offer, contact or
 * any other form here: an offer is made on the village's site.
 *
 * Reading order, phone first: the village and the campaign, then the numbers
 * (what the village needs and where it stands), then the join button beside
 * the village's co-founder disclaimer, verbatim. The first screen at 390x844
 * shows the numbers; the first-visit welcome stays closed here and the cookie
 * banner waits for a scroll (client/src/lib/firstScreen.ts, HUB-4).
 *
 * The tallies are shown one by one and never added: an offer counted as
 * confirmed is also counted as offered, and cash is part of value. Only the
 * tallies the village made public arrive, and only those show (R29 item 7).
 *
 * Names: the co-founders who chose to be named load only when a visitor taps
 * to see them (villageCampaigns.names), so they never reach a crawler or an
 * assistant reading the page, and never sit beside a role, a lot or an amount.
 */
import { memo, useState } from "react";
import { Link, useParams } from "wouter";
import { ArrowLeft, ExternalLink, Users } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { SEO } from "@/components/SEO";
import {
  formatMinor,
  isPublicTier,
  publicTiers,
  type ShareCategory,
  type ShareDocShared,
  type ShareLot,
  type ShareNamed,
  type ShareTally,
  type TallyTier,
} from "@shared/villageShare";
import {
  HUB_RESOURCE_LABELS,
  MODE_WORDS,
  SEAT_KIND_WORDS,
  STATUS_WORDS,
  TIER_WORDS,
  VILLAGE_PAGE,
  ageWords,
} from "@shared/villageShareCopy";

/** What villageCampaigns.get returns. */
export interface VillageCampaignViewData {
  id: number;
  doc: Omit<ShareDocShared, "cofounders"> & { cofounders: { confirmed: number | null; namedCount: number } };
  asOf: string;
  stale: boolean;
}

const hostOf = (origin: string) => {
  try {
    return new URL(origin).host;
  } catch {
    return origin;
  }
};

/** A lot counts as taken only at a tier the village made public. */
const lotTaken = (lot: ShareLot, tally: ShareTally) => lot.taken !== null && isPublicTier(tally, lot.taken);

function TierBox({ tier, offers, places, value, cash, floor }: { tier: TallyTier; offers: number; places: number | null; value: string | null; cash: string | null; floor: number }) {
  return (
    <div className="rounded-xl border border-[#1a472a]/20 bg-[#f4f8f2] p-3 min-w-0">
      <p className="text-xs font-semibold uppercase tracking-wide text-[#2f5d3a]">{TIER_WORDS[tier]}</p>
      <p className="mt-1 text-lg font-bold text-[#1a472a]">{VILLAGE_PAGE.tierOffers(offers)}</p>
      {places !== null && <p className="text-sm text-[#1a472a]">{VILLAGE_PAGE.tierPlaces(places)}</p>}
      {value !== null ? (
        <>
          <p className="mt-1 text-sm font-semibold text-[#1a472a] break-words">{VILLAGE_PAGE.tierValue(value)}</p>
          {cash !== null && <p className="text-sm text-[#1a472a] break-words">{VILLAGE_PAGE.tierCash(cash)}</p>}
        </>
      ) : (
        <p className="mt-1 text-xs text-[#1a472a]/85">{VILLAGE_PAGE.belowFloor(floor)}</p>
      )}
    </div>
  );
}

/** The numbers: the targets and every public tally, apart. Never summed. */
const WhereItStands = memo(function WhereItStands({ doc }: { doc: VillageCampaignViewData["doc"] }) {
  const cur = doc.campaign.currency;
  const tiers = publicTiers(doc.tally);
  const money = (m: number | null) => (m === null ? null : formatMinor(m, cur));
  return (
    <section aria-labelledby="village-stands" className="mt-4">
      <h2 id="village-stands" className="text-base font-bold text-[#1a472a]">
        {VILLAGE_PAGE.standsHeading}
      </h2>
      <p className="mt-1 text-sm text-[#1a472a]">{VILLAGE_PAGE.targetsLine(formatMinor(doc.targets.valueMinor, cur), formatMinor(doc.targets.cashMinor, cur), doc.targets.places)}</p>
      {tiers.length === 0 ? (
        <p className="mt-2 text-sm text-[#1a472a]/85">{VILLAGE_PAGE.noTallies}</p>
      ) : (
        <>
          <div data-testid="village-tallies" className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {tiers.map(({ tier, data }) => (
              <TierBox key={tier} tier={tier} offers={data.offers} places={data.places} value={money(data.valueMinor)} cash={money(data.cashMinor)} floor={doc.tally.floor} />
            ))}
          </div>
          {tiers.length > 1 && <p className="mt-2 text-xs text-[#1a472a]/85">{VILLAGE_PAGE.standsNote}</p>}
        </>
      )}
      {doc.tally.waitingOnPerson !== null && doc.tally.waitingOnPerson > 0 && <p className="mt-2 text-sm text-[#1a472a]">{VILLAGE_PAGE.waiting(doc.tally.waitingOnPerson)}</p>}
    </section>
  );
});

/** The join button and, beside it, the village's own disclaimer, verbatim. */
function JoinBlock({ doc, place }: { doc: VillageCampaignViewData["doc"]; place: "top" | "foot" }) {
  return (
    <div className="mt-4 rounded-xl border border-[#1a472a]/25 bg-white p-4">
      <a
        href={doc.joinUrl}
        rel="noopener"
        data-testid={`village-join-${place}`}
        className="inline-flex w-full sm:w-auto min-h-11 items-center justify-center gap-2 rounded-xl bg-[#1a472a] px-5 py-2.5 text-base font-bold text-white hover:bg-[#245c37] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a472a] focus-visible:ring-offset-2"
      >
        {VILLAGE_PAGE.join(doc.village.name)}
        <ExternalLink className="h-4 w-4" aria-hidden="true" />
      </a>
      <p className="mt-2 text-sm text-[#1a472a]">{VILLAGE_PAGE.joinNote}</p>
      <figure className="mt-3 border-l-4 border-[#2f5d3a] pl-3">
        <figcaption className="text-xs font-semibold uppercase tracking-wide text-[#2f5d3a]">{VILLAGE_PAGE.disclaimerFrom(doc.village.name)}</figcaption>
        <blockquote data-testid={`village-disclaimer-${place}`} className="mt-1 whitespace-pre-line text-sm text-[#1a472a] break-words">
          {doc.disclaimer.text}
        </blockquote>
        {doc.disclaimer.investorUrl && (
          <a href={doc.disclaimer.investorUrl} target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-[#1a472a] underline underline-offset-2">
            {VILLAGE_PAGE.forInvestors}
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        )}
      </figure>
    </div>
  );
}

function CategoryList({ categories, lots, tally, currency }: { categories: ShareCategory[]; lots: ShareLot[]; tally: ShareTally; currency: string }) {
  return (
    <ul className="mt-2 space-y-1">
      {categories.map((c) => {
        const inCat = lots.filter((l) => l.categoryId === c.id);
        const open = inCat.length ? inCat.filter((l) => !lotTaken(l, tally)).length : null;
        return (
          <li key={c.id} className="text-sm text-[#1a472a] break-words">
            <span className="font-semibold">{VILLAGE_PAGE.categoryLine(c.label, formatMinor(c.minimumMinor, currency))}</span>
            {open !== null && <span>{`, ${VILLAGE_PAGE.categoryOpen(open, c.lots)}`}</span>}
          </li>
        );
      })}
    </ul>
  );
}

function WhatAPlaceAsks({ doc }: { doc: VillageCampaignViewData["doc"] }) {
  const cur = doc.campaign.currency;
  const byLots = doc.campaign.mode === "lots";
  return (
    <section aria-labelledby="village-ask" className="mt-6">
      <h2 id="village-ask" className="text-base font-bold text-[#1a472a]">
        {VILLAGE_PAGE.askHeading}
      </h2>
      {byLots ? (
        <>
          <p className="mt-1 text-sm text-[#1a472a]">{VILLAGE_PAGE.lotsLine(doc.targets.places, doc.categories.length)}</p>
          <CategoryList categories={doc.categories} lots={doc.lots} tally={doc.tally} currency={cur} />
        </>
      ) : (
        doc.terms.valuePerSeatMinor !== null && <p className="mt-1 text-sm font-semibold text-[#1a472a]">{VILLAGE_PAGE.perSeat(formatMinor(doc.terms.valuePerSeatMinor, cur))}</p>
      )}
      <ul className="mt-2 space-y-0.5 text-sm text-[#1a472a]">
        <li>{VILLAGE_PAGE.roleRequired}</li>
        <li>{VILLAGE_PAGE.maxYears(doc.terms.maxYears)}</li>
        <li>{VILLAGE_PAGE.minCash(doc.terms.minCashPerPlaceMinor > 0 ? formatMinor(doc.terms.minCashPerPlaceMinor, cur) : null)}</li>
      </ul>
    </section>
  );
}

function CashStillNeeded({ doc }: { doc: VillageCampaignViewData["doc"] }) {
  const cur = doc.campaign.currency;
  const cp = doc.cashPerOpenPlace;
  if (doc.campaign.mode === "seats") {
    if (cp.perSeatMinor === null) return null;
    return (
      <section aria-labelledby="village-cash" className="mt-6">
        <h2 id="village-cash" className="text-base font-bold text-[#1a472a]">
          {VILLAGE_PAGE.cashHeading}
        </h2>
        <p className="mt-1 text-sm text-[#1a472a]">{cp.openPlaces > 0 ? VILLAGE_PAGE.cashPerSeat(formatMinor(cp.perSeatMinor, cur), cp.openPlaces) : VILLAGE_PAGE.noOpenPlaces}</p>
      </section>
    );
  }
  const open = doc.lots.filter((l) => !lotTaken(l, doc.tally) && l.cashShareMinor !== null);
  if (!open.length && cp.openPlaces > 0) return null;
  return (
    <section aria-labelledby="village-cash" className="mt-6">
      <h2 id="village-cash" className="text-base font-bold text-[#1a472a]">
        {VILLAGE_PAGE.cashHeading}
      </h2>
      {open.length === 0 ? (
        <p className="mt-1 text-sm text-[#1a472a]">{VILLAGE_PAGE.noOpenPlaces}</p>
      ) : (
        <>
          <p className="mt-1 text-sm text-[#1a472a]">{VILLAGE_PAGE.cashPerLot}</p>
          {doc.categories.map((c) => {
            const inCat = open.filter((l) => l.categoryId === c.id);
            if (!inCat.length) return null;
            return (
              <div key={c.id} className="mt-2">
                <h3 className="text-sm font-semibold text-[#1a472a]">{c.label}</h3>
                <ul className="mt-0.5 grid grid-cols-2 gap-x-4 gap-y-0.5 text-sm text-[#1a472a] sm:grid-cols-3">
                  {inCat.map((l) => (
                    <li key={l.id} className="break-words">
                      {`${l.label}: ${formatMinor(l.cashShareMinor as number, cur)}`}
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </>
      )}
    </section>
  );
}

function Needs({ doc }: { doc: VillageCampaignViewData["doc"] }) {
  if (!doc.needs.length) return null;
  return (
    <section aria-labelledby="village-needs" className="mt-6">
      <h2 id="village-needs" className="text-base font-bold text-[#1a472a]">
        {VILLAGE_PAGE.needsHeading}
      </h2>
      <ul className="mt-2 space-y-2">
        {doc.needs.map((n) => {
          const counts = publicTiers(doc.tally)
            .map(({ tier }) => (n[tier] === null ? null : VILLAGE_PAGE.tierCount(tier, n[tier] as number)))
            .filter((x): x is string => x !== null);
          return (
            <li key={n.id} className="rounded-lg border border-[#1a472a]/15 p-2.5 text-sm text-[#1a472a] break-words">
              <span className="font-semibold">{n.label}</span>
              {n.hubResource && <span className="ml-2 text-xs text-[#2f5d3a]">{HUB_RESOURCE_LABELS[n.hubResource] ?? n.hubResource}</span>}
              <span className="block">{[VILLAGE_PAGE.wanted(n.wanted), ...counts].join(", ")}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Cofounders({ id, confirmed, namedCount, initialNames }: { id: number; confirmed: number | null; namedCount: number; initialNames?: ShareNamed[] }) {
  const [show, setShow] = useState(!!initialNames);
  const names = trpc.villageCampaigns.names.useQuery({ id }, { enabled: show && !initialNames, staleTime: 5 * 60 * 1000 });
  const list = initialNames ?? names.data;
  if (confirmed === null && namedCount === 0) return null;
  return (
    <section aria-labelledby="village-cofounders" className="mt-6">
      <h2 id="village-cofounders" className="text-base font-bold text-[#1a472a]">
        {VILLAGE_PAGE.cofoundersHeading}
      </h2>
      {confirmed !== null && <p className="mt-1 text-sm text-[#1a472a]">{VILLAGE_PAGE.cofoundersConfirmed(confirmed)}</p>}
      {namedCount === 0 ? (
        <p className="mt-1 text-sm text-[#1a472a]/85">{VILLAGE_PAGE.noNames}</p>
      ) : !show ? (
        <button
          type="button"
          onClick={() => setShow(true)}
          className="mt-2 inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#1a472a]/40 bg-white px-4 text-sm font-semibold text-[#1a472a] hover:bg-[#f4f8f2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a472a] focus-visible:ring-offset-2"
        >
          <Users className="h-4 w-4" aria-hidden="true" />
          {VILLAGE_PAGE.showNames(namedCount)}
        </button>
      ) : !list ? (
        <p className="mt-2 text-sm text-[#1a472a]/85" role="status">
          {VILLAGE_PAGE.namesLoading}
        </p>
      ) : (
        <ul data-nosnippet="" className="mt-2 grid grid-cols-1 gap-1 text-sm text-[#1a472a] sm:grid-cols-2">
          {list.map((n, i) => (
            <li key={`${n.displayName}-${i}`} className="break-words">
              {n.displayName}
              {n.seatKind !== "person" && <span className="text-[#1a472a]/85">{` (${SEAT_KIND_WORDS[n.seatKind]})`}</span>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** The page body for one village campaign. `now` and `initialNames` are for stories and tests. */
export function VillageCampaignBody({ view, now, initialNames }: { view: VillageCampaignViewData; now?: Date; initialNames?: ShareNamed[] }) {
  const { doc } = view;
  const host = hostOf(doc.village.origin);
  const age = ageWords((now ?? new Date()).getTime() - Date.parse(view.asOf));
  return (
    <article data-testid="village-campaign" className="light-form-island rounded-2xl bg-white p-4 shadow-xl sm:p-6">
      <header>
        <p className="flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex items-center rounded-full border border-[#1a472a]/40 px-2 py-0.5 font-semibold text-[#1a472a]">{VILLAGE_PAGE.badge}</span>
          <span className="text-[#1a472a]">{VILLAGE_PAGE.sharedBy(doc.village.name, host)}</span>
        </p>
        <h1 className="mt-2 text-2xl font-bold text-[#1a472a] break-words sm:text-3xl" style={{ fontFamily: "var(--font-display)" }}>
          {doc.campaign.title}
        </h1>
        <p className="mt-1 text-sm text-[#1a472a]">{[MODE_WORDS[doc.campaign.mode], STATUS_WORDS[doc.campaign.status], VILLAGE_PAGE.closes(doc.campaign.closesOn)].join(" · ")}</p>
      </header>

      {view.stale && (
        <p role="status" className="mt-3 rounded-lg border border-[#8a5a00]/40 bg-[#fff8e6] p-2.5 text-sm text-[#5c3d00]">
          {VILLAGE_PAGE.staleLine(age)}
        </p>
      )}

      <WhereItStands doc={doc} />
      <JoinBlock doc={doc} place="top" />

      {doc.campaign.summary && <p className="mt-6 whitespace-pre-line text-base text-[#1a472a] break-words">{doc.campaign.summary}</p>}
      <WhatAPlaceAsks doc={doc} />
      <CashStillNeeded doc={doc} />
      <Needs doc={doc} />
      <Cofounders id={view.id} confirmed={doc.cofounders.confirmed} namedCount={doc.cofounders.namedCount} initialNames={initialNames} />

      <JoinBlock doc={doc} place="foot" />
      <p className="mt-3 text-xs text-[#1a472a]/85">{VILLAGE_PAGE.updated(age)}</p>
    </article>
  );
}

export default function VillageCampaign() {
  const params = useParams<{ id: string }>();
  const id = Number(params.id);
  const valid = Number.isSafeInteger(id) && id > 0;
  const q = trpc.villageCampaigns.get.useQuery({ id }, { enabled: valid, retry: false, staleTime: 60 * 1000 });
  const doc = q.data?.doc;
  return (
    <div className="min-h-screen bg-[#0d2818]">
      <SEO
        title={doc ? `${doc.campaign.title} · ${doc.village.name}` : "A village's campaign"}
        description={doc ? doc.campaign.summary.slice(0, 160) || VILLAGE_PAGE.badge : VILLAGE_PAGE.badge}
        url={`/campaigns/village/${valid ? id : ""}`}
      />
      <main className="mx-auto max-w-3xl px-3 pb-24 pt-3 sm:px-4 sm:pt-6">
        <Link href="/campaigns" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-white/90 hover:text-white">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          {VILLAGE_PAGE.back}
        </Link>
        {q.data ? (
          <VillageCampaignBody view={q.data} />
        ) : (
          <p role="status" className="mt-6 rounded-2xl bg-white p-6 text-base text-[#1a472a]">
            {!valid || q.error?.data?.code === "NOT_FOUND" ? VILLAGE_PAGE.notShared : q.error ? VILLAGE_PAGE.unreachable : VILLAGE_PAGE.loading}
          </p>
        )}
      </main>
    </div>
  );
}

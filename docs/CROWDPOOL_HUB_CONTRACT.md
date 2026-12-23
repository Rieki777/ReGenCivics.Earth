# The crowdpool hub contract

**What this is:** regen-civics is the hub. `village-os` reads five of its public tRPC
procedures to render a bridge page inside a village's living map. That contract is
live today and, until this file existed, was written down only on the village side.
This is the hub's half.

**Date:** 2026-09-04. Agreed directly with the village-os economics session, which
measured its half from its own code rather than from its documentation. **Updated
2026-09-14:** the contract now carries a version number (section 10), and the
`pledgedTotal` defect in section 4 is fixed. **Updated 2026-09-25:** contract version 4
adds the need window and give-or-lend fields, verified money routes and the `progress`
reading (section 10). **Updated 2026-09-27:** the fund-channel mechanic in sections 1, 6
and 7 is held pending counsel (v1.2); no field, procedure or version changes. **Updated
2026-12-12:** section 11 adds the other direction, a village's own campaign shown on the
hub from a signed document, and `meta.contract` gains `crowdpoolShare` (ADR-86).

---

## 1. Who owns what

**regen-civics owns the pooling and the campaign.** Every pledge
is created here. Every money column lives here. Every steward decision happens here.

**village-os owns what a village sees.** Its crowdpool module is a read-only bridge,
in its own words "a bridge page, never a second ledger". It proxies, caches and
renders. Measured five ways on its side: `server/lib/crowdpool.ts` has no import
statements at all, it appears in none of the 38 sites that can write the village
ledger, no economics file there names a campaign or a pledge or a need, no mint rule
has a trigger a campaign could attach to, and the only crowdpool setting is a hub URL.

**A pledge issues no Gratitude, mints no Credits and moves no Voice.** The two
economies do not touch. A reader of either document will assume they do, so both
documents now say they do not.

---

## 2. The stable set

These five procedures are contract. They are `publicProcedure`, no auth, and they do
not change without a message to the village-os session first.

| Procedure | Input | Used for |
|---|---|---|
| `campaigns.list` | `{}` | resolving a slug to an id |
| `campaigns.getById` | `{id}` | the campaign record, with items, images, coverImage and contributorsCount embedded |
| `campaigns.getItems` | `{campaignId}` | the needs |
| `campaigns.getActivity` | `{campaignId}` | the public Pool Ledger |
| `campaigns.getPartnerLinks` | `{campaignId}` | money routes (Ma Earth, Steward) and their cached numbers |
| `meta.contract` | `{}` or nothing | the contract version per surface, section 10 |

**Stable fields.** On a need: `id`, `name`, `kind`, `category`, `capitalType`,
`description`, `estimatedValue`, `quantityWanted`, `quantityClaimed`,
`quantityDelivered`, `capacityUnit`, `needDeadline`, `priorityPinned`,
`groupClaimable`, `neededFrom`, `neededUntil`, `acceptsGift`, `acceptsLoan`,
`workMode`. `capacityUnit` (since version 3) is `count` or
`hours_per_week` and says what the three quantity fields count; treat a missing
value as `count`. Since version 4, `neededFrom` and `neededUntil` are dates
(`YYYY-MM-DD`) or null and say when the need is wanted; `acceptsGift` and
`acceptsLoan` (0 or 1) say how a thing may come, and a legacy `kind` `loan` need
reads loan only whatever they say; `workMode` is `on_site`, `remote`, `either` or
null (null means the need doesn't say). Treat a missing `acceptsGift` as 1 and a
missing `acceptsLoan` as 0. On a
campaign: the `items` / `images` / `coverImage` / `contributorsCount` embedding, plus
`startedAt` and `durationDays`, from which the village derives `endsAt` because the
hub stores no end column. Since version 5 that date is binding: at `endsAt` the hub
closes the campaign itself (section 10). `status` is one of the published statuses
`active`, `funded`, `completed`, `closed` and `cancelled` (`funded` is legacy
and reads as `completed`), and since version 5 a campaign also carries `closedAt`
(when the close happened, or null) and `closeOutcome` (`complete`,
`did_not_complete`, or null for a campaign still open or marked complete by hand). Since version 4 `getById` also embeds `progress`, the
hub's own two-line reading (`shared/campaignProgress.ts`). It is informative, not
stable: its inner shape may grow without a bump, so read only what you need and
tolerate missing keys.

**Money route rows.** `getPartnerLinks` returns, per row: `id`, `campaignId`,
`partner`, `label`, `url`, `cachedRaised`, `cachedContributorCount`,
`cachedPercent`, `cachedCurrency`, `lastFetchedAt` and `status`. Since version 4
only rows a ReGen Civics admin verified (`status` `verified`) come back, plus
example rows on example campaigns (`status` `example`), which are not live routes
and must not link out. Rows a steward added and nobody has checked yet never leave
the hub, and neither do the review columns.

**The nine capital types are hub-owned and are not changing. The wanted/claimed/delivered
meter keeps its shape; since version 3, on hours needs it counts hours a week
(section 10).** Both are load-bearing here too: `player_contributions.capitalType`
feeds the Living Tree.

**Children of unpublished campaigns read empty.** Since 2026-09-24, `getItems`,
`getPartnerLinks` and `getActivity` (and `listUpdates`, `getImages`,
`getContributions`) return `[]` for a campaign in `draft`, `pending_review` or
`rejected`, unless the caller stewards it. `getById` already returned `null` for
those. Published campaigns (`active`, `funded`, `completed`, `closed`,
`cancelled`) are unchanged, so no village-visible meaning moved and this is not a
bump. (`closed` joined the published set with version 5.)

**A campaign cancelled before it ever went live stays unpublished.** Also since
2026-09-24: `cancelled` counts as published only when the campaign has a
`startedAt` or `publishedAt` (going live stamps both). Cancelled from `draft` or
`pending_review`, it reads like a draft: `getById` returns `null`, `list` leaves it
out and its children read empty for anyone but its stewards and admins. Villages
never saw such a campaign, so nothing they read changes and this is not a bump.
The rule is `isPublicCampaign` in `server/lib/project-steward.ts`.

**Internal, and free to change without notice:** anything behind a `protectedProcedure`,
anything PII-bearing (`getContributionsForOwner`), and the `crowdPoolingProjects` and
`crowdPoolingProposals` routers, which are legacy and slated to retire. The village
side reads none of these.

**One asymmetry worth knowing:** `campaigns.list` is read only to resolve a slug to an
id. If `getById` ever accepts a slug, that call disappears and four procedures are
load-bearing instead of five.

---

## 3. What breaks on the other side when this side changes

**Read this before renaming any field above.**

A rename here does not break the village build, does not fail its tests, and does not
error at runtime. The bridge normalises optimistically, so a missing field becomes an
absent value.

**On most surfaces that means an empty panel:** the living map draws a campaign with
no needs, or a meter at zero, and nothing anywhere says why. A village looks
abandoned. Nobody is told; somebody eventually notices.

**On the activity feed it is worse, and this is the sharpest consequence.** The verb
normaliser ends `return t || "pledged"` (`village-os server/lib/crowdpool.ts:229`).
A renamed or missing verb field does not empty the feed, it **falls through to a
default label**. A delivery or a thank-you is then shown to a member as a pledge. An
empty panel is a visible absence that gets reported. A confidently wrong word does
not.

So: an unannounced rename here shows a village a quietly false story about itself.

---

## 4. Two live hub defects that reach the village

Both are recorded in `CROWDPOOLING_GAP_ANALYSIS_2026-09-04.md` and both are ours to
fix.

**The village's gold ring collapsed when a pledge was delivered. Fixed, `b835c28e`,
2026-09-05.** `percentPledged` on the village side is `pledgedTotal / totalValue`
(`village-os server/lib/crowdpool.ts:330`). The hub's `pledgedTotal` used to count
only `status = 'accepted'`, so confirming a delivery removed that value from the
number the ring divides. Measured before the fix: $10,000 delivered then $5,000
accepted reported $5,000. Since `b835c28e` the total sums the standing statuses,
`accepted`, `fulfilled` and `thanked` (`getCampaignPledgedTotals`, `server/db.ts`),
and it is recomputed on first fulfilment and once per campaign when claims expire.
That change is why the contract version is 2 (section 10).

**Over-delivery makes a need vanish from the village shelf. Partly fixed,
2026-09-24.** The hub's fulfil path used to be not idempotent (gap analysis 3.4).
Since contract version 3 every status write is conditional on the status it read,
so a repeated or concurrent fulfil counts once. On hours needs (section 10) accepts
are capped and counters are recomputed from rows, so delivered never passes wanted
there. On count needs accepts are still uncapped, so two accepted claims on a
one-slot need can both be delivered and `quantityDelivered` can still pass
`quantityWanted` that way. Measured on the village page at wanted 1, claimed 1, delivered 2:
their open-needs filter takes delivered below wanted, their met-needs filter takes
delivered at or above it, so the need fails the first, passes the second, and leaves
the shelf as one silent tick in a completed count. A villager sees one card fewer and
nothing saying why. Ours stay on the page greyed and labelled Filled, so the hub does
not share it, but the cause is a hub defect and the fix is ours.

**The village is NOT exposed to the hub's double-count.** The hub stores a financial
pledge in both `pledgedTotal` and `pledgedFinancial`, and three hub surfaces add the
two together and show double. The village reads them as separate fields and divides
using `pledgedTotal` alone, so its ring is correct where the hub's own gallery is not.
Worth stating so nobody "fixes" the village side to match the hub.

---

## 5. What a pledge actually does on the hub

For the village document, in the hub's own terms.

`campaigns.submitContribution` is a `publicProcedure` on purpose: a person with no
account can pledge against a need. It writes a `campaign_contributions` row at status
`pending` and returns `{ id, success: true, practice: false }`.

On an example campaign (`isDemo`) it is a practice run (2026-09-24, decision B12c):
every input is checked the same way, then it returns
`{ id: null, success: true, practice: true }` and writes nothing. No row, no counter,
no notification, no email. The added `practice` field is additive.

- **accepted** reserves `quantityClaimed`. It is a promise. It counts for nothing.
  On an hours need, accepted reserves the accepted hours, the hub refuses an accept
  past `quantityWanted`, and counters are recomputed from rows, so claimed and
  delivered never pass wanted there.
- **fulfilled** is the payoff, on delivery: `quantityDelivered` moves, a score event
  fires, a `verified` `player_contributions` row is written carrying the need's
  `capitalType`, and the contribution becomes eligible for Hypha formalisation.
- **thanked** closes the loop with a required note from the steward.

The village reading of accepted as the gold ring and delivered as the walls is
correct.

---

## 6. The money half, and why it does not cross this boundary

The fund channel is being redesigned with counsel as a member-owned cooperative; its
terms are not set and nothing here accepts money. The money mechanic this section
described from 2026-09-04 is held pending counsel (v1.2, 2026-09-27), and its full text
is kept outside the repo.

**The boundary sentence, as proposed to the village-os session on 2026-09-27:** the
village side reads campaign progress and never sees, holds, or moves any money. Money
given through a project's own route (Ma Earth, Steward) never passes through the hub
either. The earlier wording, agreed with that session, stays in village-os's copy until
it adopts this one.

The in-kind half stays per-project, and that is the half the bridge shows.

If the fund channel ever needs a village-side read, the field shape goes to the
village-os session **before** it ships.

---

## 7. A flag from the village-os session, recorded

Their economics session raised a flag about member signalling on the fund channel. That
channel's terms are held pending counsel (v1.2, 2026-09-27), and the flag's full text is
kept with them outside the repo. Its rule stands for any signal that ever decides an
allocation: say whose weight it is, snapshot it when it counts, and refuse to be moved
after the moment it decides.

---

## 8. Two enums on one table, and how they get confused

`campaign_items` carries **both** of these, and they are not the same taxonomy:

- `category` &mdash; `land | equipment | role | resource`. The pre-needs-registry
  taxonomy, kept for back-compat reads. `campaigns.totalValue` is still derived by
  grouping item values on it (`server/db.ts:893-897`).
- `kind` &mdash; `item | role | shift | loan | knowledge | crypto | financial_link`.
  Seven values, canonical in `shared/crowdpoolingTaxonomy.ts:20-28` as `NEED_KINDS`.
  This is the one the needs registry keys off, and the one the village bridge reads.

**New needs never use kind `loan`. A lendable thing is kind `item` with `acceptsLoan` 1.**
Since version 4 the hub stores any incoming `loan` need as `item` with `acceptsGift` 0
and `acceptsLoan` 1. Legacy `loan` rows stay as they are and read loan only.

`land` is a **category**, never a kind. The village module's field comment listed
`land` as a kind and omitted `financial_link`, so its list was the right length with
two wrong members, which is the hardest kind of wrong to notice.

**One arithmetic note that belongs with this.** On the goal side, `totalValue` and
`financialTarget` are disjoint by construction: `totalValue` is derived from item
values grouped by `category`, and `financialTarget` is entered separately by the
steward and stored as given (`server/db.ts:906`). Adding them is correct. On the
raised side, `pledgedFinancial` is a subset of `pledgedTotal`, so adding those is a
double count. Both sums sit on adjacent lines in
`CampaignProgressTracker.tsx:61-62`. A rule against summing has to name the fields,
because the shape is legitimate one line up.

Disjoint by construction is not disjoint by enforcement: nothing stops a steward
entering a crypto need whose value lands in `totalValue` while the same cash also
sits in `financialTarget`. That is an operator convention, not a code guarantee, so
it is deliberately not pinned by a test on either side.

## 9. Housekeeping

The count of procedures was written as "four" in three places while five were listed
directly beneath: `village-os docs/modules/crowdpool.md`, `village-os
server/lib/crowdpool.ts:5`, and nearly in its economics document. Five is correct.
The village side is fixing its copies. Recorded here because the failure mode, prose
disagreeing with the table under it, has now happened three times in one day across
these two repositories.

## 10. The contract version

`meta.contract` returns one integer per public surface a village reads, for example
`{ "crowdpool": 5 }`. It is `publicProcedure`, no auth, no database, and it accepts
`{}` or no input. The numbers live in `shared/hubContract.ts`; the meanings live here,
and `server/hub-contract.test.ts` fails if the two drift.

**The bump rule.** Raise a surface's integer whenever a change alters what a field a
village already reads MEANS. An added field needs no bump. A changed meaning always
does. Announce a bump to the village-os session before it deploys, as with any change
to the stable set.

**How a village reads it.** Ask once per sync and cache it with the snapshot. Treat a
missing procedure, an error or a missing key as version 1, and never fail a fetch over
it: a hub that predates the field is by definition an older contract.

**crowdpool**

| Version | Meaning | Since |
|---|---|---|
| 1 | `pledgedTotal` sums accepted pledges only, so it is a floor. | the beginning |
| 2 | `pledgedTotal` sums the standing statuses: accepted, fulfilled and thanked. | `b835c28e`, 2026-09-05 |
| 3 | On a need whose `kind` is `role` and whose new `capacityUnit` field is `hours_per_week`, `quantityWanted`, `quantityClaimed` and `quantityDelivered` count hours a week (needed, accepted, delivered), not people. Every other need, and any role need still marked `count`, counts units as before. On hours needs the hub refuses an accept past `quantityWanted` and recomputes the counters from contribution rows, so claimed and delivered never pass wanted there. Existing role needs are converted by a data migration after the deploy (`drizzle/after-deploy/0251`); where people already stood on a role past its hours, the conversion raises `quantityWanted` to what stands, so the guarantee holds for converted roles too. A role contribution offered or accepted since version 3 carries its share of the role's value by hours as `estimatedValue`; a contribution converted from slots keeps the value it had. | `198213bc`, 2026-09-24 |
| 4 | Needs gain `neededFrom`, `neededUntil` (dates, YYYY-MM-DD), `acceptsGift`, `acceptsLoan` (0 or 1) and `workMode` (`on_site`, `remote`, `either` or null). A thing the project would take on loan is now `kind` `item` with `acceptsLoan` 1, and new needs never use `kind` `loan`; legacy `loan` rows read `acceptsGift` 0 and `acceptsLoan` 1 with their custody window copied to `neededFrom` and `neededUntil`. `getPartnerLinks` returns only rows a ReGen Civics admin verified, plus example rows on example campaigns, and each row carries `status` (`verified` or `example`); an `example` row is not a live route and should not link out. Steward (`gosteward`) rows show only while ReGen Civics has loan routes switched on. An offer on a need offered since version 4 carries the need's per-slot value times the slots as `estimatedValue`; a freeform offer keeps the contributor's own figure. `getById` gains `progress`, the hub's own two-line reading (in-kind confirmed against the in-kind ask, money through verified routes against the money ask); `pledgedTotal` and `totalValue` keep their meanings. | `999fbbaf`, 2026-09-25 |
| 5 | Campaign `status` gains `closed`: the close date (`startedAt` plus `durationDays`) passed and the campaign didn't complete, because its two halves had not both landed. Read it as ended, like `completed` and `cancelled`; it takes no offers. A campaign whose two halves have both landed at its close date now moves to `completed` on its own, with `completedAt` set then. `getById` and `list` gain `closedAt` (when the close happened) and `closeOutcome` (`complete`, `did_not_complete`, or null for a campaign still open or marked complete by hand). At a close that didn't complete, offers still waiting move to `cancelled` and accepted offers that had not started move to `released`; delivered rows are untouched, so `pledgedTotal` keeps its meaning. Nothing about needs changes. | `c00a0500`, 2026-09-27 |

Ruled by Rye on 2026-09-14, relayed by the village-os economics session: "add a
version number, not that the history matters right now as nobody is running it, but
going forward this will be helpful as both sides will be evolving rapidly over the next
months."

## 11. The other direction: a village's own campaign on the hub

**Added 2026-12-12 (ADR-86).** Sections 1 to 10 describe a village READING a hub
campaign. Since Village OS's crowdpool module became the place a village runs its own
campaign, a village can also SHARE one, and the hub shows it. **The village is the
record**: every offer, figure and name lives in the village. The hub fetches one signed
public document per shared campaign, verifies it against the key it pinned, shows it,
and its only action is a join button that opens the village's own page. The hub
records no offer, takes no pledge, holds no name beyond the current document, and moves
no money for it.

**The contract is Village OS's, and this section only points at it.** The human half is
`share-contract.md` in the crowdpool program folder
(`village-os-ops/internal/spec/crowdpool/share-contract.md`); the machine half is
`shared/crowdpool/share.ts` in Village OS. Where they and this repo disagree, they win and
this repo is fixed. The hub's side:

| Part | Where |
|---|---|
| The reader (a port of the village's `readShareDoc`, plus the hub's own field checks) | `shared/villageShare.ts` |
| Pinning, verifying against the pinned key, refreshing, the link's states | `server/lib/village-share.ts` |
| The guarded fetcher (allow-listed origins, https only, private addresses refused at connect time, every redirect re-checked, 10 seconds, 256 KB) | `server/lib/village-share-fetch.ts` |
| The links, which are also the fetch allow-list | `village_campaign_links`, migration 0306 |
| Public reads `villageCampaigns.list`, `get`, `names`; admin `adminList`, `link`, `refresh`, `acceptKey`, `unlink` | `server/routes/villageCampaigns.ts` |
| The page and card | `client/src/pages/VillageCampaign.tsx`, `client/src/components/crowdpool/VillageCampaignCard.tsx` |

**The two directions never feed each other.** The hub never adds a village campaign's
figures to its own campaign totals, rings, impact strip or map, and a village never adds a
hub campaign's figures to its own.

**Versions.** `meta.contract` answers `crowdpoolShare`: the version of the village's share
document this hub reads. A village serves a new version only once the hub says it reads
it, and reads a missing key as 1. An added field is not a bump; the hub ignores fields it
does not know. Contract v1.2 (Village OS `wt/crowdpool-spec` b0a1d320) kept the document at
version 1: four tallies, offered and confirmed public by default, shortlisted and delivered
kept in the village's admin unless it makes them public (R29 item 7). Every tally key is
present and a private one is null; the hub shows only the tallies that are there, never
reads a null as zero, and refuses a document missing a key. A campaign whose mode is
`seats` reads "a place in the village" on the hub, as in Village OS.

**Where the hub is stricter than the village's reader (K11).** Totals show only from 3
offers up whatever floor the document claims, and a cash-per-place `basis` below that floor
is refused. Text checks match the village's own (contract v1.2.4, Village OS
`wt/crowdpool-spec` 4d49d68d): a disclaimer, title, label or name with no visible text, once
every Unicode default-ignorable code point, every control and format character, the Braille
blank and white space are stripped, is refused (Hangul fillers and variation selectors
included), and a name carrying a control character is more than a name. Public money figures arrive
live and exact and show as given: Rye ruled (R45, 2026-12-12) that people guessing who made
which offer is fine, so there is no rounding step and no rounding check. As in the village's
own reader, the currency is required, money that is not a whole, non-negative count is
refused, a waiting count without a public shortlist is refused, and every named co-founder
must already be what the village's name rule makes of it. That rule is the final one,
v1.2.9's (Village OS `wt/crowdpool-spec` 3110553f, K28), copied byte for byte with its
`nameVerdict` reasons: it PUBLISHES the person's own text less control and bidi characters,
in NFC, cut at 60 units on a grapheme boundary, stable under a second run; it REFUSES hidden
text, keeping only invisible characters that change what a reader sees, at most 8 in all;
it TESTS an NFKC copy for an at sign and six digits of any script; and it refuses a word
that mixes scripts or uses styled look-alike letters, and a name that swaps alphabets word by
word. A name the rule would change is refused.

**Checked against what shipped (2026-12-22).** Village OS main (`35df3ae5`, contract v1.2.14;
Village OS 1.6.0) builds the same share document as the hub's fixtures, byte for byte, and
its name rule is v1.2.9's, with the helpers moved to `shared/crowdpool/plainText.ts`. A TEST
campaign (K46) is never shared: the village answers its slug as withdrawn if it was ever
shared, else 404, and the hub hides the campaign on either, so the hub needs nothing for it.

**crowdpoolShare**

| Version | Meaning | Since |
|---|---|---|
| 1 | The hub reads share document `v` 1 (share-contract.md section 4): verified against the key pinned from the village's `/.well-known/village.json` at link time, refused whole when it breaks a privacy rule (section 6), and shown with only the tallies it carries. | ADR-86, 2026-12-12 |


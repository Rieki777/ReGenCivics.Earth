/**
 * The hub's own words around a village's shared campaign (ADR-81).
 *
 * Everything the village wrote (title, summary, labels, the disclaimer) is
 * shown as the village sent it and attributed to the village; nothing here
 * rewords it. These are the words the hub adds: headings, labels, the age of
 * a copy, and the admin's. The hub adds no legal words of its own and states
 * no legal conclusion (share-contract section 9): the co-founder disclaimer is
 * the village's, verbatim.
 *
 * Writing rules apply (STEERING.md section 1). Guarded by
 * scripts/check-banned-terms.mjs. A campaign the document marks `seats` reads
 * "a place in the village" here, as it does in Village OS, where a person holds
 * a role and a place in the village and never a seat (Rye, 2026-10-21; contract
 * v1.2 section 9). The mode value in the document stays `seats`.
 */
import { formatCloseDate } from "./campaignProgress";
import { formatMinor, type CampaignMode, type CampaignStatus, type LinkState, type SeatKind, type ShareProblem, type TallyTier } from "./villageShare";

/** How old a copy is, in words: "just now", "12 minutes ago", "3 hours ago", "2 days ago". */
export function ageWords(ms: number): string {
  const min = Math.floor(Math.max(0, ms) / 60_000);
  if (min < 1) return "just now";
  if (min < 60) return `${min} minute${min === 1 ? "" : "s"} ago`;
  const h = Math.floor(min / 60);
  if (h < 48) return `${h} hour${h === 1 ? "" : "s"} ago`;
  const d = Math.floor(h / 24);
  return `${d} days ago`;
}

/** A YYYY-MM-DD date as "30 June 2027". */
export function dayWords(ymd: string): string {
  const [y, m, d] = ymd.split("-").map(Number);
  return formatCloseDate(new Date(Date.UTC(y, m - 1, d)));
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export const VILLAGE_GALLERY = {
  heading: "Campaigns run by villages",
  caption: "Each of these is a village's own campaign, shared from its own site. You make your offer on the village's page, and the village keeps every record.",
  fromHost: (host: string) => `From ${host}`,
  open: (title: string) => `Open ${title}`,
} as const;

export const MODE_WORDS: Record<CampaignMode, string> = {
  lots: "By lot",
  "seats": "A place in the village",
};

export const STATUS_WORDS: Record<CampaignStatus, string> = {
  open: "Taking offers",
  accepting: "Confirming offers",
  closed: "Closed",
};

export const TIER_WORDS: Record<TallyTier, string> = {
  offered: "Offered",
  shortlisted: "Shortlisted",
  confirmed: "Confirmed",
  delivered: "Delivered",
};

export const SEAT_KIND_WORDS: Record<SeatKind, string> = {
  person: "person",
  household: "household",
  organisation: "organisation",
};

export const HUB_RESOURCE_LABELS: Record<string, string> = {
  role: "Role",
  shift: "Shifts",
  equipment: "Equipment",
  land: "Land",
  materials: "Materials",
  network: "Connections",
  knowledge: "Knowledge",
};

export const VILLAGE_PAGE = {
  back: "All campaigns",
  badge: "A village's own campaign",
  sharedBy: (village: string, host: string) => `Shared by ${village} from ${host}`,
  closes: (ymd: string | null) => (ymd ? `Closes ${dayWords(ymd)}` : "No close date set"),
  updated: (age: string) => `Updated ${age}`,
  staleLine: (age: string) => `We couldn't check this campaign with the village just now. This is the last copy that checked out, from ${age}.`,
  unreachable: "This village's campaign can't be reached right now.",
  notShared: "This campaign isn't shared on ReGen Civics right now.",
  loading: "Loading the village's campaign",

  askHeading: "What a place asks",
  perSeat: (amount: string) => `One place in the village: ${amount}`,
  lotsLine: (lots: number, categories: number) => `${plural(lots, "lot", "lots")} in ${plural(categories, "category", "categories")}`,
  categoryLine: (label: string, minimum: string) => `${label}: from ${minimum}`,
  categoryOpen: (open: number, lots: number) => `${open} of ${plural(lots, "lot", "lots")} open`,
  roleRequired: "Every co-founder takes a role.",
  maxYears: (n: number) => `A role runs for up to ${plural(n, "year", "years")}.`,
  minCash: (amount: string | null) => (amount ? `At least ${amount} in cash per place.` : "No minimum cash per place."),

  standsHeading: "Where it stands",
  standsNote: "An offer moves from one step to the next, so each number counts some of the same offers. Read them one at a time.",
  tierOffers: (n: number) => plural(n, "offer", "offers"),
  tierPlaces: (n: number) => plural(n, "place", "places"),
  tierValue: (amount: string) => `${amount} in all`,
  tierCash: (amount: string) => `${amount} of it in cash`,
  belowFloor: (floor: number) => `Amounts show from ${plural(floor, "offer", "offers")} up.`,
  waiting: (n: number) => `${plural(n, "place", "places")} waiting for the person to confirm`,
  noTallies: "The village keeps its counts private for now.",

  targetsLine: (value: string, cash: string, places: number) => `The village needs ${value} in all, ${cash} of it in cash, across ${plural(places, "place", "places")}.`,
  cashHeading: "Cash still needed",
  cashPerSeat: (amount: string, open: number) => `${amount} per open place, with ${open} open`,
  cashPerLot: "Each open lot's share of the cash still needed:",
  noOpenPlaces: "Every place is taken.",

  needsHeading: "What else the village needs",
  wanted: (n: number) => `${n} wanted`,
  tierCount: (tier: TallyTier, n: number) => `${n} ${TIER_WORDS[tier].toLowerCase()}`,

  cofoundersHeading: "Co-founders",
  cofoundersConfirmed: (n: number) => `${plural(n, "co-founder", "co-founders")} confirmed`,
  showNames: (n: number) => `Show the ${plural(n, "co-founder", "co-founders")} who chose to be named`,
  namesLoading: "Loading names",
  noNames: "Nobody has chosen to be named yet.",

  join: (village: string) => `Join on ${village}'s site`,
  joinNote: "You make your offer on the village's own page, and the village keeps it. ReGen Civics shows what the village shares.",
  disclaimerFrom: (village: string) => `From ${village}`,
  forInvestors: "For investors",
} as const;

/** An amount, or the words for a total the village holds back below its floor. */
export function amountOrNull(minor: number | null, currency: string): string | null {
  return minor === null ? null : formatMinor(minor, currency);
}

// ── Admin ───────────────────────────────────────────────────────────────────

export const VILLAGE_ADMIN = {
  heading: "Village campaigns",
  intro:
    "A village on Village OS runs its own crowdpool and can share a campaign here. Paste the campaign's address from the village's site. The hub checks the village's signing key, pins it, and only ever fetches from villages linked here.",
  addressLabel: "Campaign address",
  addressHint: "Copy it from the village's campaign page. It looks like https://village.example/crowdpool/founding.",
  linkButton: "Link campaign",
  linking: "Checking the village",
  linked: "Linked. The campaign shows in the gallery now.",
  none: "No village campaigns are linked yet.",
  checkNow: "Check now",
  acceptKey: "Accept the new key",
  acceptKeyNote: "The village's signing key changed. A new key can mean the village rotated it or that someone else holds the address. Accept it only once the village has told you it rotated its key.",
  remove: "Remove",
  removeConfirm: "Remove this link? The campaign leaves the gallery, and the hub forgets everything it held for it.",
  lastChecked: (age: string) => `Last checked ${age}`,
  copyFrom: (age: string) => `Showing a copy from ${age}`,
  neverChecked: "Not checked yet",
} as const;

export const LINK_STATE_WORDS: Record<LinkState, string> = {
  ok: "Showing",
  "paused-key-changed": "Paused: the key changed",
  unreachable: "Can't reach the village",
  refused: "Refused the last copy",
  withdrawn: "The village stopped sharing it",
  "not-found": "Not shared or not live, hidden",
};

/** Words for each refusal code. A new code fails the compiler until it has words here. */
export const SHARE_PROBLEM_WORDS: Record<ShareProblem, string> = {
  NOT_AN_OBJECT: "The village sent something that isn't a campaign document.",
  WRONG_TYPE: "The document isn't a crowdpool campaign.",
  UNKNOWN_VERSION: "The document is a version this hub doesn't read yet.",
  MISSING_FIELD: "The document is missing a part the hub needs.",
  JOIN_OFF_ORIGIN: "The join link points away from the village's own site, or isn't https.",
  NAMED_ENTRY_CARRIES_MORE: "A named co-founder carries more than a name and a kind.",
  CASH_NEED_PRESENT: "The document lists cash as a need.",
  TOTAL_BELOW_FLOOR: "The document shows a total for fewer than 3 offers, or a count the village keeps private.",
  TOTAL_NOT_ROUNDED: "The document shows a money total that isn't rounded to the public step of 10,000.",
  NO_DISCLAIMER: "The document has no co-founder disclaimer.",
  BAD_FIELD: "A field the page shows has the wrong shape or is too long.",
  NOT_THIS_CAMPAIGN: "The document is for another village or another campaign.",
};

const LINK_PROBLEM_WORDS: Record<string, string> = {
  BAD_SIGNATURE: "The copy isn't signed by the village's pinned key.",
  KEY_CHANGED: "The village now signs with a different key.",
  INSTANCE_CHANGED: "The address now answers as a different village. Remove the link and link it again only if that is right.",
  OLDER_THAN_HELD: "The village served an older copy than the one the hub already accepted.",
  STEP_BELOW_PIN: "The village's public rounding step went down, or up by a step that isn't a whole multiple of the one the hub pinned. The hub keeps the last copy.",
  "not-allowed": "The address isn't a linked village's https address.",
  "address-refused": "The village's name points at a private or local address.",
  "redirect-refused": "The village redirected the hub somewhere else.",
  "too-many-redirects": "The village redirected too many times.",
  timeout: "The village took longer than 10 seconds.",
  "too-large": "The village's answer was larger than 256 KB.",
  "not-json": "The village's answer wasn't readable.",
  network: "The hub couldn't connect to the village.",
  HTTP_404: "The village answered that the campaign isn't shared, or its crowdpool isn't live. The pin is kept, so it shows again once the village shares it.",
  GONE_FOR_A_DAY: "The village has answered that the campaign isn't there for more than a day.",
  HTTP_503: "The village can't sign documents right now.",
};

/** Words for a link's last problem code, whatever it is. */
export function linkProblemWords(code: string | null): string | null {
  if (!code) return null;
  if (code in SHARE_PROBLEM_WORDS) return SHARE_PROBLEM_WORDS[code as ShareProblem];
  if (code in LINK_PROBLEM_WORDS) return LINK_PROBLEM_WORDS[code];
  const http = /^HTTP_(\d{3})$/.exec(code);
  if (http) return `The village answered with an error (${http[1]}).`;
  return "Something went wrong reaching the village.";
}

export type LinkRefusalCode =
  | "not-https"
  | "not-a-campaign-address"
  | "address-host"
  | "already-linked"
  | "village-unreachable"
  | "village-cannot-sign"
  | "village-key-unreadable"
  | "campaign-not-shared"
  | "bad-signature"
  | "document-refused";

export const LINK_REFUSAL_WORDS: Record<LinkRefusalCode, string> = {
  "not-https": "Use the village's https address, with no port number.",
  "not-a-campaign-address": "That isn't a campaign address. It looks like https://village.example/crowdpool/founding.",
  "address-host": "That address names a local or numeric host. Use the village's own domain.",
  "already-linked": "That campaign is linked already.",
  "village-unreachable": "The hub couldn't reach the village. Check the address and try again.",
  "village-cannot-sign": "The village can't sign documents right now. Try again once it can.",
  "village-key-unreadable": "The village's key document is missing or isn't signed.",
  "campaign-not-shared": "The village isn't sharing that campaign right now.",
  "bad-signature": "The campaign document isn't signed by the village's key.",
  "document-refused": "The campaign document breaks a sharing rule:",
};

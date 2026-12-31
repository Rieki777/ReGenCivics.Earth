/**
 * Quest Councils (United Planet). The rules here come from Lucian Tarnowski's
 * answers of 2026-12-22; docs/planning/UNITED_PLANET_GAME_SITE_BRIEF.md holds
 * the decisions, and where the charter still has to decide, the code says so.
 *
 * - A Quest opens with a founding Council of up to twelve people, invited by
 *   its Steward or by United Planet. No headcount has to be reached first.
 * - Gaia is the thirteenth member. She speaks and never votes, so she is never
 *   a row in the members table.
 * - Councils nest in twelves. Each level adds representation, not control.
 * - Councils approve roles, never membership of a Quest.
 *
 * Words (Rye, 2026-12-22): people on a Council are Council Members; people on
 * a mission are Mission Players. Nobody "takes a seat".
 */

/** The people on a Council. Gaia comes on top. */
export const UP_COUNCIL_SIZE = 12;

/** How long a Council invitation's or a Partner's private link works. */
export const UP_PRIVATE_LINK_DAYS = 60;

/**
 * What a Council is and how someone joins one, in one place: the page shows
 * these words, and a reader without JavaScript gets the same ones
 * (server/_core/up-crawler.ts).
 */
export const UP_COUNCIL_LEAD =
  "This Quest belongs to everyone. Up to twelve people look after it, with Gaia as the thirteenth member: she speaks for the living planet and never votes.";

export const UP_COUNCIL_WAYS: readonly { title: string; words: string }[] = [
  { title: "Invited", words: "The Quest's Steward or United Planet invites people for what they know and what they've already done." },
  { title: "Recommended", words: "Any Gaian can suggest someone. Only the people who invite read it." },
  { title: "Standing", words: "Put yourself forward, and let others stand behind you. It shows the people who invite who is trusted." },
  { title: "Money buys no voice", words: "A Quest Partner holds one of the twelve places. Backing the Quest with more adds no place and no extra say." },
];

export type UpCouncilKind = "member" | "steward" | "partner";

export const UP_COUNCIL_KIND_LABEL: Record<UpCouncilKind, string> = {
  member: "Council Member",
  steward: "Quest Steward",
  partner: "Quest Partner",
};

/** The Council's place in the database: a whole Quest, or a Quest in one bioregion. */
export function councilScopeKey(questSlug: string, bioregionId: number | null): string {
  return bioregionId === null ? questSlug : `${questSlug}:${bioregionId}`;
}

/** Places still open. Invited people hold theirs until they answer or the link ends. */
export function councilPlaces(counts: { accepted: number; invited: number }): { taken: number; held: number; open: number } {
  const taken = Math.min(UP_COUNCIL_SIZE, Math.max(0, counts.accepted));
  const held = Math.min(UP_COUNCIL_SIZE - taken, Math.max(0, counts.invited));
  return { taken, held, open: UP_COUNCIL_SIZE - taken - held };
}

/** "Three Council Members so far, with places for nine more." */
export function councilCountLine(accepted: number): string {
  const taken = Math.min(UP_COUNCIL_SIZE, Math.max(0, accepted));
  if (taken === 0) return "The founding Council is being gathered.";
  if (taken === UP_COUNCIL_SIZE) return "All twelve Council Members are here.";
  const people = taken === 1 ? "1 Council Member" : `${taken} Council Members`;
  const left = UP_COUNCIL_SIZE - taken;
  return `${people} so far, with ${left === 1 ? "a place for one more" : `places for ${left} more`}.`;
}

/**
 * What a Council looks for in its people. A draft from Lucian's answers, for
 * United Planet's charter to settle, so only curators and the Steward see it.
 * People say it about themselves when they accept; nobody marks it for them.
 */
export const UP_COUNCIL_PERSPECTIVES: readonly { key: string; label: string }[] = [
  { key: "wisdom_keeper", label: "I am a wisdom keeper in my tradition" },
  { key: "under_30", label: "I am under 30" },
  { key: "frontline", label: "I do this work on the front line" },
] as const;

export const UP_COUNCIL_PERSPECTIVE_KEYS: readonly string[] = UP_COUNCIL_PERSPECTIVES.map((p) => p.key);

/** The perspectives nobody on the Council has claimed yet, in list order. */
export function missingPerspectives(members: readonly { perspectives: readonly string[] }[]): string[] {
  const have = new Set(members.flatMap((m) => m.perspectives));
  return UP_COUNCIL_PERSPECTIVE_KEYS.filter((k) => !have.has(k));
}

/** The order Council Members show in: Steward, Partner, then by when they joined. */
export function sortCouncilMembers<T extends { kind: UpCouncilKind; joinedAt: number }>(members: readonly T[]): T[] {
  const rank: Record<UpCouncilKind, number> = { steward: 0, partner: 1, member: 2 };
  return members.slice().sort((a, b) => rank[a.kind] - rank[b.kind] || a.joinedAt - b.joinedAt);
}

/** Fewer people than this in a bioregion and it isn't named: a count of one points at a person. */
export const UP_BIOREGION_MIN_PEOPLE = 3;

/** The bioregions to name, by name. No counts leave the server: see questBioregions in server/routes/upCouncil.ts. */
export function namedBioregions(rows: readonly { id: number; name: string; people: number }[]): { id: number; name: string }[] {
  return rows
    .filter((r) => r.people >= UP_BIOREGION_MIN_PEOPLE)
    .map(({ id, name }) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

// ── Councils nesting in twelves ──────────────────────────────────────────

export type UpCouncilLevel = {
  key: string;
  /** People sitting on this level's first-layer Councils. */
  people: number;
  /** Councils where those people sit. */
  councils: number;
  name: string;
  line: string;
};

export const UP_COUNCIL_LEVELS: readonly UpCouncilLevel[] = [
  {
    key: "one",
    people: 12,
    councils: 1,
    name: "One Council",
    line: "Twelve people steward a Quest, with Gaia as the thirteenth member. She speaks and never votes.",
  },
  {
    key: "twelve",
    people: 144,
    councils: 12,
    name: "Twelve Councils",
    line: "Each Council sends a Delegate, and the twelve Delegates meet as a Council of their own.",
  },
  {
    key: "gross",
    people: 1_728,
    councils: 144,
    name: "A hundred and forty-four Councils",
    line: "The same step again. Their Delegates form twelve Councils, and each of those sends one voice onward.",
  },
  {
    key: "planet",
    people: 20_736,
    councils: 1_728,
    name: "A planetary Council",
    line: "Three steps up from any of these Councils is one circle of twelve, and every step is a Delegate the Council below sent.",
  },
] as const;

/** Twelve points on a circle, starting at the top. */
function twelve(cx: number, cy: number, r: number): [number, number][] {
  return Array.from({ length: 12 }, (_, i) => {
    const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
    return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
  });
}

/**
 * Dots for a level, as one SVG path: each "M x y h0" is a round-capped point,
 * so 1,728 people are one element and not 1,728. Level 0 is one ring of
 * twelve; each level replaces every dot with a ring of twelve.
 */
export function councilDotsPath(level: number, cx: number, cy: number, r: number): string {
  let points: [number, number][] = [[cx, cy]];
  let radius = r;
  for (let n = 0; n <= level; n++) {
    points = points.flatMap(([x, y]) => twelve(x, y, radius));
    // Neighbours on a ring of twelve sit 2·sin(15°) ≈ 0.52 radii apart, so a
    // child ring of 0.21 radii leaves a clear gap between them.
    radius *= 0.21;
  }
  return points.map(([x, y]) => `M${x.toFixed(1)} ${y.toFixed(1)}h0`).join("");
}

// ── Quest Partner letters ────────────────────────────────────────────────

export const UP_PARTNER_INTERESTS: readonly { key: string; label: string }[] = [
  { key: "council", label: "Joining the Quest's Council" },
  { key: "game", label: "Co-hosting its UP Game" },
  { key: "archive", label: "Mapping what the archive holds on this Quest" },
  { key: "film", label: "The Quest's film" },
  { key: "people", label: "Bringing our people and partners in" },
] as const;

export const UP_PARTNER_INTEREST_KEYS: readonly string[] = UP_PARTNER_INTERESTS.map((i) => i.key);

export const UP_PARTNER_CURRENCIES = ["USD", "EUR", "GBP", "CHF", "JPY"] as const;

/** The pack's total, in whole units of its currency. */
export function partnerTotal(lines: readonly { amount: number }[]): number {
  return lines.reduce((n, l) => n + (Number.isFinite(l.amount) ? l.amount : 0), 0);
}

/** "$1,200", "€1,200": whole units, the currency's own sign, British grouping. */
export function formatPartnerAmount(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat("en-GB", { style: "currency", currency, currencyDisplay: "narrowSymbol", maximumFractionDigits: 0 }).format(amount);
  } catch {
    return `${currency} ${Math.round(amount)}`;
  }
}

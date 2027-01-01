/**
 * The event series /series/:season describes, by the name in the address. A
 * series here has its page before its first event. Any other name has one once
 * an event carries it as its season. server/lib/recordExists.ts goes by the
 * same list.
 */
export const SEASON_DESCRIPTIONS: Readonly<Record<string, string>> = {
  "Season 2": "13 weeks of hands-on incubation for regenerative land projects. Each episode builds on the last, covering governance, finance, community building, and more.",
  "Season 1": "The first cohort of ReGen Civics. Where it all started.",
  "Open": "Open community sessions, launch events, and other gatherings outside the seasonal calendar.",
};

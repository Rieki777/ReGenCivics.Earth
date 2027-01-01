/**
 * Titles and descriptions for United Planet app pages (ADR-81). The server
 * puts them in the served HTML (server/_core/up-crawler.ts) and the app sets
 * document.title as people move between pages, so both always agree.
 */

import { afterThe, getUpLeague, getUpQuest } from "./upGame";
import { matchesUpRoute } from "./upRoutes";
import { leagueInWords, NO_UP_WORDS, questInWords, type UpWords } from "./upWords";

export const UP_SITE_NAME = "United Planet · UP.Game";
export const UP_SITE_DESCRIPTION =
  "United Planet's game: 16 Gaian Quests in four elemental Leagues, the Upgrades surfaced in 43 UP Games, and the teams forming to take them on.";

/**
 * How this site and ReGen Civics relate, for a line that names this site from
 * outside it: the tail of the footer's own sentence, "This site is a gift from
 * ReGen Civics, built on its open tools." (client/src/pages/up/UpFooter.tsx).
 * shared/machinePages.test.ts holds the two together.
 */
export const UP_GIFT_NOTE = "A gift from ReGen Civics, built on its open tools.";

// ── Sentences this site's own files for machines quote ──────────────────────
// Typed once here and printed by server/lib/upMachineFiles.ts. Each one a page
// shows is held to that page, word for word, by server/upMachineFiles.test.ts.

/** The footer's line on how this site and ReGen Civics relate (client/src/pages/up/UpFooter.tsx). */
export const UP_GIFT_LINE = "This site is a gift from ReGen Civics, built on its open tools.";

/** The footer's other paragraph: what Stars and citizenship are here (client/src/pages/up/UpFooter.tsx). */
export const UP_FOOTER_NOTE =
  "Stars recognise contribution. In 2027 they can't be transferred, exchanged or cashed in, and no money moves on this site. United Planet citizenship is community membership, never a legal nationality.";

/**
 * Said right after the site's description in a file for machines. It has to
 * stay true on its own: a curator adds the first real Upgrades in a game week,
 * when nothing is deployed, so it speaks of the mark each sample carries and
 * not of what is on the site today.
 */
export const UP_SAMPLES_NOTE = "An Upgrade marked as a sample is an example, written before the first games.";

/** The games page's line under its list of dates (client/src/pages/up/UpGames.tsx). */
export const UP_GAMES_DATES_NOTE = "Target dates. Each Quest game aims to be backed by its partners before it runs.";

/** The games page's button to the form on United Planet's own site (client/src/pages/up/UpGames.tsx). */
export const UP_APPLY_LABEL = "Apply to play";

/** The headings of the link lists in this site's llms.txt. The last is the footer's own name for its list of links. */
export const UP_FILE_SECTIONS = {
  pages: "Pages",
  leagues: "Leagues",
  quests: "Quests",
  elsewhere: "United Planet elsewhere",
} as const;

const PAGES: Record<string, [string, string]> = {
  "/quests": ["The 16 Gaian Quests", "Sixteen Gaian Quests in four elemental Leagues, United Planet's counterpart to the Sustainable Development Goals, designed from the achieved future."],
  "/games": ["UP Games in 2027", "Twelve UP Games in 2027, from Future Quests at Davos in January to Ubiquitous Energy in Ethiopia in November."],
  "/how-it-works": ["How the game works", "The seven moves of the World Game, from Imagine to Tell, with one collective score for each Quest."],
  "/embassies": ["Planetary Embassies", "Places of transformation that join United Planet as members and host its games."],
  "/passport": ["Your passport", "Your United Planet passport: your League, your character, your Upgrades and your Stars."],
  "/curate": ["Curate", "Curators look after United Planet's Upgrades and invitations."],
  "/contributions": ["Contributions to confirm", "Where a Quest's Steward and United Planet's curators confirm what people did."],
  "/council-invitation": ["Your Council invitation", "A private invitation to a Quest Council."],
  "/partner": ["For a Quest Partner", "A private page for an organisation that may partner a Quest."],
};

export type UpMeta = { heading: string; title: string; description: string };

/**
 * Is there a page here? A path of the right shape can still name a Quest or a
 * League that doesn't exist. Only the database knows about an Upgrade
 * (server/lib/upUpgradeShare.ts).
 */
export function isUpPage(appPath: string): boolean {
  if (!matchesUpRoute(appPath)) return false;
  const quest = appPath.match(/^\/quests\/([^/]+)(?:\/council)?$/)?.[1];
  if (quest) return Boolean(getUpQuest(quest));
  const league = appPath.match(/^\/leagues\/([^/]+)$/)?.[1];
  return league ? Boolean(getUpLeague(league)) : true;
}

/**
 * Pages for one person: their passport, an invitation, a private letter, the
 * curators' tools. Search engines are asked to leave them out.
 */
export function upPageIsPersonal(appPath: string): boolean {
  return /^\/(?:passport|curate|contributions|council-invitation|partner|invite\/[^/]+|join\/[^/]+)$/.test(appPath);
}

/** A story cut to about a preview's length, at a word, for a share card. */
function previewLine(story: string): string {
  const text = story.replace(/\s+/g, " ").trim();
  if (text.length <= 200) return text;
  const cut = text.slice(0, 199);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), 120)).replace(/[\s,.;:]+$/, "")}…`;
}

/**
 * Meta for a path inside the UP app. Unknown paths get the site's own. An
 * Upgrade's words live in the database, so whoever has them passes them in
 * (server/lib/upUpgradeShare.ts), and likewise the words an editor changed.
 */
export function upPageMeta(appPath: string, upgrade?: { title: string; story: string } | null, words: UpWords = NO_UP_WORDS): UpMeta {
  const quest = appPath.match(/^\/quests\/([a-z0-9-]+)$/);
  if (quest) {
    const q = getUpQuest(quest[1]);
    if (q) {
      const league = getUpLeague(q.league);
      return { heading: q.name, title: `${q.name} · ${UP_SITE_NAME}`, description: `${q.name}, a Gaian Quest in the ${league?.name ?? "United Planet"}. ${questInWords(q, words).line}` };
    }
  }
  const council = appPath.match(/^\/quests\/([a-z0-9-]+)\/council$/);
  if (council) {
    const q = getUpQuest(council[1]);
    if (q) {
      return {
        heading: `The ${afterThe(q.name)} Council`,
        title: `The ${afterThe(q.name)} Council · ${UP_SITE_NAME}`,
        description: `Up to twelve people look after the ${afterThe(q.name)} Quest, with Gaia as the thirteenth member. See who they are, recommend someone, or put yourself forward.`,
      };
    }
  }
  const leagueMatch = appPath.match(/^\/leagues\/([a-z]+)$/);
  if (leagueMatch) {
    const known = getUpLeague(leagueMatch[1]);
    const l = known && leagueInWords(known, words);
    if (l) return { heading: l.name, title: `${l.name} · ${UP_SITE_NAME}`, description: `${l.name}: ${l.holds}. ${l.leads}` };
  }
  if (appPath.startsWith("/upgrades/")) {
    if (upgrade) return { heading: upgrade.title, title: `${upgrade.title} · ${UP_SITE_NAME}`, description: previewLine(upgrade.story) };
    return { heading: "Upgrade", title: `Upgrade · ${UP_SITE_NAME}`, description: "A story of an achieved future from the UP Games, and the Gaians who want to work on it." };
  }
  if (appPath.startsWith("/invite/") || appPath.startsWith("/join/")) {
    return { heading: "An invitation", title: `An invitation · ${UP_SITE_NAME}`, description: UP_SITE_DESCRIPTION };
  }
  const page = PAGES[appPath];
  if (page) return { heading: page[0], title: `${page[0]} · ${UP_SITE_NAME}`, description: page[1] };
  return { heading: "United Planet", title: UP_SITE_NAME, description: UP_SITE_DESCRIPTION };
}

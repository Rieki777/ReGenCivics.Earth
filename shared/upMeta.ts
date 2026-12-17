/**
 * Titles and descriptions for United Planet app pages (ADR-81). The server
 * puts them in the served HTML (server/_core/up-crawler.ts) and the app sets
 * document.title as people move between pages, so both always agree.
 */

import { getUpLeague, getUpQuest } from "./upGame";

export const UP_SITE_NAME = "United Planet · UP.Game";
export const UP_SITE_DESCRIPTION =
  "United Planet's game: 16 Gaian Quests in four elemental Leagues, the Upgrades surfaced in 43 UP Games, and the teams forming to take them on.";

const PAGES: Record<string, [string, string]> = {
  "/quests": ["The 16 Gaian Quests", "Sixteen Gaian Quests in four elemental Leagues, United Planet's counterpart to the Sustainable Development Goals, designed from the achieved future."],
  "/games": ["UP Games in 2027", "Twelve UP Games in 2027, from Future Quests at Davos in January to Ubiquitous Energy in Ethiopia in November."],
  "/how-it-works": ["How the game works", "The seven moves of the World Game, from Imagine to Tell, with one collective score for each Quest."],
  "/embassies": ["Planetary Embassies", "Places of transformation that join United Planet as members and host its games."],
  "/passport": ["Your passport", "Your United Planet passport: your League, your character, your Upgrades and your Stars."],
  "/curate": ["Curate", "Curators look after United Planet's Upgrades and invitations."],
};

export type UpMeta = { heading: string; title: string; description: string };

/** Meta for a path inside the UP app. Unknown paths get the site's own. */
export function upPageMeta(appPath: string): UpMeta {
  const quest = appPath.match(/^\/quests\/([a-z0-9-]+)$/);
  if (quest) {
    const q = getUpQuest(quest[1]);
    if (q) {
      const league = getUpLeague(q.league);
      return { heading: q.name, title: `${q.name} · ${UP_SITE_NAME}`, description: `${q.name}, a Gaian Quest in the ${league?.name ?? "United Planet"}. ${q.line}` };
    }
  }
  const leagueMatch = appPath.match(/^\/leagues\/([a-z]+)$/);
  if (leagueMatch) {
    const l = getUpLeague(leagueMatch[1]);
    if (l) return { heading: l.name, title: `${l.name} · ${UP_SITE_NAME}`, description: `${l.name}: ${l.holds}. ${l.leads}` };
  }
  if (appPath.startsWith("/upgrades/")) {
    return { heading: "Upgrade", title: `Upgrade · ${UP_SITE_NAME}`, description: "A story of an achieved future from the UP Games, and the Gaians who want to work on it." };
  }
  if (appPath.startsWith("/invite/") || appPath.startsWith("/join/")) {
    return { heading: "An invitation", title: `An invitation · ${UP_SITE_NAME}`, description: UP_SITE_DESCRIPTION };
  }
  const page = PAGES[appPath];
  if (page) return { heading: page[0], title: `${page[0]} · ${UP_SITE_NAME}`, description: page[1] };
  return { heading: "United Planet", title: UP_SITE_NAME, description: UP_SITE_DESCRIPTION };
}

/**
 * Server-side meta and crawler prose for the United Planet app (ADR-81).
 *
 * The UP app is chosen in the browser by host or by the /up prefix, so without
 * this a reader without JavaScript would get regencivics.earth's title and
 * description on United Planet's pages (the same miss CORE had until
 * 2026-08-30, server/_core/core-crawler.ts). Host or prefix first, then path.
 * Titles come from shared/upMeta.ts, which the app also uses for document.title.
 */

import { UP_LEAGUES, upQuestsInLeague } from "@shared/upGame";
import { upPageMeta } from "@shared/upMeta";
import { escapeHtml } from "./crawler-content";

export type UpPageContent = { title: string; description: string; bodyHtml: string };

function questList(): string {
  return UP_LEAGUES.map((l) => {
    const items = upQuestsInLeague(l.key)
      .map((q) => `<li>${escapeHtml(q.name)}: ${escapeHtml(q.line)}</li>`)
      .join("");
    return `<h2>${escapeHtml(l.name)}</h2><p>${escapeHtml(l.holds)}.</p><ul>${items}</ul>`;
  }).join("");
}

/** Meta and prose for a UP app path (relative to the UP root). */
export function getUpPageContent(appPath: string): UpPageContent {
  const meta = upPageMeta(appPath);
  const intro = `<h1>${escapeHtml(meta.heading)}</h1><p>${escapeHtml(meta.description)}</p>`;
  const bodyHtml = appPath === "/" || appPath === "/quests"
    ? `${intro}<p>We don't predict the future. We remember it.</p>${questList()}`
    : intro;
  return { title: meta.title, description: meta.description, bodyHtml };
}

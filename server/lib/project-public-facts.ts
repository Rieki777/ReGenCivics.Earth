/**
 * A land project's public facts, for the words its page gives a reader without
 * JavaScript (server/_core/crawler-content.ts).
 *
 * The public project feed (GET /api/federation/projects.json, in
 * server/_core/index.ts) publishes a short list of fields for every project
 * whose application is submitted, in review, approved or active. This module
 * reads the same fields for one project, and nothing else from the
 * application. What a crawler reads on a project's page is what the feed
 * already tells anyone who asks for it.
 *
 * The page states them for an approved or active project only
 * (PAGE_FACT_STATUSES), which is narrower than the feed. A project still in
 * review has a page when it has a campaign anyone may see, and that page
 * keeps to its name, its place and its campaign until the project is
 * accepted (docs/planning/LLM_DISCOVERABILITY_PLAN.md, row 1.1b).
 *
 * The page read (server/lib/project-page.ts) already carries three of the
 * feed's fields: the name, the location and the country. This adds the other
 * three the feed states in words: project type, website and video. No
 * coordinates, because the feed publishes none.
 *
 * A website or video address is used only when the stored value is a whole
 * http or https URL. The column is free text and also holds values such as
 * "None" and bare host names; a scheme is never guessed for those.
 */
import * as db from "../db";
import { LAND_APPLICATION_FIELDS, PROJECT_TYPE_LABELS } from "../../shared/landApplicationFields";

/** The statuses the feed lists a project in. */
export const FEED_VISIBLE_STATUSES: readonly string[] = ["submitted", "under_review", "approved", "active"];

/** The statuses a project's page states these facts in: an application that passed review. Each is one of the feed's. */
export const PAGE_FACT_STATUSES: readonly string[] = ["approved", "active"];

/** The feed fields read here. Each one is in the feed's own list, and no other application field is read. */
export const FEED_FACT_FIELDS = ["projectType", "websiteUrl", "videoUrl"] as const;
export type FeedFactField = (typeof FEED_FACT_FIELDS)[number];

export type ProjectPublicFacts = {
  /** The site's own label for the stored type ("Early stage", "Mature"), or null. */
  projectType: string | null;
  /** A whole http or https URL, or null. */
  websiteUrl: string | null;
  /** A whole http or https URL, or null. */
  videoUrl: string | null;
};

/** The part of an application row this module reads: its status, and the three fields above. */
type FeedSourceRow = {
  status?: string | null;
  projectType?: string | null;
  websiteUrl?: string | null;
  videoUrl?: string | null;
};

/** The stored length of both address columns (drizzle/schema.ts). */
const MAX_URL_LENGTH = 512;

/**
 * A stored address as a link to publish, or null.
 *
 * It passes only when it already is a whole http or https URL with a public
 * host name: no missing scheme, no spaces, no sign-in part, and a dotted host
 * that ends in letters. "None", "example.org", "https://none" and
 * "http://localhost:3000" all return null.
 */
export function publicHttpUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > MAX_URL_LENGTH) return null;
  if (!/^https?:\/\//i.test(trimmed) || /\s/.test(trimmed)) return null;
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  if (url.username || url.password) return null;
  if (!/^(?:[a-z0-9-]+\.)+(?:[a-z]{2,}|xn--[a-z0-9-]+)$/i.test(url.hostname)) return null;
  return url.href;
}

/** The application form's own label for a field: "Project type", "Website", "Video". */
export function factLabel(field: FeedFactField): string {
  return LAND_APPLICATION_FIELDS.find((f) => f.key === field)?.label ?? field;
}

/**
 * The public facts of one application row, or null when the application has
 * not passed review. Pure: it reads the status and FEED_FACT_FIELDS, and
 * whatever else the row holds never reaches the result.
 */
export function projectPublicFacts(app: FeedSourceRow | null | undefined): ProjectPublicFacts | null {
  if (!app || !PAGE_FACT_STATUSES.includes(app.status ?? "")) return null;
  const type = app.projectType ?? "";
  return {
    projectType: Object.prototype.hasOwnProperty.call(PROJECT_TYPE_LABELS, type) ? PROJECT_TYPE_LABELS[type] : null,
    websiteUrl: publicHttpUrl(app.websiteUrl),
    videoUrl: publicHttpUrl(app.videoUrl),
  };
}

/**
 * The public facts of the application behind a project page. Null when there
 * is none to show or the read fails, so a page render never breaks on it.
 *
 * One question to the database, for the status and the three fields above
 * and no other column of the application.
 */
export async function readProjectPublicFacts(applicationId: number): Promise<ProjectPublicFacts | null> {
  try {
    return projectPublicFacts(await db.getApplicationPublicFields(applicationId));
  } catch {
    return null;
  }
}

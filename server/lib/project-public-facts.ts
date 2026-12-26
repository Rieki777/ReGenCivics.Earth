/**
 * A land project's public facts, for the words its page gives a reader without
 * JavaScript (server/_core/crawler-content.ts).
 *
 * The public project feed (GET /api/federation/projects.json, built in
 * server/lib/public-projects.ts) publishes a short list of fields for every
 * accepted project. This module reads two of them for one project, and
 * nothing else from the application: its website and its video. What a
 * crawler reads on a project's page is what the feed already tells anyone who
 * asks for it.
 *
 * The page states them for an accepted project only, by the one rule the
 * feed, the map and the project's page share (isPublicProject in
 * shared/projectStatus.ts). A project still in review has a page when it has
 * a campaign anyone may see, and that page keeps to its name, its place and
 * its campaign until the project is accepted
 * (docs/planning/LLM_DISCOVERABILITY_PLAN.md, row 1.1b).
 *
 * The page read (server/lib/project-page.ts) already carries the name, the
 * location and the country. The stored project type is not read: the column
 * holds one of two values for every row, whether or not anybody at the
 * project chose it, so a page does not state it. No coordinates, because the
 * feed publishes none.
 *
 * A website or video address is used only when the stored value is a whole
 * http or https URL of the project's own. The column is free text and also
 * holds values such as "None" and bare host names; a scheme is never guessed
 * for those. An address on a file-sharing service (a shared folder, a photo
 * album, a design tool's share link) is a file somebody sent with the
 * application, and is neither a website nor a video.
 */
import * as db from "../db";
import { LAND_APPLICATION_FIELDS } from "../../shared/landApplicationFields";
import { ownHttpUrl } from "../../shared/ownAddress";
import { isPublicProject } from "../../shared/projectStatus";

/** The feed fields read here. Each one is in the feed's own list, and no other application field is read. */
export const FEED_FACT_FIELDS = ["websiteUrl", "videoUrl"] as const;
export type FeedFactField = (typeof FEED_FACT_FIELDS)[number];

export type ProjectPublicFacts = {
  /** A whole http or https URL of the project's own, or null. */
  websiteUrl: string | null;
  /** A whole http or https URL of the project's own, or null. */
  videoUrl: string | null;
};

/** The part of an application row this module reads: its status, and the two fields above. */
type FeedSourceRow = {
  status?: string | null;
  websiteUrl?: string | null;
  videoUrl?: string | null;
};

// Which stored address is a link to publish lives in shared/ownAddress.ts, so the feed decides the same way.
export { FILE_SHARE_HOSTS, isFileShareHost, ownHttpUrl, publicHttpUrl } from "../../shared/ownAddress";

/** The application form's own label for a field: "Website", "Video". */
export function factLabel(field: FeedFactField): string {
  return LAND_APPLICATION_FIELDS.find((f) => f.key === field)?.label ?? field;
}

/**
 * The public facts of one application row, or null when the project is not
 * accepted. Pure: it reads the status and FEED_FACT_FIELDS, and whatever else
 * the row holds never reaches the result.
 */
export function projectPublicFacts(app: FeedSourceRow | null | undefined): ProjectPublicFacts | null {
  if (!app || !isPublicProject(app.status)) return null;
  return {
    websiteUrl: ownHttpUrl(app.websiteUrl),
    videoUrl: ownHttpUrl(app.videoUrl),
  };
}

/**
 * The public facts of the application behind a project page. Null when there
 * is none to show or the read fails, so a page render never breaks on it.
 *
 * One question to the database, for the status and the two fields above and
 * no other column of the application.
 */
export async function readProjectPublicFacts(applicationId: number): Promise<ProjectPublicFacts | null> {
  try {
    return projectPublicFacts(await db.getApplicationPublicFields(applicationId));
  } catch {
    return null;
  }
}

/**
 * What anybody may read of a land project's application: nothing until it is
 * accepted (isPublicProject), and then what describes the project.
 *
 * What a project needs is public on purpose: "Being public is the point so
 * that people can decide if they want to commit to it or not" (Rye,
 * 2026-12-26). From 25 to 26 December these answers were hidden.
 *
 * Their notes to the team stay with the team: the form asks for them with
 * "Anything else you'd like us to know?". The form says who sees what
 * (WHO_SEES_AN_APPLICATION in client/src/pages/Apply.tsx), so change the two
 * together. Never add a field here because it is on the row; add it because
 * people are told that it will be seen (server/public-projects.test.ts pins
 * the list).
 */
import type { Application } from "../../drizzle/schema";
import { projectPathForApplication } from "@shared/projectKey";
import { isPublicProject } from "@shared/projectStatus";
import { ownHttpUrl } from "@shared/ownAddress";
import { parseImpactData, publicImpactSummary } from "@shared/impact";
import { pickPublic } from "./public-projection";

/** The map's detail view (applications.publicDetail). */
export const PUBLIC_APPLICATION_FIELDS = [
  "id", "projectName", "projectType", "location", "country", "vision", "landStatus", "teamSize", "teamDescription",
  "projectSizeHectares", "currentPeopleCount", "currentHouseholdCount", "intendedPeopleCount", "intendedHouseholdCount",
  "mixedUse", "meetingFrequency", "dietaryPatterns", "regenerativePractices", "governanceApproach", "communityEngagement",
  "timeCommitment", "websiteUrl", "videoUrl", "projectStatus", "endorsementCount", "contributionCount", "submittedAt",
] as const satisfies ReadonlyArray<keyof Application>;

/**
 * When the form began to say that funding answers show on the map. Where a
 * founder's own money comes from can be personal, and nobody who applied
 * before this was told that everybody would read it. So `currentFunding`
 * shows for a project that applied after it.
 */
export const FUNDING_SAID_PUBLIC_SINCE = new Date("2026-12-28T00:00:00Z");

/**
 * What scripts/seed-active-entities.ts wrote for the eleven Season 1 projects.
 * The projects never said it, and the fund it names takes no money
 * (shared/fund.ts), so it is no answer.
 */
// fund-claims-allow: this names the sentence to keep it off the site.
const SEEDED_FUNDING_NEEDS = "Seeking investment through the ReGen Civics Fund.";

/**
 * Applications whose funding needs offer investors a share of ownership. Public
 * copy here never carries an offer to invest (gate G5,
 * scripts/check-fund-claims.mjs), so these wait for Rye's word and Legal's.
 */
const OFFERS_OWNERSHIP: ReadonlySet<number> = new Set([930001]);

/** The two funding answers as anybody may read them. The thread an approval writes uses it too. */
export function publicFunding(app: Application) {
  const needs = OFFERS_OWNERSHIP.has(app.id) ? null : app.fundingNeeds?.trim();
  const told = !!app.submittedAt && new Date(app.submittedAt) >= FUNDING_SAID_PUBLIC_SINCE;
  return {
    fundingNeeds: needs && needs !== SEEDED_FUNDING_NEEDS ? needs : null,
    currentFunding: told ? app.currentFunding : null,
  };
}

export function publicProjectDetail(app: Application | null | undefined) {
  return app && isPublicProject(app.status) ? { ...pickPublic(app, PUBLIC_APPLICATION_FIELDS), ...publicFunding(app) } : null;
}

/**
 * One project in the directory partner networks read (GET /api/federation/projects.json).
 *
 * A website or a video is given only when the stored value is a whole address
 * of the project's own (shared/ownAddress.ts), the rule the project's page
 * follows: free text, a bare host name and a shared file are each given as
 * null. The stored project type is not given: the column holds one of two
 * values for every row, whether or not anybody at the project chose it.
 */
export function federationProject(app: Application) {
  return {
    id: app.id,
    name: app.projectName,
    location: app.location ?? null,
    country: app.country ?? null,
    websiteUrl: ownHttpUrl(app.websiteUrl),
    videoUrl: ownHttpUrl(app.videoUrl),
    profileUrl: `https://regencivics.earth${projectPathForApplication(app.id, app.projectName ?? "")}`,
    impact: publicImpactSummary(parseImpactData(app.impactData)),
  };
}

export const federationProjects = (apps: Application[]) => apps.filter((app) => isPublicProject(app.status)).map(federationProject);

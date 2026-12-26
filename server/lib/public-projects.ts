/**
 * What anybody may read of a land project's application: nothing until it is
 * accepted (isPublicProject), and then what describes the project.
 *
 * What they wrote for the team stays with the team: money, and the notes that
 * the form asks for with "Anything else you'd like us to know?". The form says
 * so (WHO_SEES_AN_APPLICATION in client/src/pages/Apply.tsx), so change the two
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

export function publicProjectDetail(app: Application | null | undefined) {
  return app && isPublicProject(app.status) ? pickPublic(app, PUBLIC_APPLICATION_FIELDS) : null;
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

/** What anybody may read of an application, and from when. */
import { describe, expect, it } from "vitest";
import type { Application } from "../drizzle/schema";
import { FUNDING_SAID_PUBLIC_SINCE, federationProjects, publicProjectDetail } from "./lib/public-projects";

const application = (status: string) => ({
  id: 31, userId: 7, stewardUserId: 8, status, projectName: "Hill Farm", projectType: "early_stage", location: "Puna", country: "USA",
  vision: "Food for the valley", teamDescription: "Three families", regenerativePractices: "Agroforestry", timeCommitment: "Two days a week",
  websiteUrl: "https://hill.example", videoUrl: null, impactData: null, submittedAt: new Date("2026-12-20T00:00:00Z"),
  fundingNeeds: "40,000 for a well", currentFunding: "PRIVATE savings", additionalNotes: "PRIVATE we are splitting up",
  companionTranscript: "PRIVATE talk", documentsUrl: "https://private.example/deck", latitude: "19.4", longitude: "-155",
}) as unknown as Application;

describe("the map's detail view and the public feed", () => {
  it.each(["draft", "submitted", "under_review", "changes_requested", "rejected", "inactive"])("say nothing about an application that is %s", (status) => {
    expect(publicProjectDetail(application(status))).toBeNull();
    expect(federationProjects([application(status)])).toEqual([]);
  });

  it.each(["approved", "active"])("describe a project that is %s, without what was written for the team", (status) => {
    const detail = publicProjectDetail(application(status));
    expect(detail).toMatchObject({ projectName: "Hill Farm", vision: "Food for the valley", websiteUrl: "https://hill.example" });
    const [listed] = federationProjects([application(status)]);
    expect(listed).toMatchObject({ name: "Hill Farm", profileUrl: "https://regencivics.earth/project/31-hill-farm" });
    expect(JSON.stringify([detail, listed])).not.toMatch(/PRIVATE|private\.example|"userId"|"stewardUserId"|latitude/);
  });

  it("what a project needs is public, so people can decide if they want to commit", () => {
    expect(publicProjectDetail(application("approved"))!.fundingNeeds).toBe("40,000 for a well");
    // The feed for partner networks never carried it, and still doesn't.
    expect(JSON.stringify(federationProjects([application("approved")]))).not.toContain("40,000");
    // The seed script's sentence is nobody's answer, and names a fund that takes no money.
    // fund-claims-allow: this names the sentence to prove it stays off the site.
    const seeded = { ...application("active"), fundingNeeds: "Seeking investment through the ReGen Civics Fund." } as unknown as Application;
    expect(publicProjectDetail(seeded)!.fundingNeeds).toBeNull();
    // An offer of ownership to investors waits (gate G5).
    expect(publicProjectDetail({ ...application("approved"), id: 930001 } as unknown as Application)!.fundingNeeds).toBeNull();
    const blank = { ...application("active"), fundingNeeds: "  " } as unknown as Application;
    expect(publicProjectDetail(blank)!.fundingNeeds).toBeNull();
  });

  it("where the money comes from shows only for a project that was told so when it applied", () => {
    const applied = (submittedAt: Date | null) =>
      publicProjectDetail({ ...application("approved"), currentFunding: "Members' own savings", submittedAt } as unknown as Application)!.currentFunding;
    expect(applied(new Date(FUNDING_SAID_PUBLIC_SINCE.getTime() - 1))).toBeNull();
    expect(applied(null)).toBeNull();
    expect(applied(FUNDING_SAID_PUBLIC_SINCE)).toBe("Members' own savings");
  });

  it("the feed gives a website or a video only when it is a whole address of the project's own", () => {
    const listed = (addresses: { websiteUrl: unknown; videoUrl: unknown }) =>
      federationProjects([{ ...application("approved"), ...addresses } as unknown as Application])[0];
    expect(listed({ websiteUrl: "https://hill.example/land", videoUrl: "https://video.example/abc" })).toMatchObject({
      websiteUrl: "https://hill.example/land",
      videoUrl: "https://video.example/abc",
    });
    // Free text, a bare host name, and a file somebody shared are no address to publish.
    for (const stored of ["None", "hill.example", "http://localhost:3000", "https://drive.google.com/drive/folders/1AbC", "https://photos.app.goo.gl/AbC123", "https://www.canva.com/design/DAG/view", "https://canva.link/abc123def456", null]) {
      expect(listed({ websiteUrl: stored, videoUrl: stored }), String(stored)).toMatchObject({ websiteUrl: null, videoUrl: null });
    }
    // The map's detail view shows the stored value as the form took it, and is not this rule's to change.
    expect(publicProjectDetail({ ...application("approved"), websiteUrl: "None" } as unknown as Application)).toMatchObject({ websiteUrl: "None" });
  });

  it("the feed gives no project type, whatever the row holds", () => {
    for (const projectType of ["early_stage", "mature", null]) {
      const [listed] = federationProjects([{ ...application("approved"), projectType } as unknown as Application]);
      expect(Object.keys(listed)).toEqual(["id", "name", "location", "country", "websiteUrl", "videoUrl", "profileUrl", "impact"]);
      expect(JSON.stringify(listed)).not.toMatch(/early_stage|mature|projectType/);
    }
  });

  it("the fields are these: adding one is a decision, and the form has to tell people", () => {
    expect(Object.keys(publicProjectDetail(application("approved"))!)).toEqual([
      "id", "projectName", "projectType", "location", "country", "vision", "landStatus", "teamSize", "teamDescription",
      "projectSizeHectares", "currentPeopleCount", "currentHouseholdCount", "intendedPeopleCount", "intendedHouseholdCount",
      "mixedUse", "meetingFrequency", "dietaryPatterns", "regenerativePractices", "governanceApproach", "communityEngagement",
      "timeCommitment", "websiteUrl", "videoUrl", "projectStatus", "endorsementCount", "contributionCount", "submittedAt",
      "fundingNeeds", "currentFunding",
    ]);
  });

  it("nobody's application is there when there is none", () => {
    expect(publicProjectDetail(null)).toBeNull();
    expect(publicProjectDetail(undefined)).toBeNull();
  });
});

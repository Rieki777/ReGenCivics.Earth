import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import { protectedProcedure } from "./_core/trpc";
import { appRouter } from "./routers";

/**
 * A page that reads sign-in-only data without `enabled` throws its signed-out
 * visitors to Google: the server answers "Please login" and main.tsx redirects.
 * /quest lost every signed-out visitor that way, through two different
 * components, and /ship/voyage did the same (found live 2026-12-22).
 *
 * So every such read says when it may run, e.g. `{ enabled: isAuthenticated }`.
 * The files below predate this test. Each shows only behind its page's own
 * sign-in or admin check, or nowhere at all; every public route was opened live,
 * signed out, that day. Take a line out when you add `enabled`; please don't
 * add one.
 */
const KNOWN: string[] = [
  "components/AdminCampaignApproval.tsx campaigns.getPartnerLinksForSteward",
  "components/AdminCampaignApproval.tsx campaigns.getReadiness",
  "components/DiscoverTab.tsx discovery.getRecommendations",
  "components/FocusAreaPicker.tsx playerProfiles.getFocusAreas",
  "components/HarvestCompose.tsx harvest.publicationReview",
  "components/ProfileEditForm.tsx userProfiles.getMe",
  "components/StorytellerToggle.tsx playerProfiles.me",
  "components/UserNotificationPreferences.tsx newsletter.recordingNotifyStatus",
  "components/YourPaths.tsx playerPaths.getMyPaths",
  "components/admin/AdminCallTaskBoard.tsx bounties.adminCallTaskBoard",
  "components/admin/AdminTasksTab.tsx bounties.adminQueue",
  "components/brain/BrainItemSheet.tsx brain.get",
  "components/brain/BrainList.tsx brain.list",
  "components/brain/BrainToday.tsx brain.list",
  "components/brain/BrainToday.tsx brain.today",
  "components/brain/BrainToday.tsx harvest.listFeed",
  "components/brain/HeartbeatStrip.tsx brain.status",
  "components/brain/TriageQueue.tsx brain.triageNext",
  "components/brain/TriageQueue.tsx brain.triagePending",
  "components/game/ContributionProofTimeline.tsx playerContributions.list",
  "components/game/ContributionProofTimeline.tsx quests.myCompletions",
  "components/profile/GratitudeTab.tsx gratitude.myJournal",
  "components/profile/GratitudeTab.tsx gratitude.myOverview",
  "components/profile/GratitudeTab.tsx gratitude.myThemes",
  "components/profile/MemorySettings.tsx companionMemory.settings",
  "components/profile/ProfileCallTasksTab.tsx bounties.listMine",
  "components/profile/ProfileCallTasksTab.tsx playerProfiles.getMyGithub",
  "components/profile/SessionSubmissions.tsx sessionBoard.mySubmissions",
  "components/profile/YourCrewsTab.tsx questCrews.myCrews",
  "components/project/ContributionReviewPanel.tsx campaigns.getContributionsForOwner",
  "components/project/ContributionReviewPanel.tsx campaigns.getOfferMessages",
  "components/project/MoneyRoutesCard.tsx campaigns.getPartnerLinksForSteward",
  "components/project/StewardTools.tsx campaigns.followerCounts",
  "components/project/StewardTools.tsx campaigns.getContributionsForOwner",
  "components/project/StewardTools.tsx campaigns.getNeedMarkers",
  "components/project/StewardTools.tsx campaigns.getOfferMessages",
  "components/project/YourContributions.tsx campaigns.myArrivalNotes",
  "components/project/YourContributions.tsx campaigns.myContributions",
  "components/ship/GalleyStrip.tsx ship.galley.myHauls",
  "components/ship/GalleyStrip.tsx ship.galley.myRemixes",
  "components/ship/GearManifest.tsx ship.voyage.gearManifest",
  "pages/AdminCreate.tsx harvest.getSource",
  "pages/AdminCreate.tsx harvest.listFeed",
  "pages/AdminCreate.tsx harvest.listPublications",
  "pages/AdminVoiceRules.tsx harvest.listRules",
  "pages/Messages.tsx messages.conversations.list",
  "pages/Messages.tsx messages.messages.list",
  "pages/PlayerProfile.tsx allianceApplications.mine",
  "pages/PlayerProfile.tsx applications.myApplications",
  "pages/PlayerProfile.tsx campaigns.myCampaigns",
  "pages/PlayerProfile.tsx events.myTokenBalance",
  "pages/PlayerProfile.tsx marketplace.myEntries",
  "pages/PlayerProfile.tsx orgClaims.mine",
  "pages/PlayerProfile.tsx playerProfiles.getMyTokens",
  "pages/PlayerProfile.tsx projectJoinRequests.myRequests",
  "pages/PlayerProfile.tsx quest.myCompletions",
  "pages/PlayerProfile.tsx quest.myEndorsements",
  "pages/PlayerProfile.tsx rssFeed.checkPrompt",
  "pages/PlayerProfile.tsx rssFeed.list",
  "pages/PlayerProfile.tsx savedContributions.list",
  "pages/PlayerProfile.tsx sharing.myStats",
  "pages/PlayerProfile.tsx userBioregions.list",
  "pages/core/Reconciliation.tsx churchRoles.getMyChurchRoles",
  "pages/up/UpPassport.tsx upGame.me",
];

type Middlewares = { _def: { middlewares: unknown[] } };
const signInCheck = (protectedProcedure as unknown as Middlewares)._def.middlewares.at(-1);
const procedures = appRouter._def.procedures as unknown as Record<string, Middlewares>;
const isPrivate = (name: string) => procedures[name]?._def.middlewares.includes(signInCheck) ?? false;

const CLIENT = path.join(__dirname, "..", "client", "src");
function files(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(path.join(dir, e.name)) : [path.join(dir, e.name)]));
}

/** Private reads in one file's source that never say when they may run. */
function unguardedReads(source: string): string[] {
  const found: string[] = [];
  for (const m of source.matchAll(/trpc\.([\w.]+)\.(?:useQuery|useInfiniteQuery)\(/g)) {
    if (!isPrivate(m[1])) continue;
    const open = m.index + m[0].length - 1;
    let depth = 0;
    let end = open;
    for (; end < source.length; end++) {
      if (source[end] === "(") depth++;
      if (source[end] === ")" && --depth === 0) break;
    }
    if (!/\benabled\b/.test(source.slice(open, end))) found.push(m[1]);
  }
  return found;
}

describe("sign-in-only reads", () => {
  it("knows a private read from a public one, and a guarded read from a bare one", () => {
    expect(isPrivate("playerProfiles.me")).toBe(true);
    expect(isPrivate("auth.me")).toBe(false);
    expect(unguardedReads("trpc.playerProfiles.me.useQuery(undefined, { retry: false })")).toEqual(["playerProfiles.me"]);
    expect(unguardedReads("trpc.playerProfiles.me.useQuery(undefined, { enabled: isAuthenticated })")).toEqual([]);
    expect(unguardedReads("trpc.auth.me.useQuery()")).toEqual([]);
  });

  it("no page asks for them without saying when", () => {
    const bare = files(CLIENT)
      .filter((f) => /\.tsx?$/.test(f) && !/\.(test|spec)\./.test(f))
      .flatMap((f) => [...new Set(unguardedReads(fs.readFileSync(f, "utf8")))].map((name) => `${path.relative(CLIENT, f).replace(/\\/g, "/")} ${name}`));
    expect(bare.filter((b) => !KNOWN.includes(b)), "add `enabled: isAuthenticated` (from useAuth) to these reads").toEqual([]);
  });
});

/**
 * How many times each of the busiest page questions waits for the database.
 *
 * Everyone served far from the database pays a full trip there for each
 * question asked after the one before it. events.list used to ask about 30 in
 * a row and took five seconds, and it held up everything travelling with it.
 *
 * The number beside each name is the most it may ask in a row. If a test here
 * fails after your change, ask the new question beside the others
 * (Promise.all) or join it to one of them. Raising the number makes the page
 * slower for part of the world.
 *
 * The snapshots were written by the code as it was before the questions were
 * put side by side (cba312f2), on the same rows, so they also hold the answers
 * to what they were: same rows, same order, nothing private added.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// The servers run on UTC, and one answer reads a stored time as local.
vi.hoisted(() => { vi.stubEnv("TZ", "UTC"); });
vi.mock("mysql2/promise", async () => ({ default: (await import("./test-stand-in-db")).standInMysql }));

import { countRounds, resetStandIn, setStandInVariable, standInDb, untilQuiet } from "./test-stand-in-db";
import {
  allianceApplications, applications, bioregions, campaignContributions, campaignImages, campaignItems, campaignPartnerLinks,
  campaigns, eventSignups, events, forumCategories, forumPosts, forumReplies, interopTimeVotes, interopTools, proposalSignals,
  proposalSynthesis, proposals, seasonFeedback, seasonScheduleVotes, sessionBoardItems, sessionBoardProjects, sessionBoardVotes,
  sessionBoards, shipBookings, shipSeedPlantings, siteSettings, users,
} from "../drizzle/schema";
import { SEASON2_CURRICULUM } from "@shared/season2Curriculum";
import { SEASON2_EPISODE_DATES, sessionEndUtc, sessionStartUtc } from "@shared/sessionClock";
import { INTEROP_CIRCLE_SEASON, INTEROP_PAUSED_SETTING } from "@shared/interopCircle";
import { syncCatalogEvents } from "./lib/syncCatalogEvents";
import { assemblyRouter } from "./routes/assembly";
import { campaignsRouter } from "./routes/campaigns";
import { eventsRouter } from "./routes/events";
import { forumRouter } from "./routes/forum";
import { interopSessionsRouter } from "./routes/interopSessions";
import { projectsRouter } from "./routes/projects";
import { seasonScheduleRouter } from "./routes/seasonSchedule";
import { sessionBoardRouter } from "./routes/sessionBoard";
import { shipRouter } from "./routes/ship";

const NOW = new Date("2026-10-20T20:00:00Z"); // a Tuesday, between Weeks 4 and 5
const hours = (n: number) => new Date(NOW.getTime() + n * 3_600_000);

const ctx = (user: { id: number; role: string } | null) => ({
  user: user && { ...user, email: `${user.role}@example.org`, name: user.role, openId: `o${user.id}` },
  authMethod: null, req: { protocol: "https", ip: "10.95.0.1", headers: {}, socket: {} }, res: {},
}) as never;
const VISITOR = ctx(null);
const MEMBER = ctx({ id: 7, role: "user" });
const ADMIN = ctx({ id: 1, role: "admin" });
/** Signed in, and nothing to do with any of the rows. */
const STRANGER = ctx({ id: 9, role: "user" });
/** Started one campaign of a project that is somebody else's. */
const STARTER = ctx({ id: 8, role: "user" });

/** Enough of every kind of row that no question can be skipped for want of one. */
async function fill(): Promise<void> {
  const db = standInDb();
  const put = (table: unknown, rows: unknown[]) => db.insert(table as typeof events).values(rows as never);

  await put(users, [
    { id: 1, openId: "o1", name: "Ada Admin", email: "ada@example.org", role: "admin" },
    { id: 7, openId: "o7", name: "Mia Member", email: "mia@example.org", role: "user" },
    { id: 8, openId: "o8", name: null, handle: "sol", email: "sol@example.org", role: "user" },
  ]);
  await put(siteSettings, [
    { key: INTEROP_PAUSED_SETTING, value: "" },
    { key: "interop_circle_applied", value: "thu" },
    { key: "season_schedule:season-2:applied", value: JSON.stringify({ key: "sat", hourPT: 11 }) },
    { key: "season_schedule:season-2:decided", value: "2026-10-02T00:00:00.000Z" },
  ]);

  // ── The calendar: the catalogue, and rows the clock has moved past ──
  await put(events, SEASON2_EPISODE_DATES.map((day, i) => ({
    title: "Week", type: "episode", season: "Season 2", episodeNumber: SEASON2_CURRICULUM[i]!.week, timezone: "PDT",
    startTime: sessionStartUtc(day), endTime: sessionEndUtc(day), status: "upcoming", checkinToken: "never public",
    zoomUrl: "https://zoom.example/room", riversideRoomUrl: null,
  })));
  await put(events, [
    { title: "Ended, not swept yet", type: "special", startTime: hours(-5), endTime: hours(-3), status: "upcoming" },
    { title: "Running now", type: "special", startTime: hours(-1), endTime: hours(1), status: "upcoming" },
    { title: "No end time, started", type: "special", startTime: hours(-2), endTime: null, status: "upcoming" },
    { title: "Called off", type: "special", startTime: hours(30), endTime: hours(31), status: "cancelled" },
    { title: "Circle", type: "special", season: INTEROP_CIRCLE_SEASON, startTime: hours(54), endTime: hours(55), status: "upcoming", manualOverride: 1 },
    { title: "Circle", type: "special", season: INTEROP_CIRCLE_SEASON, startTime: hours(54 + 168), endTime: hours(55 + 168), status: "upcoming", manualOverride: 1 },
  ]);
  const circle = await db.select({ id: events.id, season: events.season }).from(events);
  const [firstCircle] = circle.filter((e) => e.season === INTEROP_CIRCLE_SEASON);
  await put(eventSignups, [
    { eventId: firstCircle!.id, email: "a@example.org" },
    { eventId: firstCircle!.id, email: "b@example.org" },
    { eventId: firstCircle!.id, email: "left@example.org", cancelledAt: hours(-9) },
  ]);

  // ── The two votes ──
  await put(interopTimeVotes, [
    { slot: "tue,thu", voterKey: "voter-one-1", displayName: "Ana", userId: 7 },
    { slot: "thu", voterKey: "voter-two-2", displayName: "Bo" },
  ]);
  await put(interopTools, [{ voterKey: "voter-two-2", email: "partner@example.org", name: "Bo", repoUrl: "https://example.org/bo", agent: null }]);
  await put(seasonScheduleVotes, Array.from({ length: 8 }, (_, i) => ({
    season: "Season 2", voterKey: `season-voter-${i}`, slots: i % 3 ? "sat" : "wed,sat", displayName: `Person ${i}`,
    projectName: `Farm ${i}`, projectUrl: "https://farm.example", userId: i === 0 ? 7 : null,
  })));
  await put(seasonFeedback, [
    { season: "Season 2", week: 5, topic: "Water", displayName: "Ana", isPublic: 1 },
    { season: "Season 2", week: 4, topic: "Soil", displayName: null, isPublic: 1 },
    { season: "Season 2", week: 5, topic: "Kept with the organizers", displayName: "Bo", isPublic: 0 },
  ]);
  await put(applications, [{ id: 31, userId: 7, projectName: "Farm 1", status: "approved", season: 2, location: "Hawaii", vision: "v" }]);
  await put(allianceApplications, [{ id: 41, userId: 8, contactEmail: "partner@example.org", status: "approved" }]);

  // ── Campaigns ──
  await put(campaigns, [
    { id: 51, userId: 7, title: "Food forest", description: "d", projectName: "Hill Farm", status: "active", startedAt: hours(-240), totalValue: 1000, pledgedTotal: 400 },
    { id: 52, userId: 8, title: "Tool shed", description: "d", projectName: "Shore Farm", status: "active", startedAt: hours(-24), totalValue: 1000, pledgedTotal: 100 },
    { id: 53, userId: 7, title: "Not ready", description: "d", projectName: "Hill Farm", status: "draft" },
    // An accepted project's own: its page leads with it, and offers others beside one that was called off.
    { id: 54, userId: 7, applicationId: 31, title: "First build", description: "d", projectName: "Farm 1", status: "completed", startedAt: hours(-900), completedAt: hours(-200), totalValue: 1000, pledgedTotal: 900 },
    // Still in review, and started by somebody else than the project's steward: only the two of them and admins see it.
    { id: 56, userId: 8, applicationId: 31, title: "Second build", description: "d", projectName: "Farm 1", status: "pending_review" },
    { id: 55, userId: 8, title: "Called off", description: "d", projectName: "Shore Farm", status: "cancelled", startedAt: hours(-500), totalValue: 1000, pledgedTotal: 0 },
  ]);
  await put(campaignItems, [
    { id: 61, campaignId: 51, kind: "item", category: "equipment", equipmentName: "Chipper", quantityWanted: 2, estimatedValue: 300 },
    { id: 62, campaignId: 52, kind: "role", category: "labor", roleTitle: "Builder", quantityWanted: 10, estimatedValue: 500 },
    { id: 64, campaignId: 54, kind: "item", category: "equipment", equipmentName: "Water tank", quantityWanted: 1, estimatedValue: 700 },
  ]);
  await put(campaignContributions, [
    { id: 71, campaignId: 51, campaignItemId: 61, contributorName: "Secret Name", contributorEmail: "secret@example.org", contributionType: "equipment", title: "Chipper", status: "accepted", quantityPledged: 1, estimatedValue: 150 },
    { id: 72, campaignId: 52, campaignItemId: 62, contributorName: "Second", contributorEmail: "second@example.org", contributionType: "labor", title: "Hours", status: "accepted", quantityPledged: 4, estimatedValue: 200 },
    { id: 73, campaignId: 52, campaignItemId: 62, contributorName: "Third", contributorEmail: "third@example.org", contributionType: "labor", title: "Hours", status: "accepted", quantityPledged: 1, estimatedValue: 50 },
    { id: 74, campaignId: 54, campaignItemId: 64, contributorName: "Fourth", contributorEmail: "fourth@example.org", contributionType: "equipment", title: "Tank", status: "thanked", quantityPledged: 1, estimatedValue: 700 },
    { id: 75, campaignId: 54, campaignItemId: 64, contributorName: "Fifth", contributorEmail: "fifth@example.org", contributionType: "equipment", title: "Pump", status: "pending", quantityPledged: 1, estimatedValue: 90 },
  ]);
  await put(campaignImages, [
    { campaignId: 51, uploadedByUserId: 7, url: "https://a.example/1.jpg", fileKey: "1", isCover: 1 },
    { campaignId: 54, uploadedByUserId: 7, url: "https://a.example/2.jpg", fileKey: "2", isCover: 0 },
  ]);
  await put(campaignPartnerLinks, [
    { campaignId: 51, partner: "maearth", label: "Ma Earth", url: "https://maearth.example/x", status: "verified" },
    { campaignId: 51, partner: "gosteward", label: "Steward", url: "https://steward.example/x", status: "verified" },
    { campaignId: 52, partner: "maearth", label: "Ma Earth", url: "https://maearth.example/y", status: "pending" },
  ]);

  // ── The forum and the Assembly ──
  await put(bioregions, [{ id: 3, name: "Big Island" }]);
  await put(forumCategories, [
    { id: 1, name: "General", slug: "general", sortMode: "activity" },
    { id: 2, name: "Quests", slug: "quests", sortMode: "numerical" },
  ]);
  await put(forumPosts, Array.from({ length: 6 }, (_, i) => ({
    id: 81 + i, categoryId: 1 + (i % 2), authorId: i % 2 ? 7 : 8, title: `Thread ${i}`, content: "c", isPinned: i === 1, isHidden: i === 5,
    replyCount: i, sortOrder: 10 - i, bioregionId: i === 0 ? 3 : null, createdAt: hours(-100 + i), lastReplyAt: i % 2 ? hours(-10 - i) : null,
  })));
  await put(forumReplies, [
    { postId: 81, authorId: 7, content: "r" }, { postId: 81, authorId: 8, content: "r" }, { postId: 81, authorId: 1, content: "r" },
  ]);
  await put(proposals, [
    { id: 91, authorId: 7, title: "A pond", category: "community", status: "signaling", forumThreadId: 81, lane: "full", createdAt: hours(-90) },
    { id: 92, authorId: 8, title: "A path", category: "community", status: "signaling", lane: "minor", createdAt: hours(-20) },
    { id: 93, authorId: 8, title: "Done", category: "community", status: "passed", createdAt: hours(-200) },
  ]);
  await put(proposalSignals, [
    { proposalId: 91, userId: 7, score: 3, moveNote: null }, { proposalId: 91, userId: 8, score: -1, moveNote: "a private note" }, { proposalId: 92, userId: 8, score: 2 },
  ]);
  await put(proposalSynthesis, [{ proposalId: 91, pros: ["shade"], cons: [], steelman: "It floods", summary: "s", lastSyncedAt: hours(1) }]);
  setStandInVariable("governance.signal_advance_points", 2);

  // ── The ship ──
  await put(shipBookings, [
    { userId: 7, startDate: "2026-09-07", endDate: "2026-09-14", status: "completed" },
    { userId: 7, startDate: "2026-11-02", endDate: "2026-11-09", status: "confirmed" },
    { userId: 8, startDate: "2026-11-09", endDate: "2026-11-16", status: "requested" },
  ]);
  await put(shipSeedPlantings, [{ userId: 7, isVerified: true }, { userId: 7, isVerified: false }]);
  setStandInVariable("ship.trees_planted", 12);

  // ── Week 4's board ──
  await put(sessionBoards, [{ id: 101, season: "Season 2", week: 4, status: "open", version: 6 }]);
  await put(sessionBoardProjects, [
    { id: 111, boardId: 101, name: "Hill Farm", applicationId: 31, displayName: "Ana", authorKey: "k:secret-key-1" },
    { id: 112, boardId: 101, name: "Hidden Farm", hidden: 1 },
  ]);
  await put(sessionBoardItems, [
    { id: 121, boardId: 101, kind: "opp", text: "Shared tools", projectId: 111, displayName: "Ana", authorKey: "k:secret-key-1" },
    { id: 122, boardId: 101, kind: "pain", text: "Taken down", hidden: 1 },
  ]);
  await put(sessionBoardVotes, [
    { boardId: 101, target: "item:121", voterKey: "k:secret-key-1" },
    { boardId: 101, target: "week:5", voterKey: "u:7" },
    { boardId: 101, target: "offer:coach", voterKey: "u:7" },
    { boardId: 101, target: "offer:coach", voterKey: "k:secret-key-1" },
  ]);
  await syncCatalogEvents();
}

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  vi.stubEnv("EMAIL_HOLD", "true");
  resetStandIn();
  await fill();
}, 120_000);
afterAll(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

const PAGES: Array<[name: string, inARow: number, ask: () => Promise<unknown>]> = [
  ["events.list, a visitor", 1, () => eventsRouter.createCaller(VISITOR).list()],
  ["events.list with past sessions, a member", 1, () => eventsRouter.createCaller(MEMBER).list({ includeCompleted: true })],
  ["events.getBySeason", 1, () => eventsRouter.createCaller(VISITOR).getBySeason({ season: "Season 2" })],
  ["events.adminList", 1, () => eventsRouter.createCaller(ADMIN).adminList()],
  ["campaigns.list, a visitor", 2, () => campaignsRouter.createCaller(VISITOR).list()],
  ["campaigns.list by contributors, their owner", 2, () => campaignsRouter.createCaller(MEMBER).list({ sort: "most-contributors" })],
  ["projects.getPublic, a visitor", 2, () => projectsRouter.createCaller(VISITOR).getPublic({ key: "31-farm-1" })],
  ["projects.getPublic, its steward", 2, () => projectsRouter.createCaller(MEMBER).getPublic({ key: "31-farm-1" })],
  ["projects.getPublic, another member", 2, () => projectsRouter.createCaller(STRANGER).getPublic({ key: "31-farm-1" })],
  ["projects.getPublic, who started its second campaign", 2, () => projectsRouter.createCaller(STARTER).getPublic({ key: "31-farm-1", campaign: 56 })],
  ["projects.getPublic, an admin", 2, () => projectsRouter.createCaller(ADMIN).getPublic({ key: "31-farm-1" })],
  ["projects.getPublic, a campaign's address on its project's page", 3, () => projectsRouter.createCaller(VISITOR).getPublic({ key: "c54-farm-1" })],
  ["campaigns.getById, a member", 2, () => campaignsRouter.createCaller(STRANGER).getById({ id: 51 })],
  ["projects.getPublic, a campaign of its own", 2, () => projectsRouter.createCaller(VISITOR).getPublic({ key: "c51-hill-farm" })],
  ["projects.getPublic, one that was called off", 2, () => projectsRouter.createCaller(VISITOR).getPublic({ key: "c55-shore-farm" })],
  ["campaigns.listOpenNeeds", 2, () => campaignsRouter.createCaller(VISITOR).listOpenNeeds()],
  ["assembly.forming, a visitor", 2, () => assemblyRouter.createCaller(VISITOR).forming()],
  ["assembly.forming, a member", 2, () => assemblyRouter.createCaller(MEMBER).forming()],
  ["assembly.lastCall", 1, () => assemblyRouter.createCaller(VISITOR).lastCall()],
  ["assembly.needsYou", 1, () => assemblyRouter.createCaller(MEMBER).needsYou()],
  ["assembly.evolutionStatus", 2, () => assemblyRouter.createCaller(VISITOR).evolutionStatus()],
  ["interopSessions.schedule", 2, () => interopSessionsRouter.createCaller(VISITOR).schedule()],
  ["ship.stateOfShip", 1, () => shipRouter.createCaller(VISITOR).stateOfShip()],
  ["seasonSchedule.state", 2, () => seasonScheduleRouter.createCaller(VISITOR).state()],
  ["sessionBoard.get, a guest", 2, () => sessionBoardRouter.createCaller(VISITOR).get({ week: 4 })],
  ["sessionBoard.get, a member", 2, () => sessionBoardRouter.createCaller(MEMBER).get({ week: 4 })],
  ["sessionBoard.get, the facilitator", 3, () => sessionBoardRouter.createCaller(ADMIN).get({ week: 4 })],
  ["forum.posts, latest", 2, () => forumRouter.createCaller(VISITOR).posts({ order: "latest", limit: 3 })],
  ["forum.posts, one topic in its own order", 3, () => forumRouter.createCaller(VISITOR).posts({ categoryId: 2 })],
];

/** A row, or a field of the answer, on each line: short to read, and nothing left out. */
function onePerLine(answer: unknown): string[] {
  const line = (v: unknown) => JSON.stringify(v, (key, x: unknown) =>
    key === "serverNow" ? "now" : typeof x === "string" && x.length > 60 ? `${x.slice(0, 40)} (${x.length} characters)` : x);
  if (Array.isArray(answer)) return answer.map(line);
  return Object.entries(answer as object).flatMap(([key, v]) =>
    Array.isArray(v) && v.length ? v.map((row, i) => `${key}[${i}]: ${line(row)}`) : [`${key}: ${line(v)}`]);
}

describe("questions a page asks one after another", () => {
  it.each(PAGES)("%s", async (_name, inARow, ask) => {
    // The first call of a process also loads code and warms short caches.
    await ask();
    await untilQuiet();
    // Two minutes on: caches that keep a minute, and once-a-minute upkeep, are due again.
    vi.setSystemTime(new Date(Date.now() + 120_000));
    const { value, rounds } = await countRounds(ask);
    await untilQuiet();
    vi.setSystemTime(NOW);
    expect(onePerLine(value)).toMatchSnapshot();
    expect(rounds).toBeLessThanOrEqual(inARow);
  }, 60_000);
});

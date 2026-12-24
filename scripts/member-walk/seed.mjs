/**
 * Fills a fresh database with a few invented people and what they have been
 * up to, for the walks (people.mjs says who, story.mjs what).
 *
 *   npx tsx scripts/load-ci-baseline.ts && npx tsx scripts/run-migration.ts --all
 *   node scripts/member-walk/seed.mjs
 *
 * Refuses any database that is not on this machine, or that already has
 * projects in it. Nobody here is real, and no address can belong to anyone.
 */
import fs from "node:fs";
import mysql from "mysql2/promise";
import { PEOPLE } from "./people.mjs";
import { madeForWalks } from "./settings.mjs";
import { BOUNTY, CLAIM, EVENT, LAND, NEEDS, NEW_LAND, THREAD, WAITING } from "./story.mjs";

const url = process.env.DATABASE_URL;
if (!madeForWalks(url)) {
  console.error('This fills a database with invented people, so it takes only one on this machine called regen_ci, or with "walk" in its name.');
  process.exit(1);
}
const db = await mysql.createConnection({ uri: url, timezone: "Z", multipleStatements: true });
const [[{ n: already }]] = await db.query("SELECT COUNT(*) AS n FROM applications");
if (Number(already) > 0) {
  console.error("This database already has projects in it. The walk wants a fresh one.");
  process.exit(1);
}

const DAY = 86_400_000;
const ago = (days) => new Date(Date.now() - days * DAY);
const ahead = (days) => new Date(Date.now() + days * DAY);
async function add(table, row) {
  const names = Object.keys(row);
  const [done] = (await db.query(`INSERT INTO \`${table}\` (${names.map((c) => `\`${c}\``).join(", ")}) VALUES (${names.map(() => "?").join(", ")})`, Object.values(row)).catch((err) => {
    throw new Error(`${table}: ${err.message}`);
  }));
  return done.insertId;
}

const { admin, member, steward, neighbour, baker, teacher, applicant } = PEOPLE;

// ── What production has and the baseline (tables only) leaves out ───────────
// The tool library's categories and starter tools, from the migration that made them.
const tools = fs.readFileSync("drizzle/0101_regen_tools_library.sql", "utf8");
await db.query(tools.slice(tools.indexOf("-- Seed categories")));
await add("game_seasons", { name: "Season 2", slug: "season-2", startDate: ago(80), endDate: ahead(90), status: "active" });

// ── People ──────────────────────────────────────────────────────────────────
const lives = {
  [admin.handle]: "Keeps the back office of the commons running.",
  [member.handle]: "Grows beans, lends seed, asks a lot of questions.",
  [steward.handle]: "Looks after chestnuts and springs with eight other households.",
  [neighbour.handle]: "Carpenter. Can fix most gates.",
  [baker.handle]: "Bakes for the village on Tuesdays and Fridays.",
  [teacher.handle]: "Teaches the little ones, mostly outdoors.",
  [applicant.handle]: "Fishes in winter, grazes sheep in summer.",
};
for (const p of Object.values(PEOPLE)) {
  await add("users", { id: p.id, openId: p.openId, name: p.accountName === undefined ? p.name : p.accountName, email: p.email, loginMethod: "email", role: p.role, handle: p.handle, createdAt: ago(p.daysAgo), lastSignedIn: ago(1) });
  await add("userProfiles", { userId: p.id, displayName: p.name, bio: lives[p.handle], onboardingComplete: 1, path: "player", createdAt: ago(p.daysAgo) });
  await add("player_profiles", { userId: p.id, displayName: p.name, email: p.email, bio: lives[p.handle], onboardingComplete: 1, questsCompleted: JSON.stringify(p === member ? ["quest-0", "quest-1"] : []), badges: "[]", createdAt: ago(p.daysAgo) });
}

// ── The forum ───────────────────────────────────────────────────────────────
const [[{ id: general }]] = (await db.query("SELECT id FROM forumCategories WHERE name = 'General Discussion'"));
async function thread(author, title, words, days, replies = []) {
  const id = await add("forumPosts", {
    categoryId: general, authorId: author, title, content: words, viewCount: 12, replyCount: replies.length,
    createdAt: ago(days), updatedAt: ago(days),
    lastReplyAt: replies.length ? ago(days - 0.5) : null,
    lastReplyBy: replies.length ? PEOPLE[replies.at(-1).by].id : null,
  });
  for (const [i, r] of replies.entries()) {
    await add("forumReplies", { postId: id, authorId: PEOPLE[r.by].id, content: r.words, createdAt: ago(days - 0.3 - i * 0.1) });
  }
  return id;
}
await thread(steward.id, "Our springs came back after we fenced the banks", "Three winters of keeping the sheep off the banks, and the lowest spring ran right through August. Photos when the light is better.", 9, [{ by: "neighbour", words: "Which fence did you use on the slope?" }]);
const mine = await thread(member.id, "Who has a spare seed sieve?", "Ours fell apart in the middle of the lettuce seed. I can collect.", 6, [{ by: "neighbour", words: "I have two. Come by on Saturday." }]);
await thread(baker.id, "Rye flour from the hill fields", "First bread from the rye we sowed on the hill. It is dense and it is good. Come and try it on Friday.", 4);
const beans = await thread(neighbour.id, THREAD.title, THREAD.words, 1, THREAD.replies);

await add("forumReports", { reporterId: teacher.id, postId: beans, reason: "other", details: "Is this in the right topic?", status: "pending" });

// ── Thanks, messages, notifications ─────────────────────────────────────────
await add("gratitudeLog", { senderId: teacher.id, recipientId: member.id, message: "Thank you for planting onions with my kids.", createdAt: ago(20) });
const talk = await add("conversations", { createdAt: ago(3), updatedAt: ago(2) });
for (const id of [member.id, neighbour.id]) await add("conversationParticipants", { conversationId: talk, userId: id, joinedAt: ago(3) });
await add("directMessages", { conversationId: talk, senderId: neighbour.id, content: "I have the sieve for you. Is Saturday morning good?", createdAt: ago(2) });
await add("notifications", { userId: member.id, type: "forum_reply", title: `${neighbour.name} replied to your thread`, body: "I have two. Come by on Saturday.", link: `/community/post/${mine}`, postId: mine, actorId: neighbour.id, createdAt: ago(5) });
await add("notifications", { userId: member.id, type: "gratitude", title: `${teacher.name} sent you gratitude`, body: "Thank you for planting onions with my kids.", link: "/profile?tab=gratitude", actorId: teacher.id, createdAt: ago(20) });

// ── Work, tools, quests ─────────────────────────────────────────────────────
const bounty = await add("bounties", { sourceType: "call_task", title: BOUNTY.title, body: BOUNTY.words, tier: "small", workStatus: "accepted", approvedBy: admin.id });
await add("bounty_roles", { bountyId: bounty, role: "doer", amount: 120, payStatus: "unfilled" });
await add("bounty_permissions", { userId: admin.id, canAccept: 1, canReverse: 1 });
for (const [name, slug, words, category] of [
  ["Compost Calendar", "compost-calendar", "Tells you when each heap wants turning.", "food-systems"],
  ["Watershed Mapper", "watershed-mapper", "Draws where your rain goes.", "land-management"],
]) {
  const id = await add("regen_tools", { name, slug, websiteUrl: `https://${slug}.example`, shortSummary: words, status: "approved", submittedBy: teacher.id, regions: "[]", integrations: "[]", problemStatements: "[]" });
  await db.query("INSERT INTO regen_tool_category_map (toolId, categoryId) SELECT ?, id FROM regen_tool_categories WHERE slug = ?", [id, category]);
}
for (const [questId, questTitle] of [["quest-0", "Fire"], ["quest-1", "Food Foresting"]]) {
  await add("quest_completions", { userId: member.id, questId, questTitle, artifactType: "link", artifactUrl: "https://seedledger.example/fire", completedAt: ago(30) });
}

// ── Land ────────────────────────────────────────────────────────────────────
const application = (userId, land, status, days) =>
  add("applications", {
    userId, status, projectName: land.name, projectType: "early_stage", location: land.place, vision: land.vision, landStatus: "owned", teamSize: 9,
    teamDescription: "Neighbours who have worked this ground for years.",
    regenerativePractices: "Mulch, hedges, and animals moved every day.",
    governanceApproach: "A circle every new moon; we decide by consent.",
    communityEngagement: "The school comes on Thursdays.",
    timeCommitment: "Ten hours a week between us.",
    fundingNeeds: "Fencing, a well and a small tractor.",
    submittedAt: ago(days), createdAt: ago(days + 2), country: land.place.split(", ")[1],
  });
const running = await application(steward.id, LAND, "approved", 60);
await application(steward.id, NEW_LAND, "approved", 30);
await application(applicant.id, WAITING, "submitted", 3);

const campaign = await add("campaigns", {
  userId: steward.id, applicationId: running, title: LAND.name, projectName: LAND.name, description: LAND.vision, vision: LAND.vision, location: LAND.place,
  status: "active", currency: "USD", totalValue: 21_000, equipmentValue: 6_000, rolesValue: 15_000, durationDays: 90, startedAt: ago(20), publishedAt: ago(20), createdAt: ago(25),
  teamSize: 9, teamDescription: "Nine households.", landStatus: "Owned", landSize: "40 hectares",
});
const tractor = await add("campaign_items", { campaignId: campaign, category: "equipment", kind: "item", capitalType: "material", equipmentName: NEEDS.tool, equipmentQuantity: 1, quantityWanted: 1, estimatedValue: 6_000 });
await add("campaign_items", { campaignId: campaign, category: "role", kind: "role", capitalType: "living", roleTitle: NEEDS.role, roleDescription: "Prune, graft and keep the deer out.", hoursPerWeek: 20, durationMonths: 12, quantityWanted: 20, capacityUnit: "hours_per_week", estimatedValue: 15_000 });
await add("campaign_contributions", {
  campaignId: campaign, campaignItemId: tractor, userId: neighbour.id, contributorName: neighbour.name, contributorEmail: neighbour.email, contributionType: "equipment",
  title: "My old two-wheel tractor", description: "It runs. It wants a new belt before spring.", equipmentName: NEEDS.tool, equipmentQuantity: 1, estimatedValue: 5_500, status: "pending", submittedAt: ago(2),
});

// ── What the back office reads ──────────────────────────────────────────────
await add("alliance_applications", { userId: baker.id, contactName: baker.name, contactEmail: baker.email, organizationName: "Riverkeepers Guild", roles: JSON.stringify(["education"]), scope: "local", location: "Porto, Portugal", supportDescription: "We walk the river with schools and fix what we find.", status: "submitted", submittedAt: ago(4) });
await add("general_inquiries", { pathType: "live", email: teacher.email, fullName: teacher.name, additionalNotes: "Looking for a place with a school nearby.", status: "new", createdAt: ago(5) });
await add("investor_inquiries", { fullName: baker.name, email: baker.email, status: "new", motivations: "I would like my savings to grow trees.", createdAt: ago(6) });
await add("letter_of_intent", { userId: neighbour.id, fullName: neighbour.name, email: neighbour.email, pledgeAmount: 2_000, investorType: "individual", motivations: "For the chestnuts.", submittedAt: ago(8) });
await add("seeds_claims", { seedsAccount: CLAIM.account, email: CLAIM.email, originalUsdTotal: 120, claimedUsdAmount: 120, regenAmount: 1200, baseWalletAddress: `0x${"0".repeat(39)}1`, status: "pending", createdAt: ago(3) });
await add("events", { title: EVENT.title, description: "Swales, springs and what the rain does in between.", type: "open", startTime: ahead(12), endTime: new Date(ahead(12).getTime() + 2 * 3_600_000), status: "upcoming" });
await add("recordings", { riversideId: "walk-recording-1", title: "Water on the land, the recording", sessionDate: ago(15), durationSeconds: 5400, aiSummary: "Three farms on what they learned from a wet winter.", createdAt: ago(14) });
await add("roleHolders", { roleSlug: "gardener", roleTitle: "Gardener", userId: teacher.id, isActive: 1 });
await add("newsletter_subscribers", { email: baker.email, name: baker.name, source: "homepage" });
await add("ship_dataset_offers", { orgName: "Springs of the North", contactName: teacher.name, email: teacher.email, description: "Two hundred springs, checked by hand.", approxCount: 200 });

const [[{ n: people }]] = await db.query("SELECT COUNT(*) AS n FROM users WHERE email LIKE '%@meadow.example'");
await db.end();
console.log(`${people} invented people are home, with their threads, work, land and letters.`);

/** Ines, who runs the back office: every tab, an approval and the letter it sends, events, claims, offers. */
import { PEOPLE } from "./people.mjs";
import { BOUNTY, CLAIM, EVENT, LAND, NEEDS, WAITING } from "./story.mjs";
import { BASE } from "./settings.mjs";
import { arrive } from "./walker.mjs";

/** Every tab, with something on it that the seed put there (or the tab's own title where it lists nothing). */
const TABS = [
  ["overview", "Overview", "Recent Project Applications"],
  ["applications", "Applications", WAITING.name],
  ["inquiries", "Inquiries", "Live in Land"],
  ["alliance", "Alliance", "Riverkeepers Guild"],
  ["roles", "Player accounts", PEOPLE.baker.name],
  ["citizenship-tiers", "Citizenship Tiers", /Co-?creator/i],
  ["investors", "Investors", "Investor Inquiries"],
  ["loi", "LOIs", PEOPLE.neighbour.name],
  ["crowdpooling", "Crowd Pooling", LAND.name],
  ["seeds-claims", "SEEDS Claims", CLAIM.account],
  ["events", "Events", EVENT.title],
  ["recordings", "Recordings", "Water on the land, the recording"],
  ["role-holders", "Role Holders", "Role Holders"],
  ["call-tasks", "Tasks", BOUNTY.title],
  ["edited-cuts", "Edited Cuts", "Edited cuts"],
  ["outbound", "Outbound", "Outbound"],
  ["banners", "Banners", /banner/i],
  ["images", "Image studio", "Image Studio"],
  ["widgets", "Widgets", "Embeddable Widgets"],
  ["custom-games", "Custom Games", "Custom Game Applications"],
  ["analytics", "Analytics", "Behavior analytics"],
  ["audit-log", "Audit Log", "Audit Log"],
  ["settings", "Settings", "Settings"],
];

const PAGES = [
  ["/admin/calls", "Call intelligence"],
  ["/admin/funding", "Funding Pipeline"],
  ["/admin/builders-pool", "The $ReGen builders' pool"],
  ["/admin/governance-forks", "Governance Forks"],
  ["/admin/moderation", "Forum Moderation"],
  ["/admin/ship", "ReGen Ship admin"],
  ["/admin/voice-rules", "Voice rules"],
  ["/admin-create", "The Harvest"],
];

export default async function admin(screen) {
  const ines = await arrive({ walk: "admin", screen, openId: PEOPLE.admin.openId });
  const { page } = ines;

  await ines.step("Opens the back office", "what needs her today", async () => {
    await ines.open("/admin");
    await ines.sees(ines.heading("Needs you today"));
  }, { whole: true });

  for (const [value, label, seen] of TABS) {
    await ines.step(`Opens the ${label} tab`, typeof seen === "string" ? `"${seen}"` : "what it lists", async () => {
      if (value === "overview") {
        // It is the tab she is on.
      } else if (ines.onPhone) {
        await ines.press(ines.button("Open admin menu"), "the admin menu");
        await ines.press(ines.dialog("Admin").getByRole("button", { name: label, exact: true }), label);
      } else {
        await ines.press(page.locator("aside").getByRole("button", { name: label, exact: true }), label);
      }
      if (value !== "overview") await page.waitForURL((url) => url.searchParams.get("tab") === value);
      await ines.sees(page.locator("main, [role=tabpanel]").getByText(seen), typeof seen === "string" ? `"${seen}"` : "what it lists");
    }, { whole: true });
  }

  for (const [address, title] of PAGES) {
    await ines.step(`Opens ${address}`, `"${title}"`, async () => {
      await ines.open(address);
      await ines.sees(page.getByRole("heading", { name: title, exact: true }), title);
    }, { whole: true });
  }

  const reviewing = await ines.step("Opens the application that is waiting", "the project's own words, and a place to answer", async () => {
    await ines.open("/admin/applications");
    await ines.press(page.getByRole("tab", { name: /Submitted/ }), "Submitted");
    const card = page.locator("div").filter({ hasText: WAITING.name }).filter({ has: ines.button("Review", { exact: true }) }).last();
    await ines.press(card.getByRole("button", { name: "Review", exact: true }), "Review");
    await ines.sees(ines.dialog().getByText(WAITING.name), "the project's name");
  });

  const approved = await ines.step("Approves it with a few words", "a word that the answer is saved", async () => {
    const sheet = ines.dialog();
    await ines.press(sheet.getByRole("combobox", { name: "Decision" }), "Decision");
    await ines.press(page.getByRole("option", { name: "Approve", exact: true }), "Approve");
    await ines.writes(sheet.getByRole("textbox", { name: "Comments for the applicant" }), "Welcome. The harbour and the meadow belong together, and so do your two groups.");
    await ines.press(sheet.getByRole("button", { name: "Save review" }), "Save review");
    await ines.sees(/Review saved/, "Review saved");
  }, { after: reviewing });

  await ines.step("Reads the letter the approval sent", "a welcome with the project's name, in the applicant's inbox", async () => {
    const letter = await ines.letterTo(PEOPLE.applicant.email, /./);
    await ines.reads(letter);
    await ines.sees(page.getByText(WAITING.name), "the project's name");
  }, { after: reviewing, whole: true });
  void approved;

  await ines.step("Looks at the pause cards under the events", "whether each series is running, and its button", async () => {
    await ines.open("/admin?tab=events");
    const card = page.getByText("Open Access sessions", { exact: true });
    await ines.sees(card, "Open Access sessions");
    await card.first().scrollIntoViewIfNeeded();
    await ines.sees(ines.button(/^(Pause|Resume) Open Access/), "its button");
  }, { whole: true });

  await ines.step("Opens a SEEDS claim", "the answers, with ways to approve or deny", async () => {
    await ines.open("/admin?tab=seeds-claims");
    await ines.press(ines.button(new RegExp(CLAIM.account)), CLAIM.account);
    await ines.sees(ines.button("Approve", { exact: true }), "Approve");
    await ines.sees(ines.button("Deny", { exact: true }), "Deny");
  }, { whole: true });

  await ines.step("Looks at the offers a project has received", "each offer under the need it answers", async () => {
    await ines.open("/campaigns");
    await ines.press(ines.link(new RegExp(LAND.name)).or(ines.button(new RegExp(LAND.name))), LAND.name);
    await page.waitForURL((url) => url.pathname.startsWith("/project/"));
    await page.locator("#claims").scrollIntoViewIfNeeded();
    await ines.sees(page.locator("#claims").getByText(NEEDS.offerer), "who offered");
  }, { whole: true });

  const banned = await ines.step("Bans somebody", "their name on the list, and a kind sentence where they try to write", async () => {
    await ines.open("/admin/moderation");
    await ines.press(ines.button(/^Banned Users/), "Banned Users");
    await ines.writes(page.getByPlaceholder("User ID"), String(PEOPLE.neighbour.id));
    await ines.writes(page.getByPlaceholder("Reason for ban"), "Only for this walk");
    await ines.press(ines.button("Ban User", { exact: true }), "Ban User");
    await ines.sees(ines.button("Unban"), "Unban");
    const lena = (await arrive({ walk: "admin", screen, openId: PEOPLE.neighbour.openId })).page;
    await lena.goto(`${BASE}/messages`);
    await lena.getByText(PEOPLE.member.name).filter({ visible: true }).first().click();
    await lena.getByPlaceholder(/^Write a message/).fill("Hello?");
    await lena.getByRole("button", { name: "Send", exact: true }).click();
    await lena.getByText(/^Your account can't write to other members right now/).waitFor().catch(() => { throw new Error("the banned person could write, or was not told why they can't"); });
  });

  await ines.step("Lifts the ban", "nobody on the list", async () => {
    await ines.press(ines.button("Unban"), "Unban");
    await ines.sees("No banned users");
  }, { after: banned });

  return ines;
}

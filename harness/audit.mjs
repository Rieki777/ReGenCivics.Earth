/**
 * `pnpm ui:audit`: the readability checks (harness/audit-checks.mjs) on
 * harness stories, at desktop and phone widths, in the theme the app uses.
 *
 *   node harness/audit.mjs story-a story-b ...     (no names: every story)
 *
 * On a busy computer, let GitHub run it: .github/workflows/ui-audit.yml.
 *
 * For the running app, route by route, use `pnpm ui:audit:live`
 * (harness/audit-live.mjs). The loop that grows the checks is in CLAUDE.md.
 * Exits non-zero when anything fails, so it can gate a change; the
 * `audit-selftest` story is meant to fail (it proves each check still bites)
 * and only runs when named.
 */
import { createServer } from "vite";
import { chromium } from "playwright";
import { fileURLToPath } from "url";
import path from "path";
import fs from "fs";
import { missingPictures, revealAll, runFocusChecks, runFocusReturnChecks, runKeyChecks, runPageChecks, watchPictures } from "./audit-checks.mjs";
import { outsideContacts, watchOutsideHosts } from "./outside-hosts.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const SHOTS = path.join(here, "shots");
// AUDIT_WIDTHS="320 360 390 1280" measures at those widths instead: under
// 768 as a touch phone (844 tall), from 768 as a computer (900 tall).
const VIEWPORTS = process.env.AUDIT_WIDTHS?.trim()
  ? process.env.AUDIT_WIDTHS.trim().split(/[\s,]+/).map(Number).filter((w) => w > 0).map((width) => width < 768
    ? { name: width === 390 ? "mobile" : `phone-${width}`, width, height: 844, touch: true }
    : { name: width === 1280 ? "desktop" : `desktop-${width}`, width, height: 900 })
  : [
    { name: "desktop", width: 1280, height: 900 },
    // A touch phone, so pointer-coarse styles (the 44px sizing) apply as on a real one.
    { name: "mobile", width: 390, height: 844, touch: true },
  ];
// Keyboard focus is checked once, at the first computer width.
const FOCUS_VP = VIEWPORTS.find((v) => !v.touch);
const ROOT = "[data-harness-story]";
// How long a story may take to load. Other worktrees' typechecks can pin this
// machine's CPU, and a 30 second load limit then failed every story with
// nothing wrong in it (2026-10-20). AUDIT_LOAD_MS changes it.
const LOAD_MS = Number(process.env.AUDIT_LOAD_MS ?? 120_000);

const storySrc = fs.readFileSync(path.join(here, "stories.tsx"), "utf8");
const block = storySrc.split("export const STORIES")[1] ?? "";
const keys = [...block.matchAll(/^\s{2}"([^"]+)":\s*\{/gm)].map((m) => m[1]);
const wanted = process.argv.slice(2);
// A name that matches no story used to run nothing and say "No findings".
const unknown = wanted.filter((w) => !keys.includes(w));
if (unknown.length) {
  console.error(`No story called ${unknown.map((n) => `"${n}"`).join(", ")}. The stories are in harness/stories.tsx.`);
  process.exit(2);
}
// AUDIT_PART=3/8 takes every eighth story from the third, so eight machines share a full run.
const [part, parts] = (process.env.AUDIT_PART || "1/1").split("/").map(Number);
const stories = keys
  .filter((k) => (wanted.length ? wanted.includes(k) : k !== "audit-selftest"))
  .filter((_, i) => i % parts === part - 1);

/** Type an address into a sign-in dialog and send it. */
async function askForLink(page, label, email) {
  const field = page.getByRole("textbox", { name: label });
  await field.fill(email);
  await field.press("Enter");
}

/**
 * A letter sits in a sandboxed frame, which no check looks into and which
 * Chrome draws only once it is on screen: the first pictures showed an empty
 * white box. So read the words in it, on a page tall enough to show it whole.
 */
const showLetter = (words, title = "The letter as people will read it") => async (page) => {
  await page.frameLocator(`iframe[title="${title}"]`).getByText(words).waitFor();
  const { width } = page.viewportSize();
  await page.setViewportSize({ width, height: await page.evaluate(() => document.documentElement.scrollHeight) });
  await page.waitForTimeout(500);
};

/**
 * A letter's one button promises the dates in your own time with the calendar
 * beside them, so both are on the first screen, above the bottom bar of a
 * short phone, and can be SEEN. Two misses taught this. The page stopped at a
 * list drawn before the vote above it. And on a slow phone it opened on an
 * empty dark screen: the dates were in place at opacity 0, which a check of
 * positions passes (reveal.test.tsx). Hence SLOWED below.
 */
const opensAt = (id, story) => async (page) => {
  const { width, height } = page.viewportSize();
  const section = page.locator(`#${id}`);
  await section.waitFor({ state: "attached", timeout: 60_000 });
  const seen = await section.evaluate(async (el) => {
    const shown = () => {
      for (let node = el; node; node = node.parentElement) if (Number(getComputedStyle(node).opacity) < 0.99) return false;
      return true;
    };
    for (let i = 0; i < 60 && !shown(); i++) await new Promise((r) => setTimeout(r, 100));
    return shown();
  });
  await page.screenshot({ path: path.join(SHOTS, `${story}.arrival.${width < 768 ? "mobile" : "desktop"}.png`) });
  if (!seen) throw new Error(`#${id} is there and stays invisible`);
  const bottom = width < 768 ? 599 : height - 80;
  // A row opens with its date, so the first 40px of the first one hold it.
  for (const [what, el] of [["calendar button", section.getByRole("link", { name: "Google Calendar" })], ["first date", section.getByRole("listitem").first()]]) {
    const box = await el.boundingBox();
    if (!box || box.y < 0 || box.y + 40 > bottom) throw new Error(`the ${what} is not on the screen the letter's button opens: ${JSON.stringify(box)}`);
  }
};
/** Stories opened as a slow phone opens them: how many times slower than this machine. */
const SLOWED = { "season-schedule-from-letter": 4, "interop-from-letter": 4 };

/** Story-specific steps before measuring (e.g. try to send so the errors show). */
const BEFORE = {
  "email-preferences-not-saved": async (page) => {
    await page.getByRole("button", { name: /^Event reminders/ }).click();
    await page.getByRole("alert").waitFor();
  },
  "page-no-signal": async (page) => {
    await page.getByRole("button", { name: "Open this page" }).click();
    await page.getByText("There is still no answer from the site.").waitFor();
  },
  "apply-came-together": async (page) => {
    await page.getByRole("button", { name: "Save Draft" }).click();
    await page.getByRole("alert").filter({ hasText: "both are in the box" }).waitFor();
  },
  "apply-not-sent": async (page) => {
    await page.getByRole("button", { name: "Submit Application" }).click();
    await page.getByRole("alert").waitFor();
  },
  // Bringing Season 2 back (ADR-97): a time the admin sets, on an evening that
  // clashes with another call, with the second date skipped.
  "admin-sessions-back-by-hand": async (page) => {
    await page.getByLabel("Weekly time").selectOption("hand");
    await page.getByLabel("First date").fill("2027-01-06");
    await page.getByLabel("Pacific hour").selectOption("12");
    await page.getByRole("button", { name: /^Skip Wed, Jan 13/ }).click();
    await page.getByText("Same time as ReGen Civics Open Access Session").waitFor();
  },
  "admin-sessions-back-no-date": async (page) => {
    await page.getByLabel("First date").fill("");
    await page.getByText("Pick the first date.").waitFor();
  },
  "season-schedule-from-letter": opensAt("weeks", "season-schedule-from-letter"),
  "interop-from-letter": opensAt("sessions", "interop-from-letter"),
  "admin-return-letter": showLetter("Wednesday, March 17 at 10:00 AM PDT"),
  "admin-circle-return-letter": showLetter("The Circle is back"),
  "admin-return-letter-again": showLetter("These dates replace the ones in our letter of January 15.", "The letter for people who had an earlier one"),
  "admin-return-letter-old-date": showLetter("These dates replace the ones in our letter of January 15.", "The letter for people who had an earlier one"),
  "admin-pause-asking": async (page) => {
    await page.getByRole("button", { name: "Pause Season 2" }).click();
    await page.getByRole("button", { name: "Yes, pause" }).waitFor();
  },
  "admin-sessions-back-warnings": async (page) => {
    await page.getByLabel("First date").fill("2027-02-13");
    await page.getByText("after the crowdpooling round opens on March 20").waitFor();
    await page.getByRole("button", { name: /^Skip/ }).nth(1).click();
    await page.getByText("a session can land in a week you skipped").waitFor();
  },
  "admin-return-letter-asking": async (page) => {
    await page.getByRole("button", { name: "See who gets it" }).click();
    await page.getByRole("checkbox", { name: /may have asked/ }).check();
    await page.getByRole("button", { name: "Send to 8 people" }).click();
    await page.getByRole("button", { name: "Yes, send it" }).waitFor();
  },
  "messages-search": async (page) => {
    // On a phone the conversation covers the list, and the way back is its arrow.
    const back = page.getByRole("button", { name: "Back to inbox" });
    if (await back.isVisible()) await back.click();
    await page.getByPlaceholder("Search messages").fill("Saturday");
    await page.getByRole("button", { name: /love the jars/ }).waitFor();
  },
  // /messages: the menu with Mute and Report.
  "messages-menu": async (page) => {
    await page.getByRole("button", { name: /^More about your conversation with/ }).click();
    await page.getByRole("menuitem", { name: "Report" }).waitFor();
  },
  // /bounties: the proposal sent blank, so its messages show, and a filter
  // nothing matches.
  "bounties-propose": async (page) => {
    await page.getByRole("button", { name: "Propose a bounty" }).click();
    await page.getByRole("button", { name: "Send for review" }).click();
    await page.waitForTimeout(200);
  },
  "bounties-open-member": async (page) => {
    await page.getByRole("combobox", { name: "Size" }).selectOption("large");
    await page.waitForTimeout(200);
  },
  // Writing a contribution down, after a try with nothing in it.
  "up-contributions": async (page) => {
    await page.getByRole("button", { name: "Write down something you did" }).click();
    await page.getByRole("button", { name: "Add it to my record" }).click();
    await page.getByRole("alert").first().waitFor();
  },
  // Sending one back, after a try without a note, beside one just confirmed.
  "up-confirm-back": async (page) => {
    await page.getByRole("button", { name: "Confirm it: Rosa Quispe" }).click();
    await page.getByRole("button", { name: "Send it back: Jonas Lind" }).click();
    await page.getByRole("button", { name: "Send it back", exact: true }).click();
    await page.getByRole("alert").first().waitFor();
  },
  // The SEEDS claim page (ADR-86): what people see after pressing the button.
  "claim-seeds-start": async (page) => {
    await page.getByRole("textbox", { name: "SEEDS Account Name" }).fill("anaribeiro12");
    await page.getByRole("button", { name: "Look Up My Account" }).click();
    await page.getByRole("alert").waitFor();
  },
  "claim-seeds-less": async (page) => {
    await page.getByRole("button", { name: "Continue" }).click();
    await page.waitForTimeout(200);
  },
  "claim-seeds-wallet": async (page) => {
    await page.getByRole("button", { name: "Continue" }).click();
    await page.waitForTimeout(200);
  },
  "claim-seeds-custom-errors": async (page) => {
    await page.getByRole("button", { name: "Continue" }).click();
    await page.waitForTimeout(200);
  },
  "claim-seeds-sent": async (page) => {
    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: "Send for review" }).click();
    await page.getByText("We have your claim").waitFor();
  },
  "admin-seeds-claim": async (page) => {
    await page.getByText("ana@example.org").first().click();
    await page.getByText("Submitted answers").waitFor();
  },
  "admin-seeds-claim-deny": async (page) => {
    await page.getByText("ana@example.org").first().click();
    await page.getByRole("button", { name: "Deny" }).click();
    await page.getByRole("alertdialog").waitFor();
    await page.getByLabel("Message to the claimant (optional)").fill("The balance in your screenshot does not match the account.");
    await page.waitForTimeout(300);
  },
  "admin-seeds-claim-denied": async (page) => {
    await page.getByText("ana@example.org").first().click();
    await page.getByText("Submitted answers").waitFor();
  },
  "ship-crew-list-no-letter": async (page) => {
    await page.getByLabel("Your email").fill("sailor@example.com");
    await page.getByRole("button", { name: "Join the crew list" }).click();
    await page.getByText("didn't go out").waitFor();
  },
  "share-panel": async (page) => {
    await page.getByRole("button", { name: "Share this quest" }).click();
    await page.getByRole("dialog", { name: /^Share / }).waitFor();
    await page.waitForTimeout(400);
  },
  // Phones only: the menu's button isn't there on a computer.
  "sections-menu": async (page) => {
    if (page.viewportSize().width >= 768) return;
    await page.evaluate(() => window.scrollTo({ top: 900, behavior: "instant" }));
    await page.getByRole("button", { name: "Cooperative" }).click();
    await page.getByRole("dialog", { name: "Jump to section" }).waitFor();
    await page.waitForTimeout(300);
  },
  // United Planet's Councils (2026-12-22): the forms people open, with a try
  // to send so the errors show, a private link shown once, and a filled-in
  // Partner letter.
  "up-council-standing": async (page) => {
    await page.getByRole("button", { name: "Change what I wrote" }).click();
    await page.getByRole("textbox", { name: "What you'd bring" }).fill("Short");
    await page.getByRole("button", { name: "Send it" }).click();
    await page.waitForTimeout(200);
  },
  "up-council-recommend": async (page) => {
    await page.getByRole("button", { name: "Recommend someone" }).click();
    await page.getByRole("textbox", { name: "Their name" }).fill("Dr Elif Kaya");
    await page.getByRole("button", { name: "Send it" }).click();
    await page.waitForTimeout(200);
  },
  "up-council-tools": async (page) => {
    await page.getByRole("button", { name: "New link for Mira Nair" }).click();
    await page.getByRole("textbox", { name: "Mira Nair's private link" }).waitFor();
    await page.getByRole("button", { name: "Make their private link" }).click();
    await page.waitForTimeout(200);
  },
  "up-council-invitation": async (page) => {
    await page.getByRole("checkbox", { name: "I am under 30" }).check();
    await page.waitForTimeout(200);
  },
  "up-partner": async (page) => {
    await page.getByRole("button", { name: "Co-hosting its UP Game" }).click();
    await page.getByRole("textbox", { name: "Your name" }).fill("Lena Vogel");
    await page.getByRole("button", { name: "Send the letter" }).click();
    await page.waitForTimeout(200);
  },
  "up-curate-partners": async (page) => {
    await page.getByRole("button", { name: "Change Example Homes's page" }).click();
    await page.getByRole("button", { name: "Add a line" }).click();
    await page.waitForTimeout(200);
  },
  // An editor's words: a save someone else got to first, a piece that is too
  // long, and the versions of a third.
  "up-words": async (page) => {
    await page.getByRole("button", { name: "Earlier versions of Nutritious Food: Its opening paragraph" }).click();
    await page.getByRole("button", { name: "Change Ocean Stewardship: Its opening paragraph" }).click();
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await page.getByText("Nila changed these words while you were writing.", { exact: false }).waitFor();
    await page.getByRole("button", { name: "Write Gender Harmony: Its opening paragraph" }).click();
    await page.getByRole("textbox", { name: "Gender Harmony: Its opening paragraph" }).fill("We found our balance together. ".repeat(12));
    await page.getByRole("button", { name: "Save", exact: true }).first().click();
    await page.getByText("too long for the page.", { exact: false }).waitFor();
  },
  // Editing on the page itself: one piece written over, with its versions open, then the two lists.
  "up-edit-piece": async (page) => {
    await page.locator(".up-quest-telling [data-up-word]").first().click();
    await page.getByRole("textbox").first().fill("We found our way back to the land, and ate well.");
    await page.getByRole("button", { name: "Earlier versions" }).click();
    await page.waitForTimeout(200);
  },
  "up-edit-held": async (page) => {
    await page.locator("h1 [data-up-word]").click();
    await page.getByRole("textbox").first().fill("Places that pay in Stars");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await page.getByText("only an admin writes about Stars", { exact: false }).waitFor();
  },
  "up-edit-list": async (page) => {
    await page.getByRole("button", { name: "Words here" }).click();
    await page.getByRole("heading", { name: "Not showing here just now" }).waitFor();
  },
  "up-edit-latest": async (page) => {
    await page.getByRole("button", { name: "Latest changes" }).click();
    await page.waitForTimeout(200);
  },
  "up-words-pages": async (page) => {
    await page.getByRole("button", { name: "Pages", exact: true }).click();
    await page.waitForTimeout(200);
  },
  "up-words-leagues": async (page) => {
    await page.getByRole("button", { name: "Leagues", exact: true }).click();
    await page.getByRole("searchbox", { name: "Find words" }).fill("air");
    await page.waitForTimeout(200);
  },
  "up-words-money": async (page) => {
    await page.getByRole("button", { name: "Change Community Abundance: Its opening paragraph" }).click();
    // Over 240 characters too, so the note about small phones shows.
    await page.getByRole("textbox", { name: "Community Abundance: Its opening paragraph" }).fill(`Partners shared the expected returns. ${"Every neighbourhood kept a commons. ".repeat(6)}`);
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await page.getByText("Rye checks sentences like this first.", { exact: false }).waitFor();
  },
  "up-words-versions": async (page) => {
    await page.getByRole("searchbox", { name: "Find words" }).fill("nutritious");
    await page.getByRole("button", { name: "Earlier versions of Nutritious Food: Its opening paragraph" }).click();
    await page.getByRole("button", { name: /^Erase the version/ }).first().click();
    await page.getByRole("button", { name: /^Erase for good/ }).waitFor();
  },
  "up-words-retired": async (page) => {
    await page.getByRole("button", { name: "Upgrades", exact: true }).click();
    await page.getByRole("button", { name: /^Earlier versions of .*: Its title$/ }).first().click();
    await page.getByText("Its words now").waitFor();
  },
  "up-words-latest": async (page) => {
    await page.getByRole("button", { name: "Latest changes" }).click();
    await page.waitForTimeout(200);
  },
  "up-curate-archive": async (page) => {
    await page.getByRole("button", { name: "Look at Earth Day, afternoon" }).click();
    await page.getByRole("button", { name: "Add the transcript" }).click();
    await page.waitForTimeout(200);
  },
  // The letter of intent (ADR-78), filled in: typed text in every kind of
  // field, a chosen signer and accreditation answer, and a ticked capital.
  "loi-letter": async (page) => {
    await page.getByRole("textbox", { name: /Your name/ }).fill("Ana Ribeiro");
    await page.getByRole("textbox", { name: /Email/ }).fill("ana@seedcommons.org");
    await page.getByRole("radio", { name: "A land project" }).check();
    await page.getByRole("textbox", { name: /Amount you'd commit/ }).fill("50000");
    await page.getByRole("radio", { name: "Not sure" }).check();
    await page.getByRole("checkbox", { name: "Living" }).check();
    await page.waitForTimeout(200);
  },
  "alliance-apply-tools": async (page) => {
    await page.getByRole("button", { name: /Send my application/ }).click();
    await page.waitForTimeout(200);
  },
  // Week 3 (2026-10-14): the states people reach by tapping, not on arrival.
  "week3-checkin": async (page) => {
    await page.getByRole("button", { name: "Change project" }).click();
    await page.getByRole("button", { name: /Not on the list\? Add your project/ }).click();
    await page.getByRole("textbox", { name: "Project name" }).fill("Hill Farm");
    await page.waitForTimeout(200);
  },
  "week3-checkin-host": async (page) => {
    await page.getByText("Facilitators: link, merge and hide cards").click();
    await page.waitForTimeout(200);
  },
  "week3-prompt": async (page) => {
    await page.getByRole("textbox", { name: /Just for you/ }).fill("I feel stretched because I need");
    await page.getByRole("button", { name: "Ease", exact: true }).click();
    await page.waitForTimeout(200);
  },
  "week3-needs-meet": async (page) => {
    await page.getByRole("article", { name: /Vitality/ }).getByRole("button", { name: /A market/ }).click();
    await page.waitForTimeout(200);
  },
  // Week 4 (2026-10-21): the add forms and the card's text, reached by tapping.
  // The board says "role", never "seat" (93dbbc9a), so these steps look for
  // the role labels; with the seat labels they found nothing and the story
  // could not run (2026-12-17).
  "week4-seats": async (page) => {
    await page.getByRole("button", { name: /Add a role for Vitality/ }).click();
    const name = page.getByRole("textbox", { name: "Role name" });
    await name.fill("Seed saver");
    // Enter (the phone's Next) moves on and never saves a half-written role.
    await name.press("Enter");
    const at = await page.evaluate(() => document.activeElement?.tagName);
    if (at !== "SELECT") throw new Error(`Enter on Role name moved focus to ${at}, not the circle select`);
    if (!(await name.isVisible())) throw new Error("Enter on Role name closed the form");
    await page.getByRole("textbox", { name: "What it works toward" }).fill("Seeds for every bed");
    await page.getByRole("button", { name: "Someone on our team holds it" }).click();
    // A half-written role survives leaving the stage and coming back (week3/drafts.ts).
    await page.locator(".sb-rail-btn").nth(6).click();
    await page.waitForTimeout(200);
    await page.locator(".sb-rail-btn").nth(7).click();
    await page.waitForTimeout(300);
    const kept = await page.getByRole("textbox", { name: "Role name" }).inputValue().catch(() => "");
    const aim = await page.getByRole("textbox", { name: "What it works toward" }).inputValue().catch(() => "");
    if (kept !== "Seed saver" || aim !== "Seeds for every bed") throw new Error(`the role's words were lost on a stage change ("${kept}", "${aim}")`);
    if ((await page.locator("form.sb-card-form[data-unsaved]").count()) !== 1) throw new Error("the unsaved role form isn't marked, so the room would move away from it");
    await page.waitForTimeout(200);
  },
  "week4-quests": async (page) => {
    await page.getByRole("button", { name: "Add a quest" }).click();
    const quest = page.getByRole("textbox", { name: "The quest" });
    await quest.fill("Plant the hedge");
    // Enter moves to the human need it grows; it never tags the quest to the first one by itself.
    await quest.press("Enter");
    const at = await page.evaluate(() => document.activeElement?.tagName);
    if (at !== "SELECT") throw new Error(`Enter on the quest moved focus to ${at}, not the human need select`);
    await page.waitForTimeout(200);
  },
  "week4-pending": async (page) => {
    await page.getByRole("button", { name: "Start without Week 3" }).click();
    // Lupine Hollow has no human needs yet, so the stage opens on where to name them.
    await page.getByText(/Name your project's human needs first/).waitFor({ timeout: 5_000 });
  },
  "week4-needs": async (page) => {
    await page.getByRole("button", { name: "Add a human need of your own" }).click();
    await page.getByRole("textbox", { name: "The human need" }).fill("Wisdom");
    await page.waitForTimeout(200);
  },
  "week4-decide": async (page) => {
    await page.getByRole("button", { name: /Add what a circle decides: Food & Fertility/ }).click();
    await page.waitForTimeout(200);
  },
  // Village profile (ADR-77): a steward writing their own words, and the purpose with its word count.
  "village-profile-editing": async (page) => {
    await page.getByRole("listitem").filter({ hasText: "Its tagline" }).getByRole("button", { name: "Write your own" }).click();
    await page.getByRole("textbox", { name: "Its tagline" }).fill("Twelve families living well on healed land");
    await page.getByRole("listitem").filter({ hasText: "Your governing purpose" }).getByRole("button", { name: "Write your own" }).click();
    await page.waitForTimeout(200);
  },
  // The name is the steward's own words, so taking it out asks first.
  "village-profile-take-out": async (page) => {
    await page.getByRole("listitem").filter({ hasText: "Your village's name" }).getByRole("button", { name: "Take it out" }).click();
    await page.getByText("Take this out for good?").waitFor({ timeout: 5_000 });
  },
  "admin-village-profiles": async (page) => {
    await page.getByRole("button", { name: "See every project's profile" }).click();
    await page.getByRole("table").waitFor({ timeout: 5_000 });
  },
  "week4-built": async (page) => {
    await page.getByText("Show what's in it").first().click();
    await page.waitForTimeout(200);
  },
  "week3-tellus": async (page) => {
    await page.getByRole("textbox", { name: /What do you want to dig into/ }).fill("How to price a membership so nobody is priced out");
    await page.getByRole("checkbox", { name: /Share this with the cohort/ }).check();
    await page.waitForTimeout(200);
  },
  "profile-weekly-sessions": async (page) => {
    await page.getByRole("button", { name: /Week 2:/ }).click();
    await page.waitForTimeout(200);
  },
  "profile-guest-claim": async (page) => {
    await page.locator("[data-sonner-toast]").first().waitFor({ timeout: 5_000 });
  },
  // The progress map (2026-10-20): Enter and Space open a landmark, and a tap
  // beside one, inside its 44px disc, opens it too. On a phone the Trailhead
  // is drawn 23px wide, so 16px left of its centre is off the picture.
  "progress-map": async (page) => {
    const opened = page.getByTestId("map-opened");
    await page.getByRole("button", { name: /^Seed Vault/ }).focus();
    await page.keyboard.press("Enter");
    if (!/Seed Vault/.test(await opened.innerText())) throw new Error("Enter on a landmark didn't open it");
    await page.getByRole("button", { name: /^Gathering Grove/ }).focus();
    await page.keyboard.press(" ");
    if (!/Gathering Grove/.test(await opened.innerText())) throw new Error("Space on a landmark didn't open it");
    const map = page.locator("[data-harness-story] svg").first();
    await map.scrollIntoViewIfNeeded();
    const box = await map.boundingBox();
    const s = Math.min(box.width / 1200, box.height / 800);
    const x = box.x + (box.width - 1200 * s) / 2 + 150 * s - 16;
    const y = box.y + (box.height - 800 * s) / 2 + 650 * s;
    if (await page.evaluate(() => matchMedia("(pointer: coarse)").matches)) await page.touchscreen.tap(x, y);
    else await page.mouse.click(x, y);
    if (!/Trailhead/.test(await opened.innerText())) throw new Error("a tap 16px beside the Trailhead, inside its disc, didn't open it");
    await page.waitForTimeout(200);
  },
  "progress-map-open": async (page) => {
    await page.getByRole("button", { name: /^The Great Terrace/ }).focus();
    await page.keyboard.press("Enter");
    await page.waitForTimeout(200);
    const at = await page.evaluate(() => document.activeElement?.getAttribute("aria-label") ?? document.activeElement?.tagName);
    if (!/^The Great Terrace/.test(at ?? "")) throw new Error(`Enter on a landmark left focus on ${at}, not its card`);
    await page.keyboard.press("Tab");
    const next = await page.evaluate(() => document.activeElement?.getAttribute("aria-label"));
    if (next !== "Close detail") throw new Error(`Tab from the card went to ${next}, not its Close`);
  },
  "admin-session-export": async (page) => {
    await page.getByRole("button", { name: /See each week's summary/ }).click();
    await page.getByTestId("export-week").first().waitFor({ timeout: 5_000 });
    await page.evaluate(() => document.querySelectorAll("details").forEach((d) => { d.open = true; }));
    await page.waitForTimeout(200);
  },
  // Bioregion pickers (2026-10-21): their lists open in a popover outside the
  // story, which the page checks now measure too.
  "bioregion-picker": async (page) => {
    await page.locator("[data-harness-story] button[aria-expanded]").first().click();
    const search = page.getByRole("combobox", { name: "Search bioregions" });
    await search.waitFor({ timeout: 5_000 });
    // The second row highlighted, with its realm note, and the chosen row checked.
    await search.press("ArrowDown");
    await page.waitForTimeout(200);
  },
  // /schedule's "Hear when dates return", sent: the form gives way to a line.
  "schedule-paused-sent": async (page) => {
    await page.getByRole("textbox", { name: "Your email" }).fill("ana@example.org");
    await page.getByRole("button", { name: "Email me" }).click();
    await page.getByText("Check your email for a link to confirm.").waitFor({ timeout: 5_000 });
  },
  // The 13 weeks opened, with the dates of those that ran.
  "seasons-page": async (page) => {
    await page.getByRole("button", { name: /The 13 weeks of the Design Season/ }).click();
    await page.waitForTimeout(400);
  },
  "bioregion-multi-picker": async (page) => {
    await page.getByRole("button", { name: /Add a bioregion/ }).click();
    await page.getByRole("combobox", { name: "Search bioregions" }).waitFor({ timeout: 5_000 });
    await page.waitForTimeout(200);
  },
  // Windows measured open (review of PR 283, 2026-12-23).
  "site-search-open": async (page) => {
    await page.evaluate(() => window.dispatchEvent(new Event("open-command-palette")));
    await page.getByRole("dialog", { name: "Site search" }).waitFor({ timeout: 5_000 });
    await page.getByPlaceholder(/Search pages/).fill("land");
    await page.waitForTimeout(600);
  },
  "calculator-weights-open": async (page) => {
    await page.getByRole("button", { name: /View Current Weights/ }).click();
    await page.getByRole("dialog").waitFor({ timeout: 5_000 });
    await page.waitForTimeout(600);
  },
  "suggest-upgrades-open": async (page) => {
    await page.getByRole("button", { name: /Suggest Upgrades to the Tool/ }).click();
    await page.getByRole("dialog").waitFor({ timeout: 5_000 });
    await page.waitForTimeout(600);
  },
  // A reply's flag menu, open: on a phone it ran off the reply's card, which
  // cut both of its choices (review of PR 301, 2026-12-23).
  // Since 2026-12-23 flagging lives in a reply's More menu, with words.
  // The cookie question comes up after a moment and waits for an answer.
  "fund-first-screen": async (page) => {
    await page.getByRole("dialog", { name: "Cookie consent" }).waitFor({ timeout: 10_000 });
    await page.waitForTimeout(500);
  },
  "fund-first-screen-signed-in": async (page) => {
    await page.getByRole("dialog", { name: "Cookie consent" }).waitFor({ timeout: 10_000 });
    await page.waitForTimeout(500);
  },
  "community-reply-flag": async (page) => {
    await page.getByRole("button", { name: "More actions for this reply" }).first().click();
    await page.getByRole("menuitem", { name: /Hard stop/ }).waitFor({ timeout: 5_000 });
    await page.waitForTimeout(300);
  },
  "community-delete-thread": async (page) => {
    // Delete is in the thread's More menu.
    const more = page.getByRole("button", { name: "More actions for this thread" });
    await more.waitFor({ timeout: 10_000 }).catch(async () => {
      throw new Error(`no More button; the story reads: ${(await page.locator(ROOT).innerText()).replace(/\s+/g, " ").slice(0, 300)}`);
    });
    await more.focus();
    await page.keyboard.press("Enter");
    await page.getByRole("menuitem", { name: /Delete this thread/ }).click();
    await page.getByRole("dialog", { name: /Delete Thread\?/ }).waitFor({ timeout: 5_000 });
    await page.waitForTimeout(400);
  },
  // Sign-in (2026-12-23): what follows "Send login link", in the dialog and on
  // the page behind it.
  "sign-in-sent": async (page) => {
    await askForLink(page, "Email address", "ana@example.org");
    await page.getByText("Check your email!").waitFor({ timeout: 5_000 });
  },
  "sign-in-on-its-way": async (page) => {
    await askForLink(page, "Email address", "ana.luisa.de-la-fuente-y-montenegro@regenerative-farmers-cooperative.example.org");
    await page.getByText("Check your email!").waitFor({ timeout: 5_000 });
    await page.getByRole("button", { name: "Close" }).click();
    await page.getByRole("dialog").waitFor({ state: "detached", timeout: 5_000 });
    const at = await page.evaluate(() => document.activeElement?.textContent);
    if (at !== "Use another email") throw new Error(`closing the dialog left focus on ${at}, not the way on`);
  },
  "sign-in-email-wait": async (page) => {
    await askForLink(page, "Email address", "ana@example.org");
    await page.getByRole("alert").waitFor({ timeout: 5_000 });
  },
  // The dialog has to be there to be measured.
  "up-signin-dialog": async (page) => {
    await page.getByRole("dialog", { name: "Sign in to United Planet" }).waitFor({ timeout: 5_000 });
  },
  "up-signin-wait": async (page) => {
    await askForLink(page, "Or get a sign-in link by email", "ana@example.org");
    await page.getByRole("alert").waitFor({ timeout: 5_000 });
  },
  "bioregion-multi-empty": async (page) => {
    await page.getByRole("button", { name: /Add a bioregion/ }).click();
    await page.getByRole("combobox", { name: "Search bioregions" }).fill("Hill Country");
    await page.getByRole("button", { name: /Suggest "Hill Country"/ }).waitFor({ timeout: 5_000 });
    await page.waitForTimeout(200);
  },
};

/**
 * The app runs public pages with <html class="dark"> and admin light (App.tsx
 * ThemeProvider); the story says which it is in (Story.theme, read by
 * main.tsx into data-harness-theme). Miss that taught the class: shared
 * components carry dark: styles, so stories measured without it passed while
 * the live page showed grey fields. Miss that taught reading the story: the
 * theme came from the story's name, so admin-only components in stories not
 * named admin-* were measured dark and failed on fills the admin never shows
 * (2026-12-17).
 */
async function useStoryTheme(page) {
  await page.evaluate(() => {
    const theme = document.querySelector("[data-harness-story]")?.getAttribute("data-harness-theme");
    document.documentElement.classList.toggle("dark", theme !== "light");
  });
}

fs.mkdirSync(SHOTS, { recursive: true });
const server = await createServer({ configFile: path.join(here, "vite.config.ts"), logLevel: "error" });
await server.listen();
const port = server.config.server.port;
const browser = await chromium.launch();
let total = 0;

for (const story of stories) {
  for (const vp of VIEWPORTS) {
    const page = await browser.newPage({ viewport: { width: vp.width, height: vp.height }, hasTouch: !!vp.touch, isMobile: !!vp.touch });
    try {
    await watchOutsideHosts(page);
    const errors = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    watchPictures(page);
    const slow = async (rate) => (await page.context().newCDPSession(page)).send("Emulation.setCPUThrottlingRate", { rate });
    if (SLOWED[story]) await slow(SLOWED[story]);
    await page.goto(`http://localhost:${port}/?story=${story}`, { waitUntil: "networkidle", timeout: LOAD_MS });
    await page.waitForSelector(`[data-harness-story="${story}"]`, { timeout: LOAD_MS, state: "attached" });
    await useStoryTheme(page);
    await page.waitForTimeout(400);
    // A story that crashed is a readable box of code, and passed. Miss that
    // taught this: the Home menu's story had no music provider, and its crash
    // read fine on a computer (review of PR 298, 2026-12-23).
    const crash = await page.locator("[data-harness-crash]").first().textContent({ timeout: 100 }).catch(() => null);
    if (crash) errors.push(`the story crashed: ${crash.split("\n")[0].slice(0, 160)}`);
    if (!crash && BEFORE[story]) await BEFORE[story](page);
    if (SLOWED[story]) await slow(1);
    await revealAll(page);
    const failures = [...errors.map((e) => `page error: ${e}`), ...(await runPageChecks(page, ROOT))];
    // Keyboard focus is checked once, at desktop width.
    if (vp === FOCUS_VP) failures.push(...(await runFocusChecks(page, ROOT)));
    await page.screenshot({ path: path.join(SHOTS, `${story}.${vp.name}.png`), fullPage: true });
    // And the story's first screen as someone sees it: a full-page picture
    // draws pinned bars at the top of the page, over the harness's own list.
    await page.evaluate((sel) => window.scrollTo({ top: (document.querySelector(sel)?.getBoundingClientRect().top ?? 0) + scrollY, behavior: "instant" }), ROOT);
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(SHOTS, `${story}.${vp.name}.screen.png`) });
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
    // Then the controls that take themselves away, each on a fresh copy of the story.
    if (vp === FOCUS_VP) {
      failures.push(...(await runFocusReturnChecks(page, ROOT, async () => {
        // A form that keeps unsaved words through a reload would come back open (2026-12-23).
        await page.evaluate(() => sessionStorage.clear());
        await page.goto(`http://localhost:${port}/?story=${story}`, { waitUntil: "networkidle", timeout: LOAD_MS });
        await page.waitForSelector(`[data-harness-story="${story}"]`, { timeout: LOAD_MS, state: "attached" });
        await useStoryTheme(page);
        await page.waitForTimeout(400);
        if (BEFORE[story]) await BEFORE[story](page);
      })));
    }
    failures.push(...(await outsideContacts(page)));
    // Last, since a control that takes another's key also acts on it.
    failures.push(...(await runKeyChecks(page, ROOT)));
    failures.push(...(await missingPictures(page)));
    const unique = [...new Set(failures)];
    console.log(`${unique.length ? "✗" : "✓"} ${story} (${vp.name})${unique.length ? `: ${unique.length}` : ""}`);
    for (const f of unique) console.log(`    ${f}`);
    total += unique.length;
    } catch (err) {
      // Playwright says why it waited on the lines after the first.
      const why = String(err).split("\n").map((l) => l.trim()).filter(Boolean).slice(0, 5).join(" | ");
      console.log(`✗ ${story} (${vp.name}): could not run: ${why}`);
      total += 1;
    }
    await page.close();
  }
}

await browser.close();
await server.close();
// The last line says the run finished: the GitHub workflow looks for it.
const counted = `(${stories.length} ${stories.length === 1 ? "story" : "stories"})`;
console.log(total ? `\n${total} finding(s) ${counted}.` : `\nNo findings ${counted}.`);
process.exit(total ? 1 : 0);

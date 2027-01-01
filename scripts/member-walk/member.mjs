/** Mara, a member of some months: posts, thanks, messages, picks up work, votes, applies, signs, shares a tool. */
import { PEOPLE } from "./people.mjs";
import { BOUNTY, THREAD } from "./story.mjs";
import { BASE } from "./settings.mjs";
import { arrive } from "./walker.mjs";

/** Everything a careless cleaner would change on its way. */
const ANSWER = "Saturday works. I'll bring the jars & lids <3";

export default async function member(screen) {
  const mara = await arrive({ walk: "member", screen, openId: PEOPLE.member.openId });
  const { page } = mara;
  const editor = page.locator(".ProseMirror");

  // ── The forum ─────────────────────────────────────────────────────────────
  await mara.step("Opens the home page, signed in", "the site greeting them, with their own things in reach", async () => {
    await mara.open("/");
    if (mara.onPhone) await mara.sees(page.getByRole("link", { name: /^Messages/ }), "their messages");
    else await mara.sees(mara.button("Your profile").or(mara.link("Your profile")), "their profile button");
  }, { whole: true });

  const TITLE = "How we keep the seed library honest";
  const writing = await mara.step("Starts a new thread", "a form with a topic, a title and a place to write", async () => {
    await mara.open("/community/new");
    await mara.sees(mara.heading("Start a Dialogue"));
    await mara.sees(editor, "the place to write");
  }, { whole: true });

  const posted = await mara.step("Writes it, with bold words and a list, and posts it", "the thread, looking the way they wrote it", async () => {
    await mara.press(page.getByRole("combobox").filter({ hasText: "Choose a topic" }), "the topic list");
    await mara.press(page.getByRole("option", { name: "General Discussion" }), "General Discussion");
    await mara.writes(page.getByPlaceholder("Give your thread a clear, descriptive title"), TITLE);
    await mara.types(editor, "We lend seed on trust, and three things keep it going. ");
    await mara.press(mara.button(/^Bold/), "Bold");
    await page.keyboard.type("Label every jar.");
    await mara.press(mara.button(/^Bold/), "Bold");
    await page.keyboard.press("Enter");
    await mara.press(mara.button("Bullet list"), "Bullet list");
    await page.keyboard.type("Write down who grew it");
    await page.keyboard.press("Enter");
    await page.keyboard.type("Bring back a handful");
    await mara.press(mara.button("Post Thread"), "Post Thread");
    await page.waitForURL((url) => /^\/community\/post\/\d+/.test(url.pathname));
    await mara.seesAtOnce(page.getByRole("heading", { level: 1, name: TITLE }), "their thread");
    await mara.sees(page.locator("strong", { hasText: "Label every jar." }), "the bold words");
    await mara.sees(page.locator("li", { hasText: "Bring back a handful" }), "the list");
  }, { after: writing, whole: true });
  void posted;

  const reading = await mara.step("Opens somebody else's thread", "the thread with its replies", async () => {
    await mara.open("/community");
    await mara.press(page.getByRole("link", { name: new RegExp(THREAD.title) }), "the thread");
    await mara.sees(page.getByRole("heading", { level: 1, name: THREAD.title }), "the thread's title");
    await mara.sees(mara.heading(`Replies (${THREAD.replies.length})`), "the replies");
  }, { whole: true });

  await mara.step("Writes a reply", "the reply in the thread, and the place to write empty again", async () => {
    const words = "We tried this last spring and the beans came back true.";
    await mara.types(editor.last(), words);
    await mara.press(page.getByRole("button", { name: "Reply", exact: true }).last(), "Reply");
    await mara.sees("Reply posted!");
    await mara.sees(mara.heading(`Replies (${THREAD.replies.length + 1})`), "one more reply");
    await mara.seesAtOnce(page.locator('[id^="reply-"]', { hasText: words }), "their words");
  }, { after: reading, whole: true });

  await mara.step("Reacts to the thread", "the reaction counted", async () => {
    await mara.press(mara.button(/^Love It/).first(), "Love It");
    await mara.sees(mara.button(/^Love It.*1 reaction/), "one reaction");
  }, { after: reading });

  await mara.step("Sends the writer gratitude", "a word that it was sent", async () => {
    await mara.press(mara.button("Send gratitude").first(), "Gratitude");
    const box = mara.dialog("Send gratitude");
    await mara.writes(box.getByPlaceholder("What are you grateful for?"), "Your notes on saving beans got our whole street planting.");
    await mara.press(box.getByRole("button", { name: "Send", exact: true }), "Send");
    await mara.sees(/^Sent!/, "Sent!");
  }, { after: reading });

  await mara.step("Looks up the writer and opens another of their threads", "that thread", async () => {
    await mara.open("/community");
    await mara.press(page.getByRole("link", { name: new RegExp(THREAD.title) }), "the thread");
    await mara.press(mara.link(PEOPLE.neighbour.name, { exact: true }), PEOPLE.neighbour.name);
    await mara.sees(mara.heading("Recent Posts"));
    await mara.press(mara.link(new RegExp(THREAD.title)), "one of their threads");
    await mara.seesAtOnce(page.getByRole("heading", { level: 1, name: THREAD.title }), "the thread");
  });

  // ── Messages ──────────────────────────────────────────────────────────────
  const inbox = await mara.step("Opens their messages", "the conversation they already have", async () => {
    await mara.open("/messages");
    await mara.sees(PEOPLE.neighbour.name);
  });

  await mara.step("Answers a message", "their answer in the conversation, and the box empty again", async () => {
    await mara.press(page.getByText(PEOPLE.neighbour.name), "the conversation");
    const box = page.getByPlaceholder(/^Write a message/);
    await mara.sees(box, "the place to write");
    await mara.writes(box, ANSWER);
    await mara.inReach(mara.button("Send", { exact: true }), "Send");
    await mara.press(mara.button("Send", { exact: true }), "Send");
    await mara.seesAtOnce(page.getByText(ANSWER, { exact: true }).last(), "the message, exactly as they typed it");
    const height = async (words) => (await page.getByText(words, { exact: true }).last().boundingBox())?.y ?? 0;
    if ((await height("I have the sieve for you. Is Saturday morning good?")) > (await height(ANSWER))) throw new Error("the new message sits above the older one");
    await page.waitForFunction((el) => el.value === "", await box.elementHandle(), { timeout: 5000 }).catch(() => { throw new Error("the box still holds the words after sending"); });
  }, { after: inbox });

  if (mara.onPhone) {
    await mara.step("Turns the phone in the middle of a letter, and looks at the inbox", "their words, still in the box", async () => {
      const box = page.getByPlaceholder(/^Write a message/).filter({ visible: true });
      const words = "Dear Lena, I have been thinking about the seed swap";
      const kept = async (when) => { if ((await box.first().inputValue()) !== words) throw new Error(`the letter was gone ${when}`); };
      await mara.writes(box, words);
      const upright = page.viewportSize();
      await page.setViewportSize({ width: upright.height, height: upright.width });
      await kept("on its side");
      await page.setViewportSize(upright);
      await kept("after turning back");
      await mara.press(mara.button("Back to inbox"), "Back to inbox");
      await mara.press(page.getByText(PEOPLE.neighbour.name), "the conversation");
      await kept("after a look at the inbox");
      await box.fill("");
    }, { after: inbox });
  }

  // The other person, on a screen of her own. What she does here is only there
  // for Mara to meet.
  const lena = (await arrive({ walk: "member", screen, openId: PEOPLE.neighbour.openId })).page;
  const lenaWrites = async (words) => {
    await lena.goto(`${BASE}/messages`);
    await lena.getByText(PEOPLE.member.name).filter({ visible: true }).first().click();
    await lena.getByPlaceholder(/^Write a message/).fill(words);
    await lena.getByRole("button", { name: "Send", exact: true }).click();
  };

  await mara.step("Is written to while they are away, and looks under the bell", "who wrote, and one press to the message", async () => {
    await mara.open("/community");
    await lenaWrites("Bring a coat, the barn is cold.");
    await lena.getByText("Bring a coat, the barn is cold.", { exact: true }).last().waitFor();
    // The bell gives somebody who is reading along five seconds.
    await page.waitForTimeout(7000);
    await mara.open("/community");
    await mara.press(mara.button(/^Notifications, \d+ unread/), "the bell");
    await mara.press(page.getByText(`${PEOPLE.neighbour.name} wrote to you`), `${PEOPLE.neighbour.name} wrote to you`);
    await mara.seesAtOnce(page.getByText("Bring a coat, the barn is cold.", { exact: true }).last(), "the message");
  }, { after: inbox });

  const muted = await mara.step("Mutes that person", "a line that says they can't answer", async () => {
    await mara.press(mara.button(/^More about your conversation with/), "the conversation's menu");
    await mara.press(page.getByRole("menuitem", { name: "Mute this person" }), "Mute this person");
    await mara.seesAtOnce(/^You muted Lena Brandt/, "the line about the mute");
    await lenaWrites("Are you there?");
    await lena.getByText("This person isn't taking messages from you.").waitFor().catch(() => { throw new Error("the muted person was not told kindly that their message can't be sent"); });
  }, { after: inbox });

  await mara.step("Unmutes them", "the line is gone", async () => {
    await mara.press(mara.button(/^More about your conversation with/), "the conversation's menu");
    await mara.press(page.getByRole("menuitem", { name: "Unmute this person" }), "Unmute this person");
    await mara.noLongerSees(/^You muted Lena Brandt/, "the line about the mute");
  }, { after: muted });

  await mara.step("Reports them", "a word that the report arrived", async () => {
    await mara.press(mara.button(/^More about your conversation with/), "the conversation's menu");
    await mara.press(page.getByRole("menuitem", { name: "Report" }), "Report");
    const box = mara.dialog(/^Report Lena Brandt/);
    await mara.press(box.getByText("Something else"), "Something else");
    await mara.writes(box.getByLabel(/^What happened/), "This is a walk, and Lena is lovely.");
    await mara.press(box.getByRole("button", { name: "Send report" }), "Send report");
    await mara.seesAtOnce(/^Thank you\. Your report is with/, "the thanks");
  }, { after: inbox });

  await mara.step("Starts a conversation with someone new", "an open conversation with them", async () => {
    await mara.open("/messages");
    await mara.press(mara.button("New conversation"), "New conversation");
    const box = mara.dialog("New conversation");
    await mara.writes(box.getByPlaceholder(/^Search by display name/), PEOPLE.teacher.name.split(" ")[0]);
    await mara.press(box.getByText(PEOPLE.teacher.name), PEOPLE.teacher.name);
    await mara.press(box.getByRole("button", { name: "Start conversation" }), "Start conversation");
    await mara.sees(page.getByPlaceholder(/^Write a message/), "the place to write");
    await mara.sees(PEOPLE.teacher.name);
  }, { after: inbox });

  await mara.step("Presses Message beside somebody in the directory", "a conversation with that person", async () => {
    await mara.open("/community/members");
    await mara.sees(PEOPLE.baker.name);
    await mara.press(page.locator(`a[href="/messages?userId=${PEOPLE.baker.id}"]`), "Message");
    await mara.sees(page.getByPlaceholder(/^Write a message/), "the place to write");
    await mara.sees(PEOPLE.baker.name);
  }, { whole: true });

  // ── Work and calls ────────────────────────────────────────────────────────
  const board = await mara.step("Opens the bounty board", "work they could take on", async () => {
    await mara.open("/bounties");
    await mara.sees(BOUNTY.title);
  }, { whole: true });

  await mara.step("Takes on a bounty", "a word that it is theirs", async () => {
    await mara.press(mara.button("Claim", { exact: true }).first(), "Claim");
    await mara.sees(/Claimed\. Find it under your Profile/, "the word that it is claimed");
  }, { after: board });

  await mara.step("Votes for a time for the weekly circle", "their hand counted, and still there after a reload", async () => {
    await mara.open("/interop-sessions");
    const card = page.locator("div, li, article").filter({ has: page.getByRole("heading", { level: 3, name: /Wednesdays/ }) }).filter({ has: mara.button("I can make this") }).last();
    await mara.press(card.getByRole("button", { name: "I can make this" }), "I can make this");
    await mara.sees(mara.button("You are in"), "You are in");
    await page.waitForLoadState("networkidle").catch(() => {});
    await page.reload();
    await mara.sees(mara.button("You are in"), "You are in, after a reload");
  }, { whole: true });

  // ── Their own corner ──────────────────────────────────────────────────────
  const tabs = [
    ["Overview", mara.heading(PEOPLE.member.name), "their name"],
    ["Submissions", page.getByText(/No applications yet/), "a word that nothing is sent yet"],
    ["Quests", mara.link(/Rites of Passage/), "the way to the first quests"],
    ["Crews", page.getByText(/No crews yet/), "a word about crews"],
    ["Tasks", page.getByText(BOUNTY.title), "the bounty they took on"],
    ["Gratitude", page.getByText(/planting onions with my kids/), "the thanks they were given"],
    ["Contributions", mara.heading("Your Contributions"), "what they have given"],
    ["Settings", mara.heading("Edit Profile"), "the form to change their profile"],
  ];
  const profile = await mara.step("Opens their profile", "every part of it a press away", async () => {
    await mara.open("/profile");
    await mara.sees(page.getByRole("tablist", { name: "Profile sections" }), "the parts of the profile");
  }, { whole: true });
  for (const [name, seen, words] of tabs) {
    await mara.step(`Opens the ${name} part of their profile`, words, async () => {
      if (name !== "Overview") await mara.press(page.getByRole("tablist", { name: "Profile sections" }).getByRole("tab", { name, exact: true }), name);
      await mara.sees(seen, words);
    }, { after: profile, whole: true });
  }

  await mara.step("Picks what they care about", "a word that it is saved, and the picks kept", async () => {
    await mara.open("/profile?tab=settings");
    const areas = page.locator("#focus-areas");
    await mara.press(areas.getByRole("button", { name: "Water Systems" }), "Water Systems");
    await mara.press(areas.getByRole("button", { name: /^Save/ }), "Save");
    await mara.sees("Focus areas saved");
    await page.reload();
    await mara.sees(areas.getByRole("button", { name: "Water Systems", pressed: true }), "Water Systems, still picked");
  }, { after: profile });

  await mara.step("Changes the name others see", "the new name at the top of their profile", async () => {
    await mara.open("/profile?tab=settings");
    await mara.writes(page.locator("#displayName"), "Mara L.");
    await mara.press(mara.button("Save Profile"), "Save Profile");
    await mara.sees("Profile updated");
    await mara.press(page.getByRole("tab", { name: "Overview", exact: true }), "Overview");
    await mara.seesAtOnce(mara.heading("Mara L."), "the new name");
  }, { after: profile });

  await mara.step("Reads their notifications and clears them", "nothing marked as new", async () => {
    await mara.open("/notifications");
    await mara.sees(mara.heading("Notifications"));
    await mara.sees(/left a reply|replied/i, "a notification about a reply");
    await mara.press(mara.button("Mark all read"), "Mark all read");
  }, { whole: true });

  await mara.step("Chooses a daily summary for replies", "a word that it is saved, and the choice kept", async () => {
    await mara.open("/settings/notifications");
    await mara.sees(mara.heading("Notification settings"));
    const replies = page.getByRole("radiogroup", { name: "When someone replies to you" }).or(page.getByRole("group", { name: "When someone replies to you" }));
    await mara.press(replies.getByRole("radio", { name: "Daily summary" }), "Daily summary");
    await mara.sees("Saved");
    await page.reload();
    await mara.sees(replies.getByRole("radio", { name: "Daily summary", checked: true }), "Daily summary, still chosen");
  }, { whole: true });

  // Held without a signal, a press turned for as long as somebody looked, and nothing said why.
  await mara.step("Changes their mind where there is no signal", "that it waits, and the choice kept once the signal is back", async () => {
    await mara.open("/settings/notifications");
    const now = page.getByRole("radiogroup", { name: "When someone replies to you" }).or(page.getByRole("group", { name: "When someone replies to you" }))
      .getByRole("radio", { name: "Right away" });
    await mara.sees(now, "a choice for right away");
    await page.context().setOffline(true);
    try {
      await mara.press(now, "the choice for right away");
      await mara.sees(/^No signal\. Keep this page open/, "that it waits for the signal");
    } finally {
      await page.context().setOffline(false);
    }
    await mara.sees("Saved");
  });

  // ── Forms that matter ─────────────────────────────────────────────────────
  const PROJECT = "Willow Bend Farm";
  const applying = await mara.step("Starts an application for their land", "the first page of the form", async () => {
    await mara.open("/apply");
    await mara.sees(page.locator("#projectName"), "the project's name");
  }, { whole: true });

  const drafted = await mara.step("Fills in the first page and saves a draft", "a word that the draft is saved", async () => {
    await mara.writes(page.locator("#projectName"), PROJECT);
    await mara.press(page.getByRole("combobox").filter({ hasText: "Select project type" }), "the project type");
    await mara.press(page.getByRole("option", { name: "Early Stage", exact: true }), "Early Stage");
    await mara.writes(page.locator("#location"), "Coimbra, Portugal");
    await mara.writes(page.locator("#vision"), "Twelve hectares of tired pasture turned back into orchard, wetland and shared gardens.");
    await mara.press(mara.button("Save Draft"), "Save Draft");
    await mara.seesAtOnce(/^Draft saved/, "Draft saved");
  }, { after: applying });

  const back = await mara.step("Comes back to the draft later", "their words still there", async () => {
    await page.reload();
    await mara.sees(page.locator("#projectName"), "the project's name");
    const kept = await page.locator("#projectName").inputValue();
    if (kept !== PROJECT) throw new Error(`the project's name came back as "${kept}"`);
  }, { after: drafted });

  const next = async (heading) => {
    await mara.press(mara.button("Next", { exact: true }), "Next");
    await mara.sees(mara.heading(heading), heading);
  };
  const filled = await mara.step("Fills in the rest", "the last page, ready to send", async () => {
    await next("Land & Team");
    await mara.press(page.getByRole("combobox").filter({ hasText: /Select land status|Seeking/ }), "the land status");
    await mara.press(page.getByRole("option", { name: "Leased", exact: true }), "Leased");
    await mara.writes(page.locator("#teamSize"), "4");
    await mara.writes(page.locator("#teamDescription"), "Two growers, a carpenter and a nurse who all live within walking distance.");
    await next("Values & Alignment");
    await mara.writes(page.locator("#regenerativePractices"), "No-dig beds, hedgerows, and grazing moved every day.");
    await mara.writes(page.locator("#governanceApproach"), "We decide by consent in a monthly circle.");
    await mara.writes(page.locator("#communityEngagement"), "Open Saturdays with the school down the road.");
    await next("Commitment & Resources");
    await mara.writes(page.locator("#timeCommitment"), "Ten hours a week between us.");
    await mara.writes(page.locator("#fundingNeeds"), "A well, fencing and a cold store.");
    await next("Additional Information");
  }, { after: back });

  // The form promises 10 MB. The site refused anything over about 1.5 MB for two
  // months, and one applicant told us (2026-12-23).
  const PLAN = { name: "Planting plan.pdf", mimeType: "application/pdf", buffer: Buffer.alloc(3 * 1024 * 1024, "plan ") };
  PLAN.buffer.write("%PDF-1.4\n");
  const planListed = async () => {
    const listed = await mara.sees(mara.link(`View ${PLAN.name}`), "their file in the list");
    await mara.sees("3.0 MB");
    return listed;
  };
  const attached = await mara.step("Adds a planting plan of 3 MB", "the file in the list, with its name and size", async () => {
    await mara.attaches(mara.field("Project Documents"), PLAN, "the field for documents");
    await planListed();
  }, { after: filled, whole: true });

  // Loaded again, the form opens on its first page. Sending waits for this step
  // once a file was added, so a fault here isn't counted again as a fault in sending.
  const returned = await mara.step("Saves the draft and loads the page again", "the draft saved, and the last page a few presses away", async () => {
    await mara.press(mara.button("Save Draft"), "Save Draft");
    await mara.seesAtOnce(/^Draft saved/, "Draft saved");
    await mara.loadsAgain();
    await mara.sees(page.locator("#projectName"), "the project's name");
    for (const heading of ["Land & Team", "Values & Alignment", "Commitment & Resources", "Additional Information"]) await next(heading);
  }, { after: attached });

  await mara.step("Looks for the planting plan and opens it", "the file still in the list, and whole", async () => {
    const address = await (await planListed()).getAttribute("href");
    const kept = await fetch(address).then(async (r) => r.ok && PLAN.buffer.equals(Buffer.from(await r.arrayBuffer())));
    if (!kept) throw new Error("the stored file is not the one they added");
  }, { after: returned, whole: true });

  const sent = await mara.step("Sends the application", "a page that says it arrived", async () => {
    await mara.press(mara.button("Submit Application"), "Submit Application");
    await page.waitForURL((url) => url.pathname === "/apply/success");
    await mara.seesAtOnce(mara.heading("Application submitted"), "Application submitted");
  }, { after: attached ? returned : filled, whole: true });

  await mara.step("Follows the link to their application", "that it was sent, and what happens next", async () => {
    await mara.press(mara.link("See your application"), "See your application");
    await mara.sees(mara.heading("Application Status"));
    await mara.sees(page.locator('[aria-current="step"]', { hasText: "Submitted" }), "that it is submitted");
  }, { after: sent, whole: true });

  const theirs = (url) => url.pathname.startsWith("/api/trpc/") && url.pathname.includes("applications.myApplications");
  const didntLoad = async () => {
    await page.getByText(/^Your application didn't load/).waitFor({ timeout: 20_000 });
    if (await mara.notices(page.getByText("No application yet"), 100)) throw new Error("the page said there is no application");
  };
  await mara.step("Looks again while the answer is lost, and tries once more", "that it didn't load, and then their application", async () => {
    await page.route(theirs, (route) => route.abort("connectionreset"));
    await mara.open("/apply/status");
    // The page asks three times before it gives up.
    await didntLoad();
    await page.unroute(theirs);
    await mara.press(mara.button("Try again"), "Try again");
    await mara.sees(page.locator('[aria-current="step"]', { hasText: "Submitted" }), "that it is submitted");
  }, { after: sent });

  // The phone itself knows here. React Query holds its questions back then, and
  // a page that only asks whether one failed says "No application yet".
  await mara.step("Loses the signal while the page opens, and gets it back", "that it didn't load, and then their application, with nothing pressed", async () => {
    const waiting = [];
    await page.route(theirs, (route) => { waiting.push(route); });
    await mara.open("/apply/status");
    for (let i = 0; i < 100 && !waiting.length; i++) await page.waitForTimeout(100);
    if (!waiting.length) throw new Error("the page never asked for their application");
    await page.context().setOffline(true);
    try {
      await page.unroute(theirs);
      for (const route of waiting) await route.abort("internetdisconnected").catch(() => {});
      await didntLoad();
    } finally {
      await page.context().setOffline(false);
    }
    await mara.sees(page.locator('[aria-current="step"]', { hasText: "Submitted" }), "that it is submitted");
  }, { after: sent });

  await mara.step("Finds the letter about the application", "a copy of the next steps in their inbox", async () => {
    const letter = await mara.letterTo(PEOPLE.member.email, /Application Received/i);
    await mara.reads(letter);
    await mara.sees(page.getByText(PROJECT), "the project's name");
  }, { after: sent, whole: true });

  const loi = await mara.step("Opens the letter of intent", "their name and address already filled in", async () => {
    await mara.open("/loi");
    await mara.sees(page.locator("#loi-amount"), "the amount");
    if (!(await page.locator("#loi-email").inputValue())) throw new Error("the email address was not filled in");
  }, { whole: true });

  await mara.step("Signs a letter of intent for $500", "thanks, with the amount they wrote", async () => {
    await mara.press(page.getByRole("radio", { name: "A person", exact: true }), "A person");
    await mara.writes(page.locator("#loi-amount"), "500");
    await mara.press(page.locator("#loi-consent"), "the consent box");
    await mara.press(mara.button("Sign the letter of intent"), "Sign the letter of intent");
    await mara.seesAtOnce(mara.heading(/^Thank you/), "thanks");
    await mara.sees(/letter of intent for \$500 is signed/, "the amount");
  }, { after: loi, whole: true });

  await mara.step("Opens the map of the first quests, and a quest with the Enter key", "the two they finished marked done, and the quest's window", async () => {
    await mara.open("/quest");
    await mara.press(mara.button("View Rites of Passage Quest Arc"), "View Rites of Passage Quest Arc");
    await mara.sees(page.locator('g[aria-label="Quest 0: Fire, done"]'), "their first quest, marked done");
    await page.locator('g[aria-label="Quest 0: Fire, done"]').focus();
    await page.keyboard.press("Enter");
    await mara.sees(mara.dialog("Quest 0: Fire"), "the quest's window");
  });

  const tool = await mara.step("Shares a tool with the library", "a form to describe it", async () => {
    await mara.open("/tools/submit");
    await mara.writes(page.locator("#tool-submit-url"), "https://seedledger.example/walk");
    await mara.press(mara.button("Analyze"), "Analyze");
    await mara.sees(page.getByPlaceholder(/^One-line description/), "the description field");
  }, { whole: true });

  await mara.step("Describes the tool and sends it", "a word that it will be looked at", async () => {
    await mara.writes(page.getByPlaceholder(/descriptive names are best/), "Seed Ledger");
    await mara.writes(page.getByPlaceholder(/^One-line description/), "Keeps track of who borrowed which seeds and what came back.");
    await mara.press(mara.button("Submit Tool"), "Submit Tool");
    await mara.seesAtOnce(mara.heading("Tool submitted"), "Tool submitted");
  }, { after: tool });

  await mara.step("Looks for tools about growing food", "a shorter list, with something in it", async () => {
    await mara.open("/tools");
    await mara.sees("Compost Calendar");
    await mara.press(mara.button("Food Systems"), "Food Systems");
    await mara.noLongerSees(page.getByText("Watershed Mapper"), "a tool about something else");
    await mara.sees("Compost Calendar");
  }, { whole: true });

  await mara.step("Clears the filter", "every tool again", async () => {
    await mara.press(mara.button(/Clear filters/), "Clear filters");
    await mara.sees("Watershed Mapper");
    await mara.sees("Compost Calendar");
  });

  return mara;
}

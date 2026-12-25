/** Someone who has never been here: the welcome, the paths, a thread, an account, a first quest. */
import { VISITOR } from "./people.mjs";
import { THREAD } from "./story.mjs";
import { arrive } from "./walker.mjs";

export default async function visitor(screen) {
  const noor = await arrive({ walk: "visitor", screen, settled: false });
  const { page } = noor;
  const app = page.locator("#root");
  const tookOver = () => page.locator("#hub-first-paint").waitFor({ state: "detached" });

  await noor.step("Opens the site for the first time", "a welcome that says what this place is", async () => {
    await noor.open("/");
    await noor.sees(noor.dialog("Welcome to ReGen Civics"), "the welcome");
  });

  await noor.step("Closes the welcome", "four paths to choose from", async () => {
    await noor.press(noor.button("Skip, I'm ready"), "Skip, I'm ready");
    await tookOver();
    for (const path of ["/fund", "/land", "/ally", "/play"]) await noor.sees(app.locator(`#main-content a[href="${path}"]`), `the path to ${path}`);
  }, { whole: true });

  await noor.step("Answers the cookie question", "the question goes away", async () => {
    const box = noor.dialog("Cookie consent");
    await noor.sees(box, "the cookie question");
    await noor.press(box.getByRole("button", { name: "Essential Only" }), "Essential Only");
    await noor.noLongerSees(box, "the cookie question");
  });

  if (noor.onPhone) {
    const menu = noor.dialog("More menu");
    const menuOpen = await noor.step("Opens the Home menu, and closes it with the cross", "the page again", async () => {
      await noor.press(noor.button("Home menu"), "Home");
      await noor.sees(menu, "the menu");
      await noor.press(menu.getByRole("button", { name: "Close menu" }), "the cross");
      await noor.noLongerSees(menu, "the menu");
    });
    await noor.step("Opens it again, and presses Sign In", "a place to write an email address", async () => {
      await noor.press(noor.button("Home menu"), "Home");
      await noor.press(menu.getByRole("button", { name: "Sign In" }), "Sign In");
      await noor.sees(page.getByRole("textbox", { name: "Email address" }), "the email field");
      await noor.open("/");
    }, { after: menuOpen });
  }

  const paths = [
    ["/fund", "The Cooperative"],
    ["/land", "Land Projects"],
    ["/ally", "Alliance Partners"],
    ["/play", "ReGen Players"],
  ];
  for (const [address, name] of paths) {
    await noor.step(`Takes the path "${name}"`, "a page that opens with a headline", async () => {
      await noor.open("/");
      await tookOver().catch(() => {});
      await noor.press(app.locator(`#main-content a[href="${address}"]`), name);
      await page.waitForURL((url) => url.pathname === address);
      await noor.sees(page.getByRole("heading", { level: 1 }), "the headline");
    }, { whole: true });
  }

  // After every release open pages load again by themselves, and each time readers lost their place.
  await noor.step("Reads into a blog post, and the page loads again", "the words they were at", async () => {
    await noor.open("/blog/keeper-of-the-fleet");
    await noor.sees(page.getByRole("heading", { level: 1 }), "the title");
    const words = await noor.readsTo(0.5);
    await noor.loadsAgain();
    await noor.atTheSameWords(words);
  });

  // The menus' code comes after the page. A press before it was there reached nobody.
  const [press, opens] = noor.onPhone ? ["Home menu", "More menu"] : ["Search (Ctrl+K)", "Site search"];
  await noor.step(`Opens the team's page on a slow line, and presses ${noor.onPhone ? "Home" : "Search"} at once`, "it opens, if after a moment", async () => {
    await noor.onSlowLine(async () => {
      await noor.open("/team");
      await noor.sees(page.getByRole("heading", { level: 1 }), "the headline");
      await noor.press(noor.button(press), press);
      const pressed = Date.now();
      await noor.sees(noor.dialog(opens), `what "${press}" opens`);
      noor.note(`It opened ${((Date.now() - pressed) / 1000).toFixed(1)} seconds after the press.`);
    });
  });

  await noor.step("Goes from the middle of the team's page to Apply, and Back", "the words they were at", async () => {
    // "Apply" is in the bar at the foot for people who came for land, or who put it there (NavCustomizeSheet).
    await page.evaluate(() => localStorage.setItem("regen_nav_custom", JSON.stringify({ slot2: "/apply" })));
    await noor.open("/team");
    await noor.sees(page.getByRole("heading", { level: 1 }), "the headline");
    const words = await noor.readsTo(0.5);
    await noor.press(page.locator('nav.fixed a[href="/apply"]'), "Apply");
    await page.waitForURL((url) => url.pathname === "/apply");
    await noor.sees(noor.button("Sign in to apply"), "the page to apply on");
    await noor.goesBack();
    await noor.atTheSameWords(words);
  });

  await noor.step("Opens the community page", "what people are talking about", async () => {
    await noor.open("/community");
    await noor.sees(noor.heading("Gathering Grove"), "the page's title");
    await noor.sees(page.getByRole("list", { name: "Latest threads" }).getByText(THREAD.title), "the newest thread");
  }, { whole: true });

  const reading = await noor.step("Opens a thread and reads it", "the first post and the replies under it", async () => {
    await noor.press(page.getByRole("list", { name: "Latest threads" }).getByRole("link", { name: THREAD.title }), "the thread");
    await noor.sees(page.getByRole("heading", { level: 1, name: THREAD.title }), "the thread's title");
    await noor.sees(THREAD.replies[0].words.slice(0, 40), "the first reply");
  }, { whole: true });

  const asking = await noor.step("Wants to answer, and opens sign-in", "a place to write an email address", async () => {
    if (noor.onPhone) {
      await noor.press(noor.button("Open menu"), "the menu");
      await noor.press(noor.dialog("Mobile navigation").getByRole("button", { name: "Sign In" }), "Sign In");
    } else {
      await noor.press(page.getByRole("navigation", { name: "Main navigation" }).getByRole("button", { name: "Sign In" }), "Sign In");
    }
    await noor.sees(page.getByRole("textbox", { name: "Email address" }), "the email field");
  }, { after: reading });

  const asked = await noor.step("Asks for a sign-in link by email", "a note that the letter is on its way", async () => {
    await noor.writes(page.getByRole("textbox", { name: "Email address" }), VISITOR.email);
    await noor.press(noor.button("Send login link"), "Send login link");
    await noor.seesAtOnce("Check your email!");
  }, { after: asking });

  const opened = await noor.step("Opens the letter", "a letter with one clear button", async () => {
    const letter = await noor.letterTo(VISITOR.email, /sign|log/i);
    await noor.reads(letter);
    await noor.sees(page.locator('a[href*="/api/auth/email/verify"]'), "the sign-in button");
  }, { after: asked });

  const signedIn = await noor.step("Presses the button in the letter", "the thread they came from, signed in", async () => {
    await noor.press(page.locator('a[href*="/api/auth/email/verify"]'), "the sign-in button");
    await page.waitForURL((url) => url.pathname.startsWith("/community/post/"));
    await noor.sees(noor.heading("Welcome to ReGen Civics!"), "the first step of getting started");
  }, { after: opened });

  const onboarded = await noor.step("Answers the getting-started questions", "a path made for them", async () => {
    const wizard = noor.dialog();
    await noor.press(wizard.getByRole("button", { name: "Next", exact: true }), "Next");
    await noor.sees(noor.heading("What is your primary role?"));
    await noor.press(wizard.getByRole("button", { name: /^Regenerator/ }), "Regenerator");
    await noor.press(wizard.getByRole("button", { name: "Next", exact: true }), "Next");
    await noor.sees(noor.heading("What are your focus areas?"));
    await noor.press(wizard.getByRole("button", { name: "Food" }), "Food");
    await noor.press(wizard.getByRole("button", { name: "Next", exact: true }), "Next");
    await noor.sees(noor.heading("Here is your personalised path"));
  }, { after: signedIn });

  await noor.step("Finishes getting started", "the thread again, with nothing in the way", async () => {
    await noor.press(noor.button("Get Started"), "Get Started");
    await noor.noLongerSees(noor.dialog(), "the getting-started box");
    await noor.sees(page.getByRole("heading", { level: 1, name: THREAD.title }), "the thread");
  }, { after: onboarded });

  const naming = await noor.step("Opens their profile", "a form to make a player profile", async () => {
    await noor.open("/profile");
    await noor.sees(page.getByPlaceholder("Your player name"), "the name field");
  }, { after: signedIn, whole: true });

  const profiled = await noor.step("Makes a player profile", "their quests are ready", async () => {
    await noor.writes(page.getByPlaceholder("Your player name"), VISITOR.name);
    await noor.press(noor.button("Continue", { exact: true }), "Continue");
    await noor.press(noor.button(/^Skip for now/), "Skip for now");
    await noor.press(noor.button("Looks good, create my profile"), "Create my profile");
    await noor.sees(noor.heading("Your Quests Are Ready"));
  }, { after: naming });

  await noor.step("Presses Start Questing", "their first quests, ready to tick off", async () => {
    await noor.press(noor.button("Start Questing"), "Start Questing");
    await noor.sees(noor.heading("Welcome Aboard Quests"));
  }, { after: profiled, whole: true });

  const arc = await noor.step("Opens the quest page", "the first quests, after a short introduction", async () => {
    await noor.open("/quest");
    await noor.press(noor.button("Skip", { exact: true }), "Skip");
    await noor.sees(noor.heading("The Rites of Passage"));
  }, { whole: true });

  const map = await noor.step("Opens the map of the first quests", "fourteen numbers to choose from", async () => {
    await noor.press(noor.button("View Rites of Passage Quest Arc"), "View Rites of Passage Quest Arc");
    const drawn = page.getByRole("img", { name: "Quest arc constellation map" });
    await noor.sees(drawn, "the map");
    await drawn.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
  }, { after: arc });

  const fire = await noor.step("Opens the first quest", "what the quest asks, and a way to finish it", async () => {
    await noor.press(page.locator('g[aria-label="Quest 0: Fire"]'), "Quest 0: Fire", { moving: true });
    await noor.sees(noor.dialog("Quest 0: Fire").getByRole("button", { name: "Finish this Quest" }), "Finish this Quest");
    await noor.hasRoom(noor.dialog("Quest 0: Fire").locator("[data-quest-words]"), "what the quest asks");
    if (noor.onPhone) {
      const upright = page.viewportSize();
      await page.setViewportSize({ width: upright.height, height: upright.width });
      await noor.hasRoom(noor.dialog("Quest 0: Fire").locator("[data-quest-words]"), "what the quest asks, with the phone on its side");
      await page.setViewportSize(upright);
    }
  }, { after: map });

  const panel = await noor.step("Says they have finished it", "a place for the link to their video", async () => {
    await noor.press(noor.dialog("Quest 0: Fire").getByRole("button", { name: "Finish this Quest" }), "Finish this Quest");
    await noor.sees(noor.dialog("Submit to the DAO").getByPlaceholder("https://youtube.com/watch?v=..."), "the link field");
  }, { after: fire });

  await noor.step("Sends the quest", "a page that carries it over to Hypha", async () => {
    await noor.writes(page.getByPlaceholder("https://youtube.com/watch?v=..."), "https://youtube.com/watch?v=walkwalkwal");
    await noor.press(noor.button("Continue to Hypha"), "Continue to Hypha");
    await page.waitForURL((url) => url.pathname.startsWith("/bridge/hypha/"));
    await noor.seesAtOnce(noor.heading("You're heading to Hypha"), "You're heading to Hypha");
  }, { after: panel && signedIn });

  await noor.step("Goes through a page with the Tab key alone", "every stop on the screen, and a page that holds still", async () => {
    await noor.open("/accessibility");
    await noor.sees(page.getByRole("heading", { level: 1 }), "the headline");
    // The panel behind "More" joins a wide page once it has nothing else to do.
    if (screen === "computer") await page.locator('[aria-label="Close panel"]').waitFor({ state: "attached" });
    await noor.tabsThrough(75, page.locator("nav.fixed"));
  });

  return noor;
}

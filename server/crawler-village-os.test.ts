/**
 * /village-os and /village-os/host for a reader without JavaScript.
 *
 * The Village OS repository names /village-os as the project's own page. The
 * words served there are built from shared/villageOsOffer.ts, the module the
 * two pages read, so each assertion below compares the served words with that
 * module's strings and never with a copy of them.
 *
 * The two switches are the page's own (villageOs.offer). The code link switch
 * decides whether anything points into the repository or speaks of the setup
 * guide, and whether the hosting page says Village OS can be run today. Nothing about membership or
 * giving is served, whichever way the membership switch is set.
 *
 * Some of the page's sentences are served in no state of the switches, and
 * the module names each one (VILLAGE_OS_HELD_BACK): the line that says the
 * code is still to open, the sentence about languages, and the sentences on
 * who hosts a village and who a custom build is contracted with.
 */
import { describe, expect, it, vi } from "vitest";
import {
  AMORA_VILLAGE_URL,
  OFFER_FORBIDDEN_WORDS,
  VILLAGE_OS_GUIDE_URL,
  VILLAGE_OS_HEAD,
  VILLAGE_OS_HELD_BACK,
  VILLAGE_OS_HOST_PATH,
  VILLAGE_OS_NEEDS_CODE_LINK,
  VILLAGE_OS_OFFER,
  VILLAGE_OS_RELEASE,
  VILLAGE_OS_REPO_URL,
  VILLAGE_OS_SERVED_FACTS,
  VILLAGE_OS_SETUP_PROMPT_URL,
  VILLAGE_OS_STARTER_KIT_URL,
  notEligibleCopy,
  servedLines,
  servedLinesWithoutCode,
} from "../shared/villageOsOffer";
import { intakeStatus } from "../shared/applicationWindow";
import {
  escapeHtml,
  resolveCrawlerContent,
  villageOsContent,
  villageOsHostContent,
  type CrawlerContent,
  type VillageOsFlags,
} from "./_core/crawler-content";
import { villageOsOfferFlags } from "./routes/villageOs";

const o = VILLAGE_OS_OFFER;
const MEMBERSHIP_URL = "https://core.regencivics.earth/donate";

/** The switches as the page is served them, from the same function the router uses. */
const OFF = villageOsOfferFlags({ villageOsShowRepo: false, villageOsMembershipUrl: "" });
const ON = villageOsOfferFlags({ villageOsShowRepo: true, villageOsMembershipUrl: "" });
const MEMBERSHIP_ON = villageOsOfferFlags({ villageOsShowRepo: false, villageOsMembershipUrl: MEMBERSHIP_URL });
const BOTH_ON = villageOsOfferFlags({ villageOsShowRepo: true, villageOsMembershipUrl: MEMBERSHIP_URL });

/** The off-screen copy of the words: what an HTML-fetching crawler reads. */
function words(c: CrawlerContent): string {
  const m = c.bodyHtml.match(/<div id="__crawler_content__"[^>]*>([\s\S]*)<\/div>/);
  return m ? m[1] : "";
}

/** Everything a crawler is served for the page: head, words and structured data. */
function everything(c: CrawlerContent): string {
  return [c.title ?? "", c.description ?? "", c.bodyHtml, JSON.stringify(c.jsonld ?? {})].join("\n");
}

const node = (c: CrawlerContent) => c.jsonld as Record<string, unknown>;

/** A release number in any spelling: 1.2.0, v1.2.0. */
const RELEASE_NUMBER = /\bv?\d+\.\d+\.\d+\b/;

describe("/village-os", () => {
  it("resolves with the module's title and description", async () => {
    const c = await resolveCrawlerContent("/village-os");
    expect(c).not.toBeNull();
    expect(c!.title).toBe(VILLAGE_OS_HEAD.title);
    expect(c!.title).toContain("Village OS");
    expect(c!.title).toContain("ReGen Civics");
    expect(c!.description).toBe(VILLAGE_OS_HEAD.description);
    expect(c!.description!.length).toBeLessThanOrEqual(160);
  });

  it("opens with whose Village OS this is and the page's own heading, then the software in one sentence", () => {
    const text = words(villageOsContent(OFF));
    expect(text).toContain(`<p>${VILLAGE_OS_HEAD.name}</p>`);
    expect(text).toContain(`<h1>${o.heroTitle}</h1>`);
    expect(text).toMatch(/<\/h1>\s*<p>Free and open source software for running a village: a land project, a co-op, a community of any size\.<\/p>/);
    expect(text).toContain(`<p>${VILLAGE_OS_HEAD.line}</p>`);
    // The first time the words say Village OS, they say whose.
    expect(text.indexOf("Village OS")).toBe(text.indexOf(VILLAGE_OS_HEAD.name));
  });

  it.each([
    ["off", OFF],
    ["on", ON],
  ] as [string, VillageOsFlags][])("carries each door from the module with the code link %s: its heading, its tag or its price, its notes and its link", (state, flags) => {
    const text = words(villageOsContent(flags));
    for (const card of [o.self, o.hosted, o.custom]) {
      expect(text).toContain(`<h3>${escapeHtml(card.title)}</h3>`);
      // The card's notes, without the sentences the module holds back, and
      // while the code link is off without the one that speaks of the setup guide.
      const notes = state === "on" ? servedLines(card.lines) : servedLinesWithoutCode(card.lines);
      expect(notes.length, card.title).toBeGreaterThan(0);
      for (const line of notes) expect(text, line).toContain(`<li>${escapeHtml(line)}</li>`);
      // And no other note: the last list of the door, under its links, is exactly those.
      const door = text.slice(text.indexOf(`<h3>${escapeHtml(card.title)}</h3>`)).split("</section>")[0]!;
      const listed = door.split("<ul>").at(-1)!;
      expect(listed.split("<li>").length - 1, card.title).toBe(notes.length);
    }
    expect(text).toContain(`<strong>${o.self.tag}.</strong>`);
    expect(text).toContain(`<strong>${o.hosted.tag}.</strong>`);
    expect(text).toContain(`<strong>${escapeHtml(o.custom.priceBadge)}.</strong>`);
    expect(text).toContain(`<a href="${VILLAGE_OS_HOST_PATH}">${o.hostedButton}</a>`);
    expect(text).toContain(`<a href="/custom-games">${o.customButton}</a>`);
  });

  it("says who it is for, and the price of a way to start wherever the page states one", () => {
    const text = words(villageOsContent(OFF));
    // Who it is for: in the software's one sentence, and on the two doors that are for some projects only.
    expect(VILLAGE_OS_HEAD.line).toContain("a land project, a co-op, a community of any size");
    expect(text).toContain(`<p>${VILLAGE_OS_HEAD.line}</p>`);
    expect(o.hosted.tag).toBe("Free places for accepted Season 2 projects");
    expect(text).toContain(`<li>${o.hosted.lines[4]}</li>`);
    expect(o.hosted.lines[4]).toContain("accepted Season 2 projects can ask");
    expect(text).toContain(`<li>${escapeHtml(o.custom.lines[0])}</li>`);
    expect(o.custom.lines[0]).toMatch(/^For a project that wants/);
    // The one way with a price says it, in the card's badge and in its notes.
    expect(o.custom.priceBadge).toBe("A paid build, $20,000");
    expect(text).toContain("<strong>A paid build, $20,000.</strong>");
    expect(text).toContain("<li>It is a $20,000 build, paid in milestones. You own the result completely.</li>");
    // The other two say they are free, as their cards do.
    expect(text).toContain("<strong>Free and open source.</strong>");
    expect(text).toContain("<strong>Free places for accepted Season 2 projects.</strong>");
    // No other amount is stated anywhere in the words.
    expect(text.replace(/\$20,000/g, "")).not.toMatch(/[$£€]\s?\d|\b(?:USD|GBP|EUR)\b/);
  });

  it("carries the core modules, the hosting steps, the facts and the village running on it", () => {
    const text = words(villageOsContent(OFF));
    expect(text).toContain(`<h2>${o.standardLabel}</h2>`);
    for (const mod of o.standardModules) {
      expect(text, mod.name).toContain(`<li><strong>${escapeHtml(mod.name)}.</strong> ${escapeHtml(mod.line)}</li>`);
    }
    expect(text).toContain(`<h2>${o.questTitle}</h2>`);
    // Every step of the hosting quest but the last, whose words are held back.
    const steps = o.howHostingWorks.filter((step) => servedLines([step.body]).length > 0);
    expect(steps.map((step) => step.title)).toEqual(["Ask", "We draft", "You choose"]);
    for (const step of steps) {
      expect(text, step.title).toContain(`<li><strong>${escapeHtml(step.title)}.</strong> ${escapeHtml(step.body)}</li>`);
    }
    expect(text).not.toContain(escapeHtml(o.howHostingWorks[3].body));
    // Every fact under "Good to know" is held back today, so the heading is not served over an empty list.
    expect(VILLAGE_OS_SERVED_FACTS).toEqual([]);
    expect(text).not.toContain(o.fieldGuide.title);
    expect(text).not.toMatch(/<ul>\s*<\/ul>|<ol>\s*<\/ol>/);
    expect(text).toContain(`<a href="${AMORA_VILLAGE_URL}">${o.amoraLine}</a>`);
  });

  it("keeps the page's order", () => {
    const text = words(villageOsContent(OFF));
    const order = [
      VILLAGE_OS_HEAD.name,
      VILLAGE_OS_HEAD.line,
      o.amoraLine,
      o.standardLabel,
      `<h3>${o.self.title}</h3>`,
      `<h3>${o.hosted.title}</h3>`,
      `<h3>${o.custom.title}</h3>`,
      `<h2>${o.questTitle}</h2>`,
    ].map((piece) => text.indexOf(piece));
    expect(order.every((at) => at >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it("is one SoftwareApplication node that names its publisher", () => {
    expect(villageOsContent(OFF).jsonld).toEqual({
      "@context": "https://schema.org",
      "@type": "SoftwareApplication",
      "@id": "https://regencivics.earth/village-os#software",
      name: "Village OS",
      url: "https://regencivics.earth/village-os",
      description: VILLAGE_OS_HEAD.description,
      disambiguatingDescription: VILLAGE_OS_HEAD.identity,
      applicationCategory: VILLAGE_OS_HEAD.category,
      publisher: {
        "@type": "Organization",
        "@id": "https://regencivics.earth/#organization",
        name: "ReGen Civics",
        url: "https://regencivics.earth/",
      },
    });
    expect(VILLAGE_OS_HEAD.identity).toContain("Village OS by ReGen Civics");
    expect(VILLAGE_OS_HEAD.description.startsWith(VILLAGE_OS_HEAD.line)).toBe(true);
    // That it is free is in the software's own sentence, which the node carries as its description.
    expect(VILLAGE_OS_HEAD.description).toMatch(/^Free and open source software/);
  });

  const switches: [string, VillageOsFlags][] = [
    ["off", OFF],
    ["on", ON],
  ];
  it.each(switches)("states no offer, price or version in the node with the code link %s", (_state, flags) => {
    const keys = Object.keys(node(villageOsContent(flags)));
    // No price, and no flag that stands in for one.
    for (const key of ["offers", "price", "priceCurrency", "isAccessibleForFree", "softwareVersion", "version", "downloadUrl"]) {
      expect(keys).not.toContain(key);
    }
    expect(JSON.stringify(node(villageOsContent(flags)))).not.toMatch(/"offers"|"price"|"isAccessibleForFree"|"softwareVersion"/);
  });
});

describe("/village-os and the code link switch", () => {
  it("off: nothing points into the repository, and nothing says the code is still to open", () => {
    const c = villageOsContent(OFF);
    const text = words(c);
    const all = everything(c);
    // The page's own line for this state stays on the page (VILLAGE_OS_HELD_BACK).
    expect(all).not.toContain(o.selfPending);
    // The card still says what running it yourself is, in its own notes.
    expect(text).toContain(`<li>${escapeHtml(o.self.lines[0])}</li>`);
    // Nothing empty is left where the line was.
    expect(text).not.toMatch(/<(p|ul|li)>\s*<\/\1>/);
    expect(all).not.toContain("github.com");
    expect(all).not.toContain("githubusercontent.com");
    expect(all).not.toContain(VILLAGE_OS_REPO_URL);
    expect(all).not.toContain(VILLAGE_OS_RELEASE);
    expect(all).not.toMatch(RELEASE_NUMBER);
    expect(all).not.toContain(".zip");
    expect(all).not.toContain("FOUNDER_SETUP_PROMPT");
    // None of the four links the card shows once the switch is on.
    for (const label of [o.selfOpenGuidePrompt, o.selfStarterKit, o.selfReadGuide, o.selfButton]) {
      expect(text, label).not.toContain(`>${label}</a>`);
    }
    expect(text).not.toContain(o.selfGuideHint);
    expect(node(c)).not.toHaveProperty("codeRepository");
    // No note sends a reader to a setup guide these words do not give.
    expect(VILLAGE_OS_NEEDS_CODE_LINK).toEqual([o.self.lines[1], o.self.lines[5]]);
    expect(o.self.lines[1]).toMatch(/^Give the setup guide to an AI assistant/);
    expect(text).not.toContain(escapeHtml(o.self.lines[1]));
    expect(all).not.toMatch(/setup guide/i);
    // The card keeps its other three notes, in the page's order.
    expect(servedLinesWithoutCode(o.self.lines)).toEqual([o.self.lines[0], ...o.self.lines.slice(2, 5)]);
    for (const line of servedLinesWithoutCode(o.self.lines)) expect(text, line).toContain(`<li>${escapeHtml(line)}</li>`);
  });

  it("off, whatever addresses come with the switch: the words are the same", () => {
    // villageOs.offer clears the addresses when the switch is off. These words do not rely on that.
    const offWithAddresses: VillageOsFlags = { ...ON, showRepo: false };
    expect(offWithAddresses.repoUrl).toBe(VILLAGE_OS_REPO_URL);
    expect(offWithAddresses.setupPromptUrl).toBe(VILLAGE_OS_SETUP_PROMPT_URL);
    const c = villageOsContent(offWithAddresses);
    expect(words(c)).toBe(words(villageOsContent(OFF)));
    expect(everything(c)).not.toMatch(/github\.com|setup guide/i);
    expect(node(c)).not.toHaveProperty("codeRepository");
  });

  it("on: links what the page links, and names the repository in the node", () => {
    const c = villageOsContent(ON);
    const text = words(c);
    // The note that sends a founder to the setup guide is back, beside the link to it.
    expect(text).toContain(`<li>${escapeHtml(o.self.lines[1])}</li>`);
    expect(text).toContain(`<a href="${VILLAGE_OS_SETUP_PROMPT_URL}">${o.selfOpenGuidePrompt}</a>`);
    expect(text).toContain(`<a href="${VILLAGE_OS_STARTER_KIT_URL}">${o.selfStarterKit}</a>`);
    expect(text).toContain(`<a href="${VILLAGE_OS_GUIDE_URL}">${o.selfReadGuide}</a>`);
    expect(text).toContain(`<a href="${VILLAGE_OS_REPO_URL}">${o.selfButton}</a>`);
    expect(text).toContain(`<p>${escapeHtml(o.selfGuideHint)}</p>`);
    expect(text).not.toContain(o.selfPending);
    expect(node(c).codeRepository).toBe(VILLAGE_OS_REPO_URL);
  });

  it("never links an address that is not https, whatever the switches hold", () => {
    const c = villageOsContent({
      ...ON,
      repoUrl: "http://github.com/Rieki777/village-os",
      starterKitUrl: "javascript:alert(1)",
      guideUrl: "not a link",
      setupPromptUrl: null,
    });
    const text = words(c);
    // With no address it may link, the card reads as it does with the switch off.
    expect(text).toBe(words(villageOsContent(OFF)));
    expect(text).not.toContain(o.selfGuideHint);
    expect(everything(c)).not.toMatch(/github\.com|javascript:|not a link/);
    expect(node(c)).not.toHaveProperty("codeRepository");
  });

  it("reads the switch where the page's own query reads it: the environment", async () => {
    try {
      // Unset, as production has it: the code is open (ADR-103).
      vi.stubEnv("VILLAGE_OS_SHOW_REPO", "");
      vi.resetModules();
      const opened = await (await import("./_core/crawler-content")).resolveCrawlerContent("/village-os");
      expect(node(opened!).codeRepository).toBe(VILLAGE_OS_REPO_URL);
      expect(words(opened!)).toContain(`<a href="${VILLAGE_OS_REPO_URL}">${o.selfButton}</a>`);

      vi.stubEnv("VILLAGE_OS_SHOW_REPO", "0");
      vi.resetModules();
      const closed = await (await import("./_core/crawler-content")).resolveCrawlerContent("/village-os");
      expect(node(closed!)).not.toHaveProperty("codeRepository");
      expect(everything(closed!)).not.toContain("github.com");
      expect(words(closed!)).not.toContain(`>${o.selfButton}</a>`);
      expect(words(closed!)).toBe(words(villageOsContent(OFF)));
    } finally {
      vi.unstubAllEnvs();
      vi.resetModules();
    }
  }, 120_000);
});

describe("/village-os keeps the offer's rules", () => {
  const states: [string, CrawlerContent][] = [
    ["both switches off", villageOsContent(OFF)],
    ["the code link on", villageOsContent(ON)],
    ["the membership link on", villageOsContent(MEMBERSHIP_ON)],
    ["both switches on", villageOsContent(BOTH_ON)],
    ["the hosting page", villageOsHostContent(OFF)],
    ["the hosting page with the code link on", villageOsHostContent(ON)],
    ["the hosting page with both switches on", villageOsHostContent(BOTH_ON)],
  ];

  it.each(states)("matches no forbidden word with %s", (_state, c) => {
    const all = everything(c);
    for (const word of OFFER_FORBIDDEN_WORDS) expect(word.test(all), String(word)).toBe(false);
  });

  it("the forbidden list would catch a fee on this page", () => {
    const withFee = `${everything(villageOsContent(OFF))} A small monthly fee.`;
    expect(OFFER_FORBIDDEN_WORDS.some((word) => word.test(withFee))).toBe(true);
  });

  it.each(states)("says nothing about which languages the software is in with %s", (_state, c) => {
    // Village OS can be read in Spanish as well as English. The page's
    // sentence that says English is held back from these words by the module.
    const held = o.facts.filter((fact) => !VILLAGE_OS_SERVED_FACTS.includes(fact));
    expect(held[0]).toBe(VILLAGE_OS_HELD_BACK.languages[0]);
    const all = everything(c);
    expect(all).not.toContain(escapeHtml(held[0]));
    expect(all).not.toMatch(/\bEnglish\b|\bSpanish\b/);
  });

  it.each(states)("says nothing about who keeps a hosted village running, or where, with %s", (_state, c) => {
    // Three sentences the page shows: the last step of the hosting quest and two facts under "Good to know".
    expect([...VILLAGE_OS_HELD_BACK.hostedVillages]).toEqual([o.howHostingWorks[3].body, o.facts[1], o.facts[2]]);
    const all = everything(c);
    for (const line of VILLAGE_OS_HELD_BACK.hostedVillages) {
      expect(all, line).not.toContain(line);
      expect(all, line).not.toContain(escapeHtml(line));
    }
    expect(all).not.toMatch(/We update it|our team can read|Railway|kept with/);
  });

  /** Each held-back sentence with the name the module files it under. */
  const heldBack: [string, string][] = Object.entries(VILLAGE_OS_HELD_BACK).flatMap(([name, lines]) =>
    lines.map((line): [string, string] => [name, line]),
  );

  it("names what is held back, and each one is a sentence the pages show", () => {
    expect(Object.keys(VILLAGE_OS_HELD_BACK)).toEqual(["codeOpensSoon", "languages", "whoHosts", "whoContracts", "hostedVillages"]);
    expect(VILLAGE_OS_HELD_BACK.codeOpensSoon).toEqual([o.selfPending]);
    expect(VILLAGE_OS_HELD_BACK.whoHosts).toEqual([o.hosted.blurb, o.hosted.lines[0], o.circle.lines[2]]);
    expect(VILLAGE_OS_HELD_BACK.whoContracts).toEqual([o.custom.blurb]);
    expect(VILLAGE_OS_HELD_BACK.hostedVillages).toEqual([o.howHostingWorks[3].body, o.facts[1], o.facts[2]]);
    expect(heldBack).toHaveLength(9);
    // One arrangement since 2026-12-31: the team runs the villages, CORE is the fiscal sponsor. They wait for Legal to read that term.
    expect(o.hosted.lines[0]).toMatch(/^The ReGen Civics team runs your village/);
    expect(o.circle.lines[2]).toMatch(/^CORE is the fiscal sponsor of village hosting/);
    expect(o.custom.blurb).toMatch(/^A personal contract with the ReGen Civics team/);
  });

  describe.each(states)("with %s", (_state, c) => {
    it.each(heldBack)("leaves out %s: %s", (_name, line) => {
      const all = everything(c);
      expect(all).not.toContain(line);
      expect(all).not.toContain(escapeHtml(line));
    });
  });

  /** A sentence that says when the code opens, in any wording. */
  const OPENS_LATER = /\bopens? (?:here )?soon\b|\bcoming soon\b|\bnot (?:yet )?(?:public|open|available)\b|\bsoon\b/i;
  /** A sentence that names who runs a hosted village or who a build is contracted with. */
  const NAMES_A_PARTY = /ReGen Civics team|\bcontract(?:s|ed|ing)?\b|\bruns? your village\b|\bhosting is provided\b|\bhosted by\b|\bfiscal sponsor\b/i;

  it("the two patterns would catch the sentences they stand guard for", () => {
    expect(OPENS_LATER.test(o.selfPending)).toBe(true);
    expect(NAMES_A_PARTY.test(o.hosted.blurb)).toBe(true);
    expect(NAMES_A_PARTY.test(o.hosted.lines[0])).toBe(true);
    expect(NAMES_A_PARTY.test(o.circle.lines[2])).toBe(true);
    expect(NAMES_A_PARTY.test(o.custom.blurb)).toBe(true);
    expect(NAMES_A_PARTY.test(o.custom.path)).toBe(true);
  });

  it.each(states)("says nothing about when the code opens with %s", (_state, c) => {
    expect(everything(c)).not.toMatch(OPENS_LATER);
  });

  it.each(states)("names no one as the host of a village or the party to a contract with %s", (_state, c) => {
    expect(everything(c)).not.toMatch(NAMES_A_PARTY);
  });

  // The three doors are on /village-os, in each of its four states.
  const doorStates = states.filter(([, c]) => c.title === VILLAGE_OS_HEAD.title);

  it("finds the four states of /village-os", () => {
    expect(doorStates).toHaveLength(4);
  });

  it.each(doorStates)("still names every way to start, and its price where the page states one, with %s", (_state, c) => {
    const text = words(c);
    for (const card of [o.self, o.hosted, o.custom]) expect(text, card.title).toContain(`<h3>${escapeHtml(card.title)}</h3>`);
    expect(text).toContain("$20,000");
  });

  it.each(states)("says nothing about membership or giving with %s", (_state, c) => {
    const all = everything(c);
    // The hosting notes keep their own line, the one the offer's test allows.
    expect(all).toContain("Hosting is free and never depends on giving.");
    const rest = all.replace(/never depends on giving/g, "");
    expect(rest).not.toMatch(/\bgiving\b|\bgifts?\b|\bdonat|\bmembership\b|\bbecome a member\b|\bmember of\b|\bchurch\b/i);
    expect(rest).not.toMatch(/\bCORE\b/);
    expect(all).not.toContain(MEMBERSHIP_URL);
    for (const line of [o.circle.title, o.circle.button, o.circle.donateButton, ...o.circle.lines, o.thankYou.giftLine, o.custom.blurb]) {
      expect(all, line).not.toContain(escapeHtml(line));
    }
  });
});

describe("/village-os/host", () => {
  /** Season 2 rolling intake is open (October 1, 2026 to March 20, 2027). */
  const ROLLING = notEligibleCopy(intakeStatus(new Date("2026-10-05T12:00:00Z")));
  /** After the crowdpooling round opens: no rolling intake. */
  const AFTER = notEligibleCopy(intakeStatus(new Date("2027-03-21T12:00:00Z")));

  it("resolves with its own title and description", async () => {
    const c = await resolveCrawlerContent("/village-os/host");
    expect(c).not.toBeNull();
    expect(c!.title).toBe(VILLAGE_OS_HEAD.hostTitle);
    expect(c!.title).not.toBe(VILLAGE_OS_HEAD.title);
    expect(c!.title).toContain("Village OS");
    expect(c!.title).toContain("ReGen Civics");
    // Who hosting is for, then what happens after a founder asks: two of the card's own lines.
    expect(c!.description).toBe(VILLAGE_OS_HEAD.hostDescription);
    expect(c!.description).toBe(`${o.hosted.tag}. ${o.hosted.lines[1]}`);
    expect(c!.description!.length).toBeLessThanOrEqual(160);
    // The software node belongs to /village-os alone.
    expect(c!.jsonld).toBeUndefined();
    // A request form, kept out of search: the robots tag the app's own SEO component writes.
    expect(c!.robots).toBe(VILLAGE_OS_HEAD.hostRobots);
    expect(c!.robots).toBe("noindex, nofollow");
  });

  const codeLink: [string, VillageOsFlags][] = [
    ["off", OFF],
    ["on", ON],
  ];

  it.each(codeLink)("has one head and no software node with the code link %s", (_state, flags) => {
    for (const copy of [ROLLING, AFTER]) {
      const c = villageOsHostContent(flags, copy);
      expect(c.title).toBe(VILLAGE_OS_HEAD.hostTitle);
      expect(c.description).toBe(VILLAGE_OS_HEAD.hostDescription);
      expect(c.robots).toBe("noindex, nofollow");
      expect(c.jsonld).toBeUndefined();
      expect(everything(c)).not.toMatch(/SoftwareApplication|codeRepository|application\/ld\+json/);
    }
  });

  it.each(codeLink)("leaves /village-os in search with the code link %s", (_state, flags) => {
    expect(villageOsContent(flags).robots).toBeUndefined();
    expect((villageOsContent(flags).jsonld as Record<string, unknown>)["@type"]).toBe("SoftwareApplication");
  });

  it.each(codeLink)("is a few lines on who hosting is for and how to ask, with the code link %s", (_state, flags) => {
    const text = words(villageOsHostContent(flags, ROLLING));
    // The heading, the software in one line, the tag, three notes, who it is
    // for with up to two links, and the four steps of asking.
    const lines = text.match(/<(?:h1|h2|p|li)>/g) ?? [];
    expect(lines.length).toBeGreaterThanOrEqual(12);
    expect(lines.length).toBeLessThanOrEqual(15);
    // What a hosted village stores, and where, is on /village-os, which these words link to.
    expect(text).toContain(`<a href="/village-os">${VILLAGE_OS_HEAD.name}</a>`);
    expect(text).not.toContain(o.fieldGuide.title);
    for (const fact of o.facts) expect(text, fact).not.toContain(escapeHtml(fact));
    expect(text).not.toContain(o.thankYou.body);
  });

  it("says who hosting is for", () => {
    const text = words(villageOsHostContent(OFF, ROLLING));
    expect(text).toContain(`<h1>${o.hostedButton}</h1>`);
    expect(text).toContain(`<a href="/village-os">${VILLAGE_OS_HEAD.name}</a>. ${VILLAGE_OS_HEAD.line}`);
    expect(text.indexOf("Village OS")).toBe(text.indexOf(VILLAGE_OS_HEAD.name));
    expect(text).toContain(`<strong>${o.hosted.tag}.</strong>`);
    // The hosting card's notes, without the sentence on who hosts.
    expect(servedLines(o.hosted.lines)).toEqual(o.hosted.lines.slice(1));
    for (const line of servedLines(o.hosted.lines)) expect(text, line).toContain(`<li>${escapeHtml(line)}</li>`);
    expect(text).toContain(`<h2>${o.notEligible.title}</h2>`);
    expect(text).toContain(`<p>${escapeHtml(ROLLING.hosting)}</p>`);
  });

  it("says how to ask, and what happens after", () => {
    const text = words(villageOsHostContent(OFF, ROLLING));
    expect(text).toContain(`<h2>${o.questTitle}</h2>`);
    // The steps the words of /village-os carry: every one but the last, whose words are held back.
    for (const step of o.howHostingWorks.slice(0, 3)) {
      expect(text, step.title).toContain(`<li><strong>${escapeHtml(step.title)}.</strong> ${escapeHtml(step.body)}</li>`);
    }
    expect(text).not.toContain(escapeHtml(o.howHostingWorks[3].body));
    // The first step is the asking itself.
    expect(o.howHostingWorks[0].title).toBe("Ask");
    expect(o.howHostingWorks[0].body).toMatch(/^Sign in, pick your accepted Season 2 application/);
  });

  it("offers the application only while Season 2 takes rolling applications", () => {
    expect(ROLLING.showApply).toBe(true);
    expect(AFTER.showApply).toBe(false);
    for (const flags of [OFF, ON]) {
      const open = words(villageOsHostContent(flags, ROLLING));
      expect(open).toContain(`<a href="/apply">${o.notEligible.applyButton}</a>`);
      const closed = words(villageOsHostContent(flags, AFTER));
      expect(closed).toContain(escapeHtml(AFTER.hosting));
      expect(closed).not.toContain('href="/apply"');
    }
  });
});

describe("/village-os/host and the code link switch", () => {
  const ROLLING = notEligibleCopy(intakeStatus(new Date("2026-10-05T12:00:00Z")));
  const AFTER = notEligibleCopy(intakeStatus(new Date("2027-03-21T12:00:00Z")));
  const windows: [string, typeof ROLLING][] = [
    ["while Season 2 takes applications", ROLLING],
    ["after its intake closes", AFTER],
  ];
  /** The page's own sentence, in both of its wordings. */
  const RUN_TODAY = /run Village OS yourself today/;

  it("the sentence under test is the one the module gives", () => {
    for (const [, copy] of windows) {
      expect(copy.selfHost).toMatch(RUN_TODAY);
      expect(copy.hosting).not.toMatch(RUN_TODAY);
      expect(copy.body).toBe(`${copy.hosting} ${copy.selfHost}`);
    }
  });

  it.each(windows)("off, %s: does not say Village OS can be run today, and has no link to run it", (_window, copy) => {
    const c = villageOsHostContent(OFF, copy);
    const text = words(c);
    expect(text).toContain(`<p>${escapeHtml(copy.hosting)}</p>`);
    const all = everything(c);
    expect(all).not.toMatch(RUN_TODAY);
    expect(all).not.toMatch(/yourself today/i);
    expect(all).not.toContain(escapeHtml(copy.selfHost));
    expect(text).not.toContain(`>${o.self.title}</a>`);
    // Nothing points into the repository either, as on /village-os.
    expect(all).not.toMatch(/github\.com|githubusercontent\.com/);
    // No empty list where the links would be.
    expect(text).not.toMatch(/<ul>\s*<\/ul>/);
  });

  it.each(windows)("on, %s: says what the page says, and links to running it yourself", (_window, copy) => {
    const text = words(villageOsHostContent(ON, copy));
    expect(text).toContain(`<p>${escapeHtml(copy.body)}</p>`);
    expect(text).toMatch(RUN_TODAY);
    expect(text).toContain(`<a href="/village-os">${o.self.title}</a>`);
  });

  it("says the same as /village-os in each state of the switch", () => {
    // Off: /village-os links to no code, and this page does not say it can be run today.
    expect(words(villageOsContent(OFF))).not.toContain(`>${o.selfButton}</a>`);
    expect(words(villageOsHostContent(OFF, ROLLING))).not.toMatch(RUN_TODAY);
    // On: /village-os links the code, and this page says it can be run today.
    expect(words(villageOsContent(ON))).toContain(`<a href="${VILLAGE_OS_REPO_URL}">${o.selfButton}</a>`);
    expect(words(villageOsHostContent(ON, ROLLING))).toMatch(RUN_TODAY);
    // Neither says the code is still to open, in either state.
    for (const flags of [OFF, ON]) {
      expect(words(villageOsContent(flags))).not.toContain(o.selfPending);
      expect(words(villageOsHostContent(flags, ROLLING))).not.toContain(o.selfPending);
    }
  });

  it("counts the switch as off when the code's address is not one the page would link", () => {
    const text = words(villageOsHostContent({ ...ON, repoUrl: "http://github.com/Rieki777/village-os" }, ROLLING));
    expect(text).not.toMatch(RUN_TODAY);
    expect(text).not.toContain(`>${o.self.title}</a>`);
  });

  it("is off when no switches are given", () => {
    expect(words(villageOsHostContent())).not.toMatch(RUN_TODAY);
  });

  it("is off whenever the switch is off, whatever addresses come with it", () => {
    const offWithAddresses: VillageOsFlags = { ...ON, showRepo: false };
    expect(offWithAddresses.repoUrl).toBe(VILLAGE_OS_REPO_URL);
    for (const [, copy] of windows) {
      expect(words(villageOsHostContent(offWithAddresses, copy))).toBe(words(villageOsHostContent(OFF, copy)));
      expect(words(villageOsHostContent(offWithAddresses, copy))).not.toMatch(RUN_TODAY);
    }
  });

  it("reads the switch where the page's own query reads it: the environment", async () => {
    try {
      vi.stubEnv("VILLAGE_OS_SHOW_REPO", "");
      vi.resetModules();
      const opened = await (await import("./_core/crawler-content")).resolveCrawlerContent("/village-os/host");
      expect(words(opened!)).toMatch(RUN_TODAY);
      expect(words(opened!)).toContain(`<a href="/village-os">${o.self.title}</a>`);

      vi.stubEnv("VILLAGE_OS_SHOW_REPO", "0");
      vi.resetModules();
      const closed = await (await import("./_core/crawler-content")).resolveCrawlerContent("/village-os/host");
      expect(everything(closed!)).not.toMatch(RUN_TODAY);
      expect(words(closed!)).not.toContain(`>${o.self.title}</a>`);
    } finally {
      vi.unstubAllEnvs();
      vi.resetModules();
    }
  }, 120_000);
});

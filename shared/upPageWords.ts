/**
 * The wording of United Planet's pages that an editor may change (ADR-93,
 * part two): each piece once, with its key, the words it starts with, and the
 * most characters its place holds. A page reads a piece with <Word k="..."/>
 * (client/src/pages/up/UpWords.tsx) and anything that isn't a page reads it
 * with pageWord(), so a page, its share preview and llms.txt say the same.
 *
 * Not here, on purpose: consent, privacy, sign-in, errors, the Partner letter,
 * anything about a person, and the lines that say a page is loading or empty.
 *
 * `admin` marks words about Stars, money or partnership, and a promise about who
 * reads what somebody writes. Only an admin changes those, because they are
 * answered for outside this site.
 */
import { UP_STAR_AWARDS, UP_TEAM_SIZE } from "./upGame";
import { NO_UP_WORDS, type UpWords } from "./upWords";

export type UpPagePiece = {
  /** What it is, in a list: "Heading". */
  label: string;
  words: string;
  limit: number;
  hint?: string;
  admin?: true;
  /** A number on its own, like "43" or "1,000+". Other sentences fill it in, so it can't hold words. */
  number?: true;
  /** What the site fills in between { and }: the name an editor sees, and what a reader does. */
  fills?: Readonly<Record<string, string>>;
};

type Extra = Pick<UpPagePiece, "hint" | "admin" | "fills">;
/** The kinds of place on a page. The limits were tried on the longest-words stories, on a phone 360 wide. */
const kind =
  (limit: number) =>
  (label: string, words: string, extra: Extra = {}): UpPagePiece => ({ label, words, limit, ...extra });
const small = kind(48);
const title = kind(70);
const lead = kind(400);
const text = kind(480);
const button = kind(32);
const figure = (label: string, words: string): UpPagePiece => ({ label, words, limit: 10, number: true });
const share = (words: string): UpPagePiece => ({
  label: "What a shared link says",
  words,
  limit: 200,
  hint: "Under this page's name in a search result, and when someone shares its link. It isn't on the page itself.",
});

const stars = (n: number) => String(n);

/**
 * The pages, in the order an editor finds them. `path` is where to see the
 * words; a page that many Quests or Leagues share is seen on one of them.
 */
const PAGES = {
  home: {
    name: "Home page",
    path: "/",
    words: {
      heroEyebrow: small("Top: small line", "United Planet · 2027, the year of Quests"),
      heroTitle: { ...title("Top: heading, first sentence", "We don't predict the future."), limit: 44 },
      heroTitleTwo: { ...title("Top: heading, second sentence", "We remember it."), limit: 44 },
      heroText: { ...lead("Top: paragraph", "Choose a mission from the future you want to live in, join its players, and meet the team that remembers it with you."), limit: 200 },
      heroMissions: button("Top: first button", "Join a mission"),
      heroQuests: button("Top: second button", "Enter the 16 Quests"),
      pastTitle: small("Timeline: first, heading", "{games} games so far", { hint: "The number is the archive's, further down this page.", fills: { games: "43" } }),
      pastText: { ...text("Timeline: first, line", "Played in {countries} countries, and every one of them filmed.", { hint: "The number is the archive's, further down this page.", fills: { countries: "28" } }), limit: 110 },
      nowTitle: small("Timeline: second, heading", "2027 · You are here", { hint: "The line under it is the site's own, because it changes with the date." }),
      futureTitle: small("Timeline: third, heading", "The achieved future"),
      futureText: { ...text("Timeline: third, line", "Where every Gaian speaks from, in the past tense."), limit: 110 },
      missionsTitle: title("Missions: heading", "Missions forming now"),
      missionsText: lead(
        "Missions: how joining works",
        "Join one and you're a Mission Player: a curator forms teams from each mission's players, mixing the five characters and the elements.",
        { hint: "Comes after a line the page writes itself, saying whether the missions are examples." },
      ),
      missionsAll: button("Missions: link to every mission", "Every mission, by Quest"),
      missionsHow: button("Missions: link to how teams form", "How a team forms"),
      ringEyebrow: small("Quest ring: small line", "Four elements · sixteen Quests"),
      ringTitle: title("Quest ring: heading, first sentence", "Sixteen Quests circle one planet."),
      ringTitleTwo: title("Quest ring: heading, second sentence", "Choose the one that calls you."),
      ringText: lead(
        "Quest ring: paragraph",
        "Every team that has played an element makes up its League, and each League holds four Quests: missions held in the commons, designed from the achieved future. Pick a Quest on the ring to see where it plays.",
      ),
      ringButton: button("Quest ring: button", "All 16 Quests"),
      passportEyebrow: small("Passport: small line", "Your passport"),
      passportTitle: title("Passport: heading", "Your place in the game, worth showing"),
      passportText: lead(
        "Passport: paragraph",
        "Your element, your character, and your Stars drawn as a constellation that grows with every act. Each person you bring in with your personal link adds {invitation} Stars.",
        { admin: true, fills: { invitation: stars(UP_STAR_AWARDS.invitationAccepted) } },
      ),
      step1: title("Passport: first step", "Choose your element and your character"),
      step2: title("Passport: second step", "Join the missions that call you"),
      step3: title("Passport: third step", "Meet your team when a curator forms it"),
      archiveTitle: small("Archive: heading", "The archive of the future"),
      archiveText: lead(
        "Archive: paragraph",
        "Every UP Game is filmed: Gaians living a thriving future, in the past tense. Gaia, United Planet's collective intelligence, learns from this archive.",
      ),
      games: figure("Archive: number of games", "43"),
      gamesLabel: small("Archive: under the number of games", "UP Games played"),
      countries: figure("Archive: number of countries", "28"),
      countriesLabel: small("Archive: under the number of countries", "countries"),
      gaians: figure("Archive: number of Gaians", "1,000+"),
      gaiansLabel: small("Archive: under the number of Gaians", "Gaians from 100+ nations"),
      hours: figure("Archive: hours filmed", "~4,000"),
      hoursLabel: small("Archive: under the hours filmed", "hours filmed"),
      oathTitle: small("Oath: heading", "The Gaian Oath"),
      oath: { ...lead("Oath: its words", "We are a United Planet. I am Gaian. On my honour, I commit to a thriving civilisation in harmony with all life."), limit: 200, hint: "Shown here and on How it works. The page adds the quotation marks." },
      share: share(
        "United Planet's game: 16 Gaian Quests in four elemental Leagues, the Upgrades surfaced in 43 UP Games, and the teams forming to take them on.",
      ),
    },
  },
  quests: {
    name: "The list of Quests",
    path: "/quests",
    words: {
      eyebrow: small("Small line", "The 16 Gaian Quests"),
      title: title("Heading", "Collective missions, held in the commons"),
      lead: lead(
        "Opening paragraph",
        "No organisation owns a Quest. Each one gathers what Gaians tell of its future in UP Games, and opens once it has the support it needs. Choose one to see its Upgrades and signal the ones you want to work on.",
      ),
      share: share("Sixteen Gaian Quests in four elemental Leagues, United Planet's counterpart to the Sustainable Development Goals, designed from the achieved future."),
    },
  },
  quest: {
    name: "Every Quest's page",
    path: "/quests/nutritious-food",
    words: {
      untold: lead(
        "Opening, where nobody has written one",
        "Nobody has told this future yet. Its first stories arrive with the Quest's launch, and one of them could be yours.",
        { hint: "Only on a Quest that has no opening paragraph of its own." },
      ),
      seeMissions: button("Link to its missions", "See its missions"),
      findGame: button("Link to the games", "Find a game to tell it in", { hint: "Only on a Quest nobody has told yet." }),
      missionsEyebrow: small("Missions: small line", "Start here"),
      missionsTitle: title("Missions: heading", "Join one of its missions"),
      missionsText: lead(
        "Missions: paragraph",
        "Each mission is an Upgrade: a story of an achieved future, told in a game. Join one and you're a Mission Player, and in this Quest too. A curator forms teams from each mission's players, mixing the five characters and the elements.",
      ),
      gameEyebrow: small("Game: small line", "Then, in person"),
      gameTitle: title("Game: heading", "Play it for six days"),
      gameText: { ...lead("Game: line on the ticket", "Six days to design this future and live inside it."), limit: 120 },
      councilEyebrow: small("Council: small line", "The people"),
      councilTitle: title("Council: heading", "Twelve places around Gaia"),
      councilText: text(
        "Council: first paragraph",
        "A {Quest Steward}, someone with deep expertise, leads the launch. The founding Council is up to twelve people, invited by the Steward or by United Planet. They curate this Quest's Upgrades and invite teams to take them on. Gaia is the thirteenth member: she speaks for the living planet and never votes.",
        { fills: { "Quest Steward": "Quest Steward" } },
      ),
      councilInvite: { ...text("Council: second paragraph", "You can put yourself forward for a place, or recommend someone you trust."), limit: 200 },
      councilButton: button("Council: button", "Meet this Council"),
      partnerEyebrow: small("Partners: small line", "For organisations", { admin: true }),
      partnerTitle: title("Partners: heading", "Become a Quest Partner", { admin: true }),
      partnerText: lead(
        "Partners: paragraph",
        "A Quest Partner is an organisation that anchors the Quest for a year, sits on its Council and, ideally, co-hosts its UP Game. Its support goes into mapping everything the archive holds on this Quest, into its Quest agent and into its documentary episode.",
        { admin: true },
      ),
      partnerButton: button("Partners: button", "Write to United Planet", { admin: true }),
    },
  },
  council: {
    name: "Every Council's page",
    path: "/quests/nutritious-food/council",
    words: {
      lead: lead(
        "Opening paragraph",
        "This Quest belongs to everyone. Up to twelve people look after it, with Gaia as the thirteenth member: she speaks for the living planet and never votes.",
      ),
      membersTitle: title("Members: heading", "Council Members"),
      joinTitle: title("How someone joins: heading", "How someone joins"),
      invited: title("How someone joins: first way", "Invited"),
      invitedText: { ...text("How someone joins: first way, its words", "The Quest's Steward or United Planet invites people for what they know and what they've already done."), limit: 200 },
      recommended: title("How someone joins: second way", "Recommended"),
      recommendedText: { ...text("How someone joins: second way, its words", "Any Gaian can suggest someone. Only the people who invite read it.", { admin: true }), limit: 200 },
      standing: title("How someone joins: third way", "Standing"),
      standingText: { ...text("How someone joins: third way, its words", "Put yourself forward, and let others stand behind you. It shows the people who invite who is trusted."), limit: 200 },
      money: title("How someone joins: about money", "Money buys no voice", { admin: true }),
      moneyText: { ...text("How someone joins: about money, its words", "A Quest Partner holds one of the twelve places. Backing the Quest with more adds no place and no extra say.", { admin: true }), limit: 200 },
      open: {
        ...text("Line under the four ways", "Playing needs none of this. Anyone with a passport can {join this Quest's missions}.", {
          fills: { "join this Quest's missions": "join this Quest's missions" },
        }),
        limit: 200,
      },
      standingTitle: title("Standing: heading", "Standing for this Council"),
      placesTitle: title("Places: heading", "Where this Quest lives", { hint: "Shows once at least three Mission Players live in the same bioregion." }),
    },
  },
  league: {
    name: "Every League's page",
    path: "/leagues/water",
    words: {
      upgradesTitle: title("Upgrades: heading", "Upgrades in the {League}", { fills: { League: "League" } }),
    },
  },
  games: {
    name: "Games",
    path: "/games",
    words: {
      eyebrow: small("Small line", "UP Games in 2027"),
      title: title("Heading", "Twelve games, each a chapter of the story"),
      lead: lead(
        "Opening paragraph",
        "An UP Game is a six-day rite of passage. Between 24 and 100 Gaians enter as individuals and leave as elemental teams, having designed a thriving civilisation and lived inside it. A quarter of every game's places are scholarships.",
      ),
      apply: button("Button to the application form", "Apply to play", { hint: "The same button is on the next game's ticket and on each Quest's page." }),
      all: button("Link to this page", "All twelve games in 2027", { hint: "Shown on the next game's ticket and on each Quest's page." }),
      dates: { ...text("Line under the list", "Target dates. Each Quest game aims to be backed by its partners before it runs.", { admin: true }), limit: 200 },
      share: share("Twelve UP Games in 2027, from Future Quests at Davos in January to Ubiquitous Energy in Ethiopia in November."),
    },
  },
  how: {
    name: "How it works",
    path: "/how-it-works",
    words: {
      eyebrow: small("Small line", "The World Game"),
      title: title("Heading", "Seven moves, one collective score"),
      lead: lead(
        "Opening paragraph",
        "Buckminster Fuller imagined a game to make the world work for everyone. United Planet plays it. Everything here is one of seven moves, and the score counts what we achieve together, Quest by Quest.",
      ),
      teamsTitle: title("Teams: heading", "Upgrade teams"),
      teamsForm: text(
        "Teams: how they form",
        "Signal the Upgrades you want to work on. When at least {smallest} people have signalled the same one, a curator forms teams of {smallest} to {largest}, all at once, so everyone meets their team on the same day.",
        { fills: { smallest: String(UP_TEAM_SIZE.min), largest: String(UP_TEAM_SIZE.max) } },
      ),
      teamsMix: text(
        "Teams: who is in one",
        "Everyone who signals an Upgrade is one of its Mission Players. Teams mix characters (builders, architects, spaceholders, catalysts, storytellers) and elements, the way a good quest party does. The first meeting falls at the hour most of the team said they can make, and every member sees it in their own time zone.",
      ),
      teamsCircles: text(
        "Teams: Circles",
        "Circles are planned for 2028. A Circle is a team, or a team of teams: an organisation, a community, a city or a nation working on Upgrades together, within one Quest or across several.",
      ),
      starsTitle: title("Stars: heading", "Stars", { admin: true }),
      starsEarn: text(
        "Stars: how you get them",
        "Stars are United Planet's currency, and in 2027 they recognise contribution: {passport} for your passport, {signal} for each Upgrade you signal, {team} for joining a team, {invitation} for each person you bring in.",
        {
          admin: true,
          fills: {
            passport: stars(UP_STAR_AWARDS.passport),
            signal: stars(UP_STAR_AWARDS.signal),
            team: stars(UP_STAR_AWARDS.team),
            invitation: stars(UP_STAR_AWARDS.invitationAccepted),
          },
        },
      ),
      starsLimits: text(
        "Stars: what they can't do",
        "They can't be transferred, exchanged or cashed in, and this site moves no money. Backing Upgrades with Stars comes later, after legal advice.",
        { admin: true },
      ),
      councilsTitle: title("Councils: heading", "Councils, twelve plus Gaia"),
      councilsText: text(
        "Councils: first paragraph",
        "Each Quest opens with a founding Council of up to twelve people, invited by its Steward or by United Planet, with Gaia as the thirteenth member. The people on it are Council Members. Gaia brings a briefing to every session and can lodge a concern the Council must answer. She never votes.",
      ),
      councilsOpen: text(
        "Councils: second paragraph",
        "You don't need a Council's approval to take part. Anyone with a passport can signal a Quest's Upgrades and be placed in a team.",
      ),
      nestTitle: title("Twelve times twelve: heading", "From twelve people to a planet"),
      nestText: { ...text("Twelve times twelve: line", "Twelve Councils each send one person to the next. Three steps up, 20,736 people are represented by twelve."), limit: 200 },
      waysTitle: title("Ten ways: heading", "Ten ways we play"),
      button: button("Button at the end", "Make your passport"),
      share: share("The seven moves of the World Game, from Imagine to Tell, with one collective score for each Quest."),
    },
  },
  embassies: {
    name: "Embassies",
    path: "/embassies",
    words: {
      eyebrow: small("Small line", "Planetary Embassies"),
      title: title("Heading", "Places that join as members"),
      lead: lead(
        "Opening paragraph",
        "A Planetary Embassy is a place of transformation, in a city or in nature, that represents the interests of all life, including other species and future generations. The place itself joins United Planet. After hosting an UP Game, an Embassy can carry a Quest locally, form a Council and host more games.",
      ),
      ask: { ...text("Invitation at the end", "Hold a place that could host games? United Planet would like to hear from you."), limit: 200 },
      button: button("Button at the end", "Write to United Planet"),
      share: share("Places of transformation that join United Planet as members and host its games."),
    },
  },
  passport: {
    name: "Passport",
    path: "/passport",
    words: {
      eyebrow: small("Small line", "Your passport"),
      title: title("Heading before sign-in", "One passport for the whole game", { hint: "Shown to people who haven't signed in." }),
      lead: lead(
        "Opening paragraph before sign-in",
        "Your League, your character, the Upgrades you want to work on, your teams and your Stars, in one place. Citizenship of United Planet is community membership, never a legal nationality.",
        { admin: true, hint: "Shown to people who haven't signed in." },
      ),
      teamsTitle: title("Teams: heading", "Your Upgrade teams"),
      formTitle: title("Form: heading", "Who you are in the game"),
      elementHint: { ...text("Form: under Your element", "The League you played in, or the one that calls you."), limit: 160 },
      characterHint: { ...text("Form: under Your character", "What you bring to a team. Teams form with a mix, the way a good quest party does."), limit: 160 },
      questsTitle: title("Quests: heading", "Quests you've joined"),
      upgradesTitle: title("Upgrades: heading", "Upgrades you want to work on"),
      inviteTitle: title("Invitation: heading", "Bring someone in"),
      inviteText: { ...text("Invitation: paragraph", "Send your personal link to someone who belongs in the game. When they make their passport, it counts for you."), limit: 240 },
      starsText: { ...text("Stars: line", "Stars recognise contribution. They can't be transferred, exchanged or cashed in.", { admin: true }), limit: 200 },
    },
  },
  footer: {
    name: "The foot of every page",
    path: "/",
    words: {
      // llms.txt cuts a line at 300 characters, and the end of this one is the part that matters.
      note: {
        ...text(
          "Stars and citizenship",
          "Stars recognise contribution. In 2027 they can't be transferred, exchanged or cashed in, and no money moves on this site. United Planet citizenship is community membership, never a legal nationality.",
          { admin: true, hint: "Also in the file this site keeps for AI assistants." },
        ),
        limit: 300,
      },
      gift: {
        ...text("ReGen Civics' gift", "This site is a gift from {ReGen Civics}, built on its open tools.", {
          admin: true,
          hint: "Also in the file this site keeps for AI assistants.",
          fills: { "ReGen Civics": "ReGen Civics" },
        }),
        limit: 160,
      },
    },
  },
} satisfies Record<string, { name: string; path: string; words: Record<string, UpPagePiece> }>;

type Pages = typeof PAGES;
export type UpPageKey = keyof Pages;
export type UpPageWordKey = { [P in UpPageKey]: `page.${P}.${keyof Pages[P]["words"] & string}` }[UpPageKey];

export const UP_PAGES: Readonly<Record<UpPageKey, { name: string; path: string; words: Readonly<Record<string, UpPagePiece>> }>> = PAGES;
export const UP_PAGE_KEYS = Object.keys(PAGES) as UpPageKey[];

const BY_KEY = new Map<string, UpPagePiece>(
  UP_PAGE_KEYS.flatMap((page) => Object.entries(UP_PAGES[page].words).map(([name, piece]) => [`page.${page}.${name}`, piece] as const)),
);
export function getPagePiece(key: UpPageWordKey): UpPagePiece {
  return BY_KEY.get(key)!;
}

/** Words cut where the site fills something in: "for your {passport}" is ["for your ", { fill: "passport" }]. */
export function wordParts(words: string, fills: UpPagePiece["fills"]): (string | { fill: string })[] {
  if (!fills) return [words];
  return words.split(/(\{[^{}]+\})/).filter(Boolean).map((part) => {
    const fill = /^\{([^{}]+)\}$/.exec(part)?.[1];
    return fill !== undefined && Object.keys(fills).includes(fill) ? { fill } : part;
  });
}

/** The four ways onto a Council, in the order its page tells them. */
export const UP_COUNCIL_WAYS = [
  { title: "page.council.invited", words: "page.council.invitedText" },
  { title: "page.council.recommended", words: "page.council.recommendedText" },
  { title: "page.council.standing", words: "page.council.standingText" },
  { title: "page.council.money", words: "page.council.moneyText" },
] as const satisfies readonly { title: UpPageWordKey; words: UpPageWordKey }[];

/** Words as a reader sees them, with what the site fills in. Words that aren't a page's come back as they are. */
export function asPageShows(key: string, words: string): string {
  const fills = BY_KEY.get(key)?.fills;
  return wordParts(words, fills).map((part) => (typeof part === "string" ? part : fills![part.fill])).join("");
}

/** One piece as plain words, for anything that isn't a page: a share preview, llms.txt, a label. */
export function pageWord(key: UpPageWordKey, words: UpWords = NO_UP_WORDS): string {
  return asPageShows(key, words[key] || getPagePiece(key).words);
}

/**
 * The title and the description of each page that has no entry in the route
 * table of server/_core/vite.ts. The server answers with them before the app
 * runs, so the tab, a search result and the card of a shared link name the
 * page itself.
 *
 * Each head is the one the page sets once it has loaded. Where a page sets
 * none, it is the page's visible heading and first sentence, and a screen that
 * is one person's own has a plain title. server/own-titles-served.test.ts
 * reads each page's file and holds the two together, and it asks for a head
 * here when a route is added to shared/appRoutes.ts.
 *
 * The server alone reads this file. A page in the browser keeps its own two
 * sentences, so no visitor downloads this table.
 *
 * Data only.
 */
import { WHAT_A_BOUNTY_IS } from "./bountyCopy";

export interface PageHead {
  /** As the page gives it. The site's name is added where it is shown (fullPageTitle, below). */
  title: string;
  description: string;
  /** The picture of a shared link, where the page names one. Without it the link keeps the picture of its part of the site. */
  image?: string;
}

/** A title as a browser tab shows it: client/src/components/SEO.tsx adds the site's name by the same rule. */
export const fullPageTitle = (title: string): string => (title.includes("ReGen Civics") ? title : `${title} | ReGen Civics`);

const CHECK_IN: PageHead = {
  title: "Check In | ReGen Civics",
  description: "Check in to a ReGen Civics event and earn $ReGen tokens.",
};
const EMAIL_PREFERENCES: PageHead = {
  title: "Manage email preferences",
  description: "Choose which ReGen Civics community emails you receive.",
};
const MESSAGES: PageHead = {
  title: "Messages | ReGen Civics",
  description: "Your messages and conversations within the ReGen Civics community.",
};

/** One page at one address. */
export const PAGE_HEADS: Readonly<Record<string, PageHead>> = {
  "/accessibility": { title: "Accessibility | ReGen Civics", description: "Our commitment to making ReGen Civics accessible to everyone." },
  "/apply/alliance/status": { title: "Alliance Partner application | ReGen Civics", description: "Track your Alliance Partner application." },
  "/apply/status": { title: "Application Status | ReGen Civics", description: "Track your land project application through the review process." },
  "/apply/success": { title: "Application Submitted | ReGen Civics", description: "Where a land project arrives after sending its application." },
  "/apply/village": { title: "Your Village OS 1.0 | ReGen Civics", description: "Your land project's Village OS 1.0, gathered from every Season 2 session." },
  "/bionomics/edit": { title: "Edit Bionomics | Admin", description: "Admin-only inline editor for the Bionomics page copy." },
  "/board": { title: "Needs and Offers | ReGen Civics", description: "Land projects post what they need, players post what they can give. When a need meets an offer, the board introduces you." },
  "/builders-pool": { title: "The $ReGen builders' pool", description: "How ReGen Civics splits a pool of $ReGen between the free modules that villages run, by how many members open each one. Each cycle is listed here once it settles." },
  "/campaign-updates/unsubscribe": { title: "Stop campaign emails", description: "Stop emails about ReGen Civics campaigns." },
  "/checkin": CHECK_IN,
  "/community/chains": { title: "Thread Chains", description: "Follow ideas from concept to experiment to result. Each chain tells a story of learning in action." },
  "/community/decisions/stories": { title: "Storyteller narratives | ReGen Civics", description: "How past decisions actually went down. Written by community storytellers." },
  "/community/members": { title: "Members: The Gathering Grove", description: "Browse community members of the regenerative civics network." },
  "/community/new": { title: "Start a Dialogue", description: "Share your ideas, questions, or experiences with the community" },
  "/community/quests": { title: "Suggest the Next Quest | ReGen Civics", description: "Submit quest ideas and vote for your favorites. Community-driven quest creation for the ReGenerative Renaissance." },
  "/community/seeking-team": { title: "Seeking Team", description: "Projects looking for collaborators, contributors, and builders." },
  "/compare-projects": { title: "Compare Campaigns | ReGen Civics", description: "Compare crowd pooling campaigns side by side." },
  "/email-preferences": EMAIL_PREFERENCES,
  "/gov/create": { title: "Create a governance space | ReGen Civics", description: "Spin up a new bioregion, land project, or organization governance tenant." },
  "/interop-sessions": { title: "Interoperability Circle | ReGen Civics", description: "Two ways to build with us: ReGen Civics Season Two for land projects, and the Interoperability Circle for the people building the tools underneath them." },
  "/messages": MESSAGES,
  "/multiplayer": { title: "Multiplayer Mode | ReGen Civics", description: "Crews of 3 to 7 players form around a quest in a bioregion and complete it together. Sign up, get crewed, meet your people." },
  "/my-applications": { title: "My Applications", description: "Track your project applications and their status" },
  "/newsletter/confirm": { title: "Confirm your newsletter subscription", description: "Where the link in a ReGen Civics newsletter confirmation email leads." },
  "/notifications": { title: "Notifications", description: "Your ReGen Civics notifications." },
  "/offer": { title: "Your offer", description: "Check or change an offer you made to a land project." },
  "/plays/submit": { title: "Submit a Play | ReGen Civics", description: "Submit your Play to the library: a designed economic system or your community's packaged culture." },
  // The same screen as /email-preferences, at a second address.
  "/preferences": EMAIL_PREFERENCES,
  "/profile": { title: "Player Profile | ReGen Civics", description: "Create your player profile and connect your Base blockchain account to track your contributions and tokens." },
  "/recordings": { title: "Session recordings", description: "Watch ReGen Civics sessions: Season 2, open sessions, and earlier SEEDS calls, with chapters you can jump to.", image: "/og/schedule.jpg" },
  "/regen-community-onboarding": { title: "Welcome Aboard: Join the ReGen Civics Community", description: "New here? Find your path into the Regenerative Renaissance and start the Welcome Aboard quests. Four ways in, one first step you can take today." },
  "/regen-games": { title: "The ReGen Games: ReGen Civics", description: "What if the Olympics wasn't about competition, but collaboration? The ReGen Games are in-person events where we regenerate community gardens, villages, watersheds, and eventually whole bioregions." },
  "/settings/notifications": { title: "Notification settings", description: "Choose how each kind of notification reaches your inbox. Everything still shows in the bell." },
  "/shape-next-session": { title: "Shape the Next Session", description: "Tell us what you want the next session to cover." },
  "/ship/book": { title: "Book a Voyage", description: "Request an open voyage week aboard the ReGen Ship through Cascadia. Board Monday, return the following Monday." },
  "/ship/concierge": { title: "The First Mate", description: "Ahoy. Let the First Mate chart your voyage through Cascadia." },
  "/ship/crew": { title: "Join the crew: the ReGen Pirates", description: "The ReGen Ship has a crew. They travel to regenerate and plant treasure wherever they sail. Here's the road aboard." },
  "/ship/crew-list/confirm": { title: "Confirm your crew list spot", description: "Where the link that confirms a place on the ReGen Ship crew list leads." },
  "/ship/crew-list/unsubscribe": { title: "Leave the ReGen Ship crew list", description: "Where the link that ends ReGen Ship crew list emails leads." },
  "/ship/fleet": { title: "The ReGen Fleet", description: "A traveling festival of ships that moves from land project to land project, building homes, planting food forests, and healing waterways." },
  "/ship/galley": { title: "The Galley", description: "Cook what you gather. The ReGen Ship's cookbook, two dietary tracks, and a remixer that turns your market haul into living food.", image: "/images/ship/ship-galley-table.webp" },
  "/ship/guide": { title: "The Voyage Guide", description: "How to prepare for, drive, and care for the ReGen Ship: orientation, the water doctrine, spring water, the seed chest, and turnover." },
  "/ship/inventory": { title: "The ReGen Ship: Inventory", description: "Everything aboard the ReGen Ship and where she keeps it: the full inventory of the 2006 Fleetwood Revolution LE land yacht." },
  "/ship/keeper": { title: "Become a Ship Keeper", description: "Clean, turn over, and run the orientation for the ReGen Ship. Flat pay per turnover." },
  "/ship/log": { title: "The Voyage Log", description: "Every crew keeps a public log of daily entries, seed plantings, and passport stamps. Their logs become the story of the fleet." },
  "/ship/map": { title: "The Sea Chart", description: "Springs, waterfalls, food forests, free boondocks, and the land projects regenerating Cascadia. Chart your voyage." },
  "/ship/quest": { title: "The ReGen Ship Quest", description: "Earn points with actions that grow the movement, climb the quest board, and raise a crew card so friends can gift your rented week aboard the ReGen Ship.", image: "/images/ship/ship-quest-banner.jpg" },
  "/ship/shipwright": { title: "Ask the Shipwright", description: "Repair and running help for the ReGen Ship, grounded in her manuals and the tools aboard." },
  "/ship/terms": { title: "Voyage Covenant and Rental Terms", description: "The terms every Crew agrees to before sailing the ReGen Ship: travel radius, clean-vessel rule, and care of the Vessel." },
  "/ship/theme": { title: "The Sanctuary of Love | The ReGen Ship", description: "The ship takes the theme of wherever she is docked. She is docked at The Sanctuary in Ashland, Oregon, so this season she sails as The Sanctuary of Love.", image: "/images/ship/ship-sanctuary-of-love-hero.jpg" },
  "/ship/voyage": { title: "The Captain's Book", description: "Your active-voyage hub aboard the ReGen Ship: the Shipwright, the maintenance log, crew roles, and the pre-sail checklist." },
  "/ship/winter": { title: "Winter Anchorage", description: "Off-season, the ReGen Ship becomes stationary sanctuary housing at a host land project. Host it, earn a share." },
  "/sign-in": { title: "Sign in", description: "Sign in to ReGen Civics or make a free account." },
  "/tools/submit": { title: "Submit a Tool | ReGen Civics", description: "Submit a regenerative tool to the community library." },
  "/unsubscribe": { title: "Email Preferences | ReGen Civics", description: "Manage your email subscription preferences for ReGen Civics communications." },
};

/**
 * One head for a whole family of addresses, by the route as shared/appRoutes.ts
 * writes it. An event, a tool, a play and a forum topic that are public answer
 * with their own name in the title (server/lib/pageHead.ts), and with this
 * title when the database gives no answer in time. Every other family answers
 * with these words, and most of their pages set the record's name once loaded.
 * The name of a cancelled event, or of a record that is not public, is not read
 * into an answer. One hidden a moment ago can keep its name for the ten minutes
 * its answer is held. Where the code knows the name, server/lib/pageHead.ts
 * gives that in place of these.
 */
export const RECORD_HEADS: Readonly<Record<string, PageHead>> = {
  "/bounties/:id": { title: "A bounty: ReGen Civics", description: WHAT_A_BOUNTY_IS },
  "/bridge/hypha/:bridgeKey": { title: "Continue to Hypha | ReGen Civics", description: "Bridge page that carries your context across to Hypha." },
  "/campaign/:id/analytics": { title: "Campaign analytics", description: "Visits and conversions for one campaign, for the people who run it." },
  "/campaign/:id/manage": { title: "Manage a campaign", description: "The screen of the people who run one campaign." },
  "/checkin/:token": CHECK_IN,
  "/community/c/:slug": { title: "A forum topic: ReGen Civics Community", description: "One topic of the ReGen Civics forum, with its dialogues." },
  // While the post cannot be read. Its own title comes with its words (server/_core/crawler-content.ts).
  "/community/post/:id": { title: "A forum post: ReGen Civics Community", description: "A forum post in the ReGen Civics community." },
  "/community/tag/:tag": { title: "Dialogues by tag: ReGen Civics Community", description: "The ReGen Civics forum's dialogues that carry one tag." },
  "/community/user/:id": { title: "A member's forum profile: ReGen Civics", description: "One member's profile on the ReGen Civics forum." },
  "/events/:id": { title: "An event: ReGen Civics", description: "One event from the ReGen Civics schedule: what it is and when." },
  "/gov/:slug": { title: "A governance space: ReGen Civics", description: "One community's governance space on ReGen Civics." },
  "/gov/:slug/backfield": { title: "Back Field | ReGen Civics", description: "Ideas resting until they're ready." },
  "/messages/:conversationId?": MESSAGES,
  "/plays/:slug": { title: "A play from the library: ReGen Civics", description: "One play from the library of plays on ReGen Civics." },
  "/profile/:handle": { title: "A player's profile: ReGen Civics", description: "One player's profile on ReGen Civics." },
  "/series/:season": { title: "An event series: ReGen Civics", description: "All events of one series on ReGen Civics." },
  "/ship/inventory/:slug": { title: "Ship's Inventory", description: "A kit aboard the ReGen Ship and what is inside it." },
  "/ship/log/:slug": { title: "One crew's voyage aboard the ReGen Ship", description: "The log of one voyage aboard the ReGen Ship." },
  "/tools/:slug": { title: "A tool from the ReGen Tools Library", description: "One tool in the ReGen Tools Library." },
  "/watch/:videoId": { title: "Watch a video: ReGen Civics", description: "One video on a page of its own at ReGen Civics." },
};

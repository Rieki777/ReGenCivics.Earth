/**
 * What a page does when the server doesn't answer, on the real query library:
 * what somebody reads or writes stays, "nothing here" is never said for a
 * failure, and a press speaks once.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactElement } from "react";
import { toast } from "sonner";
import { Route } from "wouter";
import { answers, asked, button, comeBack, HANG, ME, NETWORK, press, Refused, settle, show, signal, text, type } from "./realQueries";
import { DidNotLoad, honest } from "@/components/DidNotLoad";
import { GratitudeButton } from "@/components/GratitudeButton";
import { HarvestNoteComposer } from "@/components/HarvestNoteComposer";
import { useSessionBoard } from "@/components/session-board/useSessionBoard";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { NOT_ADMIN_ERR_MSG } from "@shared/const";
import ApplyStatus from "@/pages/ApplyStatus";
import Bounties from "@/pages/Bounties";
import BountyDetail from "@/pages/BountyDetail";
import CommunityCategory from "@/pages/CommunityCategory";
import CommunityPost from "@/pages/CommunityPost";
import EventDetail from "@/pages/EventDetail";
import GovTenant from "@/pages/GovTenant";
import Notifications from "@/pages/Notifications";
import PlayDetail from "@/pages/PlayDetail";
import PlayerProfile from "@/pages/PlayerProfile";
import PlayerProfileByHandle from "@/pages/PlayerProfileByHandle";
import Quest from "@/pages/Quest";
import ToolDetail from "@/pages/ToolDetail";
import UserForumProfile from "@/pages/UserForumProfile";

const day = new Date("2026-12-20T10:00:00Z");
const good: Record<string, () => unknown> = {
  "auth.me": () => ME,
  "forum.postById": () => ({ id: 4, title: "Seeds for spring", content: "Who has seeds to share this spring?", authorId: 7, authorName: "Mara", authorAvatar: null, authorBadges: [], createdAt: day, updatedAt: day, viewCount: 3, replyCount: 0, categorySlug: "general", categoryName: "General", postType: "general", tags: [], generatedImageUrl: null, isLocked: false, isPinned: false, governanceStage: null }),
  "forum.replies": () => [], "forum.categories": () => [], "knowledgeMap.listByCategory": () => [], "knowledgeMap.list": () => [], "knowledgeMap.byCategory": () => [],
  "forum.likes": () => ({ likedPost: false, likedReplies: [], postLikes: 0, replyLikes: {} }),
  "forum.userProfile": () => ({ user: { id: 7, name: "Mara", createdAt: day, badges: [] }, posts: [], recentPosts: [], recentReplies: [], stats: { posts: 0, replies: 0, likes: 0, likesReceived: 0 }, profile: null }),
  "forum.categoryBySlug": () => ({ id: 1, slug: "general", name: "General talk", description: "Talk", color: "#7dd87d", icon: "leaf", subcategories: [] }),
  "forum.posts": () => ({ posts: [], items: [] }),
  "playerProfiles.getByHandle": () => ({ id: 1, userId: 7, handle: "mara", displayName: "Mara", questsCompleted: "[]", createdAt: day }),
  "governance.getTenantBySlug": () => ({ id: 1, slug: "home", tenantType: "circle", displayName: "The Home Circle", name: "The Home Circle", description: "A space", memberCount: 3, recentDecisions: [] }),
  "governance.myTenants": () => [],
  "tools.getBySlug": () => ({ id: 1, slug: "seedledger", name: "Seed Ledger", description: "A ledger", tagline: "Seeds", tags: [], endorsements: [], features: [], useCases: [], categories: [], pricingModel: "free", websiteUrl: "https://seedledger.example", upvotes: 0, usedBy: [] }),
  "plays.getBySlug": () => ({ id: 1, slug: "p", title: "A play about soil", name: "A play about soil", description: "Soil", tags: [], endorsements: [], steps: [], adoptions: [], createdAt: day }),
  "events.getById": () => ({ id: 3, title: "Seed swap", description: "Bring seeds", startTime: new Date(Date.now() + 864e5), endTime: null, status: "scheduled", timezone: "UTC", season: "winter" }),
};
/** What the pages said in the corner since a test began. */
let before = new Set<unknown>();
const corner = () => toast.getHistory().filter((t) => !before.has(t)).map((t) => String((t as { title?: unknown }).title));

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  localStorage.clear();
  for (const key of Object.keys(answers)) delete answers[key];
  Object.assign(answers, good);
  asked.length = 0;
  before = new Set(toast.getHistory());
});
afterEach(async () => { await signal(true); vi.restoreAllMocks(); });

const pages: Array<[string, string, string, () => ReactElement | null, string, string]> = [
  ["a thread", "/community/post/:id", "/community/post/4", CommunityPost, "forum.postById", "Seeds for spring"],
  ["a member's forum page", "/community/user/:id", "/community/user/7", UserForumProfile, "forum.userProfile", "Mara"],
  ["a topic", "/community/c/:slug", "/community/c/general", CommunityCategory, "forum.categoryBySlug", "General talk"],
  ["a tool", "/tools/:slug", "/tools/seedledger", ToolDetail, "tools.getBySlug", "Seed Ledger"],
  ["a play", "/plays/:slug", "/plays/p", PlayDetail, "plays.getBySlug", "about soil"],
  ["a profile", "/p/:handle", "/p/mara", PlayerProfileByHandle, "playerProfiles.getByHandle", "Mara"],
  ["a governance space", "/gov/:slug", "/gov/home", GovTenant, "governance.getTenantBySlug", "The Home Circle"],
  ["an event", "/events/:id", "/events/3", EventDetail, "events.getById", "Seed swap"],
];
const open = async (route: string, path: string, Page: () => ReactElement | null) => {
  window.history.pushState({}, "", path);
  await show(<Route path={route}><Page /></Route>);
  await settle(100);
};

describe("a page somebody is reading", () => {
  it.each(pages)("%s stays when a refetch behind it fails", async (_what, route, path, Page, asks, shows) => {
    await open(route, path, Page);
    expect(text()).toContain(shows);
    answers[asks] = () => NETWORK;
    asked.length = 0;
    await comeBack();
    expect(asked).toContain(asks);
    expect(text()).toContain(shows);
    expect(text()).not.toMatch(/didn't load|not found/i);
  }, 20_000);

  it("keeps the words of an edit under way", async () => {
    await open("/community/post/:id", "/community/post/4", CommunityPost);
    await press(button(/^Edit post$/));
    const words = () => document.querySelector<HTMLTextAreaElement>('textarea[placeholder^="Post content"]');
    await type(words()!, "Half an hour of new words about seeds");
    answers["forum.postById"] = () => NETWORK;
    await comeBack();
    expect(words()?.value).toBe("Half an hour of new words about seeds");
  }, 20_000);
});

/** The app is open and knows who they are; then they go to another page. */
const SignedIn = () => { trpc.auth.me.useQuery(); return null; };
describe("a page that can't load", () => {
  beforeEach(async () => { await show(<SignedIn />); });
  it.each(pages)("%s says so, and never that there is none", async (_what, route, path, Page, asks, shows) => {
    answers[asks] = () => NETWORK;
    window.history.pushState({}, "", path);
    await show(<Route path={route}><Page /></Route>, { fresh: false });
    await settle(100);
    expect(text()).toMatch(/didn't load/);
    expect(text()).not.toMatch(/not found|removed/i);
    answers[asks] = good[asks]!;
    await press(button(/^Try again$/));
    await settle(100);
    expect(text()).toContain(shows);
  }, 20_000);

  it("keeps its own words when the server says there is no such thing, also while it asks again", async () => {
    answers["forum.postById"] = () => new Refused("NOT_FOUND", "Post not found");
    await open("/community/post/:id", "/community/post/4", CommunityPost);
    expect(text()).not.toMatch(/didn't load/);
    answers["forum.postById"] = () => HANG;
    await comeBack();
    expect(text()).not.toMatch(/didn't load/);
  }, 20_000);

  // The phone knows it has no signal, and React Query would hold its questions back.
  it("says so with no signal, and comes by itself when it is back", async () => {
    window.history.pushState({}, "", "/apply/status");
    await signal(false);
    await show(<ApplyStatus />, { fresh: false });
    await settle(100);
    expect(text()).toContain("Your application didn't load. If you sent one, it is safe.");
    expect(text()).not.toMatch(/No application yet/);
    answers["applications.myApplications"] = () => [{ id: 1, projectName: "Finca Luz", status: "submitted", location: "Costa Rica", createdAt: day, updatedAt: day }];
    await signal(true);
    await settle(150);
    expect(text()).toContain("Finca Luz");
  }, 20_000);

  it("says so for a list, with the reason when the answer is no", async () => {
    const List = () => {
      const list = honest(trpc.notifications.list.useQuery({} as never));
      return list.isLoading ? <p>loading</p> : list.failed ? <DidNotLoad query={list}>The letters didn't load.</DidNotLoad> : <p>No letters yet</p>;
    };
    answers["notifications.list"] = () => new Refused("FORBIDDEN", "Only maintainers see these.");
    await show(<List />);
    expect(text()).toBe("Only maintainers see these.");
    expect(button(/Try again/)).toBeUndefined();
  });
});

describe("Try again", () => {
  const List = () => {
    const list = honest(trpc.notifications.list.useQuery({} as never));
    const rows = list.data as unknown as string[] | undefined;
    return <section>{list.isLoading ? <p>loading</p> : list.failed ? <DidNotLoad query={list}>The letters didn't load.</DidNotLoad> : !rows?.length ? <p>No letters yet</p> : <p>{rows.join()}</p>}</section>;
  };
  it("keeps the line and the keyboard's place while it works, and hands the focus on when it is done", async () => {
    answers["notifications.list"] = () => NETWORK;
    await show(<List />);
    await settle(100);
    answers["notifications.list"] = () => HANG;
    const again = button(/^Try again$/)!;
    await press(again);
    await settle();
    expect(text()).toBe("The letters didn't load.Trying again");
    expect(document.activeElement).toBe(again);
    answers["notifications.list"] = () => ["one letter"];
    // The one on its way never comes; asking for the page again brings the next.
    await show(<List />);
    await settle(100);
    answers["notifications.list"] = () => NETWORK;
    await show(<List />);
    await settle(100);
    answers["notifications.list"] = () => ["one letter"];
    await press(button(/^Try again$/));
    await settle(100);
    expect(text()).toBe("one letter");
    expect(document.activeElement?.tagName).toBe("SECTION");
  });
  it("asks again for everything on the page that got no answer, and for nothing else", async () => {
    const Page = () => {
      const list = honest(trpc.notifications.list.useQuery({} as never));
      const likes = trpc.forum.likes.useQuery({ postId: 4 });
      const post = trpc.forum.postById.useQuery({ id: 4 });
      return <section>{list.failed && <DidNotLoad query={list}>The letters didn't load.</DidNotLoad>}<p>{likes.data ? `${likes.data.postLikes} likes` : "no likes known"}</p><p>{post.data?.title}</p></section>;
    };
    answers["notifications.list"] = answers["forum.likes"] = () => new Refused("INTERNAL_SERVER_ERROR", "Trouble.");
    await show(<Page />);
    await settle(150);
    expect(text()).toContain("no likes known");
    answers["notifications.list"] = () => [];
    answers["forum.likes"] = () => ({ likedPost: false, likedReplies: [], postLikes: 12, replyLikes: {} });
    asked.length = 0;
    await press(button(/^Try again$/));
    await settle(100);
    expect(text()).toContain("12 likes");
    expect([...asked].sort()).toEqual(["forum.likes", "notifications.list"]);
  });

  it("isn't offered for a failure from a page before, while this one loads", async () => {
    answers["notifications.list"] = () => NETWORK;
    await show(<List />);
    await settle(100);
    expect(text()).toContain("didn't load");
    await show(<p>Another page</p>, { fresh: false });
    answers["notifications.list"] = () => HANG;
    await show(<List />, { fresh: false });
    expect(text()).toBe("loading");
  });

  it("never shows a code meant for the site itself", async () => {
    answers["notifications.list"] = () => new Refused("FORBIDDEN", NOT_ADMIN_ERR_MSG);
    await show(<List />);
    expect(text()).toBe("Your account can't do that.");
  });

  it("is on the notifications page too", async () => {
    answers["notifications.list"] = () => NETWORK;
    await show(<Notifications />);
    await settle(100);
    expect(text()).toContain("Your notifications didn't load.");
  });
});

describe("a press that didn't go through", () => {
  it("is said once: on the page when the page has words, and not in the corner as well", async () => {
    answers["gratitude.send"] = () => new Refused("CONFLICT", "Each contribution gets one thank-you.");
    await show(<GratitudeButton recipientHandle={"lena" as never} sourceType={"forum_post" as never} sourceId={4 as never} />);
    await press(button(/^Gratitude|Send gratitude/));
    await settle();
    await type(document.querySelector<HTMLTextAreaElement>('textarea[placeholder^="What are you"]')!, "Thank you for the seeds");
    await press([...document.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Send"));
    await settle(150);
    expect(document.querySelector('[role="dialog"]')!.textContent).toContain("Each contribution gets one thank-you.");
    expect(corner()).toEqual([]);
  });

  it("isn't said about a note that is kept for later", async () => {
    answers["quickNotes.create"] = () => NETWORK;
    await show(<HarvestNoteComposer voiceEnabled={false} />);
    await type(document.querySelector("textarea")!, "A thought about soil");
    await press(button(/save/i));
    await settle(150);
    expect(corner().join()).not.toMatch(/didn't go through/);
  });

  it("isn't said about what a session board tries again by itself", async () => {
    answers["auth.me"] = () => null;
    answers["sessionBoard.whoami"] = () => NETWORK;
    const Board = () => { useSessionBoard(5); return <p>the board</p>; };
    await show(<Board />);
    await settle(150);
    expect(asked).toContain("sessionBoard.whoami");
    expect(corner()).toEqual([]);
  });

  it("is said in the corner when the page has nothing to say", async () => {
    answers["forum.perspectives.set"] = () => new Refused("FORBIDDEN", "Sensing on this thread has closed.");
    const Plain = () => { const set = trpc.forum.perspectives.set.useMutation(); return <button onClick={() => set.mutate({} as never)}>Do it</button>; };
    await show(<Plain />);
    await press(button(/Do it/));
    await settle(150);
    expect(corner()).toEqual(["Sensing on this thread has closed."]);
  });
});

describe("signing in while the server is in trouble", () => {
  it("asks a few times and not without end, and the profile stays where it is", async () => {
    answers["auth.me"] = () => new Refused("INTERNAL_SERVER_ERROR", "Something went wrong on our side.");
    window.history.replaceState({}, "", "/profile");
    await show(<PlayerProfile />);
    await settle(600);
    // Before, "loading" took the page away, putting it back asked again, and
    // that went round about 50 times a second.
    expect(asked.filter((path) => path === "auth.me").length).toBeLessThan(6);
  });
});

describe("a member's page after one failed sign-in check", () => {
  it("waits for its own answer, and doesn't send them away", async () => {
    answers["auth.me"] = () => NETWORK;
    const Before = () => <p>{useAuth().user ? "Mara" : "Sign in"}</p>;
    await show(<Before />);
    expect(text()).toMatch(/^Sign in/);
    answers["auth.me"] = () => ME;
    answers["notifications.list"] = () => ({ items: [], nextCursor: null });
    window.history.pushState({}, "", "/notifications");
    await show(<Notifications />, { fresh: false });
    await settle(100);
    expect(window.location.pathname).toBe("/notifications");
    expect(text()).toContain("Notifications");
  });
});

describe("the bounty board", () => {
  it("says that it is trying again, here and on one bounty", async () => {
    for (const [path, Page, what] of [["/bounties", Bounties, "bounties.listBoard"], ["/bounties/7", BountyDetail, "bounties.get"]] as const) {
      for (const quiet of ["bounties.listMine", "bounties.recentCompleted", "bounties.myRoles"]) answers[quiet] = () => [];
      const failing = () => new Refused("INTERNAL_SERVER_ERROR", "Trouble.");
      answers[what] = failing;
      window.history.pushState({}, "", path);
      await show(<Route path={path === "/bounties" ? path : "/bounties/:id"}><Page /></Route>);
      await settle(150);
      expect(text()).toMatch(/didn't load/);
      answers[what] = () => HANG;
      await press(button(/^Try again$/));
      await settle();
      expect(button(/^Trying again$/)).toBeDefined();
    }
  });
});

describe("the quest map", () => {
  it("names each circle after the quest it opens", async () => {
    localStorage.setItem("regen_game_entered", "true");
    window.history.pushState({}, "", "/quest");
    await show(<Quest />);
    await press(button(/View Rites of Passage Quest Arc/));
    await settle(100);
    for (const n of [0, 4, 5, 9, 13]) {
      const circle = document.querySelector<SVGGElement>(`g[role="button"][aria-label^="Quest ${n}:"]`)!;
      const name = circle.getAttribute("aria-label")!;
      await settle(0);
      circle.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      await settle(50);
      const opened = document.querySelector('[role="dialog"]');
      expect(opened?.getAttribute("aria-label") ?? opened?.querySelector("h1,h2,h3")?.textContent).toBe(name);
      await press([...opened!.querySelectorAll("button")].find((b) => /close/i.test((b.getAttribute("aria-label") ?? "") + b.textContent)));
      await settle(50);
    }
  }, 30_000);
});

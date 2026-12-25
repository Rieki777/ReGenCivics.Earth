/**
 * What becomes of a press that fails or has to wait, on the real query library:
 * the page goes back to what the server has, the words stay, and somebody is
 * told once (two readers of PR 312, 2026-12-23).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "sonner";
import { Route } from "wouter";
import { act } from "react";
import { answers, asked, button, comeBack, HANG, ME, NETWORK, press, Refused, settle, show, signal, text, type } from "./realQueries";
import { SignalControl } from "@/components/assembly/SignalControl";
import { FollowButton } from "@/components/FollowButton";
import { OnboardingWizard } from "@/components/OnboardingWizard";
import { ProjectToolsPicker } from "@/components/ProjectToolsPicker";
import { MarkCompleteButton, QuestProgressProvider } from "@/components/QuestProgressTracker";
import { NO_ANSWER_MSG } from "@/lib/askServer";
import { NO_SIGNAL_MSG, quietly, saysItWaits, unpressed } from "@/lib/pressFailed";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import AllianceApply from "@/pages/AllianceApply";
import Apply from "@/pages/Apply";
import CommunityPost from "@/pages/CommunityPost";
import EmailPreferences from "@/pages/EmailPreferences";
import PlayDetail from "@/pages/PlayDetail";
import ShipCrewListAction from "@/pages/ship/ShipCrewListAction";

const TOKEN = "token-of-a-letter-long-enough";
let before = new Set<unknown>();
const corner = () => toast.getHistory().filter((t) => !before.has(t)).map((t) => String((t as { title?: unknown }).title));
const pressed = (name: RegExp) => button(name)?.getAttribute("aria-pressed");

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  localStorage.clear();
  window.history.replaceState({}, "", "/");
  for (const key of Object.keys(answers)) delete answers[key];
  answers["auth.me"] = () => ME;
  asked.length = 0;
  before = new Set(toast.getHistory());
});
afterEach(async () => { await signal(true); vi.restoreAllMocks(); });

describe("the switches for our letters", () => {
  /** What the server has. */
  let on: Record<string, boolean>;
  const open = async (more = "") => {
    window.history.replaceState({}, "", `/email-preferences?token=${TOKEN}${more}`);
    await show(<EmailPreferences />);
  };
  beforeEach(() => {
    on = { seasonal: true, open_access: true, season2: true, events: true, recordings: true };
    answers["newsletter.getPreferences"] = () => ({ email: "ada@meadow.example", isActive: true, pausedUntil: null, topics: { ...on } });
    answers["newsletter.savePreferences"] = (input) => { on = { ...(input as { topics: typeof on }).topics }; return { success: true, topics: { ...on } }; };
  });
  const switches = () => [...document.querySelectorAll<HTMLElement>("fieldset button[aria-pressed]")];

  it("go back when the server doesn't have it, and say so under the one that was pressed", async () => {
    await open();
    const save = answers["newsletter.savePreferences"]!;
    // Held until the switch has been looked at: on a busy computer the failure was there first.
    let fail: () => void = () => {};
    answers["newsletter.savePreferences"] = () => new Promise((_, no) => { fail = () => no(new TypeError("Failed to fetch")); });
    await press(switches()[1]);
    await settle(30);
    expect(switches()[1]!.getAttribute("aria-pressed")).toBe("false");
    fail();
    await settle();
    expect(switches().map((s) => s.getAttribute("aria-pressed"))).toEqual(["true", "true", "true", "true", "true"]);
    expect(switches()[1]!.parentElement!.querySelector("[role=alert]")!.textContent).toBe(`The switch is back where it was. ${NO_ANSWER_MSG}`);
    expect(corner()).toEqual([]);

    answers["newsletter.savePreferences"] = save;
    await press(switches()[1]);
    await settle();
    expect(switches()[1]!.getAttribute("aria-pressed")).toBe("false");
    expect(document.querySelector("[role=alert]")).toBeNull();
  });

  it("two presses, and only the second fails: the first stays", async () => {
    await open();
    let presses = 0;
    const save = answers["newsletter.savePreferences"]!;
    answers["newsletter.savePreferences"] = (input) => (++presses === 1 ? save(input) : NETWORK);
    await press(switches()[0]);
    await press(switches()[1]);
    await settle(120);
    expect(switches().map((s) => s.getAttribute("aria-pressed"))).toEqual(["false", "true", "true", "true", "true"]);
  });

  it("say Saved only once the last one is", async () => {
    await open();
    const save = answers["newsletter.savePreferences"]!;
    let second: () => void = () => {};
    let presses = 0;
    answers["newsletter.savePreferences"] = (input) => (++presses === 1 ? save(input) : new Promise((ok) => { second = () => ok(save(input)); }));
    await press(switches()[0]);
    await press(switches()[1]);
    await settle(120);
    expect(text()).not.toContain("Saved.");
    second();
    await settle();
    expect(text()).toContain("Saved.");
    // The word goes a while after the last one, and not after the first.
    await settle(2600);
    expect(text()).not.toContain("Saved.");
  }, 10_000);

  it("don't say Saved when the last of them wasn't", async () => {
    await open();
    const save = answers["newsletter.savePreferences"]!;
    let first: () => void = () => {};
    let presses = 0;
    answers["newsletter.savePreferences"] = (input) => (++presses === 1 ? new Promise((ok) => { first = () => ok(save(input)); }) : NETWORK);
    await press(switches()[0]);
    await press(switches()[1]);
    first();
    await settle(150);
    expect(text()).not.toContain("Saved.");
    expect(switches()[1]!.parentElement!.querySelector("[role=alert]")).not.toBeNull();
  });

  it("pressed before the letter's own link is through, don't turn that letter on again", async () => {
    let through: () => void = () => {};
    answers["newsletter.muteTopic"] = () => new Promise((ok) => { through = () => { on = { ...on, seasonal: false }; ok({ topics: { ...on } }); }; });
    await open("&mute=seasonal");
    expect(switches()[0]!.getAttribute("aria-pressed")).toBe("false");
    await press(switches()[3]);
    await press(switches()[4]);
    through();
    await settle(150);
    expect(on).toEqual({ seasonal: false, open_access: true, season2: true, events: false, recordings: false });
    expect(switches().map((s) => s.getAttribute("aria-pressed"))).toEqual(["false", "true", "true", "false", "false"]);
  });

  it("the link in a letter that turns one off says when it didn't", async () => {
    answers["newsletter.muteTopic"] = () => NETWORK;
    await open("&mute=events");
    expect(document.querySelector("[role=alert]")!.textContent).toMatch(/is still on: the link in your email didn't reach us\. No answer came back\./);
    expect(text()).not.toMatch(/is now off/);
  });
});

describe("the tools a project uses", () => {
  let chosen: number[];
  beforeEach(() => {
    chosen = [2, 3];
    answers["tools.options"] = () => [1, 2, 3].map((id) => ({ id, name: `Tool ${id}`, slug: `tool-${id}`, toolKind: null }));
    answers["tools.projectTools"] = () => [...chosen];
    answers["tools.setProjectTools"] = (input) => { chosen = (input as { toolIds: number[] }).toolIds; return { success: true }; };
  });

  it("can't be ticked until the list is here, because one tick saves all of it", async () => {
    answers["tools.projectTools"] = () => NETWORK;
    await show(<ProjectToolsPicker applicationId={3} />);
    await settle(150); // it asks twice more by itself first
    expect(text()).toMatch(/Your project's tools didn't load/);
    expect(button(/Tool 1/)).toBeUndefined();

    answers["tools.projectTools"] = () => [...chosen];
    await press(button(/Try again/));
    await settle();
    await press(button(/Tool 1/));
    await settle();
    expect(chosen.sort()).toEqual([1, 2, 3]);
  });

  it("are the ones the server has, after a tick that failed and after coming back", async () => {
    await show(<ProjectToolsPicker applicationId={3} />);
    await press(button(/Tool 1/));
    await settle();
    answers["tools.setProjectTools"] = () => NETWORK;
    await press(button(/Tool 2/));
    await settle();
    expect(["1", "2", "3"].map((n) => pressed(new RegExp(`Tool ${n}`)))).toEqual(["true", "true", "true"]);
    expect(text()).toContain(`The ticks are back where they were. ${NO_ANSWER_MSG}`);
  });

  it("all stay after Back and Next, when one more is ticked", async () => {
    const save = answers["tools.setProjectTools"]!;
    chosen = [];
    await show(<ProjectToolsPicker applicationId={3} />);
    for (const n of [2, 3]) { await press(button(new RegExp(`Tool ${n}`))); await settle(); }
    // The step before and back again, within the minute: nothing is read anew.
    asked.length = 0;
    await show(<p>Another step</p>, { fresh: false });
    await show(<ProjectToolsPicker applicationId={3} />, { fresh: false });
    expect(asked).not.toContain("tools.projectTools");
    answers["tools.setProjectTools"] = save;
    await press(button(/Tool 1/));
    await settle();
    expect(chosen.sort()).toEqual([1, 2, 3]);
  });
});

describe("a member's first minutes", () => {
  it("stay on the picks until they are saved", async () => {
    answers["userProfiles.updateProfile"] = () => NETWORK;
    await show(<OnboardingWizard user={{ createdAt: new Date() }} />);
    const wizard = () => document.querySelector("[role=dialog]")!;
    await press(button(/^Next/));
    await press([...wizard().querySelectorAll("button")].find((b) => !/Next|Skip|Close/.test(b.textContent!) && b.textContent!.trim() !== ""));
    await press(button(/^Next/));
    const pick = [...wizard().querySelectorAll("button")].find((b) => !/Next|Skip|Close/.test(b.textContent!) && b.textContent!.trim() !== "")!;
    await press(pick);
    await press(button(/^Next/));
    await settle();
    expect(wizard().querySelector("[role=alert]")!.textContent).toBe(`Your picks aren't saved yet. ${NO_ANSWER_MSG}`);
    expect(pick.isConnected).toBe(true);

    answers["userProfiles.updateProfile"] = () => ({ success: true });
    await press(button(/^Next/));
    await settle();
    expect(button(/^Get Started/)).toBeDefined();
  });
});

describe("a quest ticked as done", () => {
  const quest = () => show(<QuestProgressProvider><MarkCompleteButton questId="quest-1" /></QuestProgressProvider>);

  it("is said to be recorded once it is", async () => {
    let answer: (value: unknown) => void = () => {};
    answers["quests.complete"] = () => new Promise((ok) => { answer = ok; });
    await quest();
    await press(button(/I've done this/));
    await settle();
    expect(corner()).toEqual([]);
    answer({ success: true });
    await settle();
    expect(corner()).toEqual([expect.stringMatching(/^Quest recorded/)]);
    expect(button(/Experienced 1/)).toBeDefined();
  });

  it("loses its tick when it isn't", async () => {
    answers["quests.complete"] = () => NETWORK;
    await quest();
    await press(button(/I've done this/));
    await settle(150);
    expect(button(/I've done this/)).toBeDefined();
    expect(JSON.parse(localStorage.getItem("regen-civics-quest-progress")!)).toMatchObject({ completedQuests: [], totalRegen: 0 });
    expect(corner()).toEqual([expect.stringMatching(/^That didn't go through/)]);

    // With the tick left there, pressing again asked the server nothing.
    answers["quests.complete"] = () => ({ ok: true });
    asked.length = 0;
    await press(button(/I've done this/));
    await settle();
    expect(asked).toContain("quests.complete");
    expect(button(/Experienced 1/)).toBeDefined();
  });
});

describe("a heart whose likes haven't loaded", () => {
  it("shows no number, and the first press asks instead of taking a like back", async () => {
    const day = new Date("2026-12-20T10:00:00Z");
    Object.assign(answers, {
      "forum.postById": () => ({ id: 4, title: "Seeds for spring", content: "Who has seeds?", authorId: 9, authorName: "Aiko", authorAvatar: null, authorBadges: [], createdAt: day, updatedAt: day, viewCount: 3, replyCount: 0, categorySlug: "general", categoryName: "General", postType: "general", tags: [], generatedImageUrl: null, isLocked: false, isPinned: false, governanceStage: null }),
      "forum.replies": () => [], "forum.categories": () => [],
      "forum.likes": () => new Refused("INTERNAL_SERVER_ERROR", "Something went wrong on our side."),
      "forum.toggleLike": () => ({ liked: false }),
    });
    window.history.replaceState({}, "", "/community/post/4");
    await show(<Route path="/community/post/:id"><CommunityPost /></Route>);
    await settle(200);
    const heart = () => button(/^Like this thread/)!;
    expect(heart().getAttribute("aria-label")).toBe("Like this thread");
    expect(heart().textContent).toBe("");

    answers["forum.likes"] = () => ({ likedPost: true, likedReplies: [], postLikes: 12, replyLikes: {} });
    await press(heart());
    await settle();
    expect(asked).not.toContain("forum.toggleLike");
    expect(heart().getAttribute("aria-label")).toBe("Like this thread, 12 likes");
    await press(heart());
    await settle();
    expect(asked).toContain("forum.toggleLike");
  });
});

describe("a land project's application", () => {
  const row = { id: 42, status: "draft", projectName: "Quinta do Vale", projectType: "early_stage", location: "Coimbra", vision: "Written on the phone, today.", landStatus: "seeking", teamSize: 3, mixedUse: '["farm"]', dietaryPatterns: null, documentsUrl: '[{"name":"plan.pdf","url":"https://x/plan.pdf","size":1,"type":"application/pdf"}]', updatedAt: new Date() };
  const written = vi.fn();
  beforeEach(() => {
    written.mockReset();
    Object.assign(answers, {
      "companion.flags": () => ({ companion: false }),
      "applications.update": (input: unknown) => { written(input); return { success: true }; },
      "tools.options": () => [], "tools.projectTools": () => [],
    });
    // An older copy, from before the words on the phone.
    localStorage.setItem("regen_apply_draft", JSON.stringify({ projectName: "Quinta do Vale", vision: "An older sentence.", _savedAt: Date.now() - 864e5 }));
    window.history.replaceState({}, "", "/apply?id=42");
  });

  it("has no form until the saved one has been read, and then keeps its words and its documents", async () => {
    answers["applications.myApplications"] = () => NETWORK;
    await show(<Apply />);
    await settle(150);
    expect(text()).toMatch(/Your application didn't load\. What you have written is safe\./);
    expect(button(/Submit Application|Save Draft/)).toBeUndefined();

    answers["applications.myApplications"] = () => [row];
    await press(button(/Try again/));
    await settle(150);
    expect((document.getElementById("vision") as HTMLTextAreaElement).value).toBe("Written on the phone, today.");
    await type(document.getElementById("location") as HTMLInputElement, "Coimbra, Portugal");
    await press(button(/Save Draft/));
    await settle();
    // Nothing goes along that wasn't touched: no older vision, no empty list of documents.
    expect(written.mock.calls).toEqual([[{ id: 42, data: { location: "Coimbra, Portugal" } }]]);
  });

  describe("somebody new", () => {
    /** What the server has. */
    let app: Record<string, unknown> | null;
    const made = (input: unknown) => ({ id: 42, status: "draft", vision: "", landStatus: "seeking", teamSize: 1, documentsUrl: null, mixedUse: null, dietaryPatterns: null, companionTranscript: null, updatedAt: new Date(), ...(input as object) });
    const field = (id: string) => document.getElementById(id) as HTMLInputElement;
    const alert = () => document.querySelector("[role=alert]")?.textContent ?? "";
    beforeEach(() => {
      app = null;
      localStorage.clear();
      window.history.replaceState({}, "", "/apply");
      Object.assign(answers, {
        "applications.myApplications": () => (app ? [app] : []),
        "applications.create": (input: unknown) => (app ??= made(input)),
        "applications.update": (input: { data: object }) => { written(input); app = { ...app, ...input.data, updatedAt: new Date() }; return app; },
        "applications.submit": () => { app = { ...app, status: "submitted" }; return { success: true }; },
      });
    });

    it("whose first save arrived, but not its answer, goes on without a word about it", async () => {
      const create = answers["applications.create"]!;
      answers["applications.create"] = (input) => { create(input); return NETWORK; };
      await show(<Apply />);
      await type(field("projectName"), "Quinta do Val");
      await press(button(/Save Draft/));
      await settle();
      expect(alert()).toMatch(/^That didn't go through/);
      answers["applications.create"] = create;
      await type(field("projectName"), "Quinta do Vale");
      await press(button(/Save Draft/));
      await settle();
      expect(alert()).toBe("");
      expect(app).toMatchObject({ projectName: "Quinta do Vale" });
    });

    it("who began on the phone meanwhile gets both together, and the next press saves", async () => {
      await show(<Apply />);
      app = made({ projectName: "Quinta do Vale", location: "Coimbra", projectType: "mature", vision: "Written on the phone.", documentsUrl: row.documentsUrl });
      await type(field("projectName"), "Quinta do Vale Ecovillage");
      await press(button(/Save Draft/));
      await settle();
      expect(alert()).toBe("You also started this application on another device. Its answers are here now, together with yours. Where both had an answer, the one on this page stays. Look them over, then press again.");
      expect(written).not.toHaveBeenCalled();
      expect(field("projectName").value).toBe("Quinta do Vale Ecovillage");
      expect(field("vision").value).toBe("Written on the phone.");
      await press(button(/Save Draft/));
      await settle();
      expect(alert()).toBe("");
      expect(app).toMatchObject({ projectName: "Quinta do Vale Ecovillage", vision: "Written on the phone.", documentsUrl: row.documentsUrl });
    });

    it("who wrote at length on both keeps both texts, yesterday's from this browser too, and is told", async () => {
      localStorage.setItem("regen_apply_draft", JSON.stringify({ projectName: "Quinta do Vale", vision: "A whole evening of writing.", _for: ME.id, _savedAt: Date.now() - 864e5, _seen: 0, _unsaved: ["projectName", "vision"] }));
      await show(<Apply />);
      expect(field("vision").value).toBe("A whole evening of writing.");
      app = made({ projectName: "Quinta do Vale", location: "Coimbra", vision: "Short, from the phone." });
      await press(button(/Save Draft/));
      await settle();
      expect(field("vision").value).toBe("A whole evening of writing.\n\nShort, from the phone.");
      expect(alert()).toBe("You also started this application on another device. Its answers are here now, together with yours. Where both had a longer text, both are in the box. Look them over, then press again.");
      await press(button(/Save Draft/));
      await settle();
      expect(app).toMatchObject({ vision: "A whole evening of writing.\n\nShort, from the phone." });
    });

    it("who sent it from the phone meanwhile edits what was sent, and one that is accepted can't be changed", async () => {
      await show(<Apply />);
      app = made({ projectName: "Quinta do Vale", location: "Coimbra", projectType: "mature", vision: "Sent.", status: "submitted" });
      await press(button(/Save Draft/));
      await settle();
      expect(alert()).toMatch(/^You also sent this application on another device\./);
      expect(text()).toContain("You're editing the application you already sent");

      app = null;
      await show(<Apply />);
      app = made({ projectName: "Quinta do Vale", status: "approved" });
      await press(button(/Save Draft/));
      await settle();
      expect(alert()).toBe("This application is already accepted, so this form can't change it.");
      expect(written).not.toHaveBeenCalled();
    });

    it("reads Sending only while it is sent, and Saving for a draft", async () => {
      app = made({ projectName: "Quinta do Vale", location: "Coimbra", vision: "A farm." });
      window.history.replaceState({}, "", "/apply?id=42");
      await show(<Apply />);
      await type(field("vision"), "A farm that teaches.");
      const update = answers["applications.update"]!;
      let go: () => void = () => {};
      const slowly = (input: unknown) => new Promise((ok) => { go = () => ok(update(input)); });
      const gold = () => [...document.querySelectorAll("button")].filter((b) => /Submit Application|Sending|Saving/.test(b.textContent!)).map((b) => b.textContent);
      answers["applications.update"] = slowly;
      await press(button(/Save Draft/));
      await settle();
      expect(gold()).toEqual(["Saving"]);
      go();
      await settle();
      await type(field("vision"), "A farm that teaches, by the river.");
      await press(button(/Submit Application/));
      await settle();
      expect(gold()).toEqual(["Sending"]);
      go();
      await settle();
      expect(app).toMatchObject({ status: "submitted" });
    });

    it("isn't told anything when an accepted application is opened, however old this browser's copy is", async () => {
      app = made({ projectName: "Quinta do Vale", vision: "Accepted.", status: "active" });
      localStorage.setItem("regen_apply_draft", JSON.stringify({ projectName: "Quinta do Vale", vision: "An old copy.", _savedAt: Date.now() }));
      answers["companion.flags"] = () => ({ companion: true });
      await show(<Apply />);
      asked.length = 0;
      await settle(3300);
      expect(asked.filter((path) => path.startsWith("applications."))).toEqual([]);
      expect(corner()).toEqual([]);
    }, 10_000);
  });

  describe("already sent", () => {
    let app: Record<string, unknown>;
    const field = (id: string) => document.getElementById(id) as HTMLInputElement;
    beforeEach(() => {
      localStorage.clear();
      app = { ...row, additionalNotes: "Call Ana on 912 000 000.", currentPeopleCount: 6, updatedAt: new Date(Date.now() - 60_000) };
      Object.assign(answers, {
        "applications.myApplications": () => [app],
        "applications.update": (input: { data: object }) => { written(input); app = { ...app, ...input.data, updatedAt: new Date() }; return app; },
        "applications.submit": () => { app = { ...app, status: "submitted" }; return { success: true }; },
      });
    });

    it("loses what somebody takes out of it", async () => {
      app.status = "submitted";
      await show(<Apply />);
      await type(field("additionalNotes"), "");
      await press(button(/Save changes/));
      await settle();
      expect(written.mock.calls).toEqual([[{ id: 42, data: { additionalNotes: "" } }]]);
    });

    it("cleared and started over, takes nothing of the first project along", async () => {
      await show(<Apply />);
      await press(button(/Clear & start over/));
      await type(field("projectName"), "Second farm");
      await press(button(/Save Draft/));
      await settle();
      expect(app).toMatchObject({ projectName: "Second farm", vision: "", additionalNotes: "", landStatus: "seeking", currentPeopleCount: null, documentsUrl: "[]", mixedUse: "[]" });
    });

    it("takes in what another device wrote while this tab stood open, and keeps what was changed here", async () => {
      await show(<Apply />);
      await type(field("location"), "Lisbon");
      app = { ...app, vision: "Rewritten at noon.", location: "Porto", documentsUrl: '[{"name":"soil.pdf","url":"https://x/soil.pdf","size":1,"type":"application/pdf"}]', updatedAt: new Date() };
      await comeBack();
      expect(field("vision").value).toBe("Rewritten at noon.");
      expect(field("location").value).toBe("Lisbon");
      await press(button(/Save Draft/));
      await settle();
      expect(written.mock.calls).toEqual([[{ id: 42, data: { location: "Lisbon" } }]]);
    });

    it("takes the words with it that were written after the press, while there was no signal", async () => {
      await show(<Apply />);
      await type(field("vision"), "A farm.");
      await signal(false);
      await press(button(/Submit Application/));
      await settle();
      await type(field("vision"), "A farm that teaches.");
      await signal(true);
      await settle(200);
      expect(app).toMatchObject({ status: "submitted", vision: "A farm that teaches." });
      await settle(900);
      expect(localStorage.getItem("regen_apply_draft")).toBeNull();
    });

    it("says so when it was sent and only the last words were not", async () => {
      let submitted: () => void = () => {};
      answers["applications.submit"] = () => new Promise((ok) => { submitted = () => { app = { ...app, status: "submitted" }; ok({ success: true }); }; });
      await show(<Apply />);
      await press(button(/Submit Application/));
      await settle();
      await type(field("vision"), "One more thought.");
      answers["applications.update"] = () => NETWORK;
      submitted();
      await settle(200);
      expect(document.querySelector("[role=alert]")!.textContent).toBe("Your application is sent. The last things you wrote aren't in it yet, so press Save changes.");
      expect(button(/Save changes/)).toBeDefined();
      expect(field("vision").value).toBe("One more thought.");
    });

    it("isn't taken away when the clock of the computer is set back", async () => {
      await show(<Apply />);
      await type(field("vision"), "Half a sentence");
      const now = Date.now;
      vi.spyOn(Date, "now").mockImplementation(() => now.call(Date) - 3_600_000);
      await act(async () => { window.dispatchEvent(new Event("visibilitychange")); });
      await settle(150);
      expect(field("vision")?.value).toBe("Half a sentence");
    });
  });

  describe("in a browser that two people use", () => {
    it("keeps the words of each for that account, and signing out takes them away", async () => {
      localStorage.clear();
      answers["applications.myApplications"] = () => [];
      window.history.replaceState({}, "", "/apply");
      await show(<Apply />);
      await type(document.getElementById("projectName") as HTMLInputElement, "Mara's farm");
      await settle(900);
      expect(JSON.parse(localStorage.getItem("regen_apply_draft")!)).toMatchObject({ _for: ME.id, _unsaved: ["projectName"], projectName: "Mara's farm" });

      answers["auth.me"] = () => ({ ...ME, id: 8, name: "Tom" });
      await show(<Apply />);
      expect((document.getElementById("projectName") as HTMLInputElement).value).toBe("");
      expect(text()).not.toContain("Draft restored");

      answers["auth.me"] = () => ME;
      await show(<Apply />);
      expect((document.getElementById("projectName") as HTMLInputElement).value).toBe("Mara's farm");
      const Out = () => { const { logout } = useAuth(); return <button onClick={() => void logout()}>Sign out</button>; };
      answers["auth.logout"] = () => ({ success: true });
      await show(<Out />);
      await press(button(/Sign out/));
      await settle();
      expect(localStorage.getItem("regen_apply_draft")).toBeNull();
    });
  });

  it("is read again when the page opens, whatever a page before remembered", async () => {
    const Before = () => <p>{trpc.applications.myApplications.useQuery().data?.length ?? "…"}</p>;
    answers["applications.myApplications"] = () => [{ ...row, vision: "What it said an hour ago." }];
    localStorage.clear();
    await show(<Before />);
    answers["applications.myApplications"] = () => [row];
    await settle(20);
    await show(<Apply />, { fresh: false });
    await settle(150);
    expect((document.getElementById("vision") as HTMLTextAreaElement).value).toBe("Written on the phone, today.");
  });
});

describe("following somebody", () => {
  it("isn't ended by a press that comes before the page knows", async () => {
    answers["forumFeed.follows.isFollowing"] = () => HANG;
    await show(<FollowButton targetType="category" targetId="3" targetLabel="Water" />);
    await press(button(/^Follow Water/));
    await settle();
    expect(asked).not.toContain("forumFeed.follows.toggle");
    expect(corner()).toEqual([expect.stringMatching(/^We don't know yet whether you follow this\./)]);
  });
});

describe("a partner's application", () => {
  it("is never saved empty over the one that didn't load", async () => {
    answers["allianceApplications.mine"] = () => NETWORK;
    await show(<AllianceApply />);
    await settle(150);
    expect(text()).toMatch(/Your application didn't load/);
    expect(document.querySelector("input")).toBeNull();
    answers["allianceApplications.mine"] = () => [{ id: 1, status: "draft", organizationName: "Seed Commons", contactName: "Aiko", roles: [], tools: [] }];
    await press(button(/Try again/));
    await settle();
    expect([...document.querySelectorAll("input")].map((i) => i.value)).toContain("Seed Commons");
  });

  describe("while they write", () => {
    /** What the server has, and every save it was sent. */
    let app: Record<string, unknown> | null;
    const saves: unknown[] = [];
    const about = () => document.getElementById("supportDescription") as HTMLTextAreaElement;
    beforeEach(() => {
      app = { id: 1, status: "draft", organizationName: "Seed Commons", contactName: "Aiko", roles: "[]", tools: "[]", supportDescription: "Old words.", updatedAt: new Date(Date.now() - 60_000) };
      saves.length = 0;
      answers["allianceApplications.mine"] = () => (app ? [app] : []);
      answers["allianceApplications.save"] = (input) => { saves.push(input); app = { id: 1, status: "draft", ...app, ...(input as object), updatedAt: new Date() }; return app; };
    });

    it("sends only what was changed, and what came while a save was on its way as well", async () => {
      await show(<AllianceApply />);
      let go: () => void = () => {};
      const save = answers["allianceApplications.save"]!;
      answers["allianceApplications.save"] = (input) => new Promise((ok) => { go = () => ok(save(input)); });
      await type(about(), "New words.");
      await settle(1300);
      await type(about(), "New words. And one more, pasted.");
      go();
      await settle();
      expect(text()).toContain("Unsaved changes");
      answers["allianceApplications.save"] = save;
      await settle(1300);
      expect(saves).toEqual([{ supportDescription: "New words." }, { supportDescription: "New words. And one more, pasted." }]);
      expect(text()).toContain("Saved");
    }, 15_000);

    it("holds one save without a signal, however often they pause", async () => {
      app = null;
      await show(<AllianceApply />);
      await signal(false);
      for (const words of ["One.", "One. Two.", "One. Two. Three."]) { await type(about(), words); await settle(1300); }
      await signal(true);
      await settle(200);
      expect(saves).toHaveLength(1);
      await settle(1400);
      expect(app).toMatchObject({ supportDescription: "One. Two. Three." });
    }, 20_000);

    it("takes in what another device wrote, and never writes an older answer over it", async () => {
      await show(<AllianceApply />);
      app = { ...app, supportDescription: "Rewritten at noon.", updatedAt: new Date() };
      await comeBack();
      expect(about().value).toBe("Rewritten at noon.");
      await type(document.getElementById("organizationName") as HTMLInputElement, "Seed Commons Coop");
      await settle(1400);
      expect(saves).toEqual([{ organizationName: "Seed Commons Coop" }]);
    }, 15_000);
  });
});

describe("words", () => {
  it("added while the first were on their way stay in the box", async () => {
    let answer: (value: unknown) => void = () => {};
    answers["plays.getBySlug"] = () => ({ id: 1, slug: "p", name: "A play about soil", tags: [], endorsements: [], steps: [], adoptions: [], createdAt: new Date() });
    answers["plays.endorse"] = () => new Promise((ok) => { answer = ok; });
    window.history.replaceState({}, "", "/plays/p");
    await show(<Route path="/plays/:slug"><PlayDetail /></Route>);
    const box = () => document.querySelector<HTMLTextAreaElement>("textarea")!;
    await type(box(), "It fed us.");
    await press(button(/Endorse|Share|Submit/));
    await type(box(), "It fed us. All winter.");
    answer({ success: true });
    await settle();
    expect(box().value).toBe("All winter.");
  });

  it("for a signal stay until they are saved, and the trouble is said once", async () => {
    await show(<SignalControl proposalId={5} signal={{ mySignal: null, mySignalStale: false } as never} />);
    answers["assembly.signal"] = () => ({ success: true });
    await press(button(/^-1$/));
    await settle();
    const line = () => document.querySelector<HTMLInputElement>("input[type=text]");
    await type(line()!, "Name who waters it");
    answers["assembly.signal"] = () => new Refused("BAD_REQUEST", "This proposal has closed.");
    await press(button(/^Share$/));
    await settle(150);
    expect(line()!.value).toBe("Name who waters it");
    expect(document.querySelectorAll("[role=alert]")).toHaveLength(1);
    expect(corner()).toEqual([]);
    answers["assembly.signal"] = () => ({ success: true });
    await press(button(/^Share$/));
    await settle();
    expect(line()).toBeNull();
  });
});

describe("a link in a letter from the ship", () => {
  it("doesn't tell somebody they are off the list when no answer came", async () => {
    window.history.replaceState({}, "", "/ship/crew-list/unsubscribe?token=abc");
    answers["ship.crewList.unsubscribe"] = () => NETWORK;
    await show(<ShipCrewListAction mode="unsubscribe" />);
    expect(text()).toMatch(/That didn't go through\./);
    expect(text()).not.toMatch(/Nothing more to do/);
    expect(corner()).toEqual([]);
  });
  it("nor when the trouble was ours, and only a broken link is the link's fault", async () => {
    window.history.replaceState({}, "", "/ship/crew-list/unsubscribe?token=abc");
    answers["ship.crewList.unsubscribe"] = () => new Refused("INTERNAL_SERVER_ERROR", "Something went wrong on our side.");
    await show(<ShipCrewListAction mode="unsubscribe" />);
    expect(text()).toContain("You're still on the list. Please open the link again in a few minutes.");
    answers["ship.crewList.unsubscribe"] = () => new Refused("BAD_REQUEST", "The token is too short.");
    await show(<ShipCrewListAction mode="unsubscribe" />);
    expect(text()).toContain("That link isn't on the list.");
  });
});

describe("a press without a signal", () => {
  function Presses() {
    const plain = trpc.songs.vote.useMutation();
    const own = trpc.songs.submit.useMutation(quietly);
    const nobody = trpc.plays.trackView.useMutation(unpressed);
    const message = trpc.messages.messages.send.useMutation(saysItWaits);
    return (
      <>
        <button onClick={() => plain.mutate({ submissionId: 1 })}>Vote</button>
        <button onClick={() => own.mutate({ title: "a", artist: "b", audioUrl: "c" })}>Add song</button>
        <button onClick={() => nobody.mutate({ playId: 1 })}>Look</button>
        <button onClick={() => message.mutate({ conversationId: 1, content: "hi" })}>Send</button>
        <p>{plain.isSuccess ? "Voted" : "Not yet"}</p>
      </>
    );
  }

  it("says that it waits, and goes by itself when the signal is back", async () => {
    await show(<Presses />);
    await signal(false);
    await press(button(/Vote/));
    await settle();
    expect(corner()).toEqual([NO_SIGNAL_MSG]);
    expect(asked).not.toContain("songs.vote");
    await signal(true);
    await settle(120);
    expect(text()).toContain("Voted");
  });

  it("also where the page only has words for a failure, and never for what nobody pressed or what says it itself", async () => {
    await show(<Presses />);
    await signal(false);
    await press(button(/Look/));
    await press(button(/Send/));
    await settle();
    expect(corner()).toEqual([]);
    await press(button(/Add song/));
    await settle();
    expect(corner()).toEqual([NO_SIGNAL_MSG]);
  });

  it("isn't said of a press that only waits its turn", async () => {
    answers["newsletter.getPreferences"] = () => ({ email: "ada@meadow.example", isActive: true, pausedUntil: null, topics: { seasonal: true, open_access: true, season2: true, events: true, recordings: true } });
    answers["newsletter.savePreferences"] = () => HANG;
    window.history.replaceState({}, "", `/email-preferences?token=${TOKEN}`);
    await show(<EmailPreferences />);
    const [first, second] = document.querySelectorAll<HTMLElement>("fieldset button[aria-pressed]");
    await press(first);
    await press(second);
    await settle();
    expect(corner()).toEqual([]);
  });
});

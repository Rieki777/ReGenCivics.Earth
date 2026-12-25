/**
 * Films wait for a press.
 *
 * On 24 Dec 2026 /land, /play and /blog each loaded YouTube's player with the
 * page, /land and /play only to print a film's length.
 */
import { useState } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Route, Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";

vi.mock("@/lib/trpc", () => import("../../../harness/trpc-stub"));
vi.mock("@/_core/hooks/useAuth", () => ({ useAuth: () => ({ user: null, isAuthenticated: false, loading: false }) }));

import AutoplayVideo from "./AutoplayVideo";
import VideoEmbed from "./VideoEmbed";
import { QuestTier3Media } from "./QuestTier3Media";
import { defaultBoardState } from "@shared/sessionBoard";
import type { CourseMap } from "@shared/sessionCourse";

const frame = () => document.querySelector("iframe");
/** The box a film plays in, while it waits for the player. */
const waiting = () => screen.queryByRole("group", { name: "Loading the film" });
const scripts = () => [...document.querySelectorAll("script")].map((s) => s.src);
/** Everything on the page that would make the browser ask somebody for something. */
const asked = () => [...document.querySelectorAll("img, iframe, script, video, source, link")].flatMap((el) => el.getAttribute("src") ?? el.getAttribute("href") ?? []);

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  document.head.querySelectorAll("script").forEach((s) => s.remove());
});

describe("our own films", () => {
  const film = <AutoplayVideo videoId="slsblbvYHUk" title="Land Projects" thumbnailUrl="/still.webp" length="3:24" playLabel="Watch Introduction" />;

  it("ask for nothing but their picture until someone presses play", () => {
    render(film);
    expect(asked()).toEqual(["/img/800/~/still.webp"]);
    expect(screen.getByRole("button")).toHaveTextContent("3:24");
  });

  it("say what they are and how long, in words, starting with the words people see", () => {
    render(film);
    expect(screen.getByRole("button", { name: "Watch Introduction: Land Projects, 3 minutes 24 seconds" })).toBeInTheDocument();
  });

  it("leave the length out when nobody confirmed it", () => {
    render(<AutoplayVideo videoId="slsblbvYHUk" title="Land Projects" thumbnailUrl="/still.webp" />);
    expect(screen.getByRole("button", { name: "Play video: Land Projects" })).toHaveTextContent("");
  });

  it("start on a press, from the address that keeps no cookies", () => {
    render(film);
    fireEvent.click(screen.getByRole("button"));
    expect(frame()?.src).toMatch(/^https:\/\/www\.youtube-nocookie\.com\/embed\/slsblbvYHUk\?.*autoplay=1/);
    expect(frame()).toHaveAttribute("title", "Land Projects");
    expect(scripts()).toEqual([]);
  });

  describe("after the press", () => {
    beforeEach(() => { vi.useFakeTimers(); });
    afterEach(() => { vi.useRealTimers(); });
    /** Until something arrives, a frame holds an empty page of ours that we may look into. */
    const holds = (page: Document | null) => Object.defineProperty(frame()!, "contentDocument", { configurable: true, value: page });
    const pass = (ms: number) => act(() => vi.advanceTimersByTime(ms));
    const wayOn = () => screen.queryByRole("link", { name: "Watch it on YouTube" });
    const press = () => {
      render(film);
      fireEvent.click(screen.getByRole("button"));
      holds(document);
    };

    it("keep their still and say they are loading until the player is there", () => {
      press();
      expect(waiting()).toHaveTextContent("Loading the film");
      expect(waiting()!.style.backgroundImage).toContain("/still.webp");
      fireEvent.load(frame()!);
      expect(waiting()).toBeNull();
      expect(screen.queryByText("Loading the film")).toBeNull();
      pass(60_000);
      expect(wayOn()).toBeNull();
    });

    it("stop saying so after half a minute, when the player came and one part of it is still loading", () => {
      press();
      holds(null); // its page is there now, and it is not ours to look into
      pass(29_000);
      expect(waiting()).not.toBeNull();
      pass(1_000);
      expect(waiting()).toBeNull();
      expect(wayOn()).toBeNull();
    });

    it("link to their own page when nothing comes at all, and play after all if it does", () => {
      press();
      pass(15_000);
      expect(screen.getByRole("group", { name: "This film isn't loading here." })).toContainElement(wayOn());
      expect(wayOn()).toHaveAttribute("href", "https://www.youtube.com/watch?v=slsblbvYHUk");
      pass(20_000);
      expect(wayOn()).not.toBeNull();
      fireEvent.load(frame()!);
      expect(wayOn()).toBeNull();
    });

    it("link to it at once when a content blocker stops the player", () => {
      press();
      Object.defineProperty(waiting()!, "offsetHeight", { value: 360 }); // and the frame's stays 0: Chrome folds it up
      fireEvent.load(frame()!);
      expect(wayOn()).not.toBeNull();
    });
  });

  it("take the keyboard along: it waits in the film's box, and moves into the player once that has loaded", () => {
    // A frame focused before its page arrives looks focused and gets no keys.
    render(<>{film}<a href="#next">Next</a></>);
    const button = screen.getByRole("button");
    button.focus();
    fireEvent.click(button);
    expect(document.activeElement).toBe(waiting());
    expect(fireEvent.keyDown(waiting()!, { key: " " })).toBe(false); // Space doesn't scroll the film away
    fireEvent.load(frame()!);
    expect(document.activeElement).toBe(frame());

    // Somebody who has moved on keeps their place.
    cleanup();
    render(<>{film}<a href="#next">Next</a></>);
    fireEvent.click(screen.getByRole("button"));
    screen.getByRole("link", { name: "Next" }).focus();
    fireEvent.load(frame()!);
    expect(document.activeElement).toBe(screen.getByRole("link", { name: "Next" }));
  });

  it("another film in the same place waits for its own press, and so does the first one when it comes back", () => {
    const { rerender } = render(film);
    fireEvent.click(screen.getByRole("button"));
    rerender(<AutoplayVideo videoId="XdhPXocPf9g" title="Liminal Village" thumbnailUrl="/other.webp" />);
    expect(asked()).toEqual(["/img/800/~/other.webp"]);
    rerender(film);
    expect(asked()).toEqual(["/img/800/~/still.webp"]);
  });

  it("offline, the first press keeps the still and says why, and a second one tries anyway", () => {
    const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    render(film);
    fireEvent.click(screen.getByRole("button"));
    expect(asked()).toEqual(["/img/800/~/still.webp"]);
    expect(screen.getByRole("status")).toHaveTextContent("You're offline. This film needs a connection.");
    expect(screen.getByRole("button")).toHaveTextContent("You're offline. This film needs a connection.");
    fireEvent.click(screen.getByRole("button"));
    expect(frame()).not.toBeNull();

    cleanup();
    render(film);
    fireEvent.click(screen.getByRole("button"));
    online.mockReturnValue(true); // back on a connection
    fireEvent.click(screen.getByRole("button"));
    expect(frame()).not.toBeNull();
  });

  it("drop a still that doesn't load, and can still be pressed", () => {
    render(film);
    fireEvent.error(document.querySelector("img")!);
    expect(document.querySelector("img")).toBeNull();
    fireEvent.click(screen.getByRole("button"));
    expect(frame()).not.toBeNull();
  });

  it("have nothing to press while they are still being made", () => {
    render(<AutoplayVideo comingSoon videoId="" title="Planting a healing hole" thumbnailUrl="/still.webp" />);
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByText("Video Coming Soon")).toHaveTextContent("Video Coming Soon: Planting a healing hole");
  });
});

describe("a member's film", () => {
  it.each([
    ["https://youtu.be/jxKR-WneJp0", "YouTube", "https://www.youtube-nocookie.com/embed/jxKR-WneJp0?autoplay=1"],
    ["https://vimeo.com/76979871", "Vimeo", "https://player.vimeo.com/video/76979871?byline=0&portrait=0&autoplay=1"],
    ["https://www.loom.com/share/0123456789abcdef", "Loom", "https://www.loom.com/embed/0123456789abcdef?autoplay=1"],
    ["https://example.wistia.com/medias/abcde12345", "Wistia", "https://fast.wistia.net/embed/iframe/abcde12345?autoPlay=true"],
  ])("%s waits, says it plays on %s, then plays", (url, service, player) => {
    render(<VideoEmbed url={url} title="Hill Farm" />);
    expect(asked().filter((src) => !src.startsWith("https://i.ytimg.com/"))).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: `Play Hill Farm on ${service}` }));
    expect(frame()?.src.startsWith(player)).toBe(true);
    expect(document.activeElement).toBe(waiting());
    // Stopped by a content blocker, it leads to the member's own link.
    Object.defineProperty(waiting()!, "offsetHeight", { value: 360 });
    fireEvent.load(frame()!);
    expect(screen.getByRole("link", { name: `Watch it on ${service}` })).toHaveAttribute("href", url);
  });

  it("without a picture its title is on the button, or its address when it has none", () => {
    const { rerender } = render(<VideoEmbed url="https://vimeo.com/76979871" title="The lower pond" />);
    expect(screen.getByRole("button", { name: "Play The lower pond on Vimeo" })).toHaveTextContent("The lower pond");
    rerender(<VideoEmbed url="https://www.loom.com/share/0123456789abcdef" />);
    expect(screen.getByRole("button", { name: "Play loom.com/share/0123456789abcdef on Loom" })).toHaveTextContent("loom.com/share/0123456789abcdef");
  });

  it("another film in the same place waits for its own press", () => {
    const { rerender } = render(<VideoEmbed url="https://vimeo.com/76979871" title="The lower pond" />);
    fireEvent.click(screen.getByRole("button"));
    rerender(<VideoEmbed url="https://vimeo.com/12345678" title="The barn" />);
    expect(asked()).toEqual([]);
    expect(screen.getByRole("button", { name: "Play The barn on Vimeo" })).toBeInTheDocument();
  });

  it("an address we can't play is a link that says which film it is", () => {
    render(<VideoEmbed url="https://www.dailymotion.com/video/x8abcd1" />);
    expect(asked()).toEqual([]);
    expect(screen.getByRole("link", { name: /^Watch Video\s*dailymotion\.com\/video\/x8abcd1$/ })).toHaveAttribute("href", "https://www.dailymotion.com/video/x8abcd1");
  });

  it("a file on somebody else's server waits too, and ours shows itself at once", () => {
    const { unmount } = render(<VideoEmbed url="https://films.example/hill-farm.mp4" title="Hill Farm" />);
    expect(asked()).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Play Hill Farm" }));
    expect(asked()).toEqual(["https://films.example/hill-farm.mp4"]);
    expect(document.activeElement).toBe(document.querySelector("video"));
    unmount();
    render(<VideoEmbed url="https://assets.regencivics.earth/hill-farm.mp4" title="Hill Farm" />);
    expect(document.querySelector("video")).toHaveAttribute("src", "https://assets.regencivics.earth/hill-farm.mp4");
    // Not ours, whatever its name ends in.
    cleanup();
    render(<VideoEmbed url="https://notregencivics.earth/hill-farm.mp4" />);
    expect(asked()).toEqual([]);
  });
});

it("a quest's film waits under the quest's own art", () => {
  render(<QuestTier3Media questId={0} slug="quest" title="Quest 0: Fire" videoUrl="https://www.youtube.com/watch?v=U5ZTTy0SCaA" videoLength="6:26" picture="/images/quests/quest-00-fire.webp" />);
  expect(asked()).toEqual(["/img/800/~/images/quests/quest-00-fire.webp"]);
  fireEvent.click(screen.getByRole("button", { name: "Play video: Quest 0: Fire walkthrough, 6 minutes 26 seconds" }));
  expect(frame()?.src).toMatch(/youtube-nocookie\.com\/embed\/U5ZTTy0SCaA/);
});

/**
 * The two players this site talks to load YouTube's script, which sets
 * cookies. Each test gets fresh copies of the modules, since the loader keeps
 * the script once it has it.
 */
describe("players the page talks to", () => {
  type Made = { el: HTMLElement; opts: any; destroyed: boolean };
  let made: Made[];

  // The first load of the board's modules is slow on a busy machine.
  beforeAll(async () => {
    await import("./VideoWithTutor");
    await import("./session-board/CoursePlayer");
  }, 120_000);
  beforeEach(() => {
    vi.resetModules();
    made = [];
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    delete (window as any).YT;
    delete (window as any).onYouTubeIframeAPIReady;
    vi.useRealTimers();
  });

  /** YouTube's script arriving: a stand-in that swaps the box for a frame, and puts it back when told to go, as the real one does. */
  function scriptArrives(at = 95) {
    (window as any).YT = {
      Player: class {
        frame = document.createElement("iframe");
        record: Made;
        constructor(el: HTMLElement, opts: any) {
          this.record = { el, opts, destroyed: false };
          made.push(this.record);
          el.replaceWith(this.frame);
        }
        getCurrentTime() { return at; }
        destroy() {
          this.record.destroyed = true;
          this.frame.replaceWith(this.record.el);
        }
      },
    };
    (window as any).onYouTubeIframeAPIReady();
  }

  /** Presses the film, and the script never comes: the page waits its ten seconds. */
  async function pressAndGiveUp(press: () => void) {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    press();
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    vi.useRealTimers();
    await waitFor(() => expect(frame()).not.toBeNull());
  }

  async function watchPage() {
    const { default: VideoWithTutor } = await import("./VideoWithTutor");
    return render(<VideoWithTutor url="https://www.youtube.com/watch?v=U5ZTTy0SCaA" title="Quests and games" />);
  }

  const MAP: CourseMap = {
    season: "Season 2", week: 2, liveVideoId: "JS8YoJE1PUI", editedVideoId: null,
    spans: [[60, 300], [300, 420]].map(([liveStart, liveEnd], stageIndex) => ({
      stageIndex, liveStart, liveEnd, editedStart: null, editedEnd: null, liveConfidence: "high", editedConfidence: null, confidence: "high", evidence: "", adminEdited: false,
    })),
  };
  /** Two stages with a clip each, and a button of the board's own that moves on. */
  async function boardClip(markWatched = vi.fn()) {
    const { CoursePlayer } = await import("./session-board/CoursePlayer");
    function Board() {
      const [stage, setStage] = useState(0);
      return (
        <>
          <button onClick={() => setStage(stage + 1)}>Onward</button>
          <CoursePlayer
            week={2} stageIndex={stage} stages={[{ name: "Welcome", short: "Welcome" }, { name: "Breath", short: "Breath" }]} map={MAP}
            progress={{ mode: "live", stage: 0, watched: [] }} setMode={() => {}} markWatched={markWatched} onGo={setStage}
          />
        </>
      );
    }
    render(<Board />);
    return markWatched;
  }

  it("the film with the guide loads nothing of YouTube's until it is pressed", async () => {
    await watchPage();
    expect(scripts()).toEqual([]);
    expect(frame()).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Play video: Quests and games" }));
    expect(scripts()).toEqual(["https://www.youtube.com/iframe_api"]);
    scriptArrives();
    await waitFor(() => expect(made).toHaveLength(1));
    expect(made[0].opts).toMatchObject({ host: "https://www.youtube-nocookie.com", videoId: "U5ZTTy0SCaA", playerVars: { autoplay: 1 } });
    // YouTube's script puts its frame there empty. That is not the player arriving.
    expect(document.activeElement).toBe(waiting());
    fireEvent.load(frame()!);
    expect(document.activeElement).toBe(waiting());
    frame()!.src = "https://www.youtube-nocookie.com/embed/U5ZTTy0SCaA";
    fireEvent.load(frame()!);
    expect(document.activeElement).toBe(frame());
    expect(waiting()).toBeNull();
  });

  it("the guide still hears where the film is, and answers before it starts too", async () => {
    await watchPage();
    // The stub the components were given: mocks outlive a module reset.
    const { mutationLog } = (await import("@/lib/trpc")) as unknown as typeof import("../../../harness/trpc-stub");
    fireEvent.click(screen.getByRole("button", { name: "What am I looking at?" }));
    expect(mutationLog.at(-1)).toMatchObject({ path: "videoTutor.ask", input: { currentTimeSec: 0 } });
    fireEvent.click(screen.getByRole("button", { name: "Play video: Quests and games" }));
    scriptArrives(95.4);
    await waitFor(() => expect(made).toHaveLength(1));
    fireEvent.change(screen.getByRole("textbox", { name: /Ask about the moment/ }), { target: { value: "Who is this?" } });
    fireEvent.click(screen.getByRole("button", { name: "Ask" }));
    expect(mutationLog.at(-1)).toMatchObject({ path: "videoTutor.ask", input: { currentTimeSec: 95, question: "Who is this?" } });
  });

  it("focus stays where the person went while the player was loading", async () => {
    await watchPage();
    fireEvent.click(screen.getByRole("button", { name: "Play video: Quests and games" }));
    const question = screen.getByRole("textbox", { name: /Ask about the moment/ });
    question.focus();
    scriptArrives();
    await waitFor(() => expect(made).toHaveLength(1));
    expect(document.activeElement).toBe(question);
  });

  it("the film still plays when YouTube's script is blocked, and the guide goes by the time in the question", async () => {
    await watchPage();
    fireEvent.click(screen.getByRole("button", { name: "Play video: Quests and games" }));
    fireEvent.error(document.querySelector("script")!);
    await waitFor(() => expect(frame()?.src).toMatch(/^https:\/\/www\.youtube-nocookie\.com\/embed\/U5ZTTy0SCaA\?autoplay=1/));
    expect(document.activeElement).toBe(waiting());

    const { mutationLog } = (await import("@/lib/trpc")) as unknown as typeof import("../../../harness/trpc-stub");
    expect(screen.queryByRole("button", { name: "Explain this part" })).toBeNull();
    const question = screen.getByRole("textbox", { name: "Ask about this film" });
    expect(question).toHaveAccessibleDescription("The Guide can't see where you are in the film. Say the time in your question, like 7:32.");
    for (const [words, seconds] of [["What did he say at 7:32?", 452], ["And at 1:02:09?", 3729], ["Who is he?", 0]] as const) {
      fireEvent.change(question, { target: { value: words } });
      fireEvent.click(screen.getByRole("button", { name: "Ask" }));
      expect(mutationLog.at(-1)).toMatchObject({ path: "videoTutor.ask", input: { currentTimeSec: seconds, question: words } });
    }
    expect(screen.getAllByText(/^at \d/).map((el) => el.textContent)).toEqual(["at 7:32", "at 62:09"]);
  });

  it("the plain player that steps in never takes the keyboard from somebody typing", async () => {
    await watchPage();
    const question = screen.getByRole("textbox", { name: /Ask about/ });
    await pressAndGiveUp(() => {
      fireEvent.click(screen.getByRole("button", { name: "Play video: Quests and games" }));
      question.focus();
    });
    expect(document.activeElement).toBe(question);
    fireEvent.load(frame()!);
    expect(document.activeElement).toBe(question);
  });

  it("a week board's clip keeps its start and end, plays on one press, and is marked watched at its end", async () => {
    const markWatched = await boardClip();
    expect(scripts()).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Play clip: Welcome, 1:00 to 5:00" }));
    scriptArrives();
    await waitFor(() => expect(made).toHaveLength(1));
    expect(made[0].opts).toMatchObject({ host: "https://www.youtube-nocookie.com", videoId: "JS8YoJE1PUI", playerVars: { autoplay: 1, start: 60, end: 300 } });
    expect(document.activeElement).toBe(waiting());
    made[0].opts.events.onStateChange({ data: 1 });
    expect(markWatched).not.toHaveBeenCalled();
    act(() => made[0].opts.events.onStateChange({ data: 0 }));
    expect(markWatched).toHaveBeenCalledWith(0);
    cleanup();
    expect(made[0].destroyed).toBe(true);
  });

  it("moving on from a playing clip starts nothing and leaves the keyboard where it is", async () => {
    await boardClip();
    fireEvent.click(screen.getByTestId("course-play"));
    scriptArrives();
    await waitFor(() => expect(made).toHaveLength(1));
    const onward = screen.getByRole("button", { name: "Onward" });
    onward.focus();
    fireEvent.click(onward);
    await act(() => new Promise((r) => setTimeout(r, 20)));
    expect(screen.getByRole("button", { name: "Play clip: Breath, 5:00 to 7:00" })).toBeInTheDocument();
    expect(made).toHaveLength(1);
    expect(made[0].destroyed).toBe(true);
    expect(document.activeElement).toBe(onward);
  });

  it("a clip's own Next leads to the next clip, or to the stage's heading where there is none", async () => {
    const { mockData } = (await import("@/lib/trpc")) as unknown as typeof import("../../../harness/trpc-stub");
    Object.assign(mockData, {
      "sessionBoard.get": {
        week: 2, status: "open", version: 1, serverNow: Date.now(), state: defaultBoardState(2), canFacilitate: true,
        notes: [], hands: {}, offers: {}, offerPeople: null, projects: [], items: [],
      },
      "sessionBoard.version": { version: 1, status: "open" },
      "sessionBoard.course": MAP,
    });
    // jsdom has none of these.
    Element.prototype.scrollTo ??= () => undefined;
    vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} }));
    const { default: SessionBoard } = await import("@/pages/SessionBoard");
    render(
      <Router hook={memoryLocation({ path: "/season2/week/2", static: true }).hook}>
        <Route path="/season2/week/:week"><SessionBoard /></Route>
      </Router>,
    );
    for (const [clip, leadsTo] of [["Welcome", "button"], ["Drop in", "heading"]] as const) {
      fireEvent.click(screen.getByRole("button", { name: new RegExp(`^Play clip: ${clip}`) }));
      if (made.length === 0) scriptArrives();
      await waitFor(() => expect(frame()).not.toBeNull());
      act(() => made.at(-1)!.opts.events.onStateChange({ data: 0 }));
      const next = screen.getByTestId("course-next");
      next.focus();
      fireEvent.click(next);
      expect(document.activeElement).toBe(leadsTo === "button" ? screen.getByTestId("course-play") : document.querySelector(".sb-stage h1, .sb-stage h2"));
    }
  }, 60_000);

  it("a script that came too late for one clip plays the next one at once", async () => {
    await boardClip();
    await pressAndGiveUp(() => fireEvent.click(screen.getByTestId("course-play")));
    scriptArrives();
    expect(made).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "Onward" }));
    fireEvent.click(screen.getByTestId("course-play"));
    await waitFor(() => expect(made).toHaveLength(1));
    expect(scripts()).toHaveLength(1);
  });

  it("a script that came half is asked for afresh on the next press", async () => {
    await boardClip();
    await pressAndGiveUp(() => {
      fireEvent.click(screen.getByTestId("course-play"));
      // The first part leaves this behind, and while it is there asks for nothing more.
      (window as any).YT = { loading: 1, loaded: 0 };
    });
    fireEvent.click(screen.getByRole("button", { name: "Onward" }));
    fireEvent.click(screen.getByTestId("course-play"));
    expect((window as any).YT).toBeUndefined();
    expect(scripts()).toHaveLength(2);
    scriptArrives();
    await waitFor(() => expect(made).toHaveLength(1));
  });

  it("a week board's clip plays, start and end kept, when the script never comes", async () => {
    await boardClip();
    await pressAndGiveUp(() => fireEvent.click(screen.getByTestId("course-play")));
    const src = new URL(frame()!.src);
    expect(src.host).toBe("www.youtube-nocookie.com");
    expect([src.searchParams.get("start"), src.searchParams.get("end")]).toEqual(["60", "300"]);
  });
});

it("our own still comes in the size of the screen, and somebody else's as it is", async () => {
  const { FilmButton } = await import("./FilmButton");
  const { rerender } = render(<FilmButton name="Play video: The creek" picture="/img/1920/creek.jpg.webp" onPress={() => {}} />);
  const still = () => screen.getByRole("button", { name: "Play video: The creek" }).querySelector("img")!;
  expect(still().getAttribute("srcset")).toBe("/img/320/creek.jpg.webp 320w, /img/480/creek.jpg.webp 480w, /img/800/creek.jpg.webp 800w, /img/1200/creek.jpg.webp 1200w, /img/1600/creek.jpg.webp 1600w");
  expect(still()).toHaveAttribute("sizes");
  rerender(<FilmButton name="Play video: The creek" picture="https://i.ytimg.com/vi/abc/hqdefault.jpg" onPress={() => {}} />);
  expect(still()).not.toHaveAttribute("srcset");
});

it("a still from YouTube comes in the size of the screen too", async () => {
  const { FilmButton } = await import("./FilmButton");
  render(<FilmButton name="Play video: A steward" picture="https://i.ytimg.com/vi/Rbwb2I7RdFM/maxresdefault.jpg" onPress={() => {}} />);
  const still = screen.getByRole("button", { name: "Play video: A steward" }).querySelector("img")!;
  expect(still.getAttribute("srcset")).toBe(["mqdefault.jpg 320w", "sddefault.jpg 640w", "maxresdefault.jpg 1280w"].map((s) => `https://i.ytimg.com/vi/Rbwb2I7RdFM/${s}`).join(", "));
  expect(still).toHaveAttribute("src", "https://i.ytimg.com/vi/Rbwb2I7RdFM/maxresdefault.jpg");
});

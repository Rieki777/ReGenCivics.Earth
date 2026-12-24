/**
 * Films wait for a press.
 *
 * On 24 Dec 2026 /land, /play and /blog each loaded YouTube's player with the
 * page, for people who had chosen "Essential Only" and pressed nothing. /land
 * and /play did it only to print a film's length.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("@/lib/trpc", () => import("../../../harness/trpc-stub"));
vi.mock("@/_core/hooks/useAuth", () => ({ useAuth: () => ({ user: null, isAuthenticated: false, loading: false }) }));

import AutoplayVideo from "./AutoplayVideo";
import VideoEmbed from "./VideoEmbed";
import { QuestTier3Media } from "./QuestTier3Media";
import type { CourseMap } from "@shared/sessionCourse";

const frame = () => document.querySelector("iframe");
const scripts = () => [...document.querySelectorAll("script")].map((s) => s.src);
/** Everything on the page that would make the browser ask somebody for something. */
const asked = () => [...document.querySelectorAll("img, iframe, script, video, source, link")].flatMap((el) => el.getAttribute("src") ?? el.getAttribute("href") ?? []);

afterEach(() => {
  cleanup();
  document.head.querySelectorAll("script").forEach((s) => s.remove());
});

describe("our own films", () => {
  const film = <AutoplayVideo videoId="slsblbvYHUk" title="Land Projects" thumbnailUrl="/still.webp" length="3:24" playLabel="Watch Introduction" />;

  it("ask for nothing but their picture until someone presses play", () => {
    render(film);
    expect(asked()).toEqual(["/still.webp"]);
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

  it("start on a press, from the address that keeps no cookies, and take the keyboard along", () => {
    render(film);
    const button = screen.getByRole("button");
    button.focus();
    fireEvent.click(button);
    expect(frame()?.src).toMatch(/^https:\/\/www\.youtube-nocookie\.com\/embed\/slsblbvYHUk\?.*autoplay=1/);
    expect(frame()).toHaveAttribute("title", "Land Projects");
    expect(document.activeElement).toBe(frame());
    expect(scripts()).toEqual([]);
  });

  it("hand over the keyboard again once the player has loaded, unless the person has moved on", () => {
    // A frame focused before its page arrives looks focused and gets no keys.
    render(<>{film}<a href="#next">Next</a></>);
    fireEvent.click(screen.getByRole("button"));
    const focused = vi.spyOn(frame()!, "focus");
    fireEvent.load(frame()!);
    expect(focused).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(frame());

    cleanup();
    render(<>{film}<a href="#next">Next</a></>);
    fireEvent.click(screen.getByRole("button"));
    screen.getByRole("link", { name: "Next" }).focus();
    fireEvent.load(frame()!);
    expect(document.activeElement).toBe(screen.getByRole("link", { name: "Next" }));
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
    ["https://www.dailymotion.com/video/x8abcd1", "Dailymotion", "https://www.dailymotion.com/embed/video/x8abcd1?autoplay=1"],
  ])("%s waits, says it plays on %s, then plays", (url, service, player) => {
    render(<VideoEmbed url={url} title="Hill Farm" />);
    expect(asked().filter((src) => !src.startsWith("https://i.ytimg.com/"))).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: `Play Hill Farm on ${service}` }));
    expect(frame()?.src.startsWith(player)).toBe(true);
    expect(document.activeElement).toBe(frame());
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
  expect(asked()).toEqual(["/images/quests/quest-00-fire.webp"]);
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
    delete (window as any).YT;
    delete (window as any).onYouTubeIframeAPIReady;
    vi.useRealTimers();
  });

  /** YouTube's script arriving: a stand-in that swaps the box for a frame, as the real one does. */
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
        getIframe() { return this.frame; }
        getCurrentTime() { return at; }
        destroy() { this.record.destroyed = true; }
      },
    };
    (window as any).onYouTubeIframeAPIReady();
  }

  async function watchPage() {
    const { default: VideoWithTutor } = await import("./VideoWithTutor");
    return render(<VideoWithTutor url="https://www.youtube.com/watch?v=U5ZTTy0SCaA" title="Quests and games" />);
  }

  const MAP: CourseMap = {
    season: "Season 2", week: 2, liveVideoId: "JS8YoJE1PUI", editedVideoId: null,
    spans: [{ stageIndex: 0, liveStart: 60, liveEnd: 300, editedStart: null, editedEnd: null, liveConfidence: "high", editedConfidence: null, confidence: "high", evidence: "", adminEdited: false }],
  };
  async function boardClip(markWatched = vi.fn()) {
    const { CoursePlayer } = await import("./session-board/CoursePlayer");
    render(
      <CoursePlayer
        week={2} stageIndex={0} stages={[{ name: "Welcome", short: "Welcome" }, { name: "Breath", short: "Breath" }]} map={MAP}
        progress={{ mode: "live", stage: 0, watched: [] }} setMode={() => {}} markWatched={markWatched} onGo={() => {}}
      />,
    );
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
    expect(document.activeElement).toBe(frame());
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

  it("the film still plays when YouTube's script is blocked", async () => {
    await watchPage();
    fireEvent.click(screen.getByRole("button", { name: "Play video: Quests and games" }));
    fireEvent.error(document.querySelector("script")!);
    await waitFor(() => expect(frame()?.src).toMatch(/^https:\/\/www\.youtube-nocookie\.com\/embed\/U5ZTTy0SCaA\?autoplay=1/));
  });

  it("a week board's clip keeps its start and end, plays on one press, and is marked watched at its end", async () => {
    const markWatched = await boardClip();
    expect(scripts()).toEqual([]);
    fireEvent.click(screen.getByTestId("course-play"));
    scriptArrives();
    await waitFor(() => expect(made).toHaveLength(1));
    expect(made[0].opts).toMatchObject({ host: "https://www.youtube-nocookie.com", videoId: "JS8YoJE1PUI", playerVars: { autoplay: 1, start: 60, end: 300 } });
    expect(document.activeElement).toBe(frame());
    made[0].opts.events.onStateChange({ data: 1 });
    expect(markWatched).not.toHaveBeenCalled();
    act(() => made[0].opts.events.onStateChange({ data: 0 }));
    expect(markWatched).toHaveBeenCalledWith(0);
    cleanup();
    expect(made[0].destroyed).toBe(true);
  });

  it("a week board's clip plays, start and end kept, when the script never comes", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    await boardClip();
    fireEvent.click(screen.getByTestId("course-play"));
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    vi.useRealTimers();
    await waitFor(() => expect(frame()).not.toBeNull());
    const src = new URL(frame()!.src);
    expect(src.host).toBe("www.youtube-nocookie.com");
    expect([src.searchParams.get("start"), src.searchParams.get("end")]).toEqual(["60", "300"]);
  });
});

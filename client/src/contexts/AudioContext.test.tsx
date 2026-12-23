/**
 * The hymn player wraps every hub page. Until 2026-12-17 its audio element got
 * a src on mount, and Chrome downloaded about 1.5 MB of the first song during
 * every page load, before anyone pressed play (ADR-83). These hold the fix:
 * no source until a play, and the saved position survives a visit without one.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, act } from "@testing-library/react";
import { AudioProvider, useAudio } from "./AudioContext";

const KEY = "regen-audio-state-v1";
let created: HTMLAudioElement[] = [];
let api: ReturnType<typeof useAudio> | null = null;

function Probe() {
  api = useAudio();
  return null;
}

beforeEach(() => {
  created = [];
  api = null;
  localStorage.clear();
  const RealAudio = window.Audio;
  vi.stubGlobal("Audio", function AudioSpy() {
    const a = new RealAudio();
    created.push(a);
    return a;
  });
  vi.spyOn(HTMLMediaElement.prototype, "load").mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("AudioProvider", () => {
  it("gives the audio element no source until someone plays", () => {
    render(<AudioProvider><Probe /></AudioProvider>);
    expect(created).toHaveLength(1);
    expect(created[0].getAttribute("src")).toBeNull();
    expect(HTMLMediaElement.prototype.load).not.toHaveBeenCalled();

    act(() => api!.nextSong());
    expect(created[0].getAttribute("src")).toBeNull();

    act(() => api!.togglePlay());
    expect(created[0].src).toMatch(/\/audio\/.+\.mp3$/);
    expect(created[0].src).toContain(api!.currentSong!.src);
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);
  });

  it("keeps the saved position through a visit with no play", () => {
    localStorage.setItem(KEY, JSON.stringify({ index: 0, time: 42, volume: 0.7, muted: false }));
    const { unmount } = render(<AudioProvider><Probe /></AudioProvider>);
    window.dispatchEvent(new Event("pagehide"));
    unmount();
    expect(JSON.parse(localStorage.getItem(KEY)!).time).toBe(42);
  });
});

import { describe, expect, it, vi } from "vitest";
import {
  controllerReloadAction,
  mayReloadForMissingFile,
  offerCanLoseWork,
  quietMomentReload,
  refreshWhenOnline,
  reloadWouldCost,
  shouldReloadOnControllerChange,
  UPDATE_READY_EVENT,
} from "./serviceWorkerReload";

const idle = { fieldFocused: false, dictationListening: false, unsentWords: false, losableWork: false, playing: false, reading: false };

describe("service worker controllerchange guard", () => {
  it("does not reload on the first install", () => {
    expect(shouldReloadOnControllerChange(false, false)).toBe(false);
    expect(controllerReloadAction({ ...idle, hadController: false, refreshing: false, fieldFocused: true })).toBe("skip");
  });

  it("reloads exactly once when a controller was already running and nothing is held", () => {
    expect(controllerReloadAction({ ...idle, hadController: true, refreshing: false })).toBe("reload");
    expect(controllerReloadAction({ ...idle, hadController: true, refreshing: true })).toBe("skip");
  });

  it("waits for somebody who is reading, without a button, and asks a typist who has scrolled as before", () => {
    expect(controllerReloadAction({ ...idle, reading: true, hadController: true, refreshing: false })).toBe("later");
    expect(controllerReloadAction({ ...idle, reading: true, unsentWords: true, hadController: true, refreshing: false })).toBe("hold");
    expect(controllerReloadAction({ ...idle, reading: true, hadController: false, refreshing: false })).toBe("skip");
    // It costs a reader nothing once they leave the page or put the tab away.
    expect(quietMomentReload("page", idle)).toBe(true);
    expect(quietMomentReload("hidden", idle)).toBe(true);
  });

  it("cuts off no film and no song, with the tab in the background or on the next page either", () => {
    const listening = { ...idle, playing: true };
    expect(controllerReloadAction({ ...listening, hadController: true, refreshing: false })).toBe("later");
    expect(quietMomentReload("hidden", listening)).toBe(false);
    expect(quietMomentReload("page", listening)).toBe(false);
  });

  // Until 2026-12-23 only the week board held, and a half-written forum post
  // was reloaded away the moment someone came back to the tab after a deploy.
  it("holds on every page while a field has the focus, dictation listens, or words are unsent", () => {
    for (const held of [{ fieldFocused: true }, { dictationListening: true }, { unsentWords: true }]) {
      expect(controllerReloadAction({ ...idle, ...held, hadController: true, refreshing: false }), JSON.stringify(held)).toBe("hold");
      expect(reloadWouldCost({ ...idle, ...held })).toBe(true);
    }
  });
});

describe("the offer", () => {
  it("is one tap when nothing can be lost, and warns when work or a microphone can", () => {
    expect(offerCanLoseWork(idle)).toBe(false);
    expect(offerCanLoseWork({ ...idle, fieldFocused: true })).toBe(false);
    expect(offerCanLoseWork({ ...idle, unsentWords: true, losableWork: true })).toBe(true);
    // The campaign builder's draft keeps its words: hold, but don't say they'd be lost.
    expect(offerCanLoseWork({ ...idle, unsentWords: true, losableWork: false })).toBe(false);
    expect(offerCanLoseWork({ ...idle, dictationListening: true })).toBe(true);
  });
});

describe("the quiet moment for a held update", () => {
  it("reloads on the next page when nothing is held", () => {
    expect(quietMomentReload("page", idle)).toBe(true);
    expect(quietMomentReload("page", { ...idle, unsentWords: true })).toBe(false);
    expect(quietMomentReload("page", { ...idle, fieldFocused: true })).toBe(false);
  });

  it("reloads a hidden tab only with nothing unsent", () => {
    expect(quietMomentReload("hidden", idle)).toBe(true);
    // Focus left in a field of a hidden tab costs nothing; its words do.
    expect(quietMomentReload("hidden", { ...idle, fieldFocused: true })).toBe(true);
    expect(quietMomentReload("hidden", { ...idle, unsentWords: true })).toBe(false);
    expect(quietMomentReload("hidden", { ...idle, dictationListening: true })).toBe(false);
  });
});

describe("a file that is gone since a deploy", () => {
  it("reloads once per page in half a minute, and again after that or on another page", () => {
    sessionStorage.clear();
    expect(mayReloadForMissingFile("/community/post/7", 1_000)).toBe(true);
    expect(mayReloadForMissingFile("/community/post/7", 20_000)).toBe(false);
    expect(mayReloadForMissingFile("/fund", 21_000)).toBe(true);
    expect(mayReloadForMissingFile("/fund", 51_500)).toBe(true);
  });

  it("waits with no signal, and remembers nothing about it", () => {
    const signal = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    expect(mayReloadForMissingFile("/apply/status", 100_000)).toBe(false);
    signal.mockReturnValue(true);
    expect(mayReloadForMissingFile("/apply/status", 100_500)).toBe(true);
    signal.mockRestore();
  });

  it("missed without a signal, asks for a refresh once it is back, and once", () => {
    const asks = vi.fn();
    window.addEventListener(UPDATE_READY_EVENT, asks);
    refreshWhenOnline();
    refreshWhenOnline();
    expect(asks).not.toHaveBeenCalled();
    window.dispatchEvent(new Event("online"));
    window.dispatchEvent(new Event("online"));
    expect(asks).toHaveBeenCalledTimes(1);
    window.removeEventListener(UPDATE_READY_EVENT, asks);
  });

  it("still reloads where the browser blocks storage", () => {
    const blocked = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new DOMException("blocked", "SecurityError"); });
    expect(mayReloadForMissingFile("/fund")).toBe(true);
    blocked.mockRestore();
  });
});

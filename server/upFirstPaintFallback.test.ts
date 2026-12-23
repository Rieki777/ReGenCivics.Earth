/**
 * When a United Planet page can't be drawn on the server (ADR-85), the visitor
 * still gets the normal page and the app draws it. A view that throws must
 * never fail the request, and must leave a line in the log.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../client/src/pages/up/UpQuestView", () => ({
  UpQuestView: () => {
    throw new Error("drawing failed");
  },
}));

import { upFirstPaintHtml } from "./_core/up-first-paint";
import { applyUpShell } from "./_core/up-crawler";

const SHELL = `<html><head></head><body><div id="root"><div class="loading-placeholder" style="x"></div></div></body></html>`;

afterEach(() => vi.restoreAllMocks());

describe("a Quest page whose drawing throws", () => {
  it("draws nothing, logs why, and doesn't throw", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(upFirstPaintHtml("", "/quests/nutritious-food")).toBeUndefined();
    expect(log).toHaveBeenCalledWith(expect.stringContaining("/quests/nutritious-food"), expect.objectContaining({ message: "drawing failed" }));
  });

  it("serves the ordinary page, with the app's root and no half-drawn block", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const html = applyUpShell(SHELL, "no-build-here", { firstPaint: upFirstPaintHtml("", "/quests/nutritious-food") });
    expect(html).toContain(`<div id="root"><div style="min-height:100vh`);
    expect(html).not.toContain("up-first-paint");
  });

  it("leaves the other pages drawn", () => {
    expect(upFirstPaintHtml("", "/quests")).toContain(`id="up-first-paint"`);
  });
});

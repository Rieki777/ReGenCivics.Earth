/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { askForLetters } from "./siteLetters";

function withFonts(load: (font: string) => Promise<unknown>) {
  Object.defineProperty(document, "fonts", { configurable: true, value: { load } });
}

afterEach(() => { Reflect.deleteProperty(document, "fonts"); });

describe("the letters of a page without a header", () => {
  it("are asked for at once on a session board, and only there", () => {
    const load = vi.fn((_: string) => Promise.resolve([]));
    withFonts(load);
    askForLetters("/team");
    askForLetters("/admin");
    expect(load).not.toHaveBeenCalled();
    askForLetters("/season2/week/9");
    expect(load.mock.calls.map(([font]) => font)).toEqual(["1rem Nunito", "1rem Righteous"]);
  });

  it("may fail to come, or not be known at all, without a word", async () => {
    const lost: unknown[] = [];
    const note = (reason: unknown) => { lost.push(reason); };
    process.on("unhandledRejection", note);
    withFonts(() => Promise.reject(new Error("no signal")));
    askForLetters("/season2/week/9");
    await new Promise((done) => setTimeout(done, 20));
    process.off("unhandledRejection", note);
    expect(lost).toEqual([]);
    Reflect.deleteProperty(document, "fonts");
    expect(() => askForLetters("/season2/week/9")).not.toThrow();
  });
});

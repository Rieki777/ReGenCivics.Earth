import { describe, expect, it } from "vitest";
import { formatPostDate, postDateTime } from "./postDate";

describe("a post's date", () => {
  it("reads a bare day as words, in English by default", () => {
    expect(formatPostDate("2026-08-08")).toBe("August 8, 2026");
    expect(formatPostDate("2026-08-08", "en")).toBe("August 8, 2026");
  });

  it("follows the reader's language", () => {
    expect(formatPostDate("2026-08-08", "es")).toBe("8 de agosto de 2026");
    expect(formatPostDate("2026-08-08", "de")).toBe("8. August 2026");
  });

  it("never moves a bare day to the day before, whatever the clock's zone", () => {
    expect(formatPostDate("2026-01-01")).toBe("January 1, 2026");
  });

  it("reads the older written form too, and leaves anything else as written", () => {
    expect(formatPostDate("Feb 2, 2026")).toBe("February 2, 2026");
    expect(formatPostDate("Season 2")).toBe("Season 2");
  });

  it("gives <time> a machine date", () => {
    expect(postDateTime("2026-08-08")).toBe("2026-08-08");
    expect(postDateTime("Feb 2, 2026")).toBe("2026-02-02");
    expect(postDateTime("Season 2")).toBeUndefined();
  });
});

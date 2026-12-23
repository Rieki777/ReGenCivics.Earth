import { describe, expect, it } from "vitest";
import { findQuote, formatTimecode, leaveOut, parseTimecode, parseTimeRanges, parseTranscript, transcriptParts, type TranscriptSegment } from "./upTranscript";

describe("timecodes", () => {
  it("reads the shapes exports use", () => {
    expect(parseTimecode("01:02:14")).toBe(3734);
    expect(parseTimecode("2:14")).toBe(134);
    expect(parseTimecode("00:02:14,500")).toBe(134);
    expect(parseTimecode("00:02:14.5")).toBe(134);
    expect(parseTimecode("2:75")).toBeNull();
    expect(parseTimecode("noon")).toBeNull();
  });
  it("writes them the way people read them", () => {
    expect(formatTimecode(3734)).toBe("1:02:14");
    expect(formatTimecode(134)).toBe("2:14");
    expect(formatTimecode(0)).toBe("0:00");
  });
});

describe("parseTranscript", () => {
  it("reads a text export with a timecode and a speaker on each paragraph", () => {
    const got = parseTranscript(
      "[00:01:05] Amara Okafor: The schools bought from farms nearby.\n\n[00:01:20] Kenji: And the soil came back.\n",
    );
    expect(got).toEqual([
      { start: 65, speaker: "Amara Okafor", text: "The schools bought from farms nearby." },
      { start: 80, speaker: "Kenji", text: "And the soil came back." },
    ]);
  });
  it("reads Markdown with bold speakers and the timecode after the name", () => {
    expect(parseTranscript("**Amara Okafor:** [00:01:05] We fed every child.")).toEqual([
      { start: 65, speaker: "Amara Okafor", text: "We fed every child." },
    ]);
  });
  it("carries the speaker and time on to the paragraphs that follow", () => {
    const got = parseTranscript("Amara Okafor  00:02:00\nWe planted the first field.\nThen the second.\n");
    expect(got.map((s) => [s.start, s.speaker, s.text])).toEqual([
      [120, "Amara Okafor", "We planted the first field."],
      [120, "Amara Okafor", "Then the second."],
    ]);
  });
  it("reads SRT", () => {
    const got = parseTranscript("1\n00:00:01,000 --> 00:00:04,000\nKenji: The river had\na guardian.\n\n2\n00:00:05,000 --> 00:00:08,000\nShe spoke for it.\n");
    expect(got).toEqual([
      { start: 1, speaker: "Kenji", text: "The river had a guardian." },
      { start: 5, speaker: null, text: "She spoke for it." },
    ]);
  });
  it("reads VTT voices and drops the header and tags", () => {
    expect(parseTranscript("WEBVTT\n\n00:01.000 --> 00:04.000\n<v Tashi Dorji>We measured <i>wellbeing</i>.</v>\n")).toEqual([
      { start: 1, speaker: "Tashi Dorji", text: "We measured wellbeing." },
    ]);
  });
  it("doesn't take the start of a sentence for a speaker", () => {
    expect(parseTranscript("00:00:03 we had one rule: listen first.")[0]).toMatchObject({ speaker: null, text: "we had one rule: listen first." });
  });
  it("copes with Windows line ends and a byte order mark", () => {
    expect(parseTranscript("\uFEFF[0:05] Kenji: Hello there.\r\n")).toEqual([{ start: 5, speaker: "Kenji", text: "Hello there." }]);
  });
});

describe("leaving passages out", () => {
  const seg = (start: number, text: string): TranscriptSegment => ({ start, speaker: "A", text });
  it("reads ranges, and refuses the lot when one can't be read", () => {
    expect(parseTimeRanges("0:10:00 to 0:25:00\n1:00:00 - 1:05:00")).toEqual([{ from: 600, to: 1500 }, { from: 3600, to: 3900 }]);
    expect(parseTimeRanges("")).toEqual([]);
    expect(parseTimeRanges("0:10:00 to 0:25:00\nthe ceremony")).toBeNull();
    expect(parseTimeRanges("0:25:00 to 0:10:00")).toBeNull();
  });
  it("drops everything said inside, and the segment that runs into it", () => {
    const kept = leaveOut([seg(0, "a"), seg(50, "runs in"), seg(120, "inside"), seg(200, "after")], [{ from: 100, to: 150 }]);
    expect(kept.map((s) => s.text)).toEqual(["a", "after"]);
  });
  it("drops a last segment that never ends before the passage", () => {
    expect(leaveOut([seg(0, "a"), seg(50, "last")], [{ from: 100, to: 150 }]).map((s) => s.text)).toEqual(["a"]);
  });
});

describe("transcriptParts", () => {
  it("splits into whole segments that cover everything once", () => {
    const segments = Array.from({ length: 50 }, (_, i) => ({ start: i, speaker: null, text: "x".repeat(100) }));
    const parts = transcriptParts(segments, 1000);
    expect(parts[0][0]).toBe(0);
    expect(parts.at(-1)![1]).toBe(50);
    parts.slice(1).forEach((p, i) => expect(p[0]).toBe(parts[i][1]));
  });
  it("keeps one very long segment whole", () => {
    expect(transcriptParts([{ start: 0, speaker: null, text: "x".repeat(5000) }], 1000)).toEqual([[0, 1]]);
    expect(transcriptParts([])).toEqual([]);
  });
});

describe("findQuote", () => {
  const segments: TranscriptSegment[] = [
    { start: 10, speaker: "Amara", text: "We looked back at the year." },
    { start: 20, speaker: "Amara", text: "Every school bought its food from a farm" },
    { start: 24, speaker: "Amara", text: "within a day's drive, and the children noticed." },
    { start: 30, speaker: "Kenji", text: "And the farmers knew every child by name." },
  ];
  it("returns the transcript's own words, speaker and time", () => {
    expect(findQuote(segments, "and the farmers knew every child by name")).toEqual({
      quote: "And the farmers knew every child by name.",
      speaker: "Kenji",
      start: 30,
    });
  });
  it("joins a sentence that subtitles cut in two", () => {
    expect(findQuote(segments, "Every school bought its food from a farm within a day’s drive")).toEqual({
      quote: "Every school bought its food from a farm within a day's drive, and the children noticed.",
      speaker: "Amara",
      start: 20,
    });
  });
  it("refuses words nobody said, a changed word, and words shared by two speakers", () => {
    expect(findQuote(segments, "Every school grew its food on its own roof")).toBeNull();
    expect(findQuote(segments, "Every school bought its lunch from a farm")).toBeNull();
    expect(findQuote(segments, "and the children noticed. And the farmers knew every child")).toBeNull();
  });
  it("credits the sentence that was meant, wherever it sits in a long paragraph", () => {
    const filler = "We talked for a while about the weather and the road. ".repeat(60);
    const long: TranscriptSegment[] = [
      { start: 40, speaker: "Amara", text: `${filler}The river was given guardians of its own. Then the re-entry began, and every village kept its seeds.` },
    ];
    expect(findQuote(long, "the river was given guardians of its own")?.quote).toBe("The river was given guardians of its own.");
    expect(findQuote(long, "the re entry began and every village kept its seeds")?.quote).toBe("Then the re-entry began, and every village kept its seeds.");
  });
  it("keeps only the matching words when nothing marks where the sentence ends", () => {
    const flat: TranscriptSegment[] = [{ start: 5, speaker: null, text: `${"word ".repeat(400)}every school bought its food nearby ${"word ".repeat(400)}` }];
    expect(findQuote(flat, "Every school bought its food nearby")?.quote).toBe("every school bought its food nearby");
  });
  it("refuses a quote too short to be sure of", () => {
    expect(findQuote(segments, "every child by name")).toBeNull();
  });
});

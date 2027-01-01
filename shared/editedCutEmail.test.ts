import { FIRST_BOARD_WEEK, LAST_BOARD_WEEK } from "./sessionBoard";
import { describe, expect, it } from "vitest";
import { buildEditedRecordingEmailHtml, buildSessionNotesEmailHtml, editedRecordingSubject } from "./editedCutEmail";
import { parseDescriptionChapters } from "./youtubeChapters";

const DESCRIPTION = `
Chapters
0:00 Welcome: the open incubator model
0:59 Crowd pooling, shared equity, and collective fundraising
3:37 Why every project needs a clear “game”
64:00 Community tools, project profiles, and getting involved
1:11:40 Closing
`;

describe("edited recording email", () => {
  it("uses the week subject, the watch link, the board, and chapter timestamps", () => {
    const chapters = parseDescriptionChapters(DESCRIPTION);
    const html = buildEditedRecordingEmailHtml({
      week: 2,
      title: "Incubator Overview",
      videoId: "JS8YoJE1PUI",
      chapters,
      prefsUrl: "https://regencivics.earth/email-preferences?token=abc",
    });
    expect(editedRecordingSubject(2, "Incubator Overview")).toBe(
      "Week 2 recording: Incubator Overview (edited)",
    );
    expect(html).toContain("Open the Week 2 board");
    expect(html).toContain("https://youtu.be/JS8YoJE1PUI");
    expect(html).toContain("https://youtu.be/JS8YoJE1PUI?t=3840");
    expect(html).toContain("64:00");
    expect(html).toContain("Community tools, project profiles, and getting involved");
    expect(html).toContain("https://regencivics.earth/season2/week/2");
    expect(html).toContain("Manage email preferences");
    expect(html).not.toContain("—");
  });
});

describe("the first button", () => {
  const opener = (week: number | null) =>
    buildEditedRecordingEmailHtml({ week, title: "Selection Day", videoId: "JS8YoJE1PUI", chapters: [], prefsUrl: "https://regencivics.earth/email-preferences?token=abc" });

  it("opens the board of a week that has one, and the recording for every other", () => {
    expect(opener(FIRST_BOARD_WEEK)).toContain(`/season2/week/${FIRST_BOARD_WEEK}"`);
    expect(opener(LAST_BOARD_WEEK)).toContain(`/season2/week/${LAST_BOARD_WEEK}"`);
    for (const week of [FIRST_BOARD_WEEK - 1, LAST_BOARD_WEEK + 1, null]) {
      expect(opener(week), String(week)).not.toContain("/season2/week/");
      expect(opener(week), String(week)).toContain("Watch the recording");
    }
  });
});

describe("the vote on call times", () => {
  const letter = {
    week: 2,
    title: "Incubator Overview",
    videoId: "JS8YoJE1PUI",
    chapters: [],
    summary: "How the incubator works.",
    prefsUrl: "https://regencivics.earth/email-preferences?token=abc",
  };

  it.each([
    ["the edited recording", buildEditedRecordingEmailHtml],
    ["the session notes", buildSessionNotesEmailHtml],
  ])("is in %s while votes are taken, and only then", (_letter, build) => {
    const open = build({ ...letter, voteOpen: true });
    expect(open).toContain('href="https://regencivics.earth/season-schedule"');
    expect(open).toContain("Vote on call times");
    for (const html of [build({ ...letter, voteOpen: false }), build(letter)]) {
      expect(html).not.toContain("season-schedule");
      expect(html).not.toMatch(/vote/i);
      expect(html).toContain("Open the Week 2 board");
    }
  });
});

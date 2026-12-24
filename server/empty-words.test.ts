/**
 * "No messages yet" belongs to an answer that came back empty. A scan on
 * 2026-12-23 found 64 screens that said such a thing for a load that failed as
 * well, so people with conversations, applications and letters read that they
 * had none. A screen that asks the server something and has empty words needs
 * words for a failure too: components/DidNotLoad.tsx, or its own.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = join(__dirname, "..", "client", "src");
const EMPTY = />\s*(No |Nothing |Be the first|You haven|You have no|You're clear|There are no|There's nothing|All caught up|None yet)[^<{]/;
const ASKS = /\.use(Infinite)?Query\(/;
/** Words for a failed question. A failed press (toast.error) is another matter. */
const HONEST = /DidNotLoad|\.isError|isError[:,\s}]|\berror\s*\?|(?<!toast)(?<!console)\.error\b/;

/** Read one by one: their empty words are true whatever the server does, or somebody else is at work in the file. */
const TRUE_ANYWAY: Record<string, string> = {
  "components/CallTimeVoteNudge.tsx": "whether they voted is handed to it, already known",
  "components/RichEditor.tsx": "nothing written yet, so nothing to preview",
  "components/admin/funding/KernelPanel.tsx": "says it only with an answer in hand",
  "components/GlobeMap.tsx": "filters the places the map brings along",
  "components/bounty/BountyBoard.tsx": "is handed its bounties by a page that says when they didn't load",
  "pages/CommunityNewPost.tsx": "nothing written yet, so nothing to preview",
  "pages/Glossary.tsx": "searches the terms the page brings along",
  "pages/Quest.tsx": "filters the quests the page brings along",
  "pages/Showcase.tsx": "filters the projects the page brings along",
  "pages/ship/Galley.tsx": "filters the cards the page brings along",
  // Held by the work on the videos (play-first). It still needs it.
  "pages/Blog.tsx": "with the videos",
  // The return of the sessions (PR 300) is at work in these. They still need it.
  "components/admin/AdminEventsTab.tsx": "with the sessions",
  "components/schedule/PastEventRecording.tsx": "with the sessions",
  "components/schedule/SeasonRecordings.tsx": "with the sessions",
};

describe("empty words", () => {
  it("are never all a screen has to say", () => {
    const silent = readdirSync(SRC, { recursive: true })
      .map((f) => String(f).split("\\").join("/"))
      .filter((f) => f.endsWith(".tsx") && !f.endsWith(".test.tsx") && !/(^|\/)(up|core)\//.test(f))
      .filter((f) => {
        const text = readFileSync(join(SRC, f), "utf8");
        return ASKS.test(text) && EMPTY.test(text) && !HONEST.test(text) && !(f in TRUE_ANYWAY);
      });
    expect(silent).toEqual([]);
  });
});

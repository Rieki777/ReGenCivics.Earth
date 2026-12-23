import { describe, expect, it } from "vitest";
import { upPageMeta } from "./upMeta";

const path = "/upgrades/school-meals-from-nearby-farms";

describe("what a shared Upgrade link previews as", () => {
  it("uses the Upgrade's own title and story", () => {
    const meta = upPageMeta(path, { title: "School meals came from farms nearby", story: "Schools bought from regenerative farms." });
    expect(meta.title).toBe("School meals came from farms nearby · United Planet · UP.Game");
    expect(meta.heading).toBe("School meals came from farms nearby");
    expect(meta.description).toBe("Schools bought from regenerative farms.");
  });

  it("cuts a long story at a word, within a preview's length", () => {
    const story = "Villages shared what worked, so a practice proven in one place reached the next within a season. ".repeat(6);
    const { description } = upPageMeta(path, { title: "T", story });
    expect(description.length).toBeLessThanOrEqual(200);
    expect(description.endsWith("…")).toBe(true);
    expect(story.replace(/\s+/g, " ")).toContain(description.slice(0, -1));
    expect(/[\s,.]…$/.test(description)).toBe(false);
  });

  it("keeps the general words for an Upgrade nobody can name", () => {
    expect(upPageMeta(path).title).toBe("Upgrade · United Planet · UP.Game");
    expect(upPageMeta(path, null).title).toBe("Upgrade · United Planet · UP.Game");
  });
});

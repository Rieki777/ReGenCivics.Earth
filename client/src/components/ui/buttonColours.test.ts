import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The default Button writes in --primary-foreground, a near-black green, for
 * its own light green fill. A button given a dark fill of its own has to bring
 * its own text colour too, or it is dark green on dark green.
 *
 * Miss that taught this: 64 buttons did not, most of them on the ship and admin
 * pages ("Enter the Galley", "Join the crew list"), at 2.6:1 and less
 * (2026-12-23). Reading the source finds every one, including those behind a
 * sign-in that no page audit opens.
 */
const SRC = join(__dirname, "../..");
const TEXT_COLOUR = /(^|[\s"'`])text-(white|black|foreground|primary|secondary|muted|accent|destructive|current|\[#|\[var|\[color|[a-z]+-\d{2,3})/;

/** Up to this luminance white text reaches 4.5:1 on a fill. */
const WHITE_READS = 0.183;

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path);
    return /\.tsx$/.test(name) && !/\.test\.tsx$/.test(name) ? [path] : [];
  });
}

/** Relative luminance of a #rrggbb colour. */
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

/** Each opening <Button ...> tag, with braces matched so `=>` does not end it. */
function buttonTags(source: string): { tag: string; line: number }[] {
  const found: { tag: string; line: number }[] = [];
  for (const m of source.matchAll(/<Button\b/g)) {
    let depth = 0;
    let end = m.index;
    for (; end < source.length; end++) {
      const c = source[end];
      if (c === "{") depth++;
      else if (c === "}") depth--;
      else if (c === ">" && depth === 0) break;
    }
    found.push({ tag: source.slice(m.index, end + 1), line: source.slice(0, m.index).split("\n").length });
  }
  return found;
}

/** The class strings in a tag that paint a dark, solid fill and name no text colour. */
export function darkFillsWithoutText(source: string): { line: number; classes: string }[] {
  return buttonTags(source).flatMap(({ tag, line }) => {
    const strings = [...tag.matchAll(/"([^"]*)"|'([^']*)'|`([^`]*)`/g)].map((s) => s[1] ?? s[2] ?? s[3] ?? "");
    return strings
      .filter((s) => {
        const fill = s.match(/(?:^|\s)bg-\[(#[0-9a-fA-F]{6})\](?=\s|$)/);
        return fill && luminance(fill[1]!) < WHITE_READS && !TEXT_COLOUR.test(s);
      })
      .map((classes) => ({ line, classes }));
  });
}

describe("a button with a dark fill names its text colour", () => {
  it("catches one that does not, and passes one that does", () => {
    expect(darkFillsWithoutText('<Button className="bg-[#2f5d3a] hover:bg-[#264a2f]">Go</Button>')).toHaveLength(1);
    expect(darkFillsWithoutText('<Button onClick={() => go(1)} className={on ? "bg-[#2f5d3a] mt-1" : ""}>Go</Button>')).toHaveLength(1);
    expect(darkFillsWithoutText('<Button className="bg-[#2f5d3a] text-sm">Go</Button>')).toHaveLength(1);
    expect(darkFillsWithoutText('<Button className="bg-[#2f5d3a] text-white hover:bg-[#264a2f]">Go</Button>')).toHaveLength(0);
    expect(darkFillsWithoutText('<Button className="bg-[#7dd87d] hover:bg-[#9de89d]">Go</Button>')).toHaveLength(0);
  });

  it("holds for every button in the app", () => {
    const bad = files(SRC).flatMap((path) =>
      darkFillsWithoutText(readFileSync(path, "utf8")).map((b) => `${relative(SRC, path).replace(/\\/g, "/")}:${b.line}  ${b.classes}`),
    );
    expect(bad).toEqual([]);
  });
});

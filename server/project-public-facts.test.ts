/**
 * A land project's public facts (server/lib/project-public-facts.ts): the
 * fields the public project feed publishes, read for one project.
 *
 * Three things are held here. A stored address becomes a link only when it is
 * a whole http or https URL. A project whose application has not passed
 * review has no facts, and nothing else on the application row reaches the
 * result. And the fields and statuses read here are ones the feed route in
 * server/_core/index.ts publishes, checked against that route's own source,
 * so a change to the feed shows up here.
 */
import { describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";

const apps = vi.hoisted(() => ({ byId: {} as Record<number, unknown> }));

vi.mock("./db", () => ({
  getApplicationPublicFields: async (id: number) => {
    if (id === 13) throw new Error("database unavailable");
    return apps.byId[id];
  },
}));

import {
  FEED_FACT_FIELDS,
  FEED_VISIBLE_STATUSES,
  PAGE_FACT_STATUSES,
  factLabel,
  projectPublicFacts,
  publicHttpUrl,
  readProjectPublicFacts,
} from "./lib/project-public-facts";

/** An application row with more on it than the feed ever publishes. */
const ROW = {
  id: 5,
  status: "approved",
  projectName: "Cedar Ridge",
  projectType: "early_stage",
  location: "Josephine County, Oregon",
  country: "United States",
  websiteUrl: "https://cedarridge.example.org/land",
  videoUrl: "https://video.example.com/abc123",
  // None of these is in the feed.
  contactEmail: "steward@cedarridge.example.org",
  contactName: "A Steward",
  vision: "PRIVATE-VISION",
  fundingNeeds: "PRIVATE-FUNDING",
  latitude: 42.44,
  longitude: -123.33,
  userId: 77,
  stewardUserId: 78,
};

describe("publicHttpUrl", () => {
  it.each([
    ["https://cedarridge.example.org", "https://cedarridge.example.org/"],
    ["http://www.terra-nova.example/visit?day=1", "http://www.terra-nova.example/visit?day=1"],
    ["  https://Cedar-Ridge.EXAMPLE.ORG/Land  ", "https://cedar-ridge.example.org/Land"],
    ["https://video.example.com/abc123", "https://video.example.com/abc123"],
    ["https://cedarridge.example.org:8443/land", "https://cedarridge.example.org:8443/land"],
  ])("keeps the whole address %j", (raw, expected) => {
    expect(publicHttpUrl(raw)).toBe(expected);
  });

  it.each([
    "None",
    "none",
    "N/A",
    "",
    "   ",
    "cedarridge.example.org",
    "www.cedarridge.example.org",
    "cedarridge.example.org/land",
    "//cedarridge.example.org",
    "https://",
    "https://None",
    "http://localhost:3000",
    "http://192.168.0.10/site",
    "https://cedar ridge.example.org",
    "ftp://cedarridge.example.org",
    "javascript:alert(1)",
    "https://someone@cedarridge.example.org",
  ])("refuses %j", (raw) => {
    expect(publicHttpUrl(raw)).toBeNull();
  });

  it("refuses anything that is not text, and an address longer than the column", () => {
    expect(publicHttpUrl(null)).toBeNull();
    expect(publicHttpUrl(undefined)).toBeNull();
    expect(publicHttpUrl(42)).toBeNull();
    expect(publicHttpUrl({ href: "https://cedarridge.example.org" })).toBeNull();
    expect(publicHttpUrl(`https://cedarridge.example.org/${"a".repeat(500)}`)).toBeNull();
  });

  it("returns an address that cannot close an attribute or open a tag", () => {
    const url = publicHttpUrl('https://cedarridge.example.org/a"><script>x</script>');
    expect(url).not.toBeNull();
    expect(url).not.toMatch(/[<>"]/);
  });
});

describe("projectPublicFacts", () => {
  it("reads the type, the website and the video, and nothing else on the row", () => {
    const facts = projectPublicFacts(ROW);
    expect(facts).toEqual({
      projectType: "Early stage",
      websiteUrl: "https://cedarridge.example.org/land",
      videoUrl: "https://video.example.com/abc123",
    });
    expect(Object.keys(facts!).sort()).toEqual([...FEED_FACT_FIELDS].sort());
    const serialized = JSON.stringify(facts);
    for (const hidden of ["PRIVATE", "steward@", "A Steward", "42.44", "123.33", "77", "78"]) {
      expect(serialized).not.toContain(hidden);
    }
  });

  it.each([...PAGE_FACT_STATUSES])("has facts for a project that is %s", (status) => {
    expect(projectPublicFacts({ ...ROW, status })).not.toBeNull();
  });

  it.each(["submitted", "under_review", "draft", "rejected", "inactive", "changes_requested", "", null, undefined])(
    "has none for a project whose status is %j",
    (status) => {
      expect(projectPublicFacts({ ...ROW, status })).toBeNull();
    },
  );

  it("states them for an approved or active project only, and each of those is a status the feed lists", () => {
    expect([...PAGE_FACT_STATUSES]).toEqual(["approved", "active"]);
    for (const status of PAGE_FACT_STATUSES) expect(FEED_VISIBLE_STATUSES).toContain(status);
    // The feed also lists a project that is submitted or in review. Its page states no fact of it yet.
    const feedOnly = FEED_VISIBLE_STATUSES.filter((status) => !PAGE_FACT_STATUSES.includes(status));
    expect(feedOnly).toEqual(["submitted", "under_review"]);
    for (const status of feedOnly) expect(projectPublicFacts({ ...ROW, status })).toBeNull();
  });

  it("has none without a row", () => {
    expect(projectPublicFacts(null)).toBeNull();
    expect(projectPublicFacts(undefined)).toBeNull();
  });

  it("labels the type the way the site does, and leaves out a type it has no label for", () => {
    expect(projectPublicFacts({ ...ROW, projectType: "mature" })!.projectType).toBe("Mature");
    expect(projectPublicFacts({ ...ROW, projectType: "constructor" })!.projectType).toBeNull();
    expect(projectPublicFacts({ ...ROW, projectType: null })!.projectType).toBeNull();
  });

  it("leaves out an address that is not a whole URL", () => {
    const facts = projectPublicFacts({ ...ROW, websiteUrl: "None", videoUrl: "cedarridge.example.org/video" });
    expect(facts).toEqual({ projectType: "Early stage", websiteUrl: null, videoUrl: null });
  });

  it("uses the application form's own labels", () => {
    expect(FEED_FACT_FIELDS.map((f) => factLabel(f))).toEqual(["Project type", "Website", "Video"]);
  });
});

describe("readProjectPublicFacts", () => {
  it("reads the application behind a project page", async () => {
    apps.byId[5] = ROW;
    expect(await readProjectPublicFacts(5)).toEqual(projectPublicFacts(ROW));
  });

  it("is null for an application that is not there, and when the read fails", async () => {
    expect(await readProjectPublicFacts(404)).toBeNull();
    expect(await readProjectPublicFacts(13)).toBeNull();
  });
});

describe("the one question the facts read asks", () => {
  const source = fs.readFileSync(path.resolve(__dirname, "db/applications.ts"), "utf8");
  const start = source.indexOf("export async function getApplicationPublicFields");
  const end = source.indexOf("\nexport ", start + 10);
  const body = start < 0 ? "" : source.slice(start, end < 0 ? undefined : end);

  it("selects the status and the three feed fields, and no other column", () => {
    expect(start).toBeGreaterThan(-1);
    const columns = [...body.matchAll(/\b(\w+): applications\.(\w+)/g)].map((m) => m[2]);
    expect(columns.sort()).toEqual(["status", ...FEED_FACT_FIELDS].sort());
    // One row by its id, with no join and no whole row: nothing else of the application is read.
    expect(body).toContain(".where(eq(applications.id, id))");
    expect(body).not.toMatch(/Join\(|getTableColumns|select\(\s*\)/);
  });

  it("is the read this module uses, and the whole application is no longer read for it", () => {
    const lib = fs.readFileSync(path.resolve(__dirname, "lib/project-public-facts.ts"), "utf8");
    expect(lib).toContain("db.getApplicationPublicFields(applicationId)");
    expect(lib).not.toContain("getApplicationById");
  });
});

describe("the public project feed publishes everything read here", () => {
  const source = fs.readFileSync(path.resolve(__dirname, "_core/index.ts"), "utf8");
  const start = source.indexOf('app.get("/api/federation/projects.json"');
  const end = source.indexOf("app.get(", start + 10);
  const route = start < 0 ? "" : source.slice(start, end < 0 ? undefined : end);

  it("finds the feed route", () => {
    expect(start).toBeGreaterThan(-1);
    expect(route.length).toBeGreaterThan(500);
  });

  it.each([...FEED_FACT_FIELDS])("the feed publishes %s", (field) => {
    expect(route).toMatch(new RegExp(`\\b${field}:\\s*app\\.${field}\\b`));
  });

  it("lists a project in the statuses named here as the feed's", () => {
    const list = /visibleStatuses\s*=\s*\[([^\]]*)\]/.exec(route);
    expect(list).not.toBeNull();
    const statuses = [...list![1].matchAll(/"([a-z_]+)"/g)].map((m) => m[1]);
    expect(statuses.sort()).toEqual([...FEED_VISIBLE_STATUSES].sort());
  });

  it("publishes no coordinates, and neither does this module", () => {
    expect(route).not.toMatch(/latitude|longitude/);
    expect(FEED_FACT_FIELDS.join(" ")).not.toMatch(/latitude|longitude/);
  });
});

/**
 * A land project's public facts (server/lib/project-public-facts.ts): the
 * website and the video the public project feed publishes, read for one
 * project.
 *
 * Four things are held here. A stored address becomes a link only when it is
 * a whole http or https URL, and only when it is the project's own: an
 * address on a file-sharing service is neither a website nor a video. A
 * project that is not accepted has no facts, by the rule the feed itself
 * follows, and nothing else on the application row reaches the result. The
 * stored project type is not read at all. And the fields read here are ones
 * the feed publishes (server/lib/public-projects.ts), checked against the
 * feed's own function, so a change to the feed shows up here.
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
  FILE_SHARE_HOSTS,
  factLabel,
  isFileShareHost,
  ownHttpUrl,
  projectPublicFacts,
  publicHttpUrl,
  readProjectPublicFacts,
} from "./lib/project-public-facts";
import { federationProject, federationProjects } from "./lib/public-projects";
import { isPublicProject } from "../shared/projectStatus";
import type { Application } from "../drizzle/schema";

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

describe("an address on a file-sharing service is not the project's own", () => {
  it.each([
    "https://drive.google.com/drive/folders/1AbCdEfGh?usp=sharing",
    "https://docs.google.com/document/d/1AbCdEfGh/edit",
    "https://photos.app.goo.gl/AbCdEfGh12345",
    "https://photos.google.com/share/AF1Qip",
    "https://www.canva.com/design/DAGabc123/view",
    "https://canva.com/design/DAGabc123/view",
    "https://canva.link/abc123def456",
    "https://www.dropbox.com/s/abc123/plan.pdf?dl=0",
    "https://dl.dropboxusercontent.com/s/abc123/plan.pdf",
    "https://1drv.ms/f/s!Abc123",
    "https://cedarridge.sharepoint.com/:f:/s/land",
    "https://www.icloud.com/sharedalbum/#B0abc",
    "https://app.box.com/s/abc123",
    "https://we.tl/t-abc123",
    "https://DRIVE.GOOGLE.COM/file/d/1AbCdEfGh/view",
  ])("refuses %j", (raw) => {
    // A whole public address, so the first check passes, and still no link.
    expect(publicHttpUrl(raw)).not.toBeNull();
    expect(ownHttpUrl(raw)).toBeNull();
  });

  it.each([
    "https://cedarridge.example.org/land",
    "https://cedar-ridge.canva.site/",
    "https://sites.google.com/view/cedar-ridge",
    "https://www.youtube.com/watch?v=abc123",
    "https://vimeo.com/123456",
    "https://notdropbox.com/",
    "https://mycanva.com/",
  ])("keeps %j", (raw) => {
    expect(ownHttpUrl(raw)).toBe(publicHttpUrl(raw));
    expect(ownHttpUrl(raw)).not.toBeNull();
  });

  it("refuses what publicHttpUrl refuses", () => {
    for (const raw of ["None", "cedarridge.example.org", "http://localhost:3000", null, 42]) expect(ownHttpUrl(raw)).toBeNull();
  });

  it("reads a host name whole: the host itself, or a host under it", () => {
    expect(FILE_SHARE_HOSTS.length).toBeGreaterThan(8);
    for (const host of FILE_SHARE_HOSTS) {
      expect(isFileShareHost(host)).toBe(true);
      expect(isFileShareHost(`www.${host}`)).toBe(true);
      expect(isFileShareHost(host.toUpperCase())).toBe(true);
      expect(isFileShareHost(`not${host}`)).toBe(false);
      expect(isFileShareHost(`${host}.example.org`)).toBe(false);
    }
  });

  it("leaves a file share out of a project's facts, as the website and as the video", () => {
    const facts = projectPublicFacts({
      ...ROW,
      websiteUrl: "https://drive.google.com/drive/folders/1AbCdEfGh",
      videoUrl: "https://photos.app.goo.gl/AbCdEfGh12345",
    });
    expect(facts).toEqual({ websiteUrl: null, videoUrl: null });
  });
});

describe("projectPublicFacts", () => {
  it("reads the website and the video, and nothing else on the row", () => {
    const facts = projectPublicFacts(ROW);
    expect(facts).toEqual({
      websiteUrl: "https://cedarridge.example.org/land",
      videoUrl: "https://video.example.com/abc123",
    });
    expect(Object.keys(facts!).sort()).toEqual([...FEED_FACT_FIELDS].sort());
    const serialized = JSON.stringify(facts);
    for (const hidden of ["PRIVATE", "steward@", "A Steward", "42.44", "123.33", "77", "78"]) {
      expect(serialized).not.toContain(hidden);
    }
  });

  it("does not read the stored project type, whatever it holds", () => {
    for (const projectType of ["early_stage", "mature", "constructor", null]) {
      const facts = projectPublicFacts({ ...ROW, projectType } as typeof ROW);
      expect(Object.keys(facts!)).not.toContain("projectType");
      expect(JSON.stringify(facts)).not.toMatch(/early|mature|stage/i);
    }
    expect([...FEED_FACT_FIELDS]).toEqual(["websiteUrl", "videoUrl"]);
  });

  it.each(["approved", "active"])("has facts for a project that is %s", (status) => {
    expect(projectPublicFacts({ ...ROW, status })).not.toBeNull();
  });

  it.each(["submitted", "under_review", "draft", "rejected", "inactive", "changes_requested", "", null, undefined])(
    "has none for a project whose status is %j",
    (status) => {
      expect(projectPublicFacts({ ...ROW, status })).toBeNull();
    },
  );

  it("states them by the one rule the feed, the map and the page share", () => {
    for (const status of ["draft", "submitted", "under_review", "changes_requested", "approved", "active", "rejected", "inactive", "", null, undefined]) {
      expect(projectPublicFacts({ ...ROW, status }) !== null, String(status)).toBe(isPublicProject(status));
    }
    const lib = fs.readFileSync(path.resolve(__dirname, "lib/project-public-facts.ts"), "utf8");
    expect(lib).toContain("isPublicProject(app.status)");
  });

  it("has none without a row", () => {
    expect(projectPublicFacts(null)).toBeNull();
    expect(projectPublicFacts(undefined)).toBeNull();
  });

  it("leaves out an address that is not a whole URL", () => {
    const facts = projectPublicFacts({ ...ROW, websiteUrl: "None", videoUrl: "cedarridge.example.org/video" });
    expect(facts).toEqual({ websiteUrl: null, videoUrl: null });
  });

  it("uses the application form's own labels", () => {
    expect(FEED_FACT_FIELDS.map((f) => factLabel(f))).toEqual(["Website", "Video"]);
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

  it("selects the status and the two feed fields, and no other column", () => {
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
  const listed = federationProject(ROW as unknown as Application) as Record<string, unknown>;

  it.each([...FEED_FACT_FIELDS])("the feed publishes %s", (field) => {
    expect(Object.keys(listed)).toContain(field);
    expect(listed[field]).toBe(ROW[field]);
  });

  it("lists a project by the rule the facts follow", () => {
    const rows = ["draft", "submitted", "under_review", "approved", "active", "rejected"].map(
      (status, i) => ({ ...ROW, id: 100 + i, status }) as unknown as Application,
    );
    const inFeed = federationProjects(rows).map((p) => p.id);
    const withFacts = rows.filter((row) => projectPublicFacts(row) !== null).map((row) => row.id);
    expect(inFeed).toEqual(withFacts);
    expect(inFeed).toEqual([103, 104]);
  });

  it("publishes no coordinates, and neither does this module", () => {
    expect(JSON.stringify(listed)).not.toMatch(/latitude|longitude|42\.44|123\.33/);
    expect(FEED_FACT_FIELDS.join(" ")).not.toMatch(/latitude|longitude/);
  });
});

/**
 * /project/:key, the head the page sets once it has loaded.
 *
 * The server serves this page with a title and a description already in its
 * HTML (server/_core/crawler-content.ts). The page then sets its own through
 * SEO, which writes over them. For an example campaign both come from
 * exampleCampaignHead (shared/campaignProgress.ts), so a reader that runs the
 * page ends on the title a reader that does not was served: the page says it
 * is an example, and never "Contribute to". A real project's head comes from
 * projectPageHead in the same module: it asks for contributions only while
 * the campaign the page leads with is open for offers.
 *
 * SEO is the real component here, so each case reads the document's own head.
 * The page's sections are stubbed; none of them touches the head.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { computeCampaignProgress, exampleCampaignHead, projectPageHead, type ProgressItem } from "@shared/campaignProgress";
import { EXAMPLE_BANNER } from "@shared/crowdpoolCopy";

const pageQuery = vi.hoisted(() => ({ data: undefined as unknown }));

vi.mock("@/lib/trpc", () => ({
  trpc: {
    projects: {
      getPublic: {
        useQuery: () => ({ data: pageQuery.data, isLoading: false, error: null, refetch: () => {}, isPlaceholderData: false }),
      },
    },
    campaigns: {
      listUpdates: { useQuery: () => ({ data: [], refetch: () => {} }) },
      getContributionsForOwner: { useQuery: () => ({ data: undefined, isError: false }) },
      getReadiness: { useQuery: () => ({ data: undefined, isLoading: false }) },
      trackView: { useMutation: () => ({ mutate: () => {} }) },
    },
    useUtils: () => ({
      campaigns: { myContributions: { invalidate: () => {} }, getContributionsForOwner: { invalidate: () => {} } },
    }),
  },
}));
vi.mock("@/_core/hooks/useAuth", () => ({ useAuth: () => ({ isAuthenticated: false }) }));
vi.mock("wouter", () => ({
  Link: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a>,
  useLocation: () => ["/project/c79-harmony-valley", () => {}],
  useParams: () => ({ key: "c79-harmony-valley" }),
  useSearch: () => "",
}));
vi.mock("@/components/project/ProjectHeader", () => ({ ProjectHeader: () => null }));
vi.mock("@/components/project/ProjectCampaignFront", () => ({ ProjectCampaignFront: () => null }));
vi.mock("@/components/project/CancelledCampaignNotice", () => ({ CancelledCampaignNotice: () => null }));
vi.mock("@/components/project/WhatHasHappened", () => ({ WhatHasHappened: () => null }));
vi.mock("@/components/project/AboutThisLand", () => ({ AboutThisLand: () => null }));
vi.mock("@/components/project/MoreCampaigns", () => ({ MoreCampaigns: () => null }));
vi.mock("@/components/project/PastCampaigns", () => ({ PastCampaigns: () => null }));
vi.mock("@/components/project/StewardTools", () => ({ StewardTools: () => null }));
vi.mock("@/components/CrowdpoolReadiness", () => ({ CrowdpoolReadiness: () => null }));
vi.mock("@/components/TaoSpinner", () => ({ TaoSpinner: () => null }));

import ProjectPage from "./ProjectPage";

const NEEDS: ProgressItem[] = [
  { id: 1, kind: "role", capacityUnit: "hours_per_week", capitalType: "experiential", roleTitle: "Farm manager", quantityWanted: 40, estimatedValue: 8000 },
  { id: 2, kind: "item", capitalType: "material", equipmentName: "Tractor", quantityWanted: 1, estimatedValue: 30000 },
];

const CAMPAIGN_TEXT = "A village on a hill. It needs hands and tools.";

/** The page read as projects.getPublic returns it, with one live campaign. */
function projectPage(opts: { name: string; example: boolean; text?: string; status?: string }) {
  const campaign = {
    id: 79,
    title: `${opts.name} first build`,
    description: opts.text ?? CAMPAIGN_TEXT,
    status: opts.status ?? "active",
    isDemo: opts.example ? 1 : 0,
    financialTarget: 21000,
    currency: "USD",
    startedAt: "2026-09-01T00:00:00.000Z",
    publishedAt: "2026-09-01T00:00:00.000Z",
    durationDays: 90,
  };
  const progress = computeCampaignProgress({ campaign, items: NEEDS, rows: [], lends: [], routes: [] });
  return {
    canonicalPath: "/project/c79-harmony-valley",
    project: { applicationId: null, name: opts.name, location: "Guanacaste Province", country: "Costa Rica", isDemo: opts.example },
    front: { ...campaign, isDemo: opts.example, items: NEEDS, progress },
    campaigns: [{ id: 79, title: campaign.title, status: campaign.status }],
    isSteward: false,
    stewardWaiting: {},
    stewardStart: null,
    suggestions: [],
    viewer: { followsProject: false },
  };
}

const meta = (selector: string) => document.head.querySelector(selector)?.getAttribute("content") ?? null;

/** Draw the page over a head that still holds what the server served. */
function draw(data: Omit<ReturnType<typeof projectPage>, "front"> & { front: ReturnType<typeof projectPage>["front"] | null }) {
  pageQuery.data = data;
  document.title = "the title the server served";
  render(<ProjectPage />);
}

describe("the head of a project page once the page has loaded", () => {
  afterEach(() => {
    cleanup();
    pageQuery.data = undefined;
  });

  it("an example says it is one in its title, and never invites a contribution", () => {
    draw(projectPage({ name: "Harmony Valley", example: true }));
    expect(document.title).toBe("Harmony Valley is an example campaign on ReGen Civics");
    expect(document.title).not.toMatch(/^Contribute to/);
    expect(meta('meta[property="og:title"]')).toBe(document.title);
    expect(meta('meta[name="twitter:title"]')).toBe(document.title);
    // The banner a visitor reads on the page is still there.
    expect(screen.getByText(EXAMPLE_BANNER)).toBeTruthy();
  });

  it("an example's description leads with the example banner", () => {
    draw(projectPage({ name: "Harmony Valley", example: true }));
    const description = meta('meta[name="description"]');
    expect(description).toBe(`${EXAMPLE_BANNER} ${CAMPAIGN_TEXT}`);
    expect(description!.length).toBeLessThanOrEqual(160);
    expect(meta('meta[property="og:description"]')).toBe(description);
    expect(meta('meta[name="twitter:description"]')).toBe(description);
  });

  it("an example's head is the one the server serves: both come from one function", () => {
    // Stored text keeps &, < and > as entities, and its lines may break.
    const stored = "A village of 2.5 hectares &amp; a nursery.\n\nIt grows food for forty households across three terraces, and it runs a weekly market. It needs hands.";
    draw(projectPage({ name: "Oak &amp; Ash", example: true, text: stored }));
    const head = exampleCampaignHead("Oak & Ash", "A village of 2.5 hectares & a nursery. It grows food for forty households across three terraces, and it runs a weekly market. It needs hands.");
    expect(head.title).toBe("Oak & Ash is an example campaign on ReGen Civics");
    expect(head.description).toBe(`${EXAMPLE_BANNER} A village of 2.5 hectares & a nursery.`);
    expect(document.title).toBe(head.title);
    expect(meta('meta[name="description"]')).toBe(head.description);
  });

  it("reads as an example whenever the campaign it leads with is one, whatever the project flag says", () => {
    const data = projectPage({ name: "Hill Farm", example: true });
    data.project.isDemo = false;
    draw(data);
    expect(document.title).toBe("Hill Farm is an example campaign on ReGen Civics");
  });

  it("a real campaign keeps its title and its own description, with no example banner", () => {
    draw(projectPage({ name: "Cedar Ridge", example: false }));
    expect(document.title).toBe("Contribute to Cedar Ridge | ReGen Civics");
    const description = meta('meta[name="description"]') ?? "";
    expect(description).toBe(`2 needs still open. 1 role, 1 thing. ${CAMPAIGN_TEXT}`);
    expect(description).not.toContain(EXAMPLE_BANNER);
    expect(screen.queryByText(EXAMPLE_BANNER)).toBeNull();
  });
});

describe("the head of a real project's page once the page has loaded", () => {
  afterEach(() => {
    cleanup();
    pageQuery.data = undefined;
  });

  const OPEN_LINE = "2 needs still open. 1 role, 1 thing.";

  it("with no campaign, is titled by the project's name, where it used to ask for contributions", () => {
    draw({ ...projectPage({ name: "Oak Hollow", example: false }), front: null, campaigns: [] });
    expect(screen.getByText("This project has no campaign running right now.")).toBeTruthy();
    expect(document.title).toBe("Oak Hollow | ReGen Civics");
    expect(document.title).not.toMatch(/Contribute/);
    expect(meta('meta[property="og:title"]')).toBe(document.title);
    // The head the server serves for the same page, from the same function.
    const head = projectPageHead("Oak Hollow", { place: "Guanacaste Province, Costa Rica" });
    expect(document.title).toBe(head.title);
    expect(meta('meta[name="description"]')).toBe(head.description);
    expect(head.description).toBe("Oak Hollow. Guanacaste Province, Costa Rica. A land project on ReGen Civics.");
  });

  it.each(["completed", "closed", "cancelled"])("once its campaign is %s, is titled by its name and counts no open needs", (status) => {
    draw(projectPage({ name: "Cedar Ridge", example: false, status }));
    expect(document.title).toBe("Cedar Ridge | ReGen Civics");
    expect(meta('meta[name="description"]')).toBe(CAMPAIGN_TEXT);
  });

  it("with an open campaign, has the head the server serves, ending on a whole piece of the campaign's text", () => {
    const stored =
      "Spring capture &amp; storage for the market garden, with two new tanks and a gravity line to the orchard terraces.\n\nIt also pays for the nursery roof and a tool library for the neighbours.";
    const plain =
      "Spring capture & storage for the market garden, with two new tanks and a gravity line to the orchard terraces. It also pays for the nursery roof and a tool library for the neighbours.";
    draw(projectPage({ name: "Cedar Ridge", example: false, text: stored }));
    const head = projectPageHead("Cedar Ridge", { place: "Guanacaste Province, Costa Rica", campaign: { status: "active", openLine: OPEN_LINE, text: plain } });
    expect(document.title).toBe("Contribute to Cedar Ridge | ReGen Civics");
    expect(document.title).toBe(head.title);
    const description = meta('meta[name="description"]')!;
    expect(description).toBe(head.description);
    expect(description).toBe(`${OPEN_LINE} Spring capture & storage for the market garden, with two new tanks and a gravity line to the orchard terraces.`);
    expect(description.length).toBeLessThanOrEqual(160);
    expect(meta('meta[property="og:description"]')).toBe(description);
  });
});

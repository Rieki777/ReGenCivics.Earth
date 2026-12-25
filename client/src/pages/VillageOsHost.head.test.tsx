/**
 * /village-os/host, the head the page sets once it has loaded.
 *
 * The page is a request form, kept out of search. The server serves it with a
 * title, a description and a robots tag already in its HTML
 * (villageOsHostContent in server/_core/crawler-content.ts, written into the
 * page by server/_core/vite.ts). The page then sets its own through SEO, which
 * writes over them. This holds the two to each other: a reader that runs the
 * page ends on the head a reader that does not was served.
 *
 * SEO is the real component here, so each case reads the document's own head.
 * The page is drawn as a signed-out visitor sees it.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import {
  VILLAGE_OS_GUIDE_URL,
  VILLAGE_OS_HEAD,
  VILLAGE_OS_HELD_BACK,
  VILLAGE_OS_OFFER,
  VILLAGE_OS_REPO_URL,
  VILLAGE_OS_SETUP_PROMPT_URL,
  VILLAGE_OS_STARTER_KIT_URL,
} from "@shared/villageOsOffer";

type Flags = {
  showRepo: boolean;
  repoUrl: string | null;
  starterKitUrl: string | null;
  guideUrl: string | null;
  setupPromptUrl: string | null;
  membershipUrl: string | null;
};

const offerQuery = vi.fn((): { data: Flags | undefined } => ({ data: undefined }));

vi.mock("@/lib/trpc", () => ({
  trpc: {
    useUtils: () => ({ villageOs: { adminQueue: { invalidate: () => {} } } }),
    villageOs: {
      eligibility: {
        useQuery: () => ({
          data: { signedIn: false, isAdmin: false, applications: [], requests: [] },
          isError: false,
          refetch: () => {},
        }),
      },
      offer: { useQuery: () => offerQuery() },
    },
  },
}));
vi.mock("@/components/PageWrapper", () => ({
  PageWrapper: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/AnimatedSection", () => ({
  AnimatedSection: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("wouter", () => ({
  Link: ({ children, href, className }: { children: React.ReactNode; href: string; className?: string }) => (
    <a href={href} className={className}>{children}</a>
  ),
  useLocation: () => ["/village-os/host", () => {}],
}));

// The server module is read for the head it serves this page with. Nothing
// here asks a database or another site, so the parts that would are stood in for.
vi.mock("../../../server/db", () => ({}));
vi.mock("../../../server/lib/team-user", () => ({
  jsonLdAuthor: () => ({}),
  landProjectTeamAttribution: () => null,
  TEAM_USER_NAME: "",
}));
vi.mock("../../../server/lib/livePause", () => ({ livePauseStatus: async () => ({ season2: false, open_access: false }) }));
vi.mock("../../../server/lib/network-feed", () => ({ getNetworkFeed: async () => ({ games: [] }) }));

import VillageOsHost from "./VillageOsHost";
import { villageOsHostContent } from "../../../server/_core/crawler-content";

const CLOSED: Flags = { showRepo: false, repoUrl: null, starterKitUrl: null, guideUrl: null, setupPromptUrl: null, membershipUrl: null };
const CODE_OPEN: Flags = {
  showRepo: true,
  repoUrl: VILLAGE_OS_REPO_URL,
  starterKitUrl: VILLAGE_OS_STARTER_KIT_URL,
  guideUrl: VILLAGE_OS_GUIDE_URL,
  setupPromptUrl: VILLAGE_OS_SETUP_PROMPT_URL,
  membershipUrl: null,
};
const STATES: [string, Flags][] = [
  ["off", CLOSED],
  ["on", CODE_OPEN],
];

const meta = (selector: string) => document.head.querySelector(selector)?.getAttribute("content") ?? null;

/** Draw the page over a head that still holds what a page in search is served with. */
function draw(flags: Flags) {
  offerQuery.mockReturnValue({ data: flags });
  document.title = "the title the server served";
  document.head.querySelector('meta[name="robots"]')?.remove();
  const robots = document.createElement("meta");
  robots.setAttribute("name", "robots");
  robots.setAttribute("content", "index, follow");
  document.head.appendChild(robots);
  render(<VillageOsHost />);
}

describe.each(STATES)("the head of /village-os/host once the page has loaded, with the code link %s", (_state, flags) => {
  afterEach(() => {
    cleanup();
  });

  it("is the head the server serves: one title, one description, one robots tag", () => {
    draw(flags);
    const servedHead = villageOsHostContent(flags);
    expect(document.title).toBe(servedHead.title);
    expect(meta('meta[name="description"]')).toBe(servedHead.description);
    expect(meta('meta[name="robots"]')).toBe(servedHead.robots);
    expect(document.head.querySelectorAll('meta[name="robots"]')).toHaveLength(1);
    expect(document.head.querySelectorAll('meta[name="description"]')).toHaveLength(1);
  });

  it("takes each of the three from the shared module", () => {
    draw(flags);
    expect(document.title).toBe(VILLAGE_OS_HEAD.hostTitle);
    expect(document.title).toBe("Ask us to host your village on Village OS | ReGen Civics");
    expect(meta('meta[name="description"]')).toBe(VILLAGE_OS_HEAD.hostDescription);
    expect(meta('meta[name="robots"]')).toBe(VILLAGE_OS_HEAD.hostRobots);
    expect(meta('meta[name="robots"]')).toBe("noindex, nofollow");
    expect(meta('meta[property="og:title"]')).toBe(document.title);
    expect(meta('meta[name="twitter:title"]')).toBe(document.title);
    expect(meta('meta[property="og:description"]')).toBe(VILLAGE_OS_HEAD.hostDescription);
    expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute("href")).toBe(
      "https://regencivics.earth/village-os/host",
    );
  });

  it("says nothing in its head that the server holds back", () => {
    draw(flags);
    const headText = `${document.title} ${meta('meta[name="description"]')}`;
    for (const line of Object.values(VILLAGE_OS_HELD_BACK).flat()) expect(headText, line).not.toContain(line);
    expect(headText).not.toMatch(/ReGen Civics team/);
  });

  it("still shows a signed-out visitor the hosting card and how to sign in", () => {
    draw(flags);
    expect(screen.getByRole("heading", { level: 1, name: VILLAGE_OS_OFFER.hostedButton })).toBeTruthy();
    expect(screen.getByText(VILLAGE_OS_OFFER.hosted.tag)).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Sign in to ask" })).toBeTruthy();
  });
});

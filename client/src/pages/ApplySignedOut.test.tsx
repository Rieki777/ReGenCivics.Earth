/**
 * /apply and /apply/alliance before signing in. Until 2026-12-22 both were a
 * small sign-in box on an empty page, with nothing about what a person was
 * signing in for.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/lib/trpc", () => import("../../../harness/trpc-stub"));
vi.mock("@/_core/hooks/useAuth", () => ({ useAuth: () => ({ user: null, isAuthenticated: false, loading: false }) }));
const seo = vi.hoisted(() => ({ props: [] as any[] }));
vi.mock("@/components/SEO", async (orig) => ({
  ...(await orig<typeof import("@/components/SEO")>()),
  SEO: (p: any) => { seo.props.push(p); return null; },
}));

// The window is worked out when the module loads. Mocked so these tests keep
// their meaning after March 20, 2027 (as in ApplicationsNotice.test.tsx).
const win = vi.hoisted(() => ({ now: new Date("2026-12-22T18:00:00Z") }));
vi.mock("@shared/applicationWindow", async (orig) => {
  const real = await orig<typeof import("@shared/applicationWindow")>();
  const s = () => real.intakeStatus(win.now);
  const c = () => real.applicationCopy(s());
  return {
    ...real,
    get APPLICATIONS() { return s(); },
    get APPLICATIONS_HEADLINE() { return c().headline; },
    get APPLICATIONS_BADGE() { return (c() as any).badge; },
    get APPLICATIONS_STATUS() { return c().status; },
  };
});

import { mockData } from "../../../harness/trpc-stub";
import { ACCEPTANCE_LINE, applicationCopy, intakeStatus } from "@shared/applicationWindow";
import { LIVE_PAUSE_NOTICE } from "@shared/livePause";
import { missingForSubmit } from "@shared/allianceApplication";
import { pageSEO } from "@/components/SEO";
import { getLoginUrl } from "@/const";
import Apply from "./Apply";
import AllianceApply, { ALLIANCE_APPLY_SIGN_IN_HREF } from "./AllianceApply";

const body = () => document.body.textContent ?? "";

describe("/apply before signing in", () => {
  const realLocation = window.location;
  let href = "";
  beforeEach(() => {
    vi.stubGlobal("IntersectionObserver", class { observe() {} unobserve() {} disconnect() {} });
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: false, media: query, onchange: null,
      addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false,
    }));
    win.now = new Date("2026-12-22T18:00:00Z");
    seo.props = [];
    sessionStorage.clear();
    localStorage.clear();
    href = "";
    Object.defineProperty(window, "location", {
      configurable: true,
      value: {
        pathname: "/apply", search: "?id=42", hash: "", origin: "https://regencivics.earth", host: "regencivics.earth", hostname: "regencivics.earth", protocol: "https:",
        get href() { return href; },
        set href(v: string) { href = v; },
      },
    });
  });
  afterEach(() => {
    Object.defineProperty(window, "location", { configurable: true, value: realLocation });
    vi.unstubAllGlobals();
    for (const k of Object.keys(mockData)) delete mockData[k];
  });

  it("has one h1, and keeps the way back when it signs people in", async () => {
    render(<Apply />);
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    const [button] = screen.getAllByRole("button", { name: "Sign in to apply" });
    await userEvent.click(button);
    expect(sessionStorage.getItem("returnTo")).toBe("/apply?id=42");
    expect(href).toBe(getLoginUrl("/apply?id=42"));
  });

  it("says where applications stand, in the shared words, while they are open", () => {
    render(<Apply />);
    const s = intakeStatus(win.now);
    expect(s.rolling).toBe(true);
    expect(body()).toContain("Season 2 applications are open until March 20");
    expect(screen.getByText(applicationCopy(s).headline)).toBeInTheDocument();
    expect(screen.getByText(ACCEPTANCE_LINE)).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Season 2");
  });

  it("says they are closed when they are, and names the season an application is for", () => {
    win.now = new Date("2027-04-10T18:00:00Z");
    render(<Apply />);
    expect(body()).toContain("Season 2 applications are closed");
    expect(body()).not.toMatch(/applications are open/);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Season 3");
  });

  it("tells people the live sessions are on pause before they sign in, only while they are", () => {
    const { unmount } = render(<Apply />);
    expect(body()).not.toContain(LIVE_PAUSE_NOTICE.heading);
    unmount();
    mockData["events.livePause"] = { season2: true, open_access: true };
    render(<Apply />);
    expect(body().split(LIVE_PAUSE_NOTICE.heading)).toHaveLength(2); // said once
    expect(body()).toContain(LIVE_PAUSE_NOTICE.ifAccepted);
    expect(screen.getByRole("link", { name: LIVE_PAUSE_NOTICE.recordingsLabel })).toHaveAttribute("href", "/recordings");
  });

  it("says it is free, how long it takes and what the form's five steps ask", () => {
    render(<Apply />);
    expect(body()).toMatch(/Free to apply/);
    expect(body()).toMatch(/around 15 minutes/);
    const asks = screen.getByRole("region", { name: "What the application asks" });
    expect(within(asks).getAllByRole("listitem")).toHaveLength(5);
    expect(asks).toHaveTextContent("12 questions are required");
    expect(asks).toHaveTextContent("one day a week");
  });

  it("offers the Gardener only when she is aboard", () => {
    const { unmount } = render(<Apply />);
    expect(body()).not.toMatch(/Gardener/);
    unmount();
    mockData["companion.flags"] = { companion: true };
    render(<Apply />);
    expect(body()).toMatch(/Gardener/);
  });

  it("carries the page's search tags, and one quiet link to how seasons work", () => {
    const { container } = render(<Apply />);
    expect(seo.props.at(-1)).toMatchObject({ title: pageSEO.apply.title, url: "/apply" });
    const faq = JSON.parse(container.querySelector('script[type="application/ld+json"]')!.innerHTML.replace(/\\u0026/g, "&"));
    expect(faq["@type"]).toBe("FAQPage");
    // Nothing in the page's data promises a review time the site can't back.
    expect(JSON.stringify(faq)).not.toMatch(/weeks after/);
    expect(document.querySelectorAll('a[href="/seasons"]')).toHaveLength(1);
  });

  it("keeps the copy free of em and en dashes", () => {
    render(<Apply />);
    expect(body()).not.toMatch(/[—–]/);
  });
});

describe("/apply/alliance before signing in", () => {
  beforeEach(() => {
    vi.stubGlobal("IntersectionObserver", class { observe() {} unobserve() {} disconnect() {} });
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: false, media: query, onchange: null,
      addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false,
    }));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    for (const k of Object.keys(mockData)) delete mockData[k];
  });

  it("asks for exactly what sending the form needs, and keeps the sign-in link", () => {
    render(<AllianceApply />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Become an Alliance Partner");
    for (const link of screen.getAllByRole("link", { name: "Sign in to apply" })) {
      expect(link).toHaveAttribute("href", ALLIANCE_APPLY_SIGN_IN_HREF);
    }
    const asks = screen.getByRole("region", { name: "What the application asks" });
    const items = within(asks).getAllByRole("listitem").map((li) => li.textContent!.toLowerCase());
    expect(items).toEqual(missingForSubmit({}).map((m) => m.toLowerCase()));
    expect(body()).not.toMatch(/[—–]/);
  });

  it("says the Circle is on a break while it is", () => {
    const { unmount } = render(<AllianceApply />);
    expect(body()).not.toMatch(/on a break/);
    unmount();
    mockData["interopSessions.schedule"] = { paused: true, sessions: [], members: 0 };
    render(<AllianceApply />);
    expect(body()).toMatch(/The Circle is on a break right now/);
  });
});

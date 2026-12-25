/**
 * The applications notice links the Ready to crowdpool list while a Season
 * takes rolling applications (build spec 2026-10-01, sections 16.3 and 16.4).
 *
 * APPLICATIONS is computed once at module load, and INTAKE_WINDOW.override
 * drives `reviewing`, never `rolling`, so a test that leaned on today's date
 * would quietly change meaning after 20 March 2027. The module is mocked with
 * a hoisted flag instead, so one file covers both cases.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("@/lib/trpc", () => import("../../../harness/trpc-stub"));

const win = vi.hoisted(() => ({ rolling: true, followAlong: false, reviewing: true }));
vi.mock("@shared/applicationWindow", async (orig) => {
  const real = await orig<typeof import("@shared/applicationWindow")>();
  return {
    ...real,
    get APPLICATIONS() {
      return { ...real.APPLICATIONS, ...win };
    },
  };
});

import { mockData } from "../../../harness/trpc-stub";
import { ApplicationsNotice } from "./ApplicationsNotice";
import { ACCEPTANCE_LINE, APPLICATIONS_HEADLINE, FOLLOW_ALONG_LABEL } from "@shared/applicationWindow";
import { READINESS_HREF } from "@shared/crowdpoolReadiness";
import { LIVE_PAUSE_NOTICE } from "@shared/livePause";

describe("ApplicationsNotice", () => {
  afterEach(() => { delete mockData["events.livePause"]; });

  it("while applications roll: what being accepted means, and What ready means to the list", () => {
    Object.assign(win, { rolling: true, followAlong: false, reviewing: true });
    render(<ApplicationsNotice showLink={false} />);
    expect(screen.getByText(ACCEPTANCE_LINE)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "What ready means" })).toHaveAttribute("href", READINESS_HREF);
    expect(READINESS_HREF).toBe("/create-campaign#ready");
    // The follow-along link stays for the follow-along months only.
    expect(screen.queryByRole("link", { name: FOLLOW_ALONG_LABEL })).toBeNull();
  });

  it("tells a project to watch the sessions, so it says when those are on pause", () => {
    Object.assign(win, { rolling: true, followAlong: false, reviewing: true });
    const pause = () => document.body.textContent?.includes(`${LIVE_PAUSE_NOTICE.heading}. ${LIVE_PAUSE_NOTICE.ifAccepted}`);
    for (const [answer, says] of [
      [undefined, false], // the site has not answered, or could not find out
      [{ season2: false, open_access: true }, false],
      [{ season2: true, open_access: false }, true],
    ] as const) {
      mockData["events.livePause"] = answer;
      const { unmount } = render(<ApplicationsNotice />);
      expect(pause()).toBe(says);
      unmount();
    }
    // Season 2's pause says nothing about the season after it.
    Object.assign(win, { rolling: false, followAlong: true, reviewing: false });
    render(<ApplicationsNotice />);
    expect(pause()).toBe(false);
  });

  it("folds to one short line for a steward who comes back, with all of it inside", () => {
    const { container } = render(<ApplicationsNotice folded />);
    const line = container.querySelector("summary")!.textContent!;
    // About what fits beside the two icons at 390px. The headline took four lines.
    expect(line.length).toBeLessThan(42);
    expect(container.querySelector("details")!.open).toBe(false);
    expect(container.querySelector("details")!.textContent).toContain(APPLICATIONS_HEADLINE);
    // A pause may be news since they began: the line says it without being opened.
    Object.assign(win, { rolling: true, followAlong: false, reviewing: true });
    mockData["events.livePause"] = { season2: true, open_access: false };
    const again = render(<ApplicationsNotice folded />);
    expect(again.container.querySelector("summary")!.textContent).toBe(LIVE_PAUSE_NOTICE.heading);
  });

  it("outside the rolling and follow-along months: no What ready means link", () => {
    Object.assign(win, { rolling: false, followAlong: false, reviewing: false });
    render(<ApplicationsNotice />);
    expect(screen.queryByRole("link", { name: "What ready means" })).toBeNull();
    expect(screen.queryByText(ACCEPTANCE_LINE)).toBeNull();
  });

  it("while a Season is followed along: both links, once each", () => {
    Object.assign(win, { rolling: false, followAlong: true, reviewing: false });
    render(<ApplicationsNotice showLink={false} />);
    expect(screen.getAllByRole("link", { name: "What ready means" })).toHaveLength(1);
    expect(screen.getByRole("link", { name: FOLLOW_ALONG_LABEL })).toBeInTheDocument();
  });
});

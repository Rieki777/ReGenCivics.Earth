/**
 * "What happens next?" in the email an applicant gets the minute they apply:
 * it follows the intake window and where Season 2's sessions stand, like the
 * page they are looking at (client/src/pages/ApplySuccess.tsx).
 */
import { describe, expect, it, vi } from "vitest";
import { intakeStatus } from "@shared/applicationWindow";
import { LIVE_PAUSE_NOTICE } from "@shared/livePause";
import type { SeasonPhase } from "@shared/seasonProgress";
import { emailText } from "../test-fixtures/emailText";

vi.mock("../_core/email", () => ({ toAbsoluteUrl: (path: string) => `https://regencivics.earth${path}` }));
const { applicantNextStepsHtml } = await import("./applicantConfirmation");

const ROLLING = intakeStatus(new Date("2026-12-23T18:00:00Z"));
const FOLLOW_ALONG = intakeStatus(new Date("2027-10-01T18:00:00Z"));
const REVIEW_WINDOW = intakeStatus(new Date("2027-07-10T18:00:00Z"));
const HELD = intakeStatus(new Date("2027-04-10T18:00:00Z"));

/** What only running calls can say. */
const CALL_PROMISES = /is live now|weekly time|follow along live|reminder/i;
const PHASES: SeasonPhase[] = ["unknown", "before", "running", "paused", "between", "finished"];
const RECORDINGS = `${LIVE_PAUSE_NOTICE.recordingsLabel} [https://regencivics.earth/recordings]`;
/** The steps, a line each. */
const steps = (phase: SeasonPhase) => emailText(applicantNextStepsHtml(ROLLING, phase)).split("\n");

describe("applicantNextStepsHtml", () => {
  it("while Season 2 rolls and the calls are paused, points to the recordings and promises no call", () => {
    const text = emailText(applicantNextStepsHtml(ROLLING, "paused"));
    expect(text).toContain("We review applications as they come in and email you our decision.");
    expect(text).toContain(LIVE_PAUSE_NOTICE.heading);
    expect(text).toContain(RECORDINGS);
    expect(text).toContain(LIVE_PAUSE_NOTICE.ifAccepted);
    expect(text).not.toMatch(CALL_PROMISES);
  });

  it("while Season 2 rolls and the calls run, says the Season is live and where to find it", () => {
    const text = emailText(applicantNextStepsHtml(ROLLING, "running"));
    expect(text).toContain("Season 2 is live now");
    expect(text).toContain("Season Schedule [https://regencivics.earth/season-schedule]");
    expect(text).not.toContain(LIVE_PAUSE_NOTICE.heading);
  });

  it("with no pause and no dates, says the dates are not set and will come by email", () => {
    expect(steps("between")[2]).toBe(
      `Season 2's next sessions have no dates yet: If your project is accepted, we will email you when the next dates are set. You can start now: ${RECORDINGS}.`,
    );
    expect(steps("between").join("\n")).not.toMatch(CALL_PROMISES);
  });

  it("once every week has run, says so and offers the recordings", () => {
    expect(steps("finished")[2]).toBe(`Season 2's weekly sessions are done: You can catch up any time: ${RECORDINGS}.`);
    expect(steps("finished").join("\n")).not.toMatch(CALL_PROMISES);
  });

  it.each(["unknown", "before"] as const)("says nothing about the sessions when their state is %s", (phase) => {
    expect(steps(phase).map((s) => s.split(":")[0])).toEqual(["Review", "What acceptance means", "Getting ready"]);
  });

  it("keeps the review and held wording once Season 2 stops taking applications", () => {
    expect(emailText(applicantNextStepsHtml(REVIEW_WINDOW, "paused"))).toContain("Review (1–2 weeks)");
    const held = emailText(applicantNextStepsHtml(HELD, "paused"));
    expect(held).toContain("Season 2 applications are closed. We'll hold your application for the next season.");
    expect(held).not.toMatch(CALL_PROMISES);
  });

  it("does not let Season 2's pause speak for Season 3", () => {
    expect(emailText(applicantNextStepsHtml(FOLLOW_ALONG, "paused"))).toContain("Follow along live");
  });

  it("uses no em dash in any state", () => {
    for (const intake of [ROLLING, FOLLOW_ALONG, REVIEW_WINDOW, HELD]) {
      for (const phase of PHASES) {
        expect(applicantNextStepsHtml(intake, phase)).not.toContain(String.fromCharCode(0x2014));
      }
    }
  });
});

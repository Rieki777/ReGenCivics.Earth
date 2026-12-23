/**
 * "What happens next?" in the confirmation email a land project gets when it
 * applies (server/routes/applications.ts). Pure, so each state can be read in
 * a test: the intake window decides the shape (shared/applicationWindow.ts),
 * and what it says about Season 2's sessions follows where they stand
 * (shared/seasonProgress.ts). /apply/success says the same to the same person.
 */
import { toAbsoluteUrl } from "../_core/email";
import {
  ACCEPTANCE_LINE,
  applicationCopy,
  FOLLOW_ALONG_HREF,
  FOLLOW_ALONG_LINE,
  type IntakeStatus,
} from "@shared/applicationWindow";
import { READINESS_HREF } from "@shared/crowdpoolReadiness";
import { LIVE_PAUSE_NOTICE } from "@shared/livePause";
import type { SeasonPhase } from "@shared/seasonProgress";

const link = (path: string, label: string) => `<a href="${toAbsoluteUrl(path)}">${label}</a>`;

/** The step about the open Season's weekly sessions. Empty when we cannot say where they stand. */
function sessionsStep(phase: SeasonPhase, season: number): string {
  const recordings = link(LIVE_PAUSE_NOTICE.recordingsHref, LIVE_PAUSE_NOTICE.recordingsLabel);
  switch (phase) {
    case "running":
      return `<li><strong>Season ${season} is live now:</strong> find the weekly time, the sessions and the recordings on the ${link("/season-schedule", "Season Schedule")}.</li>`;
    case "paused":
      return `<li><strong>${LIVE_PAUSE_NOTICE.heading}:</strong> ${LIVE_PAUSE_NOTICE.ifAccepted} You can start now: ${recordings}.</li>`;
    case "between":
      return `<li><strong>Season ${season}'s next sessions have no dates yet:</strong> ${LIVE_PAUSE_NOTICE.ifAccepted} You can start now: ${recordings}.</li>`;
    case "finished":
      return `<li><strong>Season ${season}'s weekly sessions are done:</strong> You can catch up any time: ${recordings}.</li>`;
    default:
      return "";
  }
}

export function applicantNextStepsHtml(intake: IntakeStatus, phase: SeasonPhase): string {
  if (intake.rolling) {
    return `<ol>
                <li><strong>Review:</strong> We review applications as they come in and email you our decision.</li>
                <li><strong>What acceptance means:</strong> ${ACCEPTANCE_LINE}</li>
                ${sessionsStep(phase, intake.openSeason)}
                <li><strong>Getting ready:</strong> ${link(READINESS_HREF, "the eight things the review checks")} before a campaign opens.</li>
              </ol>`;
  }
  if (intake.reviewing) {
    return `<ol>
                <li><strong>Review (1–2 weeks):</strong> Our team reviews your application for fit with the ReGenerative Renaissance mission.</li>
                <li><strong>Invitation to Connect:</strong> If your project is a strong fit, we will reach out to schedule a call.</li>
                <li><strong>Season Decision:</strong> Final decisions are communicated before the season kickoff.</li>
              </ol>`;
  }
  const held = `<p>${applicationCopy(intake).closedLine} We'll hold your application for the next season. You won't get emails about it until we get closer to the start of the next season. Then we'll review it and let you know.</p>`;
  // Only from Season 3 on (September 2027), which Season 2's pause says nothing about.
  if (!intake.followAlong) return held;
  return `${held}<p>${FOLLOW_ALONG_LINE} ${link(FOLLOW_ALONG_HREF, "Follow along live")}, and ${link(READINESS_HREF, "see what ready means")}.</p>`;
}

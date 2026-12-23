/**
 * What Admin says about the email an approval sends. It carries the call time
 * vote only while the calls run; while they are paused the same buttons send a
 * welcome without it (server/lib/approvalHandoff.ts and allianceApproval.ts).
 * None of these screens knows which it is, so none may promise the vote.
 */
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

vi.mock("@/lib/trpc", () => import("../../../../harness/trpc-stub"));

const said = vi.hoisted(() => [] as string[]);
vi.mock("sonner", () => {
  const say = (message: string) => { said.push(message); };
  return { toast: Object.assign(say, { success: say, error: say }) };
});
vi.mock("@/hooks/use-toast", () => ({
  useToast: () => ({ toast: (t: { title: string; description?: string }) => { said.push(`${t.title} ${t.description ?? ""}`); } }),
}));

/** Radix controls measure themselves with it; jsdom has none. */
vi.stubGlobal("ResizeObserver", class {
  observe() {}
  unobserve() {}
  disconnect() {}
});

import { mockData, mutationLog } from "../../../../harness/trpc-stub";
import { AdminKanban } from "../AdminKanban";
import { AdminAllianceApplications, allianceApprovalSummary, ConvertInquiryButton } from "./AdminAllianceApplications";
import { AdminApplicationReviewForm } from "./AdminApplicationReviewForm";
import { AdminApplicationsTab, approvalSummary } from "./AdminApplicationsTab";
import { APPROVAL_LETTER_NOTE, VoteInviteBacklogBar, VoteInvitePanel } from "./VoteInvitePanel";

const PROMISES_THE_VOTE = /vote invite|vote on the|link to vote|links to the/i;
const page = () => document.body.textContent ?? "";

const partner = {
  id: 8,
  status: "submitted",
  organizationName: "Mycelium Mapping Co",
  contactName: "Jo",
  contactEmail: "jo@example.com",
  roles: '["Technology"]',
  scope: "global",
  submittedAt: "2026-12-20T12:00:00Z",
};

beforeEach(() => {
  for (const key of Object.keys(mockData)) delete mockData[key];
  mutationLog.length = 0;
  said.length = 0;
  vi.restoreAllMocks();
});

describe("the letter in both states", () => {
  it("says what it is while the calls run and while they are paused", () => {
    expect(APPROVAL_LETTER_NOTE).toBe(
      "While the calls run, the letter asks them to vote for the weekly call time and says how to join. While the calls are paused, it welcomes them without the vote, and the vote is due when the calls are back.",
    );
  });
});

describe.each([
  ["land", "applications.voteInviteState", "applications.sendVoteInvite"],
  ["alliance", "allianceApplications.inviteState", "allianceApplications.sendInvite"],
] as const)("the panel on one approved application (%s)", (kind, state, send) => {
  const panel = (inviteState: Record<string, unknown>) => {
    mockData[state] = inviteState;
    render(<VoteInvitePanel applicationId={8} status="approved" kind={kind} />);
  };

  it("not sent: names the letter, says what it carries, and offers to send it", () => {
    panel({ sentAt: null, lastStatus: null, lastAttemptAt: null });
    expect(screen.getByText("Approval letter")).toBeDefined();
    expect(page()).toContain(`They are due this letter. ${APPROVAL_LETTER_NOTE}`);
    fireEvent.click(screen.getByRole("button", { name: "Send the letter" }));
    expect(mutationLog).toContainEqual({ path: send, input: { id: 8, force: false } });
    expect(page()).not.toMatch(PROMISES_THE_VOTE);
  });

  it("sent: asks before sending the letter again", () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    panel({ sentAt: "2026-12-20T12:00:00Z", lastStatus: "sent", lastAttemptAt: "2026-12-20T12:00:00Z" });
    expect(page()).toContain(APPROVAL_LETTER_NOTE);
    fireEvent.click(screen.getByRole("button", { name: "Send again" }));
    expect(confirm).toHaveBeenCalledWith("They already got the letter. Send it again?");
    expect(page()).not.toMatch(PROMISES_THE_VOTE);
  });
});

describe("the banner over the applications list", () => {
  it("lists who is due the letter, the ones welcomed during a pause included", () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    mockData["allianceApplications.inviteBacklog"] = [{ id: 8, organizationName: "Mycelium Mapping Co", contactEmail: "jo@example.com" }];
    mockData["allianceApplications.sendInviteBacklog.result"] = { sent: 1, failed: 0, noEmail: 0, stoppedBy: null };
    render(<VoteInviteBacklogBar kind="alliance" />);
    expect(page()).toContain(
      "1 Alliance Partner is due the approval letter: Mycelium Mapping Co. After a pause, that includes anyone welcomed without the vote.",
    );
    fireEvent.click(screen.getByRole("button", { name: "Send it" }));
    expect(confirm).toHaveBeenCalledWith("Email the approval letter to 1?");
    expect(said).toEqual(["Approval letters: 1 sent."]);
  });

  it("counts projects the same way", () => {
    mockData["applications.voteInviteBacklog"] = [
      { id: 1, projectName: "Hill Farm", contactEmail: null },
      { id: 2, projectName: "River Commons", contactEmail: null },
    ];
    render(<VoteInviteBacklogBar />);
    expect(page()).toContain("2 approved projects are due the approval letter: Hill Farm, River Commons.");
  });
});

describe("what an approval reports", () => {
  it("for an Alliance Partner", () => {
    const handoff = { organisation: "created", circle: "joined", invite: "sent" };
    expect(allianceApprovalSummary(handoff)).toBe("signed up for the Circle, approval letter sent");
    expect(allianceApprovalSummary({ ...handoff, invite: "rate_limited" })).toBe(
      "signed up for the Circle, approval letter not sent, see its panel",
    );
  });

  it("for land projects approved together", () => {
    const result = (invite: string) => ({ handoff: { thread: "created", invite } });
    const results = ["sent", "sent", "held"].map(result) as unknown as Parameters<typeof approvalSummary>[0];
    expect(approvalSummary(results)).toBe("2 approval letters sent, 1 letter not sent, see each application's panel");
  });

  it("for a scored review, wherever the form is open", () => {
    const save = (invite: string) => {
      mockData["reviews.create.result"] = { handoff: { thread: "created", invite } };
      const { unmount } = render(<AdminApplicationReviewForm applicationId={1} />);
      fireEvent.change(screen.getByLabelText("Comments for the applicant"), { target: { value: "Welcome." } });
      fireEvent.click(screen.getByRole("button", { name: "Save review" }));
      unmount();
    };
    save("sent");
    save("held");
    expect(said).toEqual([
      "Review saved. The approval letter went to the applicant.",
      // One of the two screens with this form has no panel on it, so the words name the list.
      "Review saved. The approval letter did not go out. Open the project on the Applications list to send it.",
    ]);
  });
});

describe("before an approval", () => {
  it("an Alliance Partner's dialog says what they get in both states", () => {
    mockData["allianceApplications.list"] = [partner];
    mockData["allianceApplications.get"] = { app: partner, events: [], tools: [] };
    render(<AdminAllianceApplications />);
    fireEvent.click(screen.getByRole("button", { name: /Mycelium Mapping Co/ }));
    fireEvent.keyDown(screen.getByRole("combobox", { name: "Application status" }), { key: "ArrowDown" });
    fireEvent.keyDown(screen.getByRole("option", { name: "Approved" }), { key: "Enter" });
    expect(screen.getByRole("alertdialog").textContent).toContain(
      `They join the Alliance registry and are signed up for the Interoperability Circle. With the email on, they also get the approval letter. ${APPROVAL_LETTER_NOTE}`,
    );
    expect(screen.getByLabelText("Email them the approval letter")).toBeDefined();
    expect(page()).not.toMatch(PROMISES_THE_VOTE);
  });

  it("so does converting an inquiry", () => {
    mockData["allianceApplications.convertedInquiries"] = [];
    render(<ConvertInquiryButton inquiry={{ id: 42 }} />);
    fireEvent.click(screen.getByRole("button", { name: /Convert to Alliance Partner application/ }));
    expect(screen.getByLabelText("Approve now: sign them up for the Circle and email the approval letter")).toBeDefined();
  });

  it("so does approving land projects together", () => {
    const Nothing = (): ReactNode => null;
    const project = { id: 1, projectName: "Hill Farm", location: "Vermont", status: "submitted", submittedAt: "2026-12-20T12:00:00Z" };
    render(
      <AdminApplicationsTab
        applications={[project]}
        draftApplications={[]}
        filteredApps={[project]}
        appSearch=""
        setAppSearch={() => {}}
        showDrafts={false}
        setShowDrafts={() => {}}
        ContactNotesPanel={Nothing}
        ContactTagsPanel={Nothing}
        ReminderPanel={Nothing}
        AssigneeSelect={Nothing}
        EmailHistoryPanelComp={Nothing}
      />,
    );
    fireEvent.click(screen.getByRole("checkbox", { name: "Select Hill Farm" }));
    fireEvent.click(screen.getByRole("button", { name: "Approve" }));
    expect(screen.getByRole("alertdialog").textContent).toContain(
      `Each project gets its Land Projects forum thread. With the email on, each applicant also gets the approval letter. ${APPROVAL_LETTER_NOTE}`,
    );
    expect(screen.getByLabelText("Email each applicant the approval letter")).toBeDefined();
    expect(page()).not.toMatch(PROMISES_THE_VOTE);
  });

  it("so does moving a card on the board", () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<AdminKanban investors={[]} inquiries={[]} applications={[{ id: 1, projectName: "Hill Farm", status: "submitted" }]} />);
    fireEvent.change(screen.getByLabelText("Status for Hill Farm"), { target: { value: "approved" } });
    expect(confirm).toHaveBeenCalledWith("Approve Hill Farm? This emails them the approval letter.");
    expect(said).toEqual(["Approved. The approval letter is on its way."]);
  });
});

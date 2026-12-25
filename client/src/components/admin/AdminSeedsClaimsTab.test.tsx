/**
 * The admin SEEDS claims tab showed "2 claims total" with an empty body
 * because the UI sent page=1 to a 0-indexed API (offset 20 of 2 rows).
 * These tests pin the page mapping and that filer identity (email + SEEDS
 * account) plus submitted fields render from the real schema names.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AdminSeedsClaimsTab, type SeedsClaimRow } from "./AdminSeedsClaimsTab";

const listUseQuery = vi.fn();
const exportRefetch = vi.fn();
const review = vi.fn();
const release = vi.fn();

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}));

vi.mock("@/lib/trpc", () => ({
  trpc: {
    seedsClaims: {
      adminStats: {
        useQuery: () => ({
          data: {
            totalClaims: 2,
            pendingCount: 0,
            approvedCount: 2,
            deniedCount: 0,
            flaggedCount: 0,
            disputeCount: 0,
            totalRegenCommitted: 106682,
          },
          refetch: vi.fn(),
        }),
      },
      adminList: {
        useQuery: (input: unknown) => listUseQuery(input),
      },
      adminReview: {
        useMutation: () => ({ mutateAsync: review, isPending: false }),
      },
      adminRelease: {
        useMutation: () => ({ mutateAsync: release, isPending: false }),
      },
      adminExport: {
        useQuery: () => ({ refetch: exportRefetch, data: undefined }),
      },
    },
  },
}));

function claim(over: Partial<SeedsClaimRow> & Pick<SeedsClaimRow, "id">): SeedsClaimRow {
  return {
    seedsAccount: "aliceaccount",
    email: "alice@example.com",
    originalUsdTotal: 5334.1,
    spentUsdAmount: 0,
    claimedUsdAmount: 5334.1,
    regenAmount: 53341,
    baseWalletAddress: "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    isDispute: false,
    disputeReason: null,
    evidenceUrls: null,
    status: "approved",
    adminNotes: null,
    reviewedAt: "2026-09-01T12:00:00.000Z",
    reviewedBy: 7,
    createdAt: "2026-08-10T12:00:00.000Z",
    updatedAt: "2026-09-01T12:00:00.000Z",
    ...over,
  };
}

const ALL_CLAIMS: SeedsClaimRow[] = [
  claim({ id: 11, email: "alice@example.com", seedsAccount: "aliceaccount", filerName: "Alice Example" }),
  claim({
    id: 12,
    email: "bob@example.com",
    seedsAccount: "bobaccount12",
    originalUsdTotal: 5334.1,
    claimedUsdAmount: 5334.1,
    regenAmount: 53341,
    spentUsdAmount: 100,
    isDispute: true,
    disputeReason: "Account was renamed on Telos.",
    evidenceUrls: JSON.stringify(["https://assets.example/proof.png"]),
    baseWalletAddress: "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
  }),
];

beforeEach(() => {
  review.mockReset().mockResolvedValue({ credited: 0, reversed: 0, balanceBelowZero: null, emailStatus: "sent" });
  release.mockReset().mockResolvedValue({ ok: true });
  listUseQuery.mockReset();
  listUseQuery.mockImplementation((input: { isDispute?: boolean; status?: string; search?: string; page?: number }) => {
    let rows = ALL_CLAIMS;
    if (input?.isDispute) rows = rows.filter((c) => c.isDispute);
    if (input?.status) rows = rows.filter((c) => c.status === input.status);
    if (input?.search) {
      const q = input.search.toLowerCase();
      rows = rows.filter(
        (c) => c.email.toLowerCase().includes(q) || c.seedsAccount.toLowerCase().includes(q),
      );
    }
    if (input?.page && input.page > 0) {
      return { data: { claims: [], total: rows.length }, isLoading: false, refetch: vi.fn() };
    }
    return { data: { claims: rows, total: rows.length }, isLoading: false, refetch: vi.fn() };
  });
});

describe("AdminSeedsClaimsTab list", () => {
  it("asks the API for page 0 on first load so existing claims are not skipped", () => {
    render(<AdminSeedsClaimsTab />);
    expect(listUseQuery).toHaveBeenCalled();
    const input = listUseQuery.mock.calls[0][0];
    expect(input.page).toBe(0);
    expect(input.status).toBeUndefined();
    expect(input.search).toBeUndefined();
    expect(input.isDispute).toBeUndefined();
  });

  it("shows who filed each claim when two approved claims exist and search is empty", () => {
    render(<AdminSeedsClaimsTab />);
    expect(screen.getByText("Alice Example")).toBeDefined();
    expect(screen.getByText("alice@example.com")).toBeDefined();
    expect(screen.getByText("bob@example.com")).toBeDefined();
    expect(screen.getAllByText("aliceaccount").length).toBeGreaterThan(0);
    expect(screen.getAllByText("bobaccount12").length).toBeGreaterThan(0);
    // Status badges are title-cased, not raw lowercase.
    expect(screen.getAllByText("Approved").length).toBeGreaterThan(0);
    expect(screen.queryByText("No claims match your search")).toBeNull();
    // The row of numbers above has the total.
    expect(screen.queryByText(/claims total/)).toBeNull();
  });

  it("renders submitted detail fields from schema names when a row is opened", async () => {
    const user = userEvent.setup();
    render(<AdminSeedsClaimsTab />);
    await user.click(screen.getByText("bob@example.com"));
    expect(screen.getByText("Submitted answers")).toBeDefined();
    expect(screen.getByText("0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb")).toBeDefined();
    expect(screen.getByText("Account was renamed on Telos.")).toBeDefined();
    expect(screen.getByText("View evidence")).toBeDefined();
    expect(screen.getByText("Email Address")).toBeDefined();
    expect(screen.getByText("Spent, sold, or transferred USD")).toBeDefined();
    expect(screen.getByText("Base Wallet Address")).toBeDefined();
  });

  it("passes isDispute to the list query when Custom claims only is checked", async () => {
    const user = userEvent.setup();
    render(<AdminSeedsClaimsTab />);
    await user.click(screen.getByText("Custom claims only"));
    const last = listUseQuery.mock.calls.at(-1)?.[0];
    expect(last.isDispute).toBe(true);
    expect(screen.getByText("bob@example.com")).toBeDefined();
    expect(screen.queryByText("alice@example.com")).toBeNull();
  });
});

describe("AdminSeedsClaimsTab decisions", () => {
  const show = async (over: Partial<SeedsClaimRow>) => {
    const user = userEvent.setup();
    const row = claim({ id: 21, email: "carol@example.com", seedsAccount: "carolaccount", userId: 5, ...over });
    listUseQuery.mockReturnValue({ data: { claims: [row], total: 1 }, isLoading: false, refetch: vi.fn() });
    render(<AdminSeedsClaimsTab />);
    await user.click(screen.getByText("carol@example.com"));
    return user;
  };

  it("can deny an approved claim, says what is taken back, and sends the version on screen", async () => {
    // Only pending claims had buttons before, so false evidence found later changed nothing.
    const user = await show({ status: "approved", creditedRegen: 53341 });
    expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Deny" }));
    expect(screen.getByText(/takes back the 53,341 \$ReGen/)).toBeDefined();
    await user.type(screen.getByLabelText("Message to the claimant (optional)"), "The screenshot is edited.");
    await user.click(screen.getByRole("button", { name: "Deny" }));
    await waitFor(() => expect(review).toHaveBeenCalledTimes(1));
    expect(review.mock.calls[0][0]).toMatchObject({
      claimId: 21,
      status: "denied",
      claimantMessage: "The screenshot is edited.",
      expectedUpdatedAt: new Date("2026-09-01T12:00:00.000Z"),
    });
  });

  it("can decide a claim that was sent back for more proof", async () => {
    await show({ status: "flagged", isDispute: true });
    expect(screen.getByRole("button", { name: "Approve" })).toBeDefined();
    expect(screen.getByRole("button", { name: "Deny" })).toBeDefined();
  });

  it("says how many tokens an approval adds on top of what is already credited", async () => {
    const user = await show({ status: "pending", isDispute: true, claimedUsdAmount: 8000, regenAmount: 80000, creditedRegen: 53341 });
    await user.click(screen.getByRole("button", { name: "Approve" }));
    expect(screen.getByText(/puts 26,659 \$ReGen on their profile/)).toBeDefined();
  });

  it("opens a denied account to its real owner, once", async () => {
    const user = await show({ status: "denied" });
    await user.click(screen.getByRole("button", { name: "Open this account to its real owner" }));
    await user.click(screen.getByRole("button", { name: "Open the account" }));
    await waitFor(() => expect(release).toHaveBeenCalledWith({ claimId: 21 }));
  });
});

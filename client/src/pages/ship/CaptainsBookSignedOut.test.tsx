import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * /ship/voyage promises a signed-out visitor "a warm pointer to book or sign
 * in". It asked for their voyage first, was refused, and main.tsx sent them to
 * Google before they saw it (found live 2026-12-22).
 */
const state = vi.hoisted(() => ({ signedIn: false, reads: {} as Record<string, boolean | undefined> }));

vi.mock("@/_core/hooks/useAuth", () => ({ useAuth: () => ({ isAuthenticated: state.signedIn, loading: false, user: null }) }));
vi.mock("@/components/SEO", () => ({ SEO: () => null }));
vi.mock("@/components/PageWrapper", () => ({ PageWrapper: (p: { children: React.ReactNode }) => <div>{p.children}</div> }));
vi.mock("@/components/ship/RiteOfTruthDeck", () => ({ RiteOfTruthDeck: () => null }));
vi.mock("@/lib/trpc", () => {
  const read = (name: string) => ({
    useQuery: (_input: unknown, opts?: { enabled?: boolean }) => {
      state.reads[name] = opts?.enabled;
      return { data: undefined, isLoading: false, refetch: vi.fn() };
    },
  });
  return {
    trpc: {
      ship: {
        myVoyage: read("myVoyage"),
        shipwright: { myCases: read("myCases") },
        voyage: { logPreSail: { useMutation: () => ({ mutateAsync: vi.fn(), isPending: false }) } },
      },
    },
  };
});

import CaptainsBook from "./CaptainsBook";

afterEach(cleanup);

describe("/ship/voyage signed out", () => {
  it("asks for nothing private and offers sign-in", () => {
    state.signedIn = false;
    const { getByText } = render(<CaptainsBook />);
    expect(state.reads).toEqual({ myVoyage: false, myCases: false });
    expect(getByText("Sign in to open your book").getAttribute("href")).toContain("returnTo=%2Fship%2Fvoyage");
  });
  it("reads the voyage once signed in, with no sign-in button", () => {
    state.signedIn = true;
    const { queryByText } = render(<CaptainsBook />);
    expect(state.reads).toEqual({ myVoyage: true, myCases: true });
    expect(queryByText("Sign in to open your book")).toBeNull();
  });
});

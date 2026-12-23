import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * /quest is public. Its path strip asked for the visitor's own paths without
 * checking they were signed in, the server answered "Please login", and
 * main.tsx sends that error to Google's sign-in: every signed-out visitor was
 * thrown off the page within seconds (found live 2026-12-22).
 */
const state = vi.hoisted(() => ({ signedIn: false, getMyPaths: vi.fn((..._args: unknown[]) => ({ data: undefined })) }));

vi.mock("@/_core/hooks/useAuth", () => ({
  useAuth: () => ({ isAuthenticated: state.signedIn, loading: false, user: state.signedIn ? { id: 1 } : null }),
}));
vi.mock("@/lib/trpc", () => ({ trpc: { playerPaths: { getMyPaths: { useQuery: state.getMyPaths } } } }));

import { PathProgressionSection } from "./Quest";

const enabled = () => (state.getMyPaths.mock.lastCall?.[1] as { enabled?: boolean } | undefined)?.enabled;

afterEach(cleanup);

describe("/quest path strip", () => {
  it("asks for nothing private while signed out, and still shows the paths", () => {
    state.signedIn = false;
    const { getByText } = render(<PathProgressionSection />);
    expect(enabled()).toBe(false);
    expect(getByText("Choose your path")).toBeTruthy();
  });
  it("loads the visitor's own paths once signed in", () => {
    state.signedIn = true;
    render(<PathProgressionSection />);
    expect(enabled()).toBe(true);
  });
});

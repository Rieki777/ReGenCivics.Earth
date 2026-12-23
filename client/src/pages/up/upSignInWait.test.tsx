/** United Planet's own sign-in dialog, when a lot of links were asked for from one connection. */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

vi.mock("@/lib/trpc", () => import("../../../../harness/trpc-stub"));
vi.mock("@/_core/hooks/useAuth", () => ({ useAuth: () => ({ isAuthenticated: false, user: null, loading: false }) }));

import { UpSignInProvider, useUpSignIn } from "./upUi";

function Opener() {
  const signIn = useUpSignIn();
  return <button onClick={() => signIn.open()}>open</button>;
}
const fetchMock = vi.fn();
beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  render(<UpSignInProvider><Opener /></UpSignInProvider>);
  fireEvent.click(screen.getByText("open"));
});
afterEach(() => vi.unstubAllGlobals());

const send = async () => {
  const field = document.querySelector<HTMLInputElement>("#up-signin-email")!;
  fireEvent.change(field, { target: { value: "ana@example.org" } });
  fireEvent.submit(field.closest("form")!);
  return screen.findByRole("alert", { hidden: true });
};

it("says how long to wait, and offers Google", async () => {
  fetchMock.mockResolvedValue({ ok: false, status: 429, headers: new Headers({ "Retry-After": "60" }), json: async () => ({ error: "Too many requests, please try again later" }) });
  const said = await send();
  expect(said).toHaveTextContent("Please wait a minute and try again, or use Google now.");
  expect(said).not.toHaveTextContent("Too many requests");
});

it("keeps the server's own words for one inbox, and its own when there are none", async () => {
  fetchMock.mockResolvedValueOnce({ ok: false, status: 429, headers: new Headers({ "Retry-After": "420" }), json: async () => ({ error: "Try again in about 7 minutes." }) });
  expect(await send()).toHaveTextContent("Try again in about 7 minutes.");
  fetchMock.mockResolvedValueOnce({ ok: false, status: 502, headers: new Headers(), json: async () => { throw new Error("not JSON"); } });
  fireEvent.submit(document.querySelector("#up-signin-email")!.closest("form")!);
  expect(await screen.findByText("That didn't send. Try again in a moment.")).toBeTruthy();
});

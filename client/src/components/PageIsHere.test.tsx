/** "The page is here" is said once for each page, and not before its code has come. */
import { Suspense, lazy } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { Route, Router, Switch } from "wouter";
import { memoryLocation } from "wouter/memory-location";

const said = vi.hoisted(() => vi.fn());
vi.mock("@/lib/firstScreen", () => ({ thenTheRest: said }));
vi.mock("@/lib/pageIdle", () => ({ pageArrived: () => {} }));
import { PageIsHere } from "./PageIsHere";

afterEach(cleanup);

it("says so on a page inside the site too, once its code has arrived", async () => {
  let arrive: () => void = () => {};
  const Team = lazy(() => new Promise<{ default: () => React.JSX.Element }>((resolve) => { arrive = () => resolve({ default: () => <p>Team</p> }); }));
  const { hook, navigate } = memoryLocation({ path: "/schedule" });
  const Frame = ({ children }: { children: React.ReactNode }) => <Suspense fallback="A moment">{children}<PageIsHere /></Suspense>;
  render(
    <Router hook={hook}>
      <Switch>
        <Route path="/schedule"><Frame><p>Schedule</p></Frame></Route>
        <Route path="/team"><Frame><Team /></Frame></Route>
      </Switch>
    </Router>,
  );
  expect(said).toHaveBeenCalledTimes(1);
  act(() => navigate("/team"));
  expect(screen.getByText("A moment")).toBeTruthy();
  expect(said).toHaveBeenCalledTimes(1);
  await act(async () => arrive());
  expect(screen.getByText("Team")).toBeTruthy();
  expect(said).toHaveBeenCalledTimes(2);
});

import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, act } from "@testing-library/react";
import { lazy, useEffect, useState } from "react";

// Each test decides when the page goes idle.
const idle = vi.hoisted(() => {
  let value = false;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set: (v: boolean) => {
      value = v;
      listeners.forEach((l) => l());
    },
    subscribe: (l: () => void) => {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
  };
});
vi.mock("@/lib/pageIdle", async () => {
  const { useSyncExternalStore } = await import("react");
  return { usePageIdle: () => useSyncExternalStore(idle.subscribe, idle.get) };
});

import { AfterPageIdle } from "./AfterPageIdle";

/** Stands in for MobileMoreMenu: opens on a window event it listens for once mounted. */
function Overlay() {
  const [opens, setOpens] = useState(0);
  useEffect(() => {
    const h = () => setOpens((n) => n + 1);
    window.addEventListener("open-test-overlay", h);
    return () => window.removeEventListener("open-test-overlay", h);
  }, []);
  return <div data-testid="overlay">{opens === 0 ? "closed" : `opened ${opens}`}</div>;
}
// Lazy, like the real overlays: it mounts only after its "chunk" resolves.
const LazyOverlay = lazy(async () => ({ default: Overlay }));

const EVENTS = ["open-test-overlay"] as const;

describe("AfterPageIdle", () => {
  beforeEach(() => {
    act(() => idle.set(false));
  });

  it("renders nothing until the page is idle, then mounts its children", async () => {
    render(<AfterPageIdle><LazyOverlay /></AfterPageIdle>);
    expect(screen.queryByTestId("overlay")).toBeNull();
    act(() => idle.set(true));
    expect((await screen.findByTestId("overlay")).textContent).toBe("closed");
  });

  it("mounts at once for an early event and replays it, once, after the child listens", async () => {
    render(<AfterPageIdle replay={EVENTS}><LazyOverlay /></AfterPageIdle>);
    expect(screen.queryByTestId("overlay")).toBeNull();
    act(() => {
      window.dispatchEvent(new CustomEvent("open-test-overlay"));
    });
    expect((await screen.findByTestId("overlay")).textContent).toBe("opened 1");
    // Going idle later neither remounts nor replays again.
    act(() => idle.set(true));
    expect(screen.getByTestId("overlay").textContent).toBe("opened 1");
  });

  it("keeps a tap that comes while the menu's file is on its way, after the finger has ended the wait", async () => {
    let arrive: () => void = () => {};
    const Slow = lazy(() => new Promise<{ default: typeof Overlay }>((resolve) => { arrive = () => resolve({ default: Overlay }); }));
    render(<AfterPageIdle replay={EVENTS}><Slow /></AfterPageIdle>);
    act(() => idle.set(true)); // the finger goes down
    act(() => { window.dispatchEvent(new CustomEvent("open-test-overlay")); }); // the click
    await act(async () => arrive());
    expect((await screen.findByTestId("overlay")).textContent).toBe("opened 1");
    // It listens for itself from here on, and hears each tap once.
    act(() => { window.dispatchEvent(new CustomEvent("open-test-overlay")); });
    expect(screen.getByTestId("overlay").textContent).toBe("opened 2");
  });

  it("hides a child that throws instead of breaking the page", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    function Broken(): null {
      throw new Error("chunk failed");
    }
    render(
      <div>
        <span>page</span>
        <AfterPageIdle><Broken /></AfterPageIdle>
      </div>,
    );
    act(() => idle.set(true));
    expect(screen.getByText("page")).toBeTruthy();
    spy.mockRestore();
  });
});

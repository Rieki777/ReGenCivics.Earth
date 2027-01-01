import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { Router } from "wouter";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { UP_EARLY_SIGN_IN, clearEarlyPress, hasEarlyPress } from "@shared/upEarlyPress";
import { upFirstPaintHtml } from "../../../../server/_core/up-first-paint";
import UpNav from "./UpNav";

const who = vi.hoisted(() => ({ isAuthenticated: false, loading: false, user: null }));
const open = vi.hoisted(() => vi.fn());
vi.mock("@/_core/hooks/useAuth", () => ({ useAuth: () => who }));
vi.mock("./upUi", async (real) => ({ ...(await real<typeof import("./upUi")>()), useUpSignIn: () => ({ open }) }));

/**
 * The nav on the server's drawing, before the app is there. On a slow phone
 * that is the first 6 seconds (2026-12-23), and until 2026-12-31 "Menu" and
 * "Sign in" did nothing in them.
 */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("the nav, pressed before the app is there", () => {
  let drawing: HTMLElement;
  let box: HTMLElement;
  let root: Root;
  const q = <T extends HTMLElement>(sel: string, from: ParentNode = drawing) => from.querySelector<T>(sel)!;

  beforeEach(() => {
    Object.assign(who, { isAuthenticated: false, loading: false });
    open.mockClear();
    const page = document.createElement("div");
    page.innerHTML = upFirstPaintHtml("", "/quests/nutritious-food")!;
    drawing = document.body.appendChild(page.firstElementChild as HTMLElement);
    // Its own scripts, as the page runs them.
    drawing.querySelectorAll("script").forEach((s) => new Function(s.textContent!)());
    box = document.body.appendChild(document.createElement("div"));
    root = createRoot(box);
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    clearEarlyPress();
    document.body.innerHTML = "";
  });

  const appArrives = async () => {
    await act(async () => root.render(<Router ssrPath="/quests/nutritious-food"><UpNav /></Router>));
    drawing.remove();
  };

  it("opens and closes the phone menu by itself, and says so", () => {
    const menu = q<HTMLButtonElement>(".up-nav-toggle");
    menu.click();
    expect(q(".up-nav-links").classList.contains("up-open")).toBe(true);
    expect([menu.getAttribute("aria-expanded"), menu.textContent]).toEqual(["true", "Close"]);
    menu.click();
    expect(q(".up-nav-links").classList.contains("up-open")).toBe(false);
    expect([menu.getAttribute("aria-expanded"), menu.textContent]).toEqual(["false", "Menu"]);
  });

  it("goes on with the menu as it was left, the keyboard still on its button", async () => {
    const menu = q<HTMLButtonElement>(".up-nav-toggle");
    menu.focus();
    menu.click();
    await appArrives();
    const theirs = q<HTMLButtonElement>(".up-nav-toggle", box);
    expect(q(".up-nav-links", box).classList.contains("up-open")).toBe(true);
    expect([theirs.getAttribute("aria-expanded"), theirs.textContent]).toEqual(["true", "Close"]);
    expect(document.activeElement).toBe(theirs);
  });

  it("starts closed when nobody opened it, and takes no focus", async () => {
    await appArrives();
    expect(q(".up-nav-links", box).classList.contains("up-open")).toBe(false);
    expect(document.activeElement).toBe(document.body);
  });

  it("keeps a press on Sign in and answers it once, with the menu closed", async () => {
    q(".up-nav-toggle").click();
    q(".up-nav-signin").click();
    expect(q(".up-nav-signin").getAttribute("aria-busy")).toBe("true");
    await appArrives();
    expect(open).toHaveBeenCalledTimes(1);
    expect(hasEarlyPress(UP_EARLY_SIGN_IN)).toBe(false);
    expect(q(".up-nav-links", box).classList.contains("up-open")).toBe(false);
    expect(q(".up-nav-signin", box).hasAttribute("aria-busy")).toBe(false);
  });

  it("waits until it knows who is looking, and asks nobody who is signed in already", async () => {
    who.loading = true;
    q(".up-nav-signin").click();
    await appArrives();
    expect(open).not.toHaveBeenCalled();
    expect(q(".up-nav-signin", box).getAttribute("aria-busy")).toBe("true");
    Object.assign(who, { isAuthenticated: true, loading: false });
    await act(async () => root.render(<Router ssrPath="/quests/nutritious-food"><UpNav /></Router>));
    expect(open).not.toHaveBeenCalled();
    expect(q(".up-nav-links", box).textContent).toContain("Your passport");
  });
});

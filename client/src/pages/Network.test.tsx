/**
 * /network, the "Readable by machines" card.
 *
 * ReGen Civics publishes its project feed at /api/federation/projects.json. A
 * game can publish one at the same path on its own domain, and some have none
 * yet, so the card says what we publish and what a game can do.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

vi.mock("@/components/SEO", () => ({ SEO: () => null }));
vi.mock("@/components/BackButton", () => ({ BackButton: () => null }));
vi.mock("@/components/PageWrapper", () => ({
  PageWrapper: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/AnimatedSection", () => ({
  AnimatedSection: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("wouter", () => ({
  Link: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a>,
}));

import Network from "./Network";

describe("the network page's feed card", () => {
  beforeEach(() => {
    // The page asks for the live list on mount; the registry list is already drawn.
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false }));
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("says what we publish and what a game can publish", () => {
    render(<Network />);
    const card = screen.getByRole("heading", { name: "Readable by machines" }).parentElement;
    if (!card) throw new Error("feed card missing");
    const text = card.textContent ?? "";
    expect(text).toContain("We publish our projects at /api/federation/projects.json");
    expect(text).toContain("a game can publish its own at the same path on its own domain");
  });

  it("no longer says every game publishes one", () => {
    render(<Network />);
    const card = screen.getByRole("heading", { name: "Readable by machines" }).parentElement;
    const text = card?.textContent ?? "";
    expect(text).not.toBe("");
    expect(text).not.toMatch(/\b(every|each|all)\b/i);
    expect(text).not.toMatch(/whole network/i);
    expect(document.body.textContent ?? "").not.toMatch(/(every|each|all)( of the)? games? publish/i);
  });

  it("keeps the card's sentence no longer than the one it replaced", () => {
    render(<Network />);
    const card = screen.getByRole("heading", { name: "Readable by machines" }).parentElement;
    const sentence = card?.querySelector("p")?.textContent ?? "";
    expect(sentence.length).toBeGreaterThan(0);
    // The old sentence ran to 125 characters in the same card.
    expect(sentence.length).toBeLessThanOrEqual(125);
  });
});

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * A quest card is itself a button, and it holds buttons. Pressing Enter on one
 * of those has to press that one: the card used to take the key and open the
 * quest guide (or flip the fire card) instead.
 */
vi.mock("@/_core/hooks/useAuth", () => ({ useAuth: () => ({ isAuthenticated: true, loading: false, user: { id: 1 } }) }));
vi.mock("@/lib/trpc", () => ({ trpc: {} }));
vi.mock("@/components/LookingForParty", () => ({ LookingForParty: () => null }));
vi.mock("@/components/QuestProgressTracker", () => ({
  MarkCompleteButton: () => <button type="button">Mark Complete</button>,
  QuestCompletionBadge: () => null, QuestProgressTracker: () => null, QuestProgressProvider: () => null,
  useQuestProgressContext: () => ({ isQuestCompleted: () => false }),
}));

import { questData } from "@/data/questData";
import { Quest0FlipCard, QuestCard } from "./Quest";

afterEach(cleanup);

/** True when nothing cancelled the key, so the browser goes on to press the focused button. */
const reaches = (el: Element, key: string) => fireEvent.keyDown(el, { key });

describe("quest card keys", () => {
  it("leaves Enter and Space to the buttons inside an open card", () => {
    const openGuide = vi.fn();
    render(<QuestCard quest={questData.spring[0]} colorClass="" isAuthenticated isExpanded onToggleActive={() => {}} onOpenDetails={openGuide} />);
    for (const name of [/start this quest/i, /do this quest/i]) {
      for (const key of ["Enter", " "]) expect(reaches(screen.getByRole("button", { name }), key)).toBe(true);
    }
    expect(openGuide).not.toHaveBeenCalled();
  });
  it("still opens from the card itself, and Escape closes it from anywhere inside", () => {
    const open = vi.fn(), close = vi.fn();
    const { rerender } = render(<QuestCard quest={questData.spring[0]} colorClass="" onExpand={open} onCollapse={close} />);
    fireEvent.keyDown(document.querySelector("[data-quest-card]")!, { key: "Enter" });
    expect(open).toHaveBeenCalledTimes(1);
    rerender(<QuestCard quest={questData.spring[0]} colorClass="" isExpanded onExpand={open} onCollapse={close} />);
    fireEvent.keyDown(screen.getByRole("button", { name: /do this quest/i }), { key: "Escape" });
    expect(close).toHaveBeenCalledTimes(1);
  });
  it("does not flip the fire card when Mark Complete is pressed", () => {
    render(<Quest0FlipCard />);
    const card = screen.getByRole("button", { name: /flip card/i });
    expect(reaches(screen.getByRole("button", { name: "Mark Complete" }), "Enter")).toBe(true);
    expect(card.getAttribute("aria-pressed")).toBe("false");
    fireEvent.keyDown(card, { key: "Enter" });
    expect(card.getAttribute("aria-pressed")).toBe("true");
  });
});

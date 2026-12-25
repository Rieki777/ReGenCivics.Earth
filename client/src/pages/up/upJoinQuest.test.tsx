/**
 * Join a Quest: what a visitor sees before and after, and where the keyboard
 * goes. The button is on the page before anyone knows who is looking.
 */
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { UpJoinQuestView } from "./UpJoinQuestView";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
let box: HTMLDivElement;
beforeEach(() => {
  box = document.body.appendChild(document.createElement("div"));
  root = createRoot(box);
});
afterEach(async () => {
  await act(async () => root.unmount());
  box.remove();
});

const words = (joined: boolean, count: number | null) => {
  const html = renderToStaticMarkup(<UpJoinQuestView slug="nutritious-food" joined={joined} count={count} />);
  return new DOMParser().parseFromString(html, "text/html").querySelector(".up-join-line")!.firstElementChild!.textContent;
};

describe("Join a Quest", () => {
  it("counts people only above zero, and never says who", () => {
    expect(words(false, null)).toBe("Open to everyone. Leave any time.");
    expect(words(false, 0)).toBe("Open to everyone. Leave any time.");
    expect(words(false, 1)).toBe("1 person has joined.");
    expect(words(false, 12)).toBe("12 people have joined.");
  });

  it("counts the others once you are in, even before the count has caught up", () => {
    expect(words(true, null)).toBe("You're in.");
    expect(words(true, 0)).toBe("You're the first.");
    expect(words(true, 1)).toBe("You're the first.");
    expect(words(true, 2)).toBe("You and 1 other.");
    expect(words(true, 12)).toBe("You and 11 others.");
  });

  it("takes the keyboard along when the button turns into the answer, and back", async () => {
    let flip!: (v: boolean) => void;
    function Page() {
      const [joined, setJoined] = useState(false);
      flip = setJoined;
      return <UpJoinQuestView slug="nutritious-food" joined={joined} count={3} onJoin={() => setJoined(true)} onLeave={() => setJoined(false)} />;
    }
    await act(async () => root.render(<Page />));
    await act(async () => box.querySelector("button")!.click());
    expect(document.activeElement?.textContent).toBe("You've joined");
    await act(async () => box.querySelector<HTMLButtonElement>(".up-join-leave")!.click());
    expect(document.activeElement?.textContent).toBe("Join this Quest");
    // Joined from a mission's card instead: the keyboard stays where it was.
    (document.activeElement as HTMLElement).blur();
    await act(async () => flip(true));
    expect(document.activeElement).toBe(document.body);
  });

  it("takes one press at a time", async () => {
    let presses = 0;
    await act(async () => root.render(<UpJoinQuestView slug="nutritious-food" joined={false} count={0} busy onJoin={() => presses++} />));
    await act(async () => box.querySelector("button")!.click());
    expect(presses).toBe(0);
  });
});

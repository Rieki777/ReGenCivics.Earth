import { createEvent, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cdnImg } from "@/lib/utils";
import { PathCardImage } from "./PathCardImage";

const HOST = "https://assets.regencivics.earth/";

/** The site's broken-image guard, as main.tsx installs it. */
function guard(e: Event) {
  const t = e.target;
  if (!(t instanceof HTMLImageElement)) return;
  if (t.dataset.imgFallbackApplied || t.hasAttribute("data-no-img-fallback")) return;
  t.dataset.imgFallbackApplied = "1";
  t.removeAttribute("src");
  t.srcset = "";
}

function card() {
  render(
    <PathCardImage
      cardId="fund"
      image={cdnImg(`${HOST}one.png`, 480)}
      activatedImage={cdnImg(`${HOST}two.png`, 480)}
      title="The Cooperative"
      accentColor="#fff"
    />,
  );
  return screen.getByAltText("The Cooperative") as HTMLImageElement;
}

it("leaves a tap to the card's link, and shows the other picture only while More is open", () => {
  const img = card();
  const tap = createEvent.touchEnd(img);
  fireEvent(img, tap);
  // Cancelled, the browser sends no click, and the link never opens.
  expect(tap.defaultPrevented).toBe(false);
  expect(img.closest(".path-card-image")).not.toHaveClass("is-tapped");
  render(<PathCardImage cardId="play" image="/a.png" activatedImage="/b.png" title="ReGen Players" accentColor="#fff" forceActivated />);
  expect(screen.getByAltText("ReGen Players").closest(".path-card-image")).toHaveClass("is-tapped");
});

describe("PathCardImage", () => {
  beforeEach(() => window.addEventListener("error", guard, true));
  afterEach(() => window.removeEventListener("error", guard, true));

  it("offers the picture at four widths Cloudflare keeps", () => {
    const img = card();
    expect(img).toHaveAttribute("src", "/img/480/one.png.webp");
    expect(img).toHaveAttribute("srcset", "/img/240/one.png.webp 240w, /img/320/one.png.webp 320w, /img/480/one.png.webp 480w, /img/720/one.png.webp 720w");
  });

  it("shows the untouched file when the small one fails, and only that picture", () => {
    const img = card();
    fireEvent.error(img);
    expect(img).toHaveAttribute("src", `${HOST}one.png`);
    // With the failed widths still listed, the browser would pick from them again.
    expect(img).not.toHaveAttribute("srcset");
    expect(screen.getByAltText("The Cooperative - activated")).toHaveAttribute("src", "/img/480/two.png.webp");
  });

  it("leaves it to the site's guard when that one fails too", () => {
    const img = card();
    fireEvent.error(img);
    fireEvent.error(img);
    expect(img).not.toHaveAttribute("src");
    expect(img.dataset.imgFallbackApplied).toBe("1");
  });
});

/**
 * /connect when part of it does not go through. A newsletter tick that failed
 * left a line in the console and a thank-you on the screen, and a message that
 * failed scrolled the page away from the reason.
 */
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("@/components/SEO", () => ({ SEO: () => null, pageSEO: {} }));
vi.mock("@/components/PageWrapper", () => ({ PageWrapper: ({ children }: { children: ReactNode }) => <>{children}</> }));
vi.mock("@/components/companion", () => ({ FormCompanion: () => null }));

import { noAnswer, refused, siteAnswering } from "@/test-trpc";
import Connect from "./Connect";

const WAIT = "We've had a lot of these from your connection just now. Please try again in about 12 minutes.";
const scrollTo = vi.fn();

type Site = ReturnType<typeof siteAnswering>;

/** Write a message, tick the newsletter or leave it, and send. */
function writeAndSend(site: Site, newsletter = true) {
  render(<Connect />, { wrapper: site.wrapper });
  fireEvent.change(screen.getByLabelText(/Best Email to Reach You/), { target: { value: "ana@example.com" } });
  fireEvent.change(screen.getByLabelText(/Additional Notes/), { target: { value: "I can host a call." } });
  if (newsletter) fireEvent.click(screen.getByRole("checkbox", { name: /Subscribe to our newsletter/ }));
  fireEvent.click(screen.getByRole("button", { name: "Submit Inquiry" }));
}
const thanked = () => screen.findByRole("heading", { name: "Thank You, Friend!" });

beforeEach(() => {
  scrollTo.mockClear();
  vi.stubGlobal("scrollTo", scrollTo);
  window.history.replaceState({}, "", "/connect?path=something_else");
});

describe("the newsletter tick on /connect", () => {
  it("goes out after the message, and the thank-you says to confirm it", async () => {
    const site = siteAnswering(() => ({ success: true }));
    writeAndSend(site);
    await thanked();
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Check your email for a link to confirm the newsletter."));
    expect(site.calls.map((c) => c.path)).toEqual(["generalInquiries.submit", "newsletter.subscribe"]);
    expect(site.to("newsletter.subscribe")).toEqual([{ email: "ana@example.com", source: "connect_form" }]);
  });

  it.each([
    ["the server's own wait", refused("TOO_MANY_REQUESTS", WAIT), WAIT],
    ["to try again when something broke", refused("INTERNAL_SERVER_ERROR", "ER_LOCK_DEADLOCK"), "Please try again."],
    ["to try again when the connection dropped", noAnswer(), "Please try again."],
  ])("when it fails, the thank-you says so, and %s", async (_what, failure, next) => {
    const site = siteAnswering((path) => {
      if (path === "newsletter.subscribe") throw failure;
      return { success: true };
    });
    writeAndSend(site);
    await thanked();
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent(`The newsletter signup did not go through. ${next}`));
    expect(site.to("generalInquiries.submit")).toEqual([expect.objectContaining({ email: "ana@example.com", additionalNotes: "I can host a call." })]);
  });

  it("trying it again sends the newsletter alone, says it is on its way, and keeps a keyboard user's place", async () => {
    let answer: ((value: unknown) => void) | undefined;
    let tries = 0;
    const site = siteAnswering((path) => {
      if (path !== "newsletter.subscribe") return { success: true };
      if (++tries === 1) throw noAnswer();
      return new Promise((resolve) => { answer = resolve; });
    });
    writeAndSend(site);
    const again = await screen.findByRole("button", { name: "Try the newsletter again" });
    again.focus();
    fireEvent.click(again);
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent(/^Signing you up for the newsletter\.$/));
    await waitFor(() => expect(answer).toBeDefined());
    answer!({ success: true });
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Check your email for a link to confirm the newsletter."));
    expect(screen.getByRole("status")).toHaveFocus();
    expect(site.to("generalInquiries.submit")).toHaveLength(1);
    expect(site.to("newsletter.subscribe")).toHaveLength(2);
  });

  it("left unticked: signs nobody up and says nothing about it", async () => {
    const site = siteAnswering(() => ({ success: true }));
    writeAndSend(site, false);
    await thanked();
    expect(screen.queryByRole("status")).toBeNull();
    expect(site.to("newsletter.subscribe")).toEqual([]);
  });
});

describe("a note to a project somebody chose", () => {
  it("that doesn't reach it is said on the thank-you, and can be sent again", async () => {
    window.history.replaceState({}, "", "/connect?path=live&project=la_tierra");
    let working = false;
    const site = siteAnswering((path) => {
      if (path === "projectJoinRequests.create" && !working) throw noAnswer();
      return { success: true };
    });
    writeAndSend(site, false);
    await thanked();
    const line = await screen.findByRole("alert");
    expect(line).toHaveTextContent("We have your inquiry, but your note to La Tierra did not go through.");

    working = true;
    const again = screen.getByRole("button", { name: "Send it again" });
    again.focus();
    fireEvent.click(again);
    await waitFor(() => expect(line).toHaveTextContent(/^Your note has gone through\.$/));
    expect(line).toHaveFocus();
    expect(site.to("projectJoinRequests.create")).toEqual([0, 1].map(() => expect.objectContaining({ targetId: "la_tierra", submitterEmail: "ana@example.com" })));
    expect(site.to("generalInquiries.submit")).toHaveLength(1);
  });

  it("that reached it is nothing to talk about", async () => {
    window.history.replaceState({}, "", "/connect?path=live&project=la_tierra");
    const site = siteAnswering(() => ({ success: true }));
    writeAndSend(site, false);
    await thanked();
    await waitFor(() => expect(site.to("projectJoinRequests.create")).toHaveLength(1));
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("a message that does not go through", () => {
  it("keeps what they wrote, gives the reason beside the button, and signs up nobody until it is sent", async () => {
    let working = false;
    const site = siteAnswering((path) => {
      if (path === "generalInquiries.submit" && !working) throw refused("TOO_MANY_REQUESTS", WAIT);
      return { success: true };
    });
    writeAndSend(site);
    expect(await screen.findByRole("alert")).toHaveTextContent(WAIT);
    // The reason is at the end of a long form, where the button is.
    expect(scrollTo).not.toHaveBeenCalled();
    expect(screen.getByLabelText(/Additional Notes/)).toHaveValue("I can host a call.");
    expect(site.to("newsletter.subscribe")).toEqual([]);

    working = true;
    fireEvent.click(screen.getByRole("button", { name: "Submit Inquiry" }));
    await thanked();
    await waitFor(() => expect(site.to("newsletter.subscribe")).toHaveLength(1));
  });
});

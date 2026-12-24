import { describe, expect, it } from "vitest";
import { scrubServerEvent } from "./sentryServerScrub";

describe("private words and the error service", () => {
  it.each(["messages.messages.send", "moderation.submitReport", "forum.list,messages.messages.send", "upCouncil.invite"])("never leave with %s", (path) => {
    const event = scrubServerEvent({ request: { url: `https://regencivics.earth/api/trpc/${path}?batch=1`, data: { json: { content: "the barn code is 4411" } } } });
    expect(JSON.stringify(event)).not.toContain("4411");
  });
});

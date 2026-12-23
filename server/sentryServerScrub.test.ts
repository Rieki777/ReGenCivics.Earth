import { describe, expect, it } from "vitest";
import { scrubServerEvent } from "./lib/sentryServerScrub";

const TOKEN = "A".repeat(43);

describe("what the server sends to Sentry", () => {
  it("drops a body that holds a private link's token or a board key", () => {
    for (const data of [`{"0":{"json":{"token":"${TOKEN}"}}}`, { json: { token: TOKEN } }, '{"voterKey":"k"}']) {
      const out = scrubServerEvent({ request: { url: "https://x.test/api/trpc/offerStatus.view", data } });
      expect(JSON.stringify(out)).not.toContain(TOKEN);
      expect(out.request.data).toBe("[removed: private]");
    }
  });
  it("drops Council and archive bodies, which are private words", () => {
    const out = scrubServerEvent({ request: { url: "https://x.test/api/trpc/upArchive.addTranscript?batch=1", data: "Amara said" } });
    expect(out.request.data).toBe("[removed: private]");
  });
  it("drops the values of a failed query and keeps the query", () => {
    const out = scrubServerEvent({ exception: { values: [{ value: `Failed query: insert into t values (?)\nparams: ${TOKEN},a private\nnote` }] } });
    expect(out.exception.values[0].value).toBe("Failed query: insert into t values (?)\nparams: [removed]");
  });
  it("leaves other events alone", () => {
    const event = { request: { url: "https://x.test/api/trpc/forum.reply", data: '{"json":{"text":"hello"}}' }, exception: { values: [{ value: "boom" }] } };
    expect(scrubServerEvent(structuredClone(event))).toEqual(event);
  });
  it("drops a body it can't read", () => {
    const loop: Record<string, unknown> = {};
    loop.self = loop;
    expect(scrubServerEvent({ request: { data: loop } as { data: unknown } }).request.data).toBe("[removed: private]");
  });
});

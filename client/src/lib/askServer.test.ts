/** A lost connection reads the same everywhere, and never in a browser's own words. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { createTRPCClient, httpBatchLink } from "@trpc/client";
import type { AnyRouter } from "@trpc/server";
import { askServer, NO_ANSWER_MSG } from "./askServer";

const answering = (fetch: () => Promise<Response>) => vi.stubGlobal("fetch", vi.fn(fetch));
const client = createTRPCClient<AnyRouter>({ links: [httpBatchLink({ url: "http://localhost/api/trpc", fetch: askServer } as never)] }) as unknown as
  { a: { b: { query: (input?: unknown, options?: { signal?: AbortSignal }) => Promise<unknown> } } };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
afterEach(() => vi.unstubAllGlobals());

describe("asking the server", () => {
  it.each([
    ["Chrome lost the connection", () => Promise.reject(new TypeError("Failed to fetch"))],
    ["Safari lost it", () => Promise.reject(new TypeError("Load failed"))],
    ["a gateway answered with a page", async () => new Response("<!DOCTYPE html><h1>502</h1>", { status: 502, headers: { "content-type": "text/html" } })],
    ["a gateway answered with something of its own", async () => json({ status: "error", code: 502, message: "Application failed to respond" }, 502)],
  ])("says that no answer came when %s", async (_what, fetch) => {
    answering(fetch);
    const failure = await client.a.b.query().catch((e: unknown) => e) as { message: string; data?: unknown };
    expect(failure.message).toBe(NO_ANSWER_MSG);
    expect(failure.data ?? null).toBeNull();
  });

  it("passes on what the server says, its refusals too", async () => {
    answering(async () => json([{ result: { data: "soil" } }]));
    await expect(client.a.b.query()).resolves.toBe("soil");
    answering(async () => json([{ error: { message: "That event is full.", code: -32000, data: { code: "CONFLICT" } } }], 409));
    await expect(client.a.b.query()).rejects.toMatchObject({ message: "That event is full.", data: { code: "CONFLICT" } });
  });

  it("doesn't call it a lost connection when the page was left", async () => {
    const left = new AbortController();
    answering(() => Promise.reject(new DOMException("The user aborted a request.", "AbortError")));
    left.abort();
    await expect(askServer("http://localhost/api/trpc/a.b", { signal: left.signal })).rejects.toMatchObject({ name: "AbortError" });
  });
});

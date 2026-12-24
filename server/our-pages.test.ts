/**
 * A change made with somebody's sign-in has to come from a page of ours
 * (server/_core/our-pages.ts, and the middleware in server/_core/trpc.ts that
 * every procedure starts with).
 */
import { describe, expect, it } from "vitest";
import { fromAnotherSite } from "./_core/our-pages";
import { adminProcedure, protectedProcedure, publicProcedure, router } from "./_core/trpc";

describe("where a request comes from", () => {
  it.each([
    ["the hub", { host: "regencivics.earth", origin: "https://regencivics.earth" }],
    ["CORE, at its own address", { host: "core.regencivics.earth", origin: "https://core.regencivics.earth" }],
    ["a local server on its port", { host: "localhost:3000", origin: "http://localhost:3000" }],
    ["a page behind a proxy that keeps the first name", { host: "10.0.0.7:8080", "x-forwarded-host": "regencivics.earth", origin: "https://regencivics.earth" }],
    ["capitals and the usual port", { host: "RegenCivics.earth:443", origin: "https://regencivics.earth" }],
    ["a scheduled job or a webhook", { host: "regencivics.earth" }],
    ["an older browser that only says same-origin", { host: "regencivics.earth", "sec-fetch-site": "same-origin" }],
  ])("%s is ours", (_name, headers) => {
    expect(fromAnotherSite(headers)).toBe(false);
  });

  it.each([
    ["another site", { host: "regencivics.earth", origin: "https://example.org" }],
    ["another app on a subdomain", { host: "regencivics.earth", origin: "https://other.regencivics.earth" }],
    ["a name that only starts like ours", { host: "regencivics.earth", origin: "https://regencivics.earth.example.org" }],
    ["a frame that hides where it is", { host: "regencivics.earth", origin: "null" }],
    ["another port on this computer", { host: "localhost:3000", origin: "http://localhost:4000" }],
    ["a page that only says cross-site", { host: "regencivics.earth", "sec-fetch-site": "cross-site" }],
  ])("%s is not", (_name, headers) => {
    expect(fromAnotherSite(headers)).toBe(true);
  });
});

describe("a change through the API", () => {
  const api = router({
    open: publicProcedure.mutation(() => "done"),
    mine: protectedProcedure.mutation(() => "done"),
    admin: adminProcedure.mutation(() => "done"),
    read: protectedProcedure.query(() => "read"),
  });
  const as = (user: { id: number; role: string } | null, headers?: Record<string, string>) =>
    api.createCaller({ user: user as never, authMethod: user ? "legacy" : null, res: {} as never, req: (headers ? { headers } : undefined) as never });
  const HERE = { host: "regencivics.earth", origin: "https://regencivics.earth" };
  const ELSEWHERE = { host: "regencivics.earth", origin: "https://example.org" };
  const ana = { id: 1, role: "admin" };

  it("works from our own page, and from server code with no request at all", async () => {
    await expect(as(ana, HERE).mine()).resolves.toBe("done");
    await expect(as(ana, HERE).admin()).resolves.toBe("done");
    await expect(as(ana).mine()).resolves.toBe("done");
  });

  it.each(["open", "mine", "admin"] as const)("is refused from another site for someone signed in (%s)", async (which) => {
    await expect(as(ana, ELSEWHERE)[which]()).rejects.toMatchObject({ code: "FORBIDDEN", message: expect.stringContaining("nothing was changed") });
  });

  it("is open to a visitor without a sign-in, who has nothing to misuse", async () => {
    await expect(as(null, ELSEWHERE).open()).resolves.toBe("done");
  });

  it("does not stop reading", async () => {
    await expect(as(ana, ELSEWHERE).read()).resolves.toBe("read");
  });
});

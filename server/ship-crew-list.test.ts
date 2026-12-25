/**
 * The crew list keeps its word: the unsubscribe link in every letter works, a
 * link that takes nobody off never says "you're off", our own trouble is never
 * called an expired link, and Join says when the letter couldn't go.
 *
 * The routes are the real ones. Only the table and the letter are played.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TRPCError } from "@trpc/server";
import type { TrpcContext } from "./_core/context";

type Row = { id: number; email: string; unsubscribeToken: string; confirmedAt?: Date; interests?: unknown };
const world = vi.hoisted(() => ({ rows: [] as Row[], down: false, letters: [] as string[] }));
const sendEmail = vi.hoisted(() => vi.fn());

vi.mock("./_core/email", async (original) => ({ ...(await original<object>()), sendEmail }));
vi.mock("./db", async (original) => {
  /** eq(column, value) is the only question this table is asked here. */
  const matches = (where: { queryChunks: unknown[] }) => {
    const part = (key: string) => where.queryChunks.find((c) => !!c && typeof c === "object" && key in c);
    const { name } = part("columnType") as { name: keyof Row };
    const { value } = part("encoder") as { value: unknown };
    return (row: Row) => row[name] === value;
  };
  const go = <T,>(work: () => T): T => {
    if (world.down) throw new Error("read ECONNRESET");
    return work();
  };
  const table = {
    select: () => ({ from: () => ({ where: (w: never) => ({ limit: async () => go(() => world.rows.filter(matches(w))) }) }) }),
    insert: () => ({ values: async (v: Omit<Row, "id">) => go(() => { world.rows.push({ id: world.rows.length + 1, ...v }); }) }),
    update: () => ({
      set: (v: Partial<Row>) => ({
        where: async (w: never) => go(() => {
          const hit = world.rows.filter(matches(w));
          hit.forEach((row) => Object.assign(row, v));
          return [{ affectedRows: hit.length }];
        }),
      }),
    }),
    delete: () => ({ where: async (w: never) => go(() => { const gone = matches(w); world.rows = world.rows.filter((row) => !gone(row)); }) }),
  };
  return { ...(await original<object>()), getDb: async () => table };
});

import { router } from "./_core/trpc";
import { shipRouter } from "./routes/ship";

const app = router({ ship: shipRouter });
let visitor = 0;
/** A visitor of their own each time, so the limit on requests stays out of it. */
const crewList = () => {
  visitor += 1;
  return app.createCaller({ user: null, authMethod: null, req: { headers: {}, ip: `10.9.${visitor}.1`, socket: {} }, res: {} } as unknown as TrpcContext).ship.crewList;
};
const tokenIn = (letter: string, page: "confirm" | "unsubscribe") =>
  new URL(letter.match(new RegExp(`href="([^"]*crew-list/${page}[^"]*)"`))![1]!).searchParams.get("token")!;
const refusal = (press: Promise<unknown>) => press.then(() => "went through", (err: TRPCError) => err.code);

const EMAIL = "sailor@example.com";
beforeEach(() => {
  world.rows = [];
  world.down = false;
  world.letters = [];
  sendEmail.mockReset();
  sendEmail.mockImplementation(async ({ html }: { html: string }) => { world.letters.push(html); return { id: "re_1", status: "sent" }; });
});

describe("leaving the crew list", () => {
  it("works from the second letter too", async () => {
    await crewList().join({ email: EMAIL });
    await crewList().join({ email: EMAIL, interests: ["winter"] });
    expect(world.rows).toHaveLength(1);
    const [first, second] = world.letters.map((letter) => tokenIn(letter, "unsubscribe"));
    expect(second).toBe(first);
    await crewList().unsubscribe({ token: second! });
    expect(world.rows).toHaveLength(0);
  });

  it("takes every row of that address off, when two presses at once left two", async () => {
    world.rows = [
      { id: 1, email: EMAIL, unsubscribeToken: "a".repeat(48) },
      { id: 2, email: EMAIL, unsubscribeToken: "b".repeat(48) },
      { id: 3, email: "mate@example.com", unsubscribeToken: "c".repeat(48) },
    ];
    await crewList().unsubscribe({ token: "b".repeat(48) });
    expect(world.rows.map((row) => row.id)).toEqual([3]);
  });

  it("never says it is done for a link that is on no row", async () => {
    await crewList().join({ email: EMAIL });
    expect(await refusal(crewList().unsubscribe({ token: "d".repeat(48) }))).toBe("BAD_REQUEST");
    expect(world.rows).toHaveLength(1);
  });

  it("doesn't blame the link when the trouble is ours", async () => {
    await crewList().join({ email: EMAIL });
    const token = tokenIn(world.letters[0]!, "unsubscribe");
    world.down = true;
    expect(await refusal(crewList().unsubscribe({ token }))).toBe("INTERNAL_SERVER_ERROR");
    world.down = false;
    expect(await refusal(crewList().unsubscribe({ token }))).toBe("went through");
  });
});

describe("confirming a spot", () => {
  it("keeps the spot, and a second press does no harm", async () => {
    await crewList().join({ email: EMAIL });
    const token = tokenIn(world.letters[0]!, "confirm");
    await crewList().confirm({ token });
    await crewList().confirm({ token });
    expect(world.rows[0]!.confirmedAt).toBeInstanceOf(Date);
  });

  it("tells a bad link from trouble of ours", async () => {
    await crewList().join({ email: EMAIL });
    const token = tokenIn(world.letters[0]!, "confirm");
    expect(await refusal(crewList().confirm({ token: "not.a.link" }))).toBe("BAD_REQUEST");
    world.down = true;
    expect(await refusal(crewList().confirm({ token }))).toBe("INTERNAL_SERVER_ERROR");
  });

  it("doesn't promise a spot to somebody who left the list since", async () => {
    await crewList().join({ email: EMAIL });
    const letter = world.letters[0]!;
    await crewList().unsubscribe({ token: tokenIn(letter, "unsubscribe") });
    expect(await refusal(crewList().confirm({ token: tokenIn(letter, "confirm") }))).toBe("BAD_REQUEST");
  });
});

describe("joining", () => {
  it("says whether the letter went", async () => {
    expect(await crewList().join({ email: EMAIL })).toMatchObject({ letter: "sent" });
    sendEmail.mockResolvedValueOnce({ id: null, status: "held" });
    expect(await crewList().join({ email: EMAIL })).toMatchObject({ letter: "notSent" });
    sendEmail.mockResolvedValueOnce({ id: null, status: "provider_error", addressRefused: true });
    expect(await crewList().join({ email: EMAIL })).toMatchObject({ letter: "refused" });
    vi.spyOn(console, "warn").mockImplementation(() => {});
    sendEmail.mockRejectedValueOnce(new Error("no answer"));
    expect(await crewList().join({ email: EMAIL })).toMatchObject({ letter: "notSent" });
    expect(world.rows).toHaveLength(1);
  });
});

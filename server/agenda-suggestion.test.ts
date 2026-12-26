/** What people write on /shape-next-session is kept, date or no date. The route is the real one; only the table is played. */
import { beforeEach, expect, it, vi } from "vitest";
import type { TrpcContext } from "./_core/context";

const rows = vi.hoisted(() => [] as Array<Record<string, unknown>>);
vi.mock("./db", async (original) => ({
  ...(await original<object>()),
  getDb: async () => ({ insert: () => ({ values: async (row: Record<string, unknown>) => { rows.push(row); } }) }),
}));

import { router } from "./_core/trpc";
import { eventsRouter, NO_DATE_YET } from "./routes/events";

const visitor = (ip: string) => router({ events: eventsRouter })
  .createCaller({ user: null, authMethod: null, req: { headers: {}, ip, socket: {} }, res: {} } as unknown as TrpcContext).events;
beforeEach(() => { rows.length = 0; });

it("keeps a suggestion for the next session when none has a date", async () => {
  await visitor("10.8.0.1").suggestAgendaItem({ suggestion: "How to share a tractor", authorName: "Mara" });
  await visitor("10.8.0.1").suggestAgendaItem({ suggestion: "How to share a tractor", eventId: 12 });
  expect(rows.map((row) => row.eventId)).toEqual([NO_DATE_YET, 12]);
  expect(rows[0]).toMatchObject({ authorName: "Mara", authorEmail: "anonymous@regencivics.earth" });
});

it("takes a long idea, and a stream of them from one place not without end", async () => {
  const here = visitor("10.8.0.2");
  await here.suggestAgendaItem({ suggestion: "a".repeat(3_900) });
  const more = await Promise.allSettled(Array.from({ length: 12 }, () => here.suggestAgendaItem({ suggestion: "Again and again" })));
  expect(more.some((answer) => answer.status === "rejected")).toBe(true);
});

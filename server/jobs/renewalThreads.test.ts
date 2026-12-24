/**
 * One renewal thread for each decision that is about to end, however often the
 * hourly job runs.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getTableName } from "drizzle-orm";

type Decision = Record<string, unknown> & { id: number; outcomeSummary: string | null };

const world = vi.hoisted(() => ({
  decisions: [] as Array<Record<string, unknown>>,
  threads: [] as Array<{ title: string; content: string }>,
}));

vi.mock("../game", () => ({ getGameVariableOr: async (_key: string, fallback: number) => fallback }));
vi.mock("../db", () => {
  const rows = (table: string) =>
    table === "forumPostDecisions" ? world.decisions.map((d) => ({ ...d })) : [{ id: 1, categoryId: 3, title: "Shared tool library" }];
  const read = (table: string) => {
    const node: Record<string, unknown> = {};
    let limit = Infinity;
    node.where = () => node;
    node.limit = (n: number) => { limit = n; return node; };
    node.then = (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) =>
      Promise.resolve(rows(table).slice(0, limit)).then(resolve, reject);
    return node;
  };
  const db = {
    select: () => ({ from: (t: Parameters<typeof getTableName>[0]) => read(getTableName(t)) }),
    insert: () => ({
      values: async (v: { title: string; content: string }) => {
        world.threads.push(v);
        // The one decision still waiting for its thread is the one this insert is for.
        return [{ insertId: 900 + world.threads.length }];
      },
    }),
    update: () => ({
      set: (patch: Record<string, unknown>) => ({
        where: async () => {
          const next = world.decisions.find((d) => !String(d.outcomeSummary ?? "").includes("[renewal-thread:"));
          if (next) Object.assign(next, patch);
        },
      }),
    }),
  };
  return { getDb: async () => db };
});

import { checkSunsetting } from "./governanceJobs";
import { outcomeForReaders } from "@shared/renewalThread";

const decision = (id: number, outcomeSummary: string | null): Decision => ({
  id, forumPostId: 1, proposerId: 9, status: "ratified", outcomeSummary, outcomeReasoning: "It worked.",
});

beforeEach(() => {
  world.decisions = [];
  world.threads = [];
});

describe("renewal threads", () => {
  it("opens one thread for a decision, however often the job runs", async () => {
    world.decisions = [decision(1, "We share the tools.")];
    expect(await checkSunsetting()).toMatchObject({ ok: true, count: 1 });
    expect(await checkSunsetting()).toMatchObject({ ok: true, count: 0 });
    expect(await checkSunsetting()).toMatchObject({ ok: true, count: 0 });
    expect(world.threads).toHaveLength(1);
    expect(world.threads[0].content).toContain("**Original outcome:** We share the tools.\n");
  });

  it("gets to a new decision when more than a run's worth already have theirs", async () => {
    world.decisions = Array.from({ length: 25 }, (_, i) => decision(i + 1, `Outcome ${i + 1}\n[renewal-thread:${i + 50}]`));
    world.decisions.push(decision(26, null));
    expect(await checkSunsetting()).toMatchObject({ ok: true, count: 1 });
    expect(world.threads[0].content).toContain("**Original outcome:** (no summary)");
  });

  it("keeps the note out of what people read", () => {
    expect(outcomeForReaders("We share the tools.\n[renewal-thread:50]\n[renewal-thread:51]")).toBe("We share the tools.");
    expect(outcomeForReaders("\n[renewal-thread:50]")).toBeNull();
    expect(outcomeForReaders(null)).toBeNull();
  });
});

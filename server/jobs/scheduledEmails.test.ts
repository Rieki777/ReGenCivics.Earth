/** Member emails an admin scheduled, while two servers both tick every minute. */
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeLocks } from "../test-job-lock";

process.env.DATABASE_URL ??= "mysql://nobody@127.0.0.1:1/none";

const world = vi.hoisted(() => ({
  rows: [] as { id: number; recipientEmail: string; subject: string; body: string; scheduledFor: Date; status: string }[],
  letters: [] as string[],
  status: "sent" as string,
  onLetter: null as null | (() => void),
}));

vi.mock("mysql2/promise", async () => ({ default: (await import("../test-job-lock")).fakeLockMysql }));
vi.mock("../db", () => ({
  getDueScheduledEmails: async () => world.rows.filter((r) => r.status === "pending").map((r) => ({ ...r })),
  updateScheduledEmailStatus: async (id: number, status: string) => {
    world.rows.find((r) => r.id === id)!.status = status;
  },
}));
vi.mock("../_core/email", () => ({
  sendEmail: async ({ to }: { to: string }) => {
    await new Promise((r) => setTimeout(r, 5));
    if (world.status !== "sent") return { id: null, status: world.status };
    world.letters.push(to);
    world.onLetter?.();
    return { id: `re_${world.letters.length}`, status: "sent" };
  },
}));

const past = new Date(Date.now() - 60_000);
const row = (id: number, scheduledFor = past) => ({
  id, recipientEmail: `p${id}@example.com`, subject: "Hello", body: "Hi", scheduledFor, status: "pending",
});

async function bootServer() {
  vi.resetModules();
  return import("./scheduledEmails");
}

describe("scheduled emails while two servers overlap", { timeout: 30_000 }, () => {
  beforeAll(async () => { await bootServer(); }, 120_000);
  beforeEach(() => {
    fakeLocks.reset();
    Object.assign(world, { rows: [row(1), row(2)], letters: [], status: "sent", onLetter: null });
  });

  it("sends each one once", async () => {
    const [a, b] = [await bootServer(), await bootServer()];
    await Promise.all([a.runScheduledEmails(), b.runScheduledEmails()]);
    expect([...world.letters].sort()).toEqual(["p1@example.com", "p2@example.com"]);
    expect(world.rows.map((r) => r.status)).toEqual(["sent", "sent"]);
  });

  it("leaves everything alone while another server has the job", async () => {
    fakeLocks.holdElsewhere("scheduled-emails");
    await (await bootServer()).runScheduledEmails();
    expect(world.letters).toEqual([]);
    expect(world.rows.map((r) => r.status)).toEqual(["pending", "pending"]);
  });

  it("stops at the next letter when the lock is lost, and leaves it due", async () => {
    world.onLetter = () => fakeLocks.dropHolder("scheduled-emails");
    await (await bootServer()).runScheduledEmails();
    expect(world.letters).toEqual(["p1@example.com"]);
    expect(world.rows.map((r) => r.status)).toEqual(["sent", "pending"]);
  });

  it("waits for the scheduled time, and asks for no lock when nothing is due", async () => {
    world.rows = [row(1, new Date(Date.now() + 60_000))];
    fakeLocks.setDown(true); // any attempt to lock would log an error
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    await (await bootServer()).runScheduledEmails();
    expect(spy).not.toHaveBeenCalled();
    expect(world.letters).toEqual([]);
    spy.mockRestore();
  });

  it("keeps a rate limited email pending, and marks a refused one failed", async () => {
    world.status = "rate_limited";
    await (await bootServer()).runScheduledEmails();
    expect(world.rows.map((r) => r.status)).toEqual(["pending", "pending"]);
    world.status = "provider_error";
    await (await bootServer()).runScheduledEmails();
    expect(world.rows.map((r) => r.status)).toEqual(["failed", "failed"]);
  });
});

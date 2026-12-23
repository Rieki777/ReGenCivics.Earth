/**
 * Invite links: who gets counted, and what happens while the tables are missing.
 *
 * Migration 0095 was marked as applied without running, so `referrals` and
 * `share_events` never existed and every ?ref= visit failed (0308 creates them).
 * These run the real queries through drizzle's proxy driver, with a scripted
 * answer in place of MySQL. server/sharing.db.test.ts runs the same routes
 * against a real database in CI.
 */
import fs from "fs";
import path from "path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { drizzle } from "drizzle-orm/mysql-proxy";
import { getTableConfig } from "drizzle-orm/mysql-core";
import { referrals, shareEvents } from "../drizzle/schema";

type Call = { sql: string; params: unknown[] };
const h = vi.hoisted(() => ({
  calls: [] as { sql: string; params: unknown[] }[],
  answer: (_sql: string): unknown[] => [],
}));

vi.mock("./db", async (orig) => {
  const fake = drizzle(async (sql: string, params: unknown[]) => {
    h.calls.push({ sql, params });
    return { rows: h.answer(sql) as any[] };
  });
  return { ...(await orig<typeof import("./db")>()), getDb: async () => fake };
});

import { router } from "./_core/trpc";
import { sharingRouter } from "./routes/sharing";

const DAY = 24 * 60 * 60 * 1000;
const INVITER = 12; // "MTI"
let ip = 0;

function caller(user: { id: number; createdAt: Date } | null) {
  ip++;
  return sharingRouter.createCaller({
    user: user as never,
    authMethod: user ? "legacy" : null,
    req: { protocol: "https", ip: `10.80.0.${ip}`, headers: {} } as never,
    res: {} as never,
  });
}
const visitor = () => caller(null);
const newMember = (id = 900 + ip) => caller({ id, createdAt: new Date() });

function mysqlError(code: string, errno: number, message: string) {
  return Object.assign(new Error(message), { code, errno });
}
const writes = (): Call[] => h.calls.filter((c) => /^(insert|update|delete)/i.test(c.sql));

/** The inviter exists, one visit is waiting, and nobody has been counted. */
function healthy(sql: string): unknown[] {
  if (/^select/i.test(sql)) return /from `users`/.test(sql) ? [[INVITER]] : [];
  return [{ insertId: 1, affectedRows: 1 }];
}

beforeEach(() => {
  h.calls.length = 0;
  h.answer = healthy;
});

describe("before the tables exist", () => {
  beforeEach(() => {
    h.answer = (sql) => {
      if (/`referrals`|`share_events`/.test(sql)) throw mysqlError("ER_NO_SUCH_TABLE", 1146, "Table 'x.referrals' doesn't exist");
      return healthy(sql);
    };
  });

  it("a visit, a share and a sign-up go through without an error", async () => {
    await expect(visitor().recordReferral({ ref: "MTI" })).resolves.toEqual({ ok: true });
    await expect(newMember().trackShare({ contentType: "referral_link", platform: "clipboard" })).resolves.toEqual({ ok: true });
    await expect(newMember().attributeSignup({ ref: "MTI" })).resolves.toEqual({ ok: true, attributed: false });
  });

  it("the profile card is told there are no numbers, so it can't print a false zero", async () => {
    await expect(newMember().myStats()).resolves.toMatchObject({ available: false });
  });
});

it("any other database error still surfaces", async () => {
  h.answer = () => { throw mysqlError("ER_LOCK_DEADLOCK", 1213, "Deadlock found"); };
  await expect(visitor().recordReferral({ ref: "MTI" })).rejects.toThrow();
  await expect(newMember().myStats()).rejects.toThrow();
});

describe("a visit through an invite link", () => {
  it("is written for the person whose link it was", async () => {
    await visitor().recordReferral({ ref: "MTI", source: "whatsapp", landingUrl: "/quest" });
    expect(writes()).toHaveLength(1);
    expect(writes()[0].sql).toMatch(/^insert into `referrals`/);
    expect(writes()[0].params).toEqual(expect.arrayContaining([INVITER, "whatsapp", "/quest"]));
  });

  it.each([
    ["12abc, which used to count for member 12", "MTJhYmM"],
    ["a negative id", "LTU"],
    ["zero", "MA"],
    ["an id past the end of the column", "OTk5OTk5OTk5OQ"],
    ["a handle from a ship link", "willow"],
    ["a network game's id", "amora"],
    ["nonsense", "%%%"],
  ])("writes nothing for %s", async (_label, ref) => {
    await expect(visitor().recordReferral({ ref })).resolves.toEqual({ ok: true });
    expect(writes()).toEqual([]);
  });

  it("writes nothing for an account that doesn't exist, and says nothing about it", async () => {
    h.answer = (sql) => (/from `users`/.test(sql) ? [] : healthy(sql));
    await expect(visitor().recordReferral({ ref: "MTI" })).resolves.toEqual({ ok: true });
    expect(writes()).toEqual([]);
  });

  it("writes nothing when you open your own link", async () => {
    await caller({ id: INVITER, createdAt: new Date(Date.now() - 90 * DAY) }).recordReferral({ ref: "MTI" });
    expect(writes()).toEqual([]);
  });
});

describe("counting a new member", () => {
  it("claims one waiting visit from before the account existed, in one statement", async () => {
    await expect(newMember(901).attributeSignup({ ref: "MTI" })).resolves.toEqual({ ok: true, attributed: true });
    expect(writes()).toHaveLength(1);
    const { sql, params } = writes()[0];
    expect(sql).toMatch(/^update `referrals`/);
    expect(sql).toMatch(/`referredUserId` is null/);
    expect(sql).toMatch(/`createdAt` <= \?/);
    expect(sql).toMatch(/limit \?$/);
    expect(params).toEqual(expect.arrayContaining([901, INVITER]));
  });

  it("does not count someone who was already a member", async () => {
    const member = caller({ id: 902, createdAt: new Date(Date.now() - 60 * DAY) });
    await expect(member.attributeSignup({ ref: "MTI" })).resolves.toEqual({ ok: true, attributed: false });
    expect(writes()).toEqual([]);
  });

  it("does not count anyone without a visit behind them", async () => {
    h.answer = (sql) => (/^update/i.test(sql) ? [{ affectedRows: 0 }] : healthy(sql));
    await expect(newMember().attributeSignup({ ref: "MTI" })).resolves.toEqual({ ok: true, attributed: false });
    expect(writes().filter((c) => /^insert/i.test(c.sql))).toEqual([]);
  });

  it("does not count you for your own link", async () => {
    await expect(newMember(INVITER).attributeSignup({ ref: "MTI" })).resolves.toEqual({ ok: true, attributed: false });
    expect(writes()).toEqual([]);
  });

  it("counts a person once, for the first inviter", async () => {
    h.answer = (sql) => (/^select .* from `referrals`/i.test(sql) ? [[7]] : healthy(sql));
    await expect(newMember().attributeSignup({ ref: "MTI" })).resolves.toEqual({ ok: true, attributed: false });
    expect(writes()).toEqual([]);
  });

  it("lets the database settle two attempts at the same moment", async () => {
    h.answer = (sql) => {
      if (/^update/i.test(sql)) throw mysqlError("ER_DUP_ENTRY", 1062, "Duplicate entry '903' for key 'referrals.referrals_referredUserId_idx'");
      return healthy(sql);
    };
    await expect(newMember(903).attributeSignup({ ref: "MTI" })).resolves.toEqual({ ok: true, attributed: false });
  });
});

it("the profile card gets people who joined, visits and shares as three separate numbers", async () => {
  h.answer = (sql) => (/from `share_events`/.test(sql) ? [["4"]] : [["2", "9"]]);
  const stats = await newMember().myStats();
  expect(stats).toEqual({ available: true, joined: 2, visits: 9, shares: 4 });
});

it("counts a visit for each of 120 people who open one invite on one connection, then asks the next to wait", async () => {
  // Under its full name, sharing.recordReferral, as the site calls it: that is
  // how server/_core/procedure-limits.ts knows it.
  const hall = router({ sharing: sharingRouter }).createCaller({
    user: null,
    authMethod: null,
    req: { protocol: "https", ip: "10.81.0.1", headers: {}, socket: {} } as never,
    res: {} as never,
  });
  const results = await Promise.allSettled(Array.from({ length: 130 }, () => hall.sharing.recordReferral({ ref: "MTI" })));
  expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(120);
  expect(writes()).toHaveLength(120);
});

// The profile card and /game-mechanics both tell people invites earn nothing.
it("no server code reads an invite reward rate; if yours does, change InviteCard.tsx and GameMechanics.tsx too", () => {
  const read = (dir: string): string[] =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) return read(p);
      return /\.ts$/.test(e.name) && !/\.test\.ts$/.test(e.name) && /referral\.reward|weights\.referral|rewardsPaid|rewardsEarned/.test(fs.readFileSync(p, "utf8")) ? [e.name] : [];
    });
  expect(read(__dirname)).toEqual([]);
});

describe("drizzle/0308_referrals_restore.sql", () => {
  const sql = fs.existsSync(path.join(__dirname, "../drizzle/0308_referrals_restore.sql"))
    ? fs.readFileSync(path.join(__dirname, "../drizzle/0308_referrals_restore.sql"), "utf8")
    : "";
  // The runner drops full-line comments, then splits on ";" (scripts/run-migration.ts).
  const statements = sql.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n").split(";").map((s) => s.trim()).filter(Boolean);

  it("only creates the two tables, and does nothing where they exist", () => {
    expect(statements).toHaveLength(2);
    for (const s of statements) expect(s).toMatch(/^CREATE TABLE IF NOT EXISTS `(referrals|share_events)`/);
  });

  // Drizzle's insert names every declared column, so one missing column fails every write.
  it.each([[referrals], [shareEvents]])("has every column schema.ts declares", (table) => {
    const { name, columns } = getTableConfig(table);
    const body = statements.find((s) => s.includes(`\`${name}\` (`)) ?? "";
    const made = [...body.matchAll(/^\s+`(\w+)` [A-Z]/gm)].map((m) => m[1]);
    expect(made.sort()).toEqual(columns.map((c) => c.name).sort());
  });

  it("lets a person be counted for one inviter only", () => {
    expect(sql).toMatch(/UNIQUE KEY `\w+` \(`referredUserId`\)/);
  });
});

/**
 * A superadmin can do whatever an admin can. Checks written as
 * `role !== "admin"` locked the higher role out of forum moderation, of
 * applications and of their reviews, and the pages showed that as "No pending
 * reports" (found by the member walk, 2026-12-23). isAdminRole
 * (shared/adminRole.ts) knows both.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/** Here "admin" is the part somebody plays in a campaign's review, already worked out from both roles. */
const NOT_THE_ACCOUNT_ROLE = ["server/lib/campaign-cancel.ts", "server/routes/campaigns.ts"];

describe("admin checks", () => {
  it("never leave the superadmin out", () => {
    const root = join(__dirname, "..");
    const missed = readdirSync(__dirname, { recursive: true })
      .map((f) => `server/${String(f).split("\\").join("/")}`)
      .filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts") && !f.includes("node_modules") && !NOT_THE_ACCOUNT_ROLE.includes(f))
      .flatMap((f) =>
        readFileSync(join(root, f), "utf8")
          .split("\n")
          .flatMap((line, i) => (/role\s*[!=]==\s*["']admin["']/.test(line) && !line.includes("superadmin") && !/^\s*(\*|\/\/)/.test(line) ? [`${f}:${i + 1} ${line.trim()}`] : [])),
      );
    expect(missed).toEqual([]);
  });
});

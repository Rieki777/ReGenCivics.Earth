/**
 * Every place that reads the bounties table, and whether it can meet an example.
 *
 * Five rows in the table are examples (server/lib/exampleBounties.ts). /bounties
 * and the crawler page left them out from 2026-12-23, while the week recap, the
 * recap email and the committed total went on reading them. A rule that each
 * reader has to remember needs something that finds the readers, and this finds
 * them in the source: a function or procedure that reads the table uses the
 * rule, or is on the list below.
 *
 * What the reads give back is tested in server/bounties.examples.test.ts.
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/** These may meet an example. None of them shows bounties to the public. */
const MAY_SEE_EXAMPLES = [
  // Maintainers, in Admin.
  "routes/bounties.ts accept",
  "routes/bounties.ts adminQueue",
  "routes/bounties.ts complete",
  // A member, about a role they already hold.
  "jobs/coordinationFlywheel.ts runStaleClaimsAgent",
  "routes/bounties.ts linkPr",
  "routes/bounties.ts listMine",
  "routes/bounties.ts submitArtifact",
  // One bounty by its number, to pay it or to take a payment back.
  "db/bounties.ts payRole",
  "db/bounties.ts reverseRole",
  "webhooks/github.ts findBountyByRef",
];

const READS_THE_TABLE = /\.(?:from|\w*[jJ]oin)\(\s*(?:\w+\.)?bounties\b|\bquery\.bounties\b|\b(?:FROM|JOIN)\s+\\?`?bounties\b/;
const USES_THE_RULE = /\b(?:isRealBounty|isExampleBounty|EXAMPLE_BOUNTY_REPO)\b/;
/** Where a function, a constant or a router's procedure begins. It runs to where the next one does. */
const BEGINS = /^(?:export )?(?:async )?function (\w+)|^(?:export )?const (\w+)|^ *(\w+): \w*[pP]rocedure\b/gm;

function readers(source: string): Array<{ name: string; rule: boolean }> {
  const starts = [
    { name: "(top of the file)", at: 0 },
    ...[...source.matchAll(BEGINS)].map((m) => ({ name: (m[1] ?? m[2] ?? m[3])!, at: m.index })),
  ];
  return starts.flatMap(({ name, at }, i) => {
    const body = source.slice(at, starts[i + 1]?.at);
    return READS_THE_TABLE.test(body) ? [{ name, rule: USES_THE_RULE.test(body) }] : [];
  });
}

describe("reads of the bounties table", () => {
  it("are found however they are written", () => {
    const fresh = (read: string) => readers(`import { x } from "y";\n\nexport async function fresh() {\n  return ${read};\n}\n`);
    for (const read of [
      "db.select().from(bounties)",
      "db.select().from(schemaTables.bounties).limit(5)",
      "db.select().from(bountyRoles).innerJoin(bounties, eq(bounties.id, bountyRoles.bountyId))",
      "db.query.bounties.findMany()",
      "db.execute(sql`SELECT COUNT(*) FROM bounties`)",
      "db.execute(sql`SELECT 1 FROM bounty_roles r JOIN bounties b ON b.id = r.bountyId`)",
    ]) {
      expect(fresh(read), read).toEqual([{ name: "fresh", rule: false }]);
    }
    expect(fresh("db.select().from(bounties).where(isRealBounty())")).toEqual([{ name: "fresh", rule: true }]);
    expect(fresh("db.select().from(bountyRoles)")).toEqual([]);
    // A procedure answers for itself, whatever the one beside it does.
    expect(readers([
      "export const r = router({",
      "  board: publicProcedure.query(() => db.select().from(bounties).where(isRealBounty())),",
      "  leaky: publicProcedure.query(() => db.select().from(bounties)),",
      "});",
    ].join("\n"))).toEqual([{ name: "board", rule: true }, { name: "leaky", rule: false }]);
  });

  it("leave the examples out, except in the places that may meet them", () => {
    const without = (readdirSync(__dirname, { recursive: true }) as string[])
      .filter((file) => file.endsWith(".ts") && !file.endsWith(".test.ts"))
      .flatMap((file) => readers(readFileSync(path.join(__dirname, file), "utf8"))
        .filter((reader) => !reader.rule)
        .map((reader) => `${file.replace(/\\/g, "/")} ${reader.name}`));
    expect(without.sort(), "add isRealBounty() to the read, or put it on the list with those like it").toEqual([...MAY_SEE_EXAMPLES].sort());
  }, 60_000); // it opens every file under server/
});

/**
 * A fresh database with the invented people in it: empties the one DATABASE_URL
 * names, builds the schema as CI does (baseline, then newer migrations), adds
 * the settings production has, and seeds the people. Only ever a database on
 * this machine that was made for it: regen_ci, or a name with "walk" in it.
 *
 *   DATABASE_URL=mysql://root:ci@127.0.0.1:3306/regen_ci node scripts/member-walk/fresh.mjs
 */
import { spawnSync } from "node:child_process";
import mysql from "mysql2/promise";
import { madeForWalks } from "./settings.mjs";

const url = process.env.DATABASE_URL ?? "";
if (!madeForWalks(url)) {
  console.error('This empties the database DATABASE_URL names, so it takes only one on this machine called regen_ci, or with "walk" in its name.');
  process.exit(2);
}
const name = new URL(url).pathname.slice(1);
const server = new URL(url);
server.pathname = "/";
const db = await mysql.createConnection(server.href);
await db.query(`DROP DATABASE IF EXISTS \`${name}\``);
await db.query(`CREATE DATABASE \`${name}\``);
await db.end();

const steps = [
  ["tsx", "scripts/load-ci-baseline.ts"],
  ["tsx", "scripts/run-migration.ts", "--all"],
  // The migration runner says yes even when a file failed; this one doesn't.
  ["tsx", "scripts/check-schema-drift.ts"],
  ...["bioregions", "roles", "crowdpool-config", "bounty-valuation"].map((part) => ["tsx", `scripts/seed-${part}.ts`]),
  ["node", "scripts/member-walk/seed.mjs"],
];
for (const step of steps) {
  const done = spawnSync("pnpm", ["exec", ...step], { encoding: "utf8", shell: process.platform === "win32" });
  if (done.status !== 0) {
    console.error(`${step.join(" ")} failed:\n${done.error ?? `${done.stdout}\n${done.stderr}`}`);
    process.exit(1);
  }
}
console.log("A fresh database, with everybody home.");

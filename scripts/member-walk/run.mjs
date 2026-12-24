/**
 * Runs one walk on one screen against the site serve.mjs has up.
 *
 *   node scripts/member-walk/serve.mjs node scripts/member-walk/run.mjs --walk member --screen phone
 *
 * --walk visitor | member | steward | admin, --screen phone | short | computer.
 * Results land in scripts/member-walk/out; report.mjs turns them into the page
 * people read. Exits 1 when a step failed.
 */
import { SCREENS } from "./settings.mjs";
import { leave } from "./walker.mjs";

const args = process.argv.slice(2);
const given = (name) => args[args.indexOf(`--${name}`) + 1];
const walk = args.includes("--walk") ? given("walk") : null;
const screen = args.includes("--screen") ? given("screen") : "phone";
const walks = { visitor: "./visitor.mjs", member: "./member.mjs", steward: "./steward.mjs", admin: "./admin.mjs" };
if (!walks[walk] || !SCREENS[screen]) {
  console.error(`usage: run.mjs --walk ${Object.keys(walks).join("|")} --screen ${Object.keys(SCREENS).join("|")}`);
  process.exit(2);
}

const { default: go } = await import(walks[walk]);
const person = await go(screen);
const results = person.finish();
await leave();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length} of ${results.length} steps held.`);
process.exit(failed.length ? 1 : 0);

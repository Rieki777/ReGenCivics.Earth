/** Prints a session for one of the seeded people, for harness/audit-live.mjs: `node session.mjs user|admin`. */
import { PEOPLE } from "./people.mjs";
import { sessionFor } from "./walker.mjs";

const who = { user: PEOPLE.member, admin: PEOPLE.admin }[process.argv[2]];
if (!who) {
  console.error("usage: session.mjs user|admin");
  process.exit(2);
}
console.log(await sessionFor(who.openId));

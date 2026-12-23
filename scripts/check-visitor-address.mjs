/**
 * Does the live site count a visitor under their own address?
 *
 * The request limits count callers by address, and the address comes from a
 * header the hosting writes (server/_core/client-ip.ts). This asks the running
 * site, through each of its addresses, how it sees this computer: plainly, and
 * with address headers of our own that it has to ignore. Run it after changing
 * anything in front of the site, such as a DNS or proxy setting.
 *
 *   node scripts/check-visitor-address.mjs [https://host ...]
 *
 * It reads one public page a few times and changes nothing.
 */
import { pathToFileURL } from "node:url";

const SITES = ["https://regencivics.earth", "https://up.regencivics.earth"];
const TRIES = 6;
/** Documentation addresses (RFC 5737): nobody's. */
const MADE_UP = {
  "X-Real-IP": "203.0.113.10",
  "X-Forwarded-For": "203.0.113.11, 203.0.113.12",
  "X-Envoy-External-Address": "203.0.113.13",
};
const CLOUDFLARE_ONLY = { "CF-Connecting-IP": "203.0.113.9" };

/** What is wrong with a set of answers, in words; an empty list means nothing. */
export function problems(answers) {
  const found = [];
  const counted = answers.flatMap((a) => (a.countedAs ? [a.countedAs] : []));
  for (const a of answers) {
    if (a.countedAs?.startsWith("203.0.113.")) found.push(`${a.name}: counted under the address the caller made up (${a.countedAs})`);
    else if (!a.countedAs && !a.refused) found.push(`${a.name}: no answer (${a.error ?? "unknown"})`);
  }
  if (new Set(counted).size > 1) found.push(`one caller was counted as ${new Set(counted).size} visitors: ${[...new Set(counted)].join(", ")}`);
  if (counted.length === 0) found.push("nothing was measured");
  return found;
}

async function ask(site, name, headers) {
  try {
    const res = await fetch(`${site}/api/address-check`, { headers, signal: AbortSignal.timeout(20_000) });
    // Cloudflare turns away a caller that brings its header: never reached us.
    if (res.status === 403 && "CF-Connecting-IP" in headers) return { name, refused: true };
    if (!res.ok) return { name, error: `status ${res.status}` };
    const { countedAs } = await res.json();
    return { name, countedAs };
  } catch (error) {
    return { name, error: error.message };
  }
}

async function main() {
  const sites = process.argv.slice(2).length ? process.argv.slice(2) : SITES;
  let failed = false;
  for (const site of sites) {
    const answers = [];
    for (let i = 0; i < TRIES; i++) answers.push(await ask(site, `plain ${i + 1}`, {}));
    answers.push(await ask(site, "headers of our own", MADE_UP));
    answers.push(await ask(site, "headers of our own, Cloudflare's included", { ...MADE_UP, ...CLOUDFLARE_ONLY }));
    const found = problems(answers);
    failed ||= found.length > 0;
    console.log(`${found.length ? "PROBLEM" : "ok     "} ${site}: ${answers.filter((a) => a.countedAs).length} answers${found.length ? "" : ", one visitor"}`);
    for (const line of found) console.log(`        ${line}`);
  }
  process.exitCode = failed ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();

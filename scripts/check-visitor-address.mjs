/**
 * Does the live site count a visitor under their own address?
 *
 * The request limits count callers by address, and the address comes from a
 * header the hosting writes (server/_core/client-ip.ts). This asks the running
 * site, through each of its addresses, how it sees this computer: plainly, and
 * with address headers of our own that it has to ignore. Each answer is compared
 * with the address the proxy in front of the site reports for that same request,
 * because a machine everybody shares would give the same wrong answer every time.
 * Run it after changing anything in front of the site, such as a DNS or proxy
 * setting, and from a phone on mobile data too.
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

const PRIVATE = /^(0|10|127|169\.254|192\.168|172\.(1[6-9]|2\d|3[01])|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7]))\./;

/** An address the way the site counts it: IPv6 as its first four groups, a /64. */
export function network(address) {
  const ip = address?.trim();
  if (!ip) return undefined;
  if (!ip.includes(":")) return ip;
  const [front, back] = new URL(`http://[${ip}]`).hostname.slice(1, -1).split("::").map((half) => (half ? half.split(":") : []));
  const groups = back ? [...front, ...Array(8 - front.length - back.length).fill("0"), ...back] : front;
  return `${groups.slice(0, 4).join(":")}::/64`;
}

/** Who made this request, by the word of the proxy it reached first. */
function caller({ throughCloudflare, received }) {
  return network(throughCloudflare ? received?.["cf-connecting-ip"] : received?.["x-forwarded-for"]?.split(",")[0]);
}

/** What is wrong with a set of answers, in words; an empty list means nothing. */
export function problems(answers) {
  const found = [];
  for (const a of answers) {
    if (a.refused) continue;
    if (!a.countedAs) {
      found.push(`${a.name}: no answer (${a.error ?? "unknown"})`);
      continue;
    }
    const expected = caller(a);
    if (a.countedAs.startsWith("203.0.113.")) found.push(`${a.name}: counted under the address the caller made up (${a.countedAs})`);
    else if (a.countedAs === "unknown" || PRIVATE.test(a.countedAs)) found.push(`${a.name}: counted as ${a.countedAs}, which is nobody's own address`);
    else if (!expected) found.push(`${a.name}: the proxy did not say who called, so ${a.countedAs} can't be checked`);
    else if (a.countedAs !== expected) found.push(`${a.name}: counted as ${a.countedAs}, but ${expected} made the request`);
  }
  if (!answers.some((a) => a.countedAs)) found.push("nothing was measured");
  return found;
}

async function ask(site, name, headers) {
  try {
    const res = await fetch(`${site}/api/address-check`, { headers, signal: AbortSignal.timeout(20_000) });
    // Cloudflare turns away a caller that brings its header: never reached us.
    if (res.status === 403 && "CF-Connecting-IP" in headers) return { name, refused: true };
    if (res.status === 429) return { name, error: "asked too often, wait a minute and run it again" };
    if (!res.ok) return { name, error: `status ${res.status}` };
    const { countedAs, received } = await res.json();
    return { name, countedAs, received, throughCloudflare: res.headers.has("cf-ray") };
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
    const seen = [...new Set(answers.flatMap((a) => (a.countedAs ? [a.countedAs] : [])))];
    console.log(`${found.length ? "PROBLEM" : "ok     "} ${site}: ${answers.filter((a) => a.countedAs).length} answers, counted as ${seen.join(" and ") || "nothing"}`);
    if (!found.length && seen.length > 1) console.log("        this computer's own address changed during the run, and each request was counted correctly");
    for (const line of found) console.log(`        ${line}`);
  }
  process.exitCode = failed ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();

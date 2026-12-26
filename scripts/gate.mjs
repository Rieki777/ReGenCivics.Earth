/**
 * The ship gate, runnable on any machine this repo is worked from.
 *
 * Why this exists: the gate used to live only as prose in CLAUDE.md, and the
 * prose was wrong in two ways that no one noticed for three months.
 *
 *   - `pnpm typecheck` named a script that has never existed in package.json
 *     (the real one is `check`). It was copied into 30+ docs from there.
 *   - `python3` is correct on the Linux cowork VM the gate was authored for,
 *     but on Windows it resolves to a Microsoft Store stub that prints an ad
 *     and exits 0 WITHOUT running the audit — a green gate that checked nothing.
 *
 * Both failed silently: whoever hit them substituted a working command by hand
 * and moved on, so the docs never got corrected. A gate you have to translate
 * before running is a gate that eventually gets skipped. This runs it instead.
 *
 * Usage: pnpm gate
 */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";

/**
 * Find a Python that actually runs. On Windows, `py` (the official launcher) is
 * tried first: bare `python3`/`python` there are usually App Execution Alias
 * stubs that redirect to the Store rather than execute anything.
 */
function findPython() {
  const candidates = process.platform === "win32"
    ? ["py", "python3", "python"]
    : ["python3", "python"];
  for (const bin of candidates) {
    // -c is the probe: a Store stub fails this, a real interpreter prints ok.
    const probe = spawnSync(bin, ["-c", "print('ok')"], { encoding: "utf8" });
    if (probe.status === 0 && probe.stdout.trim() === "ok") return bin;
  }
  return null;
}

function run(label, cmd, args) {
  process.stdout.write(`\n── ${label}\n   $ ${cmd} ${args.join(" ")}\n`);
  // No shell: it is unnecessary once every binary is addressed directly, and it
  // would mean concatenating args into a command line rather than escaping them.
  const res = spawnSync(cmd, args, { stdio: "inherit" });
  if (res.error) {
    process.stdout.write(`\n✗ ${label} could not start: ${res.error.message}\n`);
    process.exit(1);
  }
  if (res.status !== 0) {
    process.stdout.write(`\n✗ ${label} FAILED (exit ${res.status})\n`);
    process.exit(res.status ?? 1);
  }
}

const AUDIT = "scripts/audit-truncation.py";

// Gate 1: no truncated source files.
if (!existsSync(AUDIT)) {
  console.error(`✗ ${AUDIT} is missing. The truncation gate cannot run.`);
  process.exit(1);
}
const python = findPython();
if (!python) {
  console.error(
    "✗ No working Python interpreter found (tried: " +
      (process.platform === "win32" ? "py, python3, python" : "python3, python") +
      ").\n" +
      "  The truncation gate cannot run. Install Python — on Windows, from python.org\n" +
      "  rather than the Store, so the `py` launcher is registered.\n" +
      "  Do NOT skip this gate: FUSE truncation is silent and typecheck will not catch it.",
  );
  process.exit(1);
}
run("gate 1: truncation audit", python, [AUDIT]);

// Gate 1b: no invisible tap blockers. Added 2026-07-17 after the
// WizardRadialMenu dead zone shipped: a mounted opacity-0 menu made the
// bottom-right ~600px of every phone screen swallow taps (profile tabs,
// gratitude toggles), invisible in every screenshot and absent on desktop
// where the element is md:hidden. Static review missed it three times.
// STRONG findings fail the gate; WARN findings are informational.
// Suppress a reviewed finding with a `tap-audit-ok` comment on the line
// above the className — only after checking the element's real hit-box.
const TAP_AUDIT = "scripts/audit-tap-blockers.py";
if (existsSync(TAP_AUDIT)) {
  run("gate 1b: tap-blocker audit", python, [TAP_AUDIT]);
}

// Gate 1c: no touch targets capped below 44px. The base ui components carry
// pointer-coarse: floors in their variants; raw <button>/[role=button]
// elements are currently rescued by a transitional max-width:767px
// min-height blanket in index.css that Phase 5 of
// docs/planning/MOBILE_FIRST_MASTER_PLAN.md deletes. This gate keeps new raw elements
// self-sufficient so that deletion stays safe. STRONG findings fail the
// gate; WARN findings are informational. Suppress a reviewed finding with a
// `touch-ok` comment on or up to 2 lines above the element, only for a
// <button>/[role=button] whose small visual is intentional (the ::after
// expander still gives those a 44px hit area).
const TOUCH_AUDIT = "scripts/audit-touch-targets.py";
if (existsSync(TOUCH_AUDIT)) {
  run("gate 1c: touch-target audit", python, [TOUCH_AUDIT]);
}

// Gate 1d: the fund's story stays true, and stays in one place. Added
// 2026-08-30 after the /opportunity honesty pass found the same fund
// described twenty-one ways: a page promising 12 to 18% net IRR while the
// crawler prose injected into every response promised 8 to 12%, an exemption
// nobody had chosen cited in three places, and four different names for one
// fund that is not yet a legal entity. Bans the retired claims, and requires
// every surface that describes the fund to import from shared/fund.ts.
// Suppress a reviewed line with `fund-claims-allow: <reason>` on it or the
// line above.
run("gate 1d: fund claims", process.execPath, ["scripts/check-fund-claims.mjs"]);

// Gate 1e: every address this hub publishes has something that answers it.
// Amora forks POSTed to hub.regencivics.earth/api/feedback/ingest every fifteen
// minutes and nothing here ever listened: no handler for the path, and no DNS
// record for the host, so it was never even a 404. Nothing checked that an
// address we publish is an address we answer. An address the checker cannot
// place fails the gate too. CI runs the same script.
run("gate 1e: advertised endpoints", process.execPath, ["scripts/check-advertised-endpoints.mjs"]);

// Gate 1f: the campaign surfaces use our words. Added 2026-09-25 with the
// two-line bar build. Contribution (never pledge or donation), complete
// (never funded), route (never earmark); claim belongs to the token bridge;
// no em-dashes; and no fund copy on a campaign page an EEA retail visitor
// sees. Scoped to an explicit file list, since CORE's real donation pages use
// these words correctly. Suppress a reviewed line with
// `banned-terms-allow: <reason>` on it or the line above.
run("gate 1f: banned terms on campaign surfaces", process.execPath, ["scripts/check-banned-terms.mjs"]);

// Gate 3: types clean. (Gate 2 is the per-className grep — it needs the name of
// the class you added, so it stays a manual step; see CLAUDE.md.)
// Address tsc's entry script through node rather than the .bin shim, so this
// needs no shell and behaves the same on Windows and Linux.
/**
 * A stale node_modules is indistinguishable from a broken repo by the time tsc
 * reports it. On 2026-09-06 a worktree left over from before the TypeScript
 * 5.9.3 -> 6.0.3 bump failed this gate with:
 *
 *   tsconfig.json(19,27): error TS5103: Invalid value for '--ignoreDeprecations'
 *
 * which reads as "someone broke tsconfig", not "your install is behind main".
 * The tsconfig was correct; the installed compiler was the old one, and an old
 * tsc rejects a tsconfig written for the new one. Same shape as the other traps
 * this file exists for: a check that fails for a reason it does not name gets
 * worked around by hand instead of fixed.
 *
 * Only exact pins are compared, since anything else needs a semver resolver.
 */
function staleDeps() {
  let pkg;
  try {
    pkg = JSON.parse(readFileSync("package.json", "utf8"));
  } catch {
    return [];
  }
  const declared = { ...(pkg.dependencies ?? {}), ...(pkg.devDependencies ?? {}) };
  const stale = [];
  for (const [name, range] of Object.entries(declared)) {
    if (typeof range !== "string" || !/^\d+\.\d+\.\d+$/.test(range)) continue;
    let installed;
    try {
      installed = JSON.parse(
        readFileSync(`node_modules/${name}/package.json`, "utf8"),
      ).version;
    } catch {
      stale.push({ name, want: range, got: "not installed" });
      continue;
    }
    if (installed !== range) stale.push({ name, want: range, got: installed });
  }
  return stale;
}

const stale = staleDeps();
if (stale.length) {
  console.error(
    "\n\u2717 node_modules does not match package.json. Run `pnpm install`.\n\n" +
      stale.map((d) => `    ${d.name}: want ${d.want}, have ${d.got}`).join("\n") +
      "\n\n  The gate is not meaningful against a stale install, and the failure it\n" +
      "  produces usually points at the wrong thing. TypeScript is the usual\n" +
      "  culprit: an old tsc rejects a tsconfig written for a newer one.\n",
  );
  process.exit(1);
}

const TSC = "node_modules/typescript/bin/tsc";
if (!existsSync(TSC)) {
  console.error(`✗ ${TSC} is missing. Run \`pnpm install\` first.`);
  process.exit(1);
}
run("gate 3: typecheck", process.execPath, [TSC, "--noEmit"]);

process.stdout.write(
  "\n✓ Gates 1, 1b, 1c, 1d, 1e, 1f and 3 pass.\n" +
    "  Gate 2 is manual — for each className or @keyframes you added:\n" +
    "    rg -g '*.css' '<the-name>' client/src/\n",
);

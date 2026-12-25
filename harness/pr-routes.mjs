/**
 * The routes the readability check reads on every pull request, signed out:
 * `node harness/audit-live.mjs --as anon --pr`, run by
 * .github/workflows/live-audit.yml. They are the 26 the old contrast check
 * crawled (scripts/contrast-audit.mjs), which this check replaced on
 * 2026-12-24: the public front doors, plus /admin, where a signed-out
 * visitor meets the sign-in screen.
 *
 * A route added here is read from the next run on. Once the last run on main
 * finds it clean, it is held at zero, and a pull request that brings a
 * finding back to it fails (scripts/live-pr-report.mjs).
 */
export const PR_ROUTES = [
  "/",
  "/quest",
  "/community",
  "/fund",
  "/opportunity",
  "/apply",
  "/play",
  "/game",
  "/governance",
  "/seasons",
  "/team",
  "/blog",
  "/tools",
  "/hymn-book",
  "/economy",
  "/local-food-economy",
  "/tokenomics",
  "/glossary",
  "/socials",
  "/co-creators-guide",
  "/schedule",
  "/loi",
  "/investor",
  "/claim-seeds",
  "/connect",
  "/admin",
];

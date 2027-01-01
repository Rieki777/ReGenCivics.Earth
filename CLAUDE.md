# regen-civics: Project Context for Claude

## Read first

When you start a fresh session, load these in order before touching code:

1. **This file** (project entry point and index).
2. **`.ai/docs/STEERING.md`**: hard constraints (writing rules, ship gate, token model, max autonomy, where docs live, deterministic-first). Non-negotiable. Most rules that used to live in this file are canonical there.
3. **`.ai/docs/DOMAIN-LANGUAGE.md`**: canonical names. Reach for this when a term feels ambiguous.
4. **`.ai/docs/DECISIONS.md`**: ADR log. Read before reversing a prior architectural choice.
5. **`.ai/docs/security/`**: OWASP-grounded baseline and AI-automation risks. Skim `README.md`; deep-read the relevant sub-doc when touching auth, webhooks, public input, or LLM-driven features.

Personal working preferences live in `~/.claude/CLAUDE.md` (global) and the `customInstruction` in `~/.claude/settings.json`. Use `.ai/` for project facts; use those for how-to-work-with-Rye preferences.

## When to use each doc

| When you're about to... | Open this file | And do this |
|---|---|---|
| Define or use a load-bearing term ($ReGen vs RGVoice, citizenship tier, season role, Hypha intent) | `.ai/docs/DOMAIN-LANGUAGE.md` | Read the canonical entry. New term: add an entry. |
| Reverse, sidestep, or revisit an architectural choice | `.ai/docs/DECISIONS.md` | Read the prior ADR. Committing to the new direction: append an ADR that supersedes it. |
| Hard-block a request that conflicts with a hard rule | `.ai/docs/STEERING.md` | Surface the conflict, quote the section, ask Rye before proceeding. |
| Move a player or their data from ReGen Civics to Hypha | `.ai/docs/HYPHA-BRIDGE.md` | Use the bridge; extend it with a new intent type. Never hand-roll redirects. |
| Touch the Evolution Engine, Assembly, ratification, or machine governance (`server/lib/evolution*`, `server/lib/ratification.ts`, hypha-bridge webhook, `assembly-*.yml`) | `docs/EVOLUTION-ENGINE.md` | Read the as-built map first. ADR-27/28/29 record the decisions; `docs/planning/ASSEMBLY_PAGE_SPEC.md` §15 decisions are locked. New execution payload kinds must validate at raise AND execution, stay idempotent under concurrent dispatch, and extend `server/evolution.test.ts`. |
| Find the right skill for a task | `.ai/docs/SKILLS-INDEX.md` | Curated catalog. Skills self-surface; project skills live in `.claude/skills/`, cross-project ones in `~/.claude/skills/`. |
| Find a spec, planning doc, audit, or season record | `.ai/docs/PROJECT-INDEX.md` | Annotated map of `docs/planning/`, `docs/` and the root canon. |
| Check that people can still do things on the running site, signed in | `docs/MEMBER-WALK.md` | Push to `walk/<name>` or press "Run workflow" on "Member walk"; read the run's page. A fault it missed becomes a step. |
| Deploy, or check a deploy | `docs/DEPLOYMENT.md` | Railway services, CLI scripts, and why every call pins `-s`. |
| Build or change a screen people see | `harness/stories.tsx` + this file's "UI readability gate" section | Add a story, pass `pnpm ui:audit`. Anything the audit missed goes back into the audit. |
| Add something every page mounts (`App.tsx`, `Navigation`, the bottom bars) or touch `manualChunks` | `.ai/docs/STEERING.md` section 14 | Lazy and mounted on open or through `AfterPageIdle`; `node scripts/check-first-load-js.mjs` after `pnpm build` stays under budget. |
| Touch auth, OAuth, the cookie module, or JWT verification | `.ai/docs/security/OWASP-TOP10.md` (A01, A07) + `OPS-PLAYBOOK.md` Procedure 10 | Confirm the posture. Verify the flow in production. |
| Add a tRPC procedure, webhook, env var, cookie, or LLM feature | `.ai/docs/security/BUILD-PLAYBOOK.md` | Run the matching checklist section before merging. |
| Send user content to an LLM (chat, forum, video summary, glossary) | `.ai/docs/security/AI-AUTOMATION-RISKS.md` | Read it end to end. Treat user text as untrusted instruction. |
| Investigate an incident, rotate a secret, recover a leaked credential | `.ai/docs/security/OPS-PLAYBOOK.md` | Pick the matching procedure. Append an incident log entry. |
| Onboard a new agent or contributor | `.ai/README.md` then this file | The manifest gives the load order. |

## When to update each `.ai/` doc

| If you... | Update this |
|---|---|
| Make a load-bearing architectural choice (framework, auth path, token, core third-party dep) | Append an ADR to `.ai/docs/DECISIONS.md` (title, date, status, context, decision, why, trade-offs, code refs). |
| Introduce a term someone could redefine inline (role, quest type, Hypha intent) | Add an entry to `.ai/docs/DOMAIN-LANGUAGE.md`. |
| Add a hard constraint any future agent must respect | Add a numbered section to `.ai/docs/STEERING.md`. Don't bury it here. |
| Add or change a security control (sanitizer, rate limit, cookie attr, CSP directive, webhook check) | Update the matching A0n section of `.ai/docs/security/OWASP-TOP10.md`; flip the `CHECKLIST.md` line if status changes. |
| Discover a new attack pattern or exploit class | Add to `.ai/docs/security/PRINCIPLES.md` (posture) or `AI-AUTOMATION-RISKS.md` (LLM-specific). |
| Resolve a production security incident | Append an `Incident YYYY-MM-DD` entry to `.ai/docs/security/OPS-PLAYBOOK.md`. |
| Remove or rename a prior decision | Don't edit the old ADR. Add a new one marked `Superseded by ADR-N`. Keep history. |

Skills under `.claude/skills/` cover process (how to do work). `.ai/docs/` covers facts (what's true, decided, banned). Don't duplicate process into `.ai/docs/`; cross-link instead.

## What this project is

regen-civics is a platform and an in-real-life game for regenerative land projects and the Regenerative Renaissance, a movement to heal ourselves, our earth, our communities, and our bioregions. We create quests and games that help people heal, and in doing so build new financial, economic, and governance systems that support and network land projects across the movement. The company that builds it is ReGen Civics Labs, a Delaware C-corp (filing in progress; the venture lane's applicant, see `.ai/docs/DOMAIN-LANGUAGE.md`).

The fund side is being designed as the ReGen Network Cooperative: a member-owned cooperative in which land projects and people buy and steward land together, governed democratically by the network itself. It is not yet a legal entity and it accepts no money. Every surface that describes it reads its sentences from `shared/fund.ts` (`COOP`), and `scripts/check-fund-claims.mjs` enforces that in CI.

**Current priorities:** (1) the website, up and polished; (2) funding: the Funding Engine, grants and partners for ReGen Civics and the land projects it supports; (3) the incubator, attracting quality land projects to apply for the next season. **Stage:** active and building; incubator seasons are running and the cooperative is in design.

## Team, approach, Rye

Community of contributors. Distributed, non-hierarchical, movement-style. Rye leads and holds the vision: founder, movement builder, tool designer, with work spanning writing, fundraising, game design, community organizing, product, and spiritual ministry (Church of the Regenerative Earth); more in `~/.claude/CLAUDE.md`. The work is mixed: part software project, part community organizing infrastructure, part game design. Solutions should be practical and accessible first; technical elegance comes second.

## Tech stack

- Frontend: React 19 + TypeScript + Vite 6 + Wouter (router) + tRPC client + Tailwind 4 + shadcn/ui (Radix primitives). Backend: Node + Express + tRPC server + Drizzle ORM. Database: MySQL on Railway (DATABASE_URL in `.env`).
- Storage: Cloudflare R2 (`assets.regencivics.earth`), proxied through `/api/img` for resize + caching. Hosting: Railway (production: regencivics.earth). Email: Resend. Auth: Google OAuth + Apple OAuth + email magic link, JWT in HttpOnly cookie.
- Blockchain: Base (chain id 8453), JSON-RPC via Alchemy. Server-side reads only; writes happen via Hypha. Collaboration + code: Google Workspace, GitHub.

## Repository structure

- `client/src/`: React frontend (pages, components, hooks, lib)
- `server/`: Express + tRPC server. `server/routes/` holds tRPC routers, `server/_core/` auth/cookies/sdk, `server/lib/hypha-bridge/` the bridge module, `server/webhooks/` inbound webhook handlers
- `drizzle/`: Drizzle schema (`schema.ts`) + numbered SQL migrations. `shared/`: types and constants used by client and server. `scripts/`: one-shot operational scripts (migration runner, audits, seeds).
- `docs/`: developer reference (deployment, setup, design system, as-built maps). `docs/planning/`: specs, plans, audits, briefs, and active prompts and fixes docs.
- `archive/`: fully-shipped or superseded planning docs. Don't reference for new work.

## Conventions

- TypeScript strict-mode-ish (no implicit any, exact-optional-property-types relaxed)
- Imports use `@/...` alias for `client/src/...`, `@shared/...` for `shared/...`
- Commit messages: `type(scope): subject` + body explaining the why. No conventional-commits enforcement; match the log.
- Plain language in all docs and copy. Written for community members, not just developers.

## Core concepts (read before writing any content)

`CONTEXT_THE_TWO_GAMES.md`: **essential context on the Fund vs. Game distinction.** Read before writing anything about governance, finance, tokens, or the two-sided structure. Game side: RGVoice / $ReGen, anchored in the new Games. Fund side: RCVoice / $RCivics come from the earlier fund design, and their role in the cooperative is under review with counsel (`shared/fund.ts`, `COOP.coopTokens`). This distinction shapes all copy, posts, and design.

## Standing specs, planning docs, canonical root docs

Full annotated index: **`.ai/docs/PROJECT-INDEX.md`**. `SHIPPED_LOG.md` (root) is the rolling record of what shipped; read it first when picking up work. New docs go where `STEERING.md` section 8 says: specs, plans, audits and active `CLAUDE_CODE_PROMPT_*.md` / `FIXES_TO_MAKE_*.md` docs in `docs/planning/`, developer reference in `docs/`, never the root. Dated prompts and fixes docs move to `archive/` after a week.

Canonical docs that stay in the root (code, scripts, skills or scheduled tasks read several by root path): `CONTEXT_THE_TWO_GAMES.md`; `REGEN_GAMES_SPEC_V1.md` (single source of truth for game features); `SEASONS_HISTORY.md` + `seasons/season-N-name.md` and `SEASON_TEMPLATE.md` (living season records, updated by the `regen-seasonal-roles` skill); `AI_VISIBILITY_LOG.md`; `anastasia_canon.md` and `yeshua_canon.md`; `ReGen_Ship_Voyage_Covenant_and_Rental_Terms.md`. The `CROWDPOOL*.md` docs stay in the root while the crowdpool lane has them open.

## Database migrations

**Always use the migration runner. Do not write ad-hoc Node scripts to run SQL.**

```bash
npx tsx scripts/run-migration.ts drizzle/0101_regen_tools_library.sql   # one migration
npx tsx scripts/run-migration.ts --all       # all unapplied, in order
npx tsx scripts/run-migration.ts --status     # what's applied
```

The runner connects via DATABASE_URL, tracks applied migrations in `_migrations_applied` (idempotent), splits SQL safely, and skips already-applied files. Migration files are hand-written `drizzle/NNNN_description.sql`; `schema.ts` is the TypeScript type source, not a migration driver. `pnpm db:push` is an alias for `--all`. Do NOT run `drizzle-kit generate` / `migrate` (its journal is frozen at 0047 and would try to recreate existing tables). Full details: `drizzle/README.md`. Deeper patterns: `regen-database-sql` skill.

## Deployment (Railway)

Production is the Railway `ReGenCivics.Earth` service (regencivics.earth); the governance app (`apps/gov`) is not running: gov.regencivics.earth answers 404 (checked 2026-12-23). **Pushing to `main` deploys.** Service map, the `pnpm railway:*` scripts, and why every call pins `-s "ReGenCivics.Earth"`: **`docs/DEPLOYMENT.md`**. If deploy output ever looks wrong, run `railway status`; anything other than `Service: ReGenCivics.Earth` means re-link.

### Standard deploy flow: Claude owns this end to end, without handing steps back to Rye

1. **Test**: run the checks the change touches: `pnpm check` (typecheck), `pnpm test` (and `pnpm test:integration` when server logic changed), and `pnpm build` for anything that affects the bundle. Fix failures before proceeding; don't ship red.
2. **Migrations**: if the change adds `drizzle/NNNN_*.sql`, apply it with the migration runner (`npx tsx scripts/run-migration.ts --all`). Deploys do NOT run migrations.
3. **Ship gate**: run `/ship` per `docs/GOLDEN_RULE.md`. Never push without it.
4. **Commit + push**: commit with a `type(scope): subject` message, then push to `main`. Rye has standing authorization for Claude to push to `main` for this project; no need to ask each time.
5. **Verify the deploy automatically**: a push to `main` auto-triggers a Railway build. Immediately after pushing, poll `pnpm railway:deploys` until the newest deployment leaves `BUILDING` and confirm it reaches `SUCCESS`. If it lands `FAILED` or `CRASHED`, pull the reason with `pnpm railway:logs`, fix, and repeat.
6. **Report**: tell Rye the outcome: commit pushed, deploy status, and (if it failed) what broke and the fix.

Only pause for Rye when a step needs a human decision (a failing test that implies a design change, a risky migration, a security question). Otherwise carry the flow to a green deploy and report the result.

## Hypha

- **Bridge:** any handoff from ReGen Civics to Hypha (on-chain action on Base) MUST go through the Hypha Bridge module (`server/lib/hypha-bridge/`). Don't hand-roll redirect logic; extend the bridge with a new intent type. Full detail (11 creation routes, token contract addresses, env var names, DHO slugs, pre-fill strategies): **`.ai/docs/HYPHA-BRIDGE.md`**. Summary rule: `STEERING.md` section 6.
- **PR contributions:** the GitHub account for all Hypha PRs is **`Rieki777`** (not Rieki7). Fork: `https://github.com/Rieki777/hypha-web` (of `hypha-dao/hypha-web`). Use the `hypha-pr-workflow` skill for all Hypha PR work (CM6 web editor automation, file commits, CodeRabbit responses).

## Token model: private-first, claim bridge to public

Rule zero (the hub mints on transfer), the four absolute rules (reads use TOTAL, writes touch PRIVATE only, spend checks use PRIVATE only, one-way private -> public), the key surfaces (`db.creditPrivateTokens`, `playerProfiles.getMyTokens`, `requestClaim`, the ledger and cache columns, claim thresholds) and the token contract addresses are canonical in **`STEERING.md` section 5**. Before building any earning/spending/scoring/burning feature, read it and copy an existing `source`-tag pattern (`gratitude_received`, `harvest`, `quest_completion`, `seeds_claim`, `call_task_bounty`, `manual`, ...).

## Ship gate (MANDATORY before any "VERIFIED" or "DONE" claim)

Full protocol and rationale: `STEERING.md` section 3 + the `regen-ship-gate` skill. The three gates, from repo root:

```bash
pnpm gate                                           # gates 1 + 3, on any platform
rg -g '*.css' '<className-you-added>' client/src/   # gate 2: per new className / @keyframes
```

`pnpm gate` runs the truncation audit and the typecheck, and finds a working Python itself. Prefer it over the hand-written form (`py scripts/audit-truncation.py` on Windows, `python3 …` on the Linux cowork VM, plus `pnpm check`); on Windows `python3` is a Store stub that exits 0 without running the audit. Why the old commands here were wrong for three months: `STEERING.md` section 3. The truncation gate is the one never to skip: FUSE truncation is silent, and typecheck does not catch it.

Every `FIXES_TO_MAKE_*.md` CLAUDE CODE row needs an Evidence column (file:line, grep result, screenshot path, script output). No evidence = status stays `CODED`, never `VERIFIED`.

## UI readability gate (`pnpm ui:audit`) and its improvement loop

Any change to a screen people see gets a harness story (`harness/stories.tsx`) and passes the audit before it ships:

```bash
pnpm ui:audit <story> [<story> ...]   # no names: every story (the audit-selftest story only runs when named)
pnpm ui:audit audit-selftest          # must FAIL, once per check: proves each check still bites
git push origin HEAD:audit/<name>     # every story on GitHub, in eight parts with screenshots: use it for a full run or on a busy computer (.github/workflows/ui-audit.yml)
pnpm ui:audit:live --base http://localhost:3202 --as user|admin [--only /path]   # the running app, route by route
pnpm perf:typing --base http://localhost:3202 [--signed-in]   # each keystroke's delay with the CPU slowed 4x
pnpm perf:renders --base http://localhost:3000 [--as user|admin] [--forms]   # React renders per idle, scroll, keystroke, click; --forms types into every field
pnpm perf:live --base http://localhost:3202 [--as user|admin] [--nav]   # click, key, scroll and navigation timings
pnpm perf:pictures [--base http://localhost:3202] [/team ...]   # what each page's pictures weigh on a phone and a computer, and which are too large for their place (ADR-98)
pnpm ui:audit:up-hub-css --base http://up.localhost:3312 [--rules]   # United Planet looks the same without the hub's stylesheet (ADR-84); rerun after changing the hub's base CSS
```

Every pull request also runs the live audit, signed out, on the 26 routes in `harness/pr-routes.mjs` (`.github/workflows/live-audit.yml`, table on the run's summary page): findings fail nothing, except on a route the last run on main found clean, which is held at zero from then on.

The checks live in `harness/audit-checks.mjs`; `harness/audit.mjs` runs them on stories and `harness/audit-live.mjs` on every route of the running app (public routes from `shared/appRoutes.ts`, every Admin tab and `/admin/*` page), both at 1280 wide and as a 390-wide touch phone, in the theme the app really uses (public pages `html.dark`, admin light). They fail on: text contrast under WCAG AA (4.5:1, or 3:1 for large text) against the real background; placeholders and typed text under 4.5:1; field outlines under 3:1 (WCAG 1.4.11); targets under 44px on touch and 24px for a mouse (links inside a sentence exempt); a control with no visible keyboard focus, or a focus ring under 3:1 (WCAG 2.4.7); a link in running text marked by colour alone, or a chosen toggle, tab or chip that differs from its siblings by colour alone (WCAG 1.4.1); sideways scroll; an endless animation the compositor cannot run (a shape inside an SVG, SVG `<animate>`, a blur or drop-shadow filter, or a property other than transform, opacity or filter), which makes every keystroke on the page wait (STEERING.md section 13); words over a picture that the pixels under them make hard to read; a mark drawn by CSS that joins a control's name; text cut off by a box that hides overflow, past its edge or below a fixed height, with no ellipsis or line clamp to say so; a pinned control that another bar covers at its middle or either end; on a phone, a small pinned thing (a round button, a ring) over the page's words while someone reads down; a control inside another whose Enter or Space the outer one takes; a control placed with `position: absolute` that the hub's touch rule knocks into the flow on phones; on a narrow screen, two controls or two passages of prose that CSS shows in the opposite order to the one Tab and screen readers follow; and page errors or the error screen. Screenshots land in `harness/shots/` (gitignored); look at them too, because the numbers cannot judge hierarchy or layout. The live run writes `harness/shots/live/<as>.md`, with findings on most pages grouped as site-wide (the shared chrome). Run the live audit only against a local server on the scratch database (memory `project_regen_scratch_db`, never `.env`), signed in with a session minted from a local JWT secret. ADR-73 has the history.

**The loop. The audit improves every time something slips past it.** When a UI problem reaches Rye, a screenshot, an end-to-end run, or production without the audit catching it:

1. Fix the problem.
2. Ask why the audit missed it, and teach `harness/audit-checks.mjs` to catch that whole class of problem (a new check, a wrong exemption, a theme or state the story did not reproduce). Add a story or a `BEFORE` step for the state where it showed up (after a failed send, signed in, dark theme, mid-scroll).
3. Prove it: add the bad case to the `audit-selftest` story (beside a good one) and run it; the new check has to fail the bad case and pass the good one. A check that has never failed is unproven.
4. Write one line about the miss in the check's comment, so the next agent knows what it guards.

Misses the audit learned from so far: oklab gradients read as white; scroll-reveal sections measured at opacity 0; typed text never measured; field outlines unchecked; stories rendered without the app's `dark` class; a hidden outline's colour change counted as visible focus; tabbing from the top of the harness never reached the story; 44px applied to mouse targets buried real problems; a button wrapped in a link counted as a sentence link; phone runs without touch skipped the site's pointer-coarse sizing; nothing looked at motion, so endless main-thread animations made typing lag site-wide (2026-10-14); a backdrop laid beside the words went unseen and a gradient counted as its first colour, so the season wheel's story read white on white and /seasons measured its FALL label against the wrong green (2026-10-20); an open popover renders outside a story's root, so no story measured one, and nothing sized a list row as a target, which hid the bioregion picker's 1.7:1 Suggest button and 32px rows on phones (2026-10-21); hints not tied to their field, a disabled Save that couldn't say why, and focus dropped to the page after Cancel or Take back on Week 4's card forms (2026-10-15); a reused class wiped a panel's padding and put its words on the border (2026-10-21); nothing measured text cut off by a box that hides overflow, so the bioregion picker's realm notes ran past the popover's edge on phones and only a screenshot caught it (2026-10-21); the hub's touch rule (`pointer: coarse`, `position: relative` on every button without `.no-touch-extend`) knocked absolutely placed controls into the flow on phones, scattering United Planet's transparent Quest ring buttons off their segments and dropping its sign-in dialog's close button to the foot, and only a live 320px check caught it (2026-12-17); the theme came from a story's name, so six admin-only stories were measured dark, and the harness painted parchment behind every dark story, so the /ship pages' `text-foreground` words measured about 1:1 while the live pages read fine (2026-12-17: stories now say `theme: "light"` when the app shows them light, and dark stories sit on the body's `bg-background`); the hub clamps html and body (`overflow-x: clip`, then `hidden`), so the sideways-scroll check could never fire and content past the right edge was cut off unseen, and it, the placeholder check and the typed-text check had never had a bad case in the self-test (2026-12-17: the check now measures with the clamp lifted); a button's label ran past both its sides on phones, which nothing hides and which widens no page, so cut-off and sideways-scroll both passed, and a page that focuses a field itself was read while the ring was still fading, which reported strong rings as faint (2026-12-22). The reveal pass glided under the site's smooth scrolling and never reached the bottom of a long phone story, and the checks skip opacity 0, so Submit a Tool's whole form went unmeasured on phones (2026-12-22: the pass jumps and waits for each draw, a section that never shows is a finding, and a pinned control another bar covers is one too; reading order on narrow screens, the check listed here as next, landed the same day); words on a photo were measured against the colour behind it, so CORE's banners went live at 1.5 to 2.6:1 and /fund's opening words read 1.2:1 on phones (2026-12-23: they are measured from the screen); a pinned control was tested only at its middle, and no story opened a hand-made panel under the floating buttons (2026-12-23: both ends, and `sections-menu`); Enter and Space on a button inside a pressable card went to the card (2026-12-23: keys taken). Nothing answered `/api/img` in the harness, so /fund's and /ally's paintings never loaded and their words passed on a flat colour; words over a picture in the page's flow were measured by colour; a passage taller than the screen was never scored; a handler on a button excused it from the keys check; and nothing measured an icon that is a control's only label, so four close crosses drew cream on white at 1.16:1 (2026-12-23: `/api/img` goes to the live site, a picture that never arrives is a finding, every picture on the page counts, lines are scored one by one, Space is tried on buttons and in open windows, and an icon-only control needs 3:1). On phones the scroll ring covered words at the right edge and the back-to-top arrow covered filters and card text at the left, on live /ally and /tools, and no check looked at small pinned things over words (2026-12-23: the arrow carries the ring and shows only on the way back up, and "floating over words" reads down each phone story). A tick drawn by CSS joined the chosen chip's name, so a screen reader said "check mark 12", and only a browser run looking for the radio by name found it (2026-12-22: marks need empty alt text, `content: "✓" / ""`). A blog post's Share pill and reading ring sat in one bare pinned wrapper 100px tall, skipped as too big, so both lay over every line read past them on phones; a line-clamped excerpt's hidden lines were measured on the next card's picture; and a 4px reading bar lay between the rows checked for bars over a line (2026-12-24: floating counts pills up to a third of the screen and looks inside bare wrappers, clipped lines are skipped, and a line's edge rows are checked). /fund's phone sections bar was fixed 56px down under a 65px header that scrolls away: the header cut the tops off its buttons at rest, and once it had gone the page's words slid past above the bar; the covered check tried only a control's middle and ends, and nothing looked above a pinned bar (2026-12-24: covered tries 3px inside every edge, and "gap over words" reads down each story at every width). The admin is a full-height frame that scrolls an inner box; the covered and reading passes scrolled only the window, so they read its first screen three times, and its speed dial, a pinned wrapper with no name, was reported only as "DIV" (2026-12-25: both passes scroll the page's own scroller, and an unnamed pinned thing is named by its tag and classes).

Keep a real end-to-end pass on a local server against the scratch database for any new flow. The harness renders components with canned data; it cannot see pop-ups, browser form validation or theme overrides that only appear in the running app, and each one found there goes back into the loop above.

## Key constraints, writing, voice

- Accessibility matters: outputs must work for people outside tech circles.
- Community-first: language and tools should feel welcoming, not gatekeeping.
- Lean operations: practical and sustainable over complex and impressive.
- Regenerative values: the work should embody healing, reciprocity, long-term thinking.
- **Maximum autonomy**: Rye is holding a lot. Do as much as possible without asking; only surface tasks when there is no way to proceed without human input. Full rule: `STEERING.md` section 2.
- **Writing rules** (no em-dashes, no contrast framing, no AI word patterns, no rhetorical openers, no passive inspiration) apply to ALL user-facing copy. Canonical in **`STEERING.md` section 1** and **`~/.claude/CLAUDE.md`** (global). Voice: direct, grounded, specific. Rye's voice. The site currently sounds like Rye; keep it that way.

@docs/GOLDEN_RULE.md

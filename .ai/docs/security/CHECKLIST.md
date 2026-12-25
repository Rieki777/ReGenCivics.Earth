# CHECKLIST: Quarterly Self-Audit

The list of things to verify haven't drifted. Run quarterly + after every significant deploy.

Last full pass: 2026-04-25.
Partial re-audit: 2026-06-30 (corrections tagged inline).
Next due: 2026-07-25.

Format: each item has a status (`ok` / `open` / `n/a`) and a date of last check.

---

## Auth + sessions

- [x] `JWT_SECRET` is in Railway env, validated at startup, never logged. (2026-04-25: ok)
- [x] Cookie attributes: `httpOnly`, `secure` (prod fallback to true), `sameSite=lax`, `domain=.regencivics.earth`. (2026-04-25: ok)
- [x] `clearAllSessionCookies` clears all 3 variants on logout + before fresh sign-in. (2026-04-25: ok per commit `b767d54`)
- [x] OAuth state validation rejects `error=auth_failed` paths to prevent loop. (2026-04-25: ok per commit `cf1fb25`)
- [x] OAuth `state` signed against login CSRF. (2026-06-30: DONE — `state` is now HMAC-SHA256 signed with `JWT_SECRET` carrying a nonce + issued-at, verified constant-time with a 15-min TTL on every Google/Apple/GitHub callback. `oauth.ts:signState/verifyState`. Follow-up: browser-bound nonce cookie (blocked on Apple cross-site `form_post` + Safari SameSite=none).)
- [x] `auth.me` is publicProcedure (intentional). `auth.logout` is publicProcedure (allows recovery). (2026-04-25: ok)
- [x] Magic-link rate limit: 3 links per email per 15 minutes, keyed by a SHA-256 of the address, 429 with Retry-After, on top of 100 in ten minutes per IP (5 a minute until 2026-12-23: a room on one Wi-Fi is one IP). (2026-09-27: DONE, `server/auth.email-limit.test.ts`. See OWASP-TOP10 A07, which also records the per-IP limiter key fix.)
- [ ] Session revocation: only via cookie expiry today. No global "log out everywhere" flow. (2026-04-25: open, not blocking)
- [x] Changes made with a sign-in come from our own pages (2026-12-23, `server/_core/our-pages.ts`), and webhook-failure rate-limit buckets are Redis-backed (2026-07-01). See OWASP-TOP10 A07.

## Webhooks

- [x] Resend webhook signature verification fails closed in production. (2026-04-25: ok per commit `76dc0ab`; fails open in non-production by design)
- [x] GitHub + Riverside webhooks verify over `req.rawBody`, not a route-level `express.raw()`. (2026-06-30: FIXED double body-parse — GitHub was timing out, Riverside 401ing every delivery. `GITHUB_WEBHOOK_SECRET` is set; `RIVERSIDE_WEBHOOK_SECRET` is intentionally absent / secret-optional.)
- [x] CRON_SECRET timing-safe comparison via `timingSafeEqualStr`. (2026-04-25: ok per commit `c1dc9d8`)
- [x] x-admin-secret on `buffer.ts`, `farcaster.ts`, riverside resend-email: timing-safe. (2026-04-25: ok per commit `c1dc9d8`)
- [x] Webhook signature failure rate-limit: 5/min per IP. (2026-04-25: ok per commit `c1dc9d8`)
- [ ] Hypha-Alchemy webhook: signature verification + rate-limit. (2026-04-25: verify still ok)

## Input handling + injection

- [x] No raw SQL string concatenation. All `sql\`\`` uses `${var}` interpolation. (2026-04-25: ok per audit)
- [x] No `eval` / `new Function` / `vm.runInContext` in user-input paths. (2026-04-25: ok per repo grep)
- [x] `sanitizeInput` is the chokepoint for user content into DB. (2026-06-30: DONE — moved off hand-rolled regex to the vetted `sanitize-html` library (strict no-tags allowlist), and coverage widened beyond forum to profiles (`players.ts`) and direct messages (`messages.ts`). Campaign/features/gratitude/agreements/claims already covered. `sanitizeRichText` added for future markdown-safe surfaces.)
- [x] `sanitizeForClient` + URL allowlist (http/https/mailto) on markdown render. (2026-04-25: ok)
- [x] Contribution and cancellation emails escape every interpolated value (`textForEmail`, `shared/htmlText.ts`); `notifyOwner` escapes title and content. (2026-09-24: DONE, pinned by `server/campaign-security.test.ts` section 6.)

## Campaigns + project stewards

- [x] One steward gate for campaign tools: `server/lib/project-steward.ts`. No inline `campaign.userId` owner checks remain in `server/routes/campaigns.ts`. (2026-09-24: DONE)
- [x] Campaign status moves follow `shared/campaignStatus.ts`; owners cannot publish, complete, fund or reject. (2026-09-24: DONE, `shared/campaignStatus.test.ts` + `server/campaign-security.test.ts`)
- [x] `campaigns.create` requires an approved application the caller applied for or stewards (admins exempt); the shared "222" password procedure is removed. (2026-09-24: DONE)
- [x] `applicantsForCampaign.list` scoped to the caller's own approved or active applications for non-admins. (2026-09-24: DONE)
- [x] Children of unpublished campaigns (needs, partner links, activity, updates, images, contributions) read `[]` to non-stewards. (2026-09-24: DONE)
- [x] `orgClaims.approve` checks for a conflicting steward before it approves, so a refused approval grants nothing. (2026-09-24: DONE, `server/campaign-security.test.ts` section 7)
- [x] Public `campaigns.getContributions` is an allowlist (`PUBLIC_CONTRIBUTION_FIELDS`) and shows visitors only standing offers; no `ownerNotes` or `userId`. (2026-09-24: DONE)
- [x] Nobody can follow (account or email) a campaign they cannot see; unpublished campaigns never notify followers. (2026-09-24: DONE)
- [x] Sign-in emails have their own hourly send budget, separate from notice and list mail. (2026-09-24: DONE, `server/campaign-notification-prefs.test.ts`)
- [x] Money routes: stewards add, only admins verify, only verified (and example-on-example) rows reach the public; readiness ticks and Returned are steward-only; `submitContribution` sets an offer's value from the need and refuses money while `crowdpool.rails.accept_money` is off. (2026-09-25: DONE, `server/money-routes.test.ts`, `server/give-lend.test.ts`, `server/readiness-ticks.test.ts`)
- [x] The loan route switch (`crowdpool.rails.loan_routes`) keeps Steward routes out of verification, every public read and the nightly fetch while it is off; one partner page counts and shows once. (2026-09-25: DONE, `server/money-routes.test.ts`; OWASP-TOP10 A01)
- [x] Crawler prose goes into the served shell through function replacements only, so `$'`, `` $` `` and `$&` in people's text print as text. (2026-09-25: DONE, `server/vite-meta.test.ts`; OWASP-TOP10 A03)
- [x] `/api/og` keys cards by a parsed whole-number id and caps its in-memory cache. (2026-09-25: DONE, `server/og-campaign.test.ts`; OWASP-TOP10 A04)
- [ ] Production audit before the deploy: land_project org claims with status approved whose application's `stewardUserId` is NULL or a different user. Reject any that were never meant to be granted. (2026-09-24: OPEN, main session)

## CSP + security headers

- [x] CSP `default-src 'self'`. (2026-04-25: ok)
- [x] CSP `connect-src` is an explicit allowlist (not `https:` blanket). (2026-04-25: ok per commit `c1dc9d8`)
- [x] HSTS, X-Content-Type-Options, X-Frame-Options, Referrer-Policy all set. (2026-04-25: ok)
- [x] Cross-Origin-Opener-Policy: `same-origin-allow-popups`. (2026-04-25: ok)
- [ ] `script-src 'unsafe-inline'` migration to nonce-only. (2026-04-25: open, tracked in CSP_NONCE_MIGRATION_PLAN)
- [ ] `style-src 'unsafe-inline'` migration. Lower priority (inline styles can't execute code). (2026-04-25: open)

## Supply chain

- [x] `pnpm install --frozen-lockfile` on Railway deploy. (2026-04-25: ok per `vercel.json` and Railway config)
- [x] `.npmrc` with `ignore-scripts=true` blocks postinstall scripts. (2026-04-25: ok, added Day 3 of `.ai/` adoption)
- [x] `.npmrc` with `engine-strict=true` enforces Node version at install. (2026-04-25: ok)
- [x] `pnpm audit` in CI, as a report that fails nothing. (2026-12-25: nothing found in production's packages)
- [x] Dependabot for weekly updates. Its security alerts are still off: a repository setting for the owner. (2026-12-25)
- [ ] `pnpm-workspace.yaml` `minimumReleaseAge` (delay package updates). (2026-04-25: open, considered but not adopted)

## Logging + monitoring

- [x] Sentry on client (`VITE_SENTRY_DSN`). (2026-04-25: ok)
- [x] Server logs to Railway log stream. (2026-04-25: ok)
- [x] No PII in logs (verified by repo grep for console.log + email/token patterns). (2026-04-25: ok)
- [ ] Structured server-side logging (JSON, log levels). (2026-04-25: open)
- [ ] Anomaly alerts (login failures, rate limit trips, webhook failures). (2026-04-25: open)
- [x] Cost circuit-breaker for LLM calls: daily ceilings on calls, estimated tokens and pictures. (2026-12-23: ok, `server/_core/llm.ts`, `server/_core/imageGeneration.ts`)

## SSRF + outbound HTTP

- [x] Server fetches: known-domain endpoints only. (2026-04-25: ok)
- [x] Link-preview fetcher (`server/lib/linkPreview.ts`) reads the user-supplied URL with a small reader of our own: the head only, a size cap, five seconds, 500 cards kept. (2026-12-25: DONE, `server/link-preview.test.ts`)
- [x] URL block-list for private/loopback addresses on link-preview: `assertSafeExternalUrl` on the first address and on each of at most three redirects. (2026-12-25: DONE)
- [x] YouTube transcript fetcher hardcoded to `youtube.com`. (2026-04-25: ok per `server/lib/videoSummary.ts`)
- [x] Money route hydration fetches steward-supplied URLs only after admin verification, on an exact per-partner host allowlist, with manual redirects and one on-host hop. (2026-09-25: DONE, `server/lib/partner-links.ts`, `server/partner-hydration.test.ts`; OWASP-TOP10 A10)

## AI / LLM

- [x] System prompts contain no secrets. (2026-04-25: ok)
- [x] LLM output rendered through same sanitizer as user content. (2026-04-25: ok)
- [x] Bot replies include provenance line. (2026-04-25: ok)
- [x] Per-feature rate limits on LLM calls. (2026-09-02: ok per `server/lib/videoSummary.ts` + `server/lib/regenGuide.ts` + `email.draftWithAgent` 20/hour)
- [ ] Pre-filter user input for prompt injection patterns. (2026-04-25: open, deferred until first observed exploit)
- [ ] Cost circuit-breaker. (2026-04-25: open)
- [ ] Quarterly system prompt review. (next: 2026-07-25)

## Privy auth migration cleanup

- [x] Privy stub files removed from main site. (2026-04-25: ok per commit `657f230`)
- [x] `ENV.authProvider` field removed. (2026-04-25: ok)
- [x] Database columns kept for data preservation. (2026-04-25: ok)
- [ ] `apps/gov/` Privy auth: still in use. Document its threat model + rotation procedures separately. (2026-04-25: open, not blocking)

## Cowork-specific

- [x] FUSE truncation audit script (`audit-truncation.py`) is run before every commit. (2026-04-25: ok)
- [x] Plumbing-style git commit pattern documented in `cowork-vm-quirks.md` for stuck `.git/index.lock`. (2026-04-25: ok)
- [x] Cowork agents follow `verify-on-production` protocol for load-bearing changes. (2026-04-25: ok per working-style memory)

## Documentation freshness

- [ ] Quarterly review: read every file in `.ai/docs/security/` end to end. (next: 2026-07-25)
- [ ] After every security-related commit: append to relevant doc. (ongoing)
- [ ] Update PRINCIPLES if a new posture rule emerges. (ongoing)
- [ ] OPS-PLAYBOOK incident entries: append for every prod incident. (ongoing)

---

## How to use this checklist

When running quarterly: go through each `[x]` and confirm still true. Date the line. If anything moved to `open`, add a note + a follow-up task.

When in doubt about an `open` item: surface in an AskUserQuestion with the trade-off framed clearly.

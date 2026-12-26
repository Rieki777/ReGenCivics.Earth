/**
 * Sentry, set up once the page is up (main.tsx loads this module lazily).
 *
 * Named imports, not `import("@sentry/react")` used as a whole: Rollup can
 * only drop the parts of a package nobody names, and the namespace form kept
 * Session Replay, Feedback and the rest of the SDK in the chunk, about 157 KB
 * compressed for the two functions used here (2026-12-17, ADR-83).
 */
import { browserTracingIntegration, captureException, init } from "@sentry/react";
import { readCookieChoice } from "@/lib/cookieChoice";
import { sentryPrivacyOptions } from "@/lib/sentryScrub";

/** `early` is what broke before this module was here (main.tsx kept it). */
export function startSentry(dsn: string, environment: string, early: readonly unknown[] = []): void {
  init({
    dsn,
    sampleRate: 1.0,
    // How long pages take, for one visit in ten, and only after a yes to
    // cookies, as with the page speed AnalyticsLoader reports. What breaks is
    // always reported: that is how it gets repaired.
    tracesSampler: () => (readCookieChoice() === "accepted" ? 0.1 : 0),
    environment,
    integrations: [browserTracingIntegration()],
    // No URL fragment ever reaches Sentry: the offer status link keeps a
    // private token there (client/src/lib/sentryScrub.ts).
    ...sentryPrivacyOptions(),
  });
  for (const failure of early) captureException(failure);
}

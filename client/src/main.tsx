import { dictationListening, hasUnsentWords, registerUnsentWords, watchTypedWords, writingFieldFocused } from "@/lib/unsentWords";
import { UPDATE_READY_EVENT } from "@/components/serviceWorkerReload";

// What someone types, pastes or chooses from here on, so no reload throws it
// away: the update rule in ServiceWorkerRegister and the reload below both ask.
watchTypedWords();

// ── Stale-chunk reload ──────────────────────────────────────────────────────
// After a deploy, users with cached HTML try to load JS chunks that no longer
// exist. Vite fires "vite:preloadError" for lazy-loaded routes. We catch it
// and do a single hard reload so the browser fetches the fresh HTML + chunks.
//
// Unless someone is writing. Then nothing reloads: the page offers the
// refresh button, and the import is left to fail as it would, with no
// preventDefault (that made it resolve to undefined, which React.lazy turned
// into an error the page's boundary showed in place of the field). A lazy
// piece inside a page sits in a PieceBoundary, which says the piece needs the
// new version and leaves the rest of the page, the field included, alone.
window.addEventListener("vite:preloadError", (e: Event) => {
  if (writingFieldFocused() || dictationListening() || hasUnsentWords()) {
    window.dispatchEvent(new Event(UPDATE_READY_EVENT));
    return;
  }
  const key = "vite-chunk-reload";
  if (!sessionStorage.getItem(key)) {
    sessionStorage.setItem(key, "1");
    window.location.reload();
  }
  e.preventDefault();           // suppress the uncaught error in Sentry
});
// Clear the flag on successful page loads so future deploys also auto-reload
window.addEventListener("load", () => sessionStorage.removeItem("vite-chunk-reload"), { once: true });

// ── Global broken-image guard ───────────────────────────────────────────────
// Some legacy R2 (assets.regencivics.earth) URLs 404. Rather than render a
// broken-image box, catch image load errors at the window capture phase (the
// `error` event does not bubble, so capture is required) and replace the
// broken element with a quiet on-brand block. Runs once, covers every <img>
// on every page without touching call sites. data-no-img-fallback opts out.
window.addEventListener(
  "error",
  (e: Event) => {
    const t = e.target as HTMLElement | null;
    if (!(t instanceof HTMLImageElement)) return;
    if (t.dataset.imgFallbackApplied || t.hasAttribute("data-no-img-fallback")) return;
    t.dataset.imgFallbackApplied = "1";
    // Stop the broken-image glyph and show a soft forest gradient at the
    // element's existing layout size. Keeps alt text for assistive tech.
    t.removeAttribute("src");
    t.srcset = "";
    t.style.background = "linear-gradient(135deg, #16291d, #1a472a)";
    t.style.objectFit = "cover";
  },
  true,
);

// Sentry is deferred until after page load, it's non-essential for rendering.
// Initialises on whichever happens first: page `load`, first user interaction
// (pointerdown / keydown), or a 10s safety-net timer for PWA installs and
// aggressive battery savers that can suppress the load event on mobile.
if (import.meta.env.VITE_SENTRY_DSN) {
  let sentryLoaded = false;
  const initSentry = () => {
    if (sentryLoaded) return;
    sentryLoaded = true;
    import("@/lib/sentryInit").then(({ startSentry }) => {
      startSentry(import.meta.env.VITE_SENTRY_DSN, import.meta.env.MODE);
    });
  };
  window.addEventListener("load", initSentry, { once: true });
  window.addEventListener("pointerdown", initSentry, { once: true, passive: true });
  window.addEventListener("keydown", initSentry, { once: true });
  setTimeout(initSentry, 10_000);
}
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { UNAUTHED_ERR_MSG } from '@shared/const';
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { httpBatchLink, httpLink, splitLink, TRPCClientError } from "@trpc/client";
import { createRoot } from "react-dom/client";
import superjson from "superjson";
import App from "./App";
import { ServiceWorkerRegister } from "./components/ServiceWorkerRegister";
import { getLoginUrl } from "./const";
import { LanguageProvider } from "@/contexts/LanguageContext";
import { GoogleTranslateProvider } from "@/components/GoogleTranslate";
import "./index.css";
// The home page's path cards. With the site's stylesheet, not Home's chunk:
// the server draws those cards before the app loads (ADR-89), and only the
// main stylesheet is there by then. About 2.4 KB compressed.
import "@/components/PathCardImage.css";
import { getCsrfToken } from "@/hooks/useCsrfToken";


const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Keep data fresh for 60s, prevents redundant refetches on tab switch / navigation
      staleTime: 60_000,
      // Keep unused query data in cache for 5 minutes
      gcTime: 5 * 60_000,
      // Don't retry on 4xx errors (auth failures, not-found), only on network errors
      retry: (failureCount, error: unknown) => {
        if (error instanceof Error && error.message.includes("UNAUTHORIZED")) return false;
        if (error instanceof Error && error.message.includes("FORBIDDEN")) return false;
        if (error instanceof Error && error.message.includes("NOT_FOUND")) return false;
        return failureCount < 2;
      },
    },
    mutations: {
      onError: (error: any) => {
        if (error?.data?.code === 'TOO_MANY_REQUESTS') {
          // Extract time remaining from error message if possible
          const match = error?.message?.match(/(\d+) minute/);
          const minutes = match ? match[1] : 'a few';
          toast.error(`The garden needs a moment to breathe. Try again in about ${minutes} minute${minutes !== '1' ? 's' : ''}.`, {
            duration: 8000,
            icon: '🌱',
          });
        }
      },
    },
  },
});

// A save or an upload on its way to the server is unsent work: a reload now
// would cut it off (lib/unsentWords.ts). Uploads go through tRPC mutations.
// One that failed and is waiting to try again is not: a background write
// that retries for ever (the referral note) would hold the tab for good.
registerUnsentWords(() => queryClient.isMutating({ predicate: (m) => m.state.failureCount === 0 }) > 0);

const redirectToLoginIfUnauthorized = (error: unknown) => {
  if (!(error instanceof TRPCClientError)) return;
  if (typeof window === "undefined") return;

  const isUnauthorized = error.message === UNAUTHED_ERR_MSG;

  if (!isUnauthorized) return;

  // Save current path so we can return after login. We pass it to the server
  // as a `returnTo` query param (primary) and also stash it in sessionStorage
  // (fallback). iPhone Safari's ITP can clear sessionStorage across the OAuth
  // hop, so the server-side state param is the reliable path home.
  const currentPath = window.location.pathname + window.location.search;
  const hasReturn =
    currentPath && currentPath !== "/" && !currentPath.startsWith("/login");
  if (hasReturn) {
    sessionStorage.setItem("returnTo", currentPath);
  }

  window.location.href = getLoginUrl(hasReturn ? currentPath : undefined);
};

queryClient.getQueryCache().subscribe(event => {
  if (event.type === "updated" && event.action.type === "error") {
    const error = event.query.state.error;
    redirectToLoginIfUnauthorized(error);
    console.error("[API Query Error]", error);
  }
});

queryClient.getMutationCache().subscribe(event => {
  if (event.type === "updated" && event.action.type === "error") {
    const error = event.mutation.state.error;
    redirectToLoginIfUnauthorized(error);
    console.error("[API Mutation Error]", error);
  }
});

function trpcFetch(input: RequestInfo | URL, init?: RequestInit) {
  const csrfToken = getCsrfToken();
  const headers = new Headers(init?.headers as HeadersInit | undefined);
  if (csrfToken) {
    headers.set("x-csrf-token", csrfToken);
  }
  return globalThis.fetch(input, {
    ...(init ?? {}),
    credentials: "include",
    headers,
  });
}

// A query that passes `trpc: { context: { skipBatch: true } }` goes on its
// own. A batch answers when its slowest member does, and events.list (which
// runs the catalog sync) takes seconds; the live-pause flag riding with it
// left /schedule showing calendar buttons for a paused series until then.
//
// Uploads always go alone: the server reads a body over 2mb only on the exact
// path /api/trpc/files.upload (server/_core/upload-body.ts), and a batch would
// put a second procedure's name in the URL.
const trpcClient = trpc.createClient({
  links: [
    splitLink({
      condition: (op) => op.context.skipBatch === true || op.path === "files.upload",
      true: httpLink({ url: "/api/trpc", transformer: superjson, fetch: trpcFetch }),
      false: httpBatchLink({ url: "/api/trpc", transformer: superjson, fetch: trpcFetch }),
    }),
  ],
});

// ── Crawler prose cleanup ───────────────────────────────────────────────────
// The server injects an off-screen, aria-hidden copy of each key page's prose
// before #root so no-JS crawlers get real content (server/_core/crawler-content.ts,
// scripts/prerender-blog.mjs). Once React mounts, the visible page carries the
// same content with its own <h1>, so the injected copy is a duplicate h1 and a
// duplicate heading outline in the DOM. Drop it here: the initial HTML that
// bots fetch is unchanged, and humans (and DOM-based a11y audits) see one outline.
for (const id of ["__crawler_content__", "__prerendered_blog_post__"]) {
  document.getElementById(id)?.remove();
}

// Error recovery for installed PWA users: if React fails to mount,
// clear caches and reload so they don't get stuck on a broken screen.
try {
  createRoot(document.getElementById("root")!).render(
    <trpc.Provider client={trpcClient} queryClient={queryClient}>
      <QueryClientProvider client={queryClient}>
        <GoogleTranslateProvider>
          <LanguageProvider>
            <App />
            <ServiceWorkerRegister />
          </LanguageProvider>
        </GoogleTranslateProvider>
      </QueryClientProvider>
    </trpc.Provider>
  );
// ── Service Worker lifecycle ────────────────────────────────────────────────
// Reloads live in ServiceWorkerRegister. This block only checks for updates
// and drops caches that an older worker left behind. A controllerchange
// listener here reloaded every fresh visit: skipWaiting + clientsClaim fires
// that event on the first install, about 17s after the page opens.
if ('serviceWorker' in navigator) {
  // Proactive update checks: 30s after load, then every 10 minutes.
  // Without this, the browser only checks on navigation or every ~24h,
  // so deployed fixes can take a full day to reach open tabs.
  navigator.serviceWorker.ready.then((registration) => {
    setTimeout(() => registration.update().catch(() => {}), 30_000);
    setInterval(() => registration.update().catch(() => {}), 10 * 60_000);
  });

  // Nuke stale runtime caches from old SW configs (renamed across versions).
  // These one-shot deletes run once per user then become no-ops.
  // images-v2 was poisoned by CloudFront 503s before we added cacheableResponse;
  // explicitly nuking it on next load ensures users see fresh fetches.
  if ('caches' in window) {
    caches.delete('images');     // pre-v2 name
    caches.delete('images-v2');  // poisoned by 5xx, replaced by images-v3
  }
}

} catch (err) {
  const root = document.getElementById("root");
  if (root) {
    root.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:center;min-height:100vh;background:#0d2818;color:#e0e0e0;font-family:system-ui,sans-serif;text-align:center;padding:2rem;">
        <div>
          <h1 style="font-size:1.25rem;margin-bottom:0.5rem;">Something went wrong</h1>
          <p style="opacity:0.7;">Clearing cache and reloading...</p>
        </div>
      </div>
    `;
  }
  // Unregister service workers AND clear all caches to break out of stale SW loop
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.getRegistrations().then((regs) =>
      Promise.all(regs.map((r) => r.unregister()))
    );
  }
  if ("caches" in window) {
    caches.keys().then((names) => Promise.all(names.map((n) => caches.delete(n))));
  }
  setTimeout(() => window.location.reload(), 2000);
}

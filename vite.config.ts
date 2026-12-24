import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import path from "node:path";
import { defineConfig, type UserConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";
import { manualChunk } from "./scripts/vendorChunks";
import { precacheList } from "./scripts/precacheList";

// What the service worker downloads ahead of time: read scripts/precacheList.ts.
const precache = precacheList();

export default defineConfig(({ mode }): UserConfig => ({
  plugins: [
    react(),
    tailwindcss(),
    precache.plugin,
    // VitePWA generates sw.js at build time — do not create a manual public/sw.js
    VitePWA({
      registerType: "autoUpdate",
      // ServiceWorkerRegister calls navigator.serviceWorker.register("/sw.js")
      // and decides whether to reload. Leave this false: the default "auto"
      // injects registerSW.js, which reloads as soon as a new worker activates
      // and would skip the week-board hold. skipWaiting and clientsClaim stay
      // explicit below; the plugin only sets them itself when injectRegister
      // is "auto" or null.
      injectRegister: false,
      strategies: "generateSW",
      workbox: {
        // Web push lives in an isolated hand-written file that the generated
        // SW merely imports — push logic stays structurally separate from
        // Workbox's caching (the part that caused a past outage). Bump the
        // filename when its logic changes (imported scripts cache with the SW).
        importScripts: ["push-sw-v1.js"],
        // 5 MB limit to accommodate large vendor JS chunks
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        // Code only, and only what makes the next page quicker: the entry and
        // the pages listed in scripts/precacheList.ts (ADR-92). Pictures and
        // fonts are kept by the runtime caches below once a page has shown
        // them; precaching all of them cost every new visitor 93 MB.
        // HTML is never precached, so navigations always hit the network and
        // pick up the per-request CSP nonce. Caching HTML in the SW would
        // serve a stale body whose embedded nonce no longer matches the live
        // CSP header, and every inline script would be blocked.
        globPatterns: ["assets/**/*.{js,css}"],
        manifestTransforms: [precache.manifestTransform],
        // HTML is excluded from precache, so navigateFallback MUST be false.
        // Without this, Workbox generates a NavigationRoute that tries to
        // serve index.html from precache — which doesn't exist — causing
        // stale asset cache poisoning when old SW precache entries linger.
        navigateFallback: null,
        // Deletes precache caches left by older Workbox versions. Files that an
        // older worker of this Workbox version precached and this one doesn't
        // list are deleted by Workbox itself when this worker activates: that
        // is how a returning visitor gets the old 93 MB back.
        cleanupOutdatedCaches: true,
        // skipWaiting + clientsClaim: new SW activates immediately on install.
        // ServiceWorkerRegister owns the reload and skips the first claim, so
        // a brand-new visit is not refreshed out from under the form.
        skipWaiting: true,
        clientsClaim: true,
        runtimeCaching: [
          {
            // Auth, session, SSE, and mutation endpoints must never be served
            // from cache. iOS can get stuck in a stale logged-in/out state if
            // NetworkFirst caches a session response. NetworkOnly bypasses the
            // cache entirely for these sensitive paths.
            urlPattern: /\/api\/(trpc|csrf-token|oauth|auth|sse)/,
            handler: "NetworkOnly",
          },
          {
            // Genuinely read-only, public API responses (blog posts, public
            // maps, etc.) can use NetworkFirst with a short timeout.
            urlPattern: /\/api\/(?!trpc|csrf-token|oauth|auth|sse)/,
            handler: "NetworkFirst",
            options: {
              cacheName: "api-public-cache",
              networkTimeoutSeconds: 10,
              cacheableResponse: { statuses: [200] },
            },
          },
          {
            // Our own pictures, once a page has shown them. People's own photos
            // (uploads/ and campaigns/ in our storage) stay out: the server
            // keeps those a day, and one that is taken down should leave with it.
            urlPattern: ({ url, sameOrigin }) =>
              sameOrigin &&
              /\.(png|jpg|jpeg|webp|svg)$/.test(url.href) &&
              !/^\/img\/\d+\/(?:.*\/)?(?:uploads|campaigns)\//.test(url.pathname),
            handler: "StaleWhileRevalidate",
            options: {
              // Bumped from images-v2 to invalidate any poisoned-by-503
              // entries from the prior cache. Old caches expire on the
              // next SW activation thanks to cleanupOutdatedCaches above.
              cacheName: "images-v3",
              expiration: {
                maxEntries: 200,
                maxAgeSeconds: 7 * 24 * 60 * 60, // 7 days
              },
              // Whole answers only. Without this, a CloudFront 503 (or any
              // 5xx) gets cached and the SW serves the broken response
              // indefinitely. A redirect to another site arrives as status 0:
              // /img sends one to the untouched file when it can't make a
              // picture (ADR-95), and the next visit should ask again.
              cacheableResponse: {
                statuses: [200],
              },
            },
          },
          {
            urlPattern: /\.(woff2|woff|ttf)$/,
            handler: "CacheFirst",
            options: {
              cacheName: "fonts",
              expiration: {
                maxAgeSeconds: 365 * 24 * 60 * 60,
              },
            },
          },
        ],
      },
      manifest: false,
    }),
  ],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "client", "src"),
      "@shared": path.resolve(import.meta.dirname, "shared"),
      "@assets": path.resolve(import.meta.dirname, "attached_assets"),
    },
  },
  envDir: path.resolve(import.meta.dirname),
  root: path.resolve(import.meta.dirname, "client"),
  publicDir: path.resolve(import.meta.dirname, "client", "public"),
  build: {
    outDir: path.resolve(import.meta.dirname, "dist/public"),
    emptyOutDir: true,
    minify: "esbuild",
    target: "es2020",
    cssMinify: true,
    reportCompressedSize: false,
    // Ensure <link rel="modulepreload"> is injected for all entry chunks (polyfill for Safari < 17)
    modulePreload: { polyfill: true },
    rollupOptions: {
      output: {
        // react-vendor (React only) and icons; everything else is Vite's
        // automatic splitting. Read scripts/vendorChunks.ts before changing
        // this: a hand-made split once crashed production with a circular
        // chunk graph, and a loose match put 1 MB on every page's first load.
        manualChunks: manualChunk,
      },
    },
  },
  // Drop console.log / debugger statements in production builds
  esbuild: mode === "production" ? { drop: ["console", "debugger"] } : undefined,
  server: {
    host: true,
    allowedHosts: ["localhost", "127.0.0.1"],
  },
}));

/**
 * Vite config for the UI harness. Separate from the app's vite.config.ts on
 * purpose: no proxy, no CSP headers, no auth, no server. Just the components.
 *
 * Run it with `pnpm ui:harness` (dev server) or `pnpm ui:shots` (screenshots).
 */
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "path";

const here = import.meta.dirname;

/**
 * /api/img is the app server's picture proxy (server/routes/global.ts), and
 * the harness has no server. Nothing answered it, so every backdrop that comes
 * through it (/fund's, /ally's) was missing, the words on it were measured
 * against a flat colour, and they passed (review of PR 283, 2026-12-23). The
 * live site's proxy returns the same picture visitors get.
 *
 * So these pictures need the network. Offline, each one is reported as a
 * missing picture (audit-checks.mjs, watchPictures) with the browser's
 * network error, which is the cue: the redirect and that report came
 * together, so an offline run says why instead of passing on flat colour.
 */
const livePictures: Plugin = {
  name: "harness-live-pictures",
  configureServer(server) {
    server.middlewares.use((req, res, next) => {
      if (!req.url || !/^\/api\/img(\?|$)/.test(req.url)) return next();
      res.statusCode = 302;
      res.setHeader("Location", `https://regencivics.earth${req.url}`);
      res.end();
    });
  },
};

export default defineConfig({
  root: here,
  plugins: [livePictures, react(), tailwindcss()],
  resolve: {
    // Array form because order matters: the trpc stub has to win over the
    // broader "@" alias, and Vite takes the first matching prefix.
    alias: [
      { find: "@/lib/trpc", replacement: path.resolve(here, "trpc-stub.tsx") },
      { find: "@shared", replacement: path.resolve(here, "..", "shared") },
      { find: "@", replacement: path.resolve(here, "..", "client", "src") },
    ],
  },
  // Serve the app's real static assets so self-hosted fonts and images
  // resolve; otherwise everything silently falls back to system fonts.
  publicDir: path.resolve(here, "..", "client", "public"),
  // HARNESS_PORT lets two worktrees audit at once; 5199 stays the default.
  server: { port: Number(process.env.HARNESS_PORT) || 5199, strictPort: true },
  // The harness is a dev tool. Nothing here is ever built for production.
  build: { outDir: path.resolve(here, ".out") },
});

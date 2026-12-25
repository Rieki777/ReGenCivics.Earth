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
import { originalUrl, ownPath, readPictureAddress } from "../shared/pictureAddress";

const here = import.meta.dirname;

/**
 * /img and the older /api/img are the app server's pictures
 * (server/lib/pictures.ts), and the harness has no server. Nothing answered it, so every backdrop that comes
 * through it (/fund's, /ally's) was missing, the words on it were measured
 * against a flat colour, and they passed (review of PR 283, 2026-12-23). The
 * live site returns the same picture visitors get. Both kinds are asked for at
 * its older address, which works whichever version is live. One of the site's
 * own (/img/480/~/images/..., ADR-98) is the file in client/public, whole.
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
      // The self-test's picture that never answers: the request stays open.
      if (req.url === "/__audit/never-answers.webp") return;
      const asked = readPictureAddress((req.url ?? "").split("?")[0]!);
      const live = (path: string) => `https://regencivics.earth${path}`;
      const address = !asked
        ? /^\/api\/img(\?|$)/.test(req.url ?? "") && live(req.url!)
        : "file" in asked
          ? ownPath(asked.file)
          : live(`/api/img?${new URLSearchParams({ url: originalUrl(asked.key), w: String(asked.width) })}`);
      if (!address) return next();
      res.statusCode = 302;
      res.setHeader("Location", address);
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

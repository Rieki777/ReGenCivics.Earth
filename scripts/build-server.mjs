/**
 * Bundles the server into dist/index.js (part of `pnpm build`).
 *
 * The server draws the first view of the home page and /fund from the app's
 * own components (ADR-89), and those load other pages on hover or on tap. The
 * server never does either, but a plain bundle followed every import() and
 * carried 19 whole pages: 7.2 MB instead of 4.4, every library they use loaded
 * at start, and one stylesheet among them would have stopped the server from
 * starting. So import() inside client code is left as it is written. The
 * server's own import()s are bundled as before.
 */
import { build } from "esbuild";

await build({
  entryPoints: ["server/_core/index.ts"],
  platform: "node",
  packages: "external",
  bundle: true,
  format: "esm",
  outdir: "dist",
  logLevel: "info",
  plugins: [
    {
      name: "client-pages-stay-in-the-client",
      setup(b) {
        b.onResolve({ filter: /.*/ }, (args) =>
          args.kind === "dynamic-import" && /[\\/]client[\\/]src[\\/]/.test(args.importer)
            ? { path: args.path, external: true }
            : undefined,
        );
      },
    },
  ],
});

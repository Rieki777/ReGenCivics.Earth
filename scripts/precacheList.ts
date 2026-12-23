/**
 * What the service worker downloads ahead of time (its precache), ADR-90.
 *
 * Until 2026-12-23 the worker precached every script, stylesheet, picture and
 * font in the build: 763 files, 93 MB of pictures and about 3 MB of code,
 * fetched by every new visitor's phone once the page was up. None of it made
 * the site work offline, because HTML is never stored (vite.config.ts says
 * why), and most of it was pictures the visitor never saw: ship and role
 * photos, map art, a voice model. On a phone abroad that is roaming data.
 *
 * Now it keeps code only, and only what makes the next page quicker:
 *
 * 1. The script and stylesheet every page loads (the entry and what it
 *    imports). The first page has just fetched them, so the worker copies them
 *    from the browser's cache without using the network.
 * 2. The pages a visitor reaches from the header's four paths and the phone's
 *    tab bar (`PRECACHE_PAGES`), with the code each one imports.
 *
 * Pictures and fonts are kept by the runtime caches in vite.config.ts once a
 * page has shown them. Admin pages are never kept: the build fails if a page
 * on the list pulls one in. When a worker with this list replaces one with the
 * old list, Workbox deletes every precached file the new list doesn't name,
 * so a returning visitor gets the space back on their next visit.
 *
 * `scripts/check-precache.mjs` checks the built list in CI, and
 * `scripts/check-sw-upgrade.mjs` installs the old worker in a real browser,
 * swaps in the new build at the same address and checks the upgrade.
 */
import type { Plugin, Rollup } from "vite";

/**
 * Files in client/src/pages whose code the worker keeps. The header's four
 * paths (Fund, Land, Ally, Play), the pages in the phone tab bar's default
 * slots (useSmartNav.ts: Quest, Opportunity, LOI, Seasons, Community, Apply,
 * Connect) and the home page. Adding a page here costs every new visitor its
 * code, about 10 to 80 KB compressed each.
 */
export const PRECACHE_PAGES = [
  "Home",
  "Fund",
  "Land",
  "Ally",
  "Play",
  "Quest",
  "Opportunity",
  "LOI",
  "Seasons",
  "Community",
  "Apply",
  "Connect",
] as const;

/** The admin pages. None of their code may reach the precache. */
const ADMIN_PAGE = /\/client\/src\/pages\/Admin[^/]*\.tsx$/;
/**
 * The admin panels those pages load on open. A few small pieces of
 * components/admin load on every page (AdminAuthGate in App.tsx) or inside a
 * visitor's page (the dictation button), so the folder alone is no test: a
 * chunk that starts at one of its files is.
 */
const ADMIN_PANEL = /\/client\/src\/components\/admin\//;

const slashes = (id: string) => id.replace(/\\/g, "/");

/**
 * The file names, relative to dist/public, of the chunks and stylesheets to
 * precache: every entry chunk and every listed page's chunk, each followed
 * through its static imports. Throws when a listed page has no chunk (renamed
 * or no longer lazy) or when admin code would be kept.
 */
export function precacheFiles(bundle: Rollup.OutputBundle, pages: readonly string[]): Set<string> {
  const chunks = Object.values(bundle).filter((o): o is Rollup.OutputChunk => o.type === "chunk");
  const byFile = new Map(chunks.map((c) => [c.fileName, c]));
  const pageOf = (c: Rollup.OutputChunk) => {
    const m = c.facadeModuleId && /\/client\/src\/pages\/([^/]+)\.tsx$/.exec(slashes(c.facadeModuleId));
    return m ? m[1] : null;
  };

  const roots = chunks.filter((c) => c.isEntry);
  if (roots.length === 0) throw new Error("precache: the build has no entry chunk");
  for (const page of pages) {
    const chunk = chunks.find((c) => c.isDynamicEntry && pageOf(c) === page);
    if (!chunk) {
      throw new Error(`precache: no chunk for client/src/pages/${page}.tsx. Was it renamed, or is it no longer a lazy page? Update PRECACHE_PAGES in scripts/precacheList.ts.`);
    }
    roots.push(chunk);
  }

  const keep = new Set<string>();
  const walk = (chunk: Rollup.OutputChunk) => {
    if (keep.has(chunk.fileName)) return;
    const facade = chunk.isDynamicEntry && chunk.facadeModuleId ? slashes(chunk.facadeModuleId) : "";
    const admin = chunk.moduleIds.map(slashes).find((id) => ADMIN_PAGE.test(id)) ?? (ADMIN_PANEL.test(facade) ? facade : undefined);
    if (admin) {
      throw new Error(`precache: ${chunk.fileName} holds admin code (${admin}), which a visitor's phone must never download ahead of time. Check what imports it from the pages in PRECACHE_PAGES.`);
    }
    keep.add(chunk.fileName);
    for (const css of chunk.viteMetadata?.importedCss ?? []) keep.add(css);
    for (const file of chunk.imports) {
      const next = byFile.get(file);
      if (next) walk(next);
    }
  };
  roots.forEach(walk);
  return keep;
}

interface ManifestEntry {
  url: string;
  revision: string | null;
  size: number;
}

/**
 * A Vite plugin that reads the finished bundle, and the Workbox manifest
 * transform that narrows the precache to `precacheFiles`. vite-plugin-pwa
 * writes the worker after the bundle, so the plugin always runs first.
 */
export function precacheList(pages: readonly string[] = PRECACHE_PAGES) {
  let keep: Set<string> | null = null;
  const plugin: Plugin = {
    name: "regen-precache-list",
    apply: "build",
    generateBundle(_options, bundle) {
      keep = precacheFiles(bundle, pages);
    },
  };
  const manifestTransform = (entries: ManifestEntry[]) => {
    if (!keep) throw new Error("precache: the bundle was not read before the worker was written");
    const wanted = keep;
    const manifest = entries.filter((e) => wanted.has(e.url));
    const found = new Set(manifest.map((e) => e.url));
    const warnings = [...wanted].filter((f) => !found.has(f)).map((f) => `precache: ${f} is not in the build folder`);
    return { manifest, warnings };
  };
  return { plugin, manifestTransform };
}

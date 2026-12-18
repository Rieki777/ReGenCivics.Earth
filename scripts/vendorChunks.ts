/**
 * Rollup's manualChunks rule for the client build (vite.config.ts).
 *
 * Only two names are fixed. Everything else is left to Vite's automatic
 * splitting, which avoids circular chunk graphs: an earlier hand-made split
 * (recharts, radix-ui, utils, sentry, icons, framer-motion, trpc-vendor) made
 * the cycle recharts → utils → radix-ui → react-vendor → recharts, and React
 * was undefined at call time in production ("Cannot read properties of
 * undefined (reading 'forwardRef')"). Do NOT name recharts, radix-ui,
 * framer-motion or @trpc here.
 *
 * react-vendor is React's own three packages and nothing else, matched by
 * folder. The old substring test ('/react/', '/react-dom/') also caught
 * @sentry/react, @tiptap/react and @floating-ui/react-dom, and Rollup pulls a
 * manual chunk's dependencies in with it: the whole Sentry SDK (which main.tsx
 * loads after the page), TipTap and ProseMirror sat in react-vendor, 1 MB that
 * every page loaded before it could paint, where React is about 190 KB
 * (2026-12-17, ADR-83). scripts/vendorChunks.test.ts holds those paths.
 */
const REACT_CORE = /[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/;

export function manualChunk(id: string): string | undefined {
  if (!id.includes("node_modules")) return undefined;
  // Core React: long-term cache, rarely changes.
  if (REACT_CORE.test(id)) return "react-vendor";
  // Icons: every lucide icon the app uses in one chunk (else 100+ tiny files).
  if (id.includes("lucide-react")) return "icons";
  return undefined;
}

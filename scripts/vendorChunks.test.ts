import { describe, expect, it } from "vitest";
import { manualChunk } from "./vendorChunks";

// Real module ids from a pnpm install, both path styles.
const pnpm = (pkgDir: string, file: string, version = "1.0.0") =>
  `/app/node_modules/.pnpm/${pkgDir.replace("/", "+")}@${version}/node_modules/${pkgDir}/${file}`;
const win = (id: string) => `C:${id.replace(/\//g, "\\")}`;

describe("manualChunk", () => {
  it("puts React's own packages in react-vendor", () => {
    for (const id of [
      pnpm("react", "cjs/react.production.js", "19.3.0"),
      pnpm("react-dom", "cjs/react-dom-client.production.js", "19.3.0"),
      pnpm("scheduler", "cjs/scheduler.production.js", "0.27.0"),
      win(pnpm("react-dom", "index.js", "19.3.0")),
    ]) {
      expect(manualChunk(id), id).toBe("react-vendor");
    }
  });

  // Each of these matched the old '/react/' or '/react-dom/' substring test
  // and dragged its whole dependency tree into the first-load bundle.
  it("leaves packages that only end in react or react-dom to Vite", () => {
    for (const id of [
      pnpm("@sentry/react", "build/esm/index.js", "10.75.0"),
      pnpm("@tiptap/react", "dist/index.js", "2.11.0"),
      pnpm("@floating-ui/react-dom", "dist/floating-ui.react-dom.mjs", "2.1.0"),
      pnpm("@tanstack/react-query", "build/modern/index.js", "5.0.0"),
      pnpm("@radix-ui/react-dialog", "dist/index.mjs", "1.1.0"),
      pnpm("react-remove-scroll", "dist/es2015/index.js", "2.6.0"),
      win(pnpm("@sentry/react", "build/esm/index.js", "10.75.0")),
    ]) {
      expect(manualChunk(id), id).toBeUndefined();
    }
  });

  it("keeps lucide icons together and leaves app code alone", () => {
    expect(manualChunk(pnpm("lucide-react", "dist/esm/icons/x.js", "0.500.0"))).toBe("icons");
    expect(manualChunk("/app/client/src/App.tsx")).toBeUndefined();
    expect(manualChunk("/app/client/src/react/thing.ts")).toBeUndefined();
  });
});

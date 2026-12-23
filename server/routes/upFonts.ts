/**
 * Averta for the United Planet app (ADR-81).
 *
 * United Planet holds a web licence for Averta, but this repository is public,
 * and committing the font files would redistribute them. So the files live in
 * R2 under up/fonts/ (uploaded by scripts/upload-up-assets.mjs) and are served
 * here, same-origin, so the CSP's font-src 'self' covers them and no
 * cross-origin font request is needed. Only the named files are served.
 */

import type { Express, Request, Response } from "express";
import { storageStream } from "../storage";
import { UP_FONTS } from "../_core/up-crawler";

export const UP_FONT_FILES: ReadonlySet<string> = new Set([
  ...UP_FONTS,
  // The full fonts the site used before the Latin cut (2026-12-17). A page or
  // stylesheet cached before the switch still asks for them, so they stay
  // served; nothing current links to them.
  "averta-light.woff2",
  "averta-regular.woff2",
  "averta-bold.woff2",
]);

export function registerUpFontRoutes(app: Express): void {
  app.get("/api/up/fonts/:file", async (req: Request, res: Response) => {
    const file = String(req.params.file ?? "");
    if (!UP_FONT_FILES.has(file)) {
      res.status(404).end();
      return;
    }
    try {
      const { body, contentLength } = await storageStream(`up/fonts/${file}`);
      res.setHeader("Content-Type", "font/woff2");
      if (contentLength) res.setHeader("Content-Length", String(contentLength));
      res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
      body.on("error", () => res.destroy());
      body.pipe(res);
    } catch {
      // No R2 in this environment, or the file is not uploaded: the page falls
      // back to the next font in the stack.
      res.status(404).end();
    }
  });
}

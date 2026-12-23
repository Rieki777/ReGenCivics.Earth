/**
 * The body limit for `files.upload`, and only for people who are signed in.
 *
 * Files go up as base64 inside JSON. Every other route keeps the 2mb limit that
 * bounds what a stranger can make this process hold (server/_core/index.ts), and
 * that limit also cut off uploads: a file over about 1.5MB, which is most phone
 * photos and full-page screenshots, was refused before the procedure ran, while
 * the forms promise 10MB. Found 2026-12-22, when a claimant couldn't send
 * evidence with a SEEDS claim.
 *
 * So a large body is read only after the session checks out. Anyone else falls
 * through to the default parser and its 2mb.
 */
import express, { type NextFunction, type Request, type RequestHandler, type Response } from "express";

/** 10MB of file is 13.4MB of base64, plus the JSON around it. */
export const UPLOAD_BODY_LIMIT = "14mb";
const DEFAULT_LIMIT_BYTES = 2 * 1024 * 1024;

export function uploadBodyParser(authenticate: (req: Request) => Promise<unknown>): RequestHandler {
  const parseLarge = express.json({ limit: UPLOAD_BODY_LIMIT });
  return async (req: Request, res: Response, next: NextFunction) => {
    const declared = Number(req.headers["content-length"]);
    // Small enough for the default parser, which needs no session.
    if (Number.isFinite(declared) && declared <= DEFAULT_LIMIT_BYTES) return next();
    try {
      await authenticate(req);
    } catch {
      return next();
    }
    parseLarge(req, res, next);
  };
}

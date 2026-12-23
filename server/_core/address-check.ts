/**
 * What a request looks like by the time it reaches this server: the address
 * headers it arrived with, and the address the site's limits count it under.
 *
 * A proxy in front of the site can add, replace or pass on these headers, and
 * the hosting docs don't say which. This answers it by measurement. Callers see
 * their own request only: nothing is stored, logged or cached.
 */
import type { Request, Response } from "express";
import { clientIp } from "./client-ip";

const HEADERS = ["cf-connecting-ip", "x-real-ip", "x-forwarded-for", "x-envoy-external-address", "x-railway-edge"] as const;

export function addressCheck(req: Request, res: Response): void {
  const received: Record<string, string | null> = {};
  for (const name of HEADERS) {
    const value = req.headers[name];
    received[name] = value === undefined ? null : String(value).slice(0, 400);
  }
  res.setHeader("Cache-Control", "no-store");
  res.json({ countedAs: clientIp(req), received });
}

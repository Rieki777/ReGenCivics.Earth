import express, { Request, Response, NextFunction } from "express";
import { fromAnotherSite } from "../_core/our-pages";
import { sdk } from "../_core/sdk";
import { setSiteSetting } from "../db";
import { getBufferAccessToken } from "../lib/buffer-token";
import { appendBufferMedia } from "../lib/buffer-media";

const router = express.Router();

const BUFFER_BASE = "https://api.bufferapp.com/1";

// Admin auth middleware for Express routes
export async function requireAdmin(req: Request, res: Response, next: NextFunction): Promise<void> {
  if (fromAnotherSite(req.headers)) {
    res.status(403).json({ error: "This request didn't come from one of our own pages, so nothing was changed." });
    return;
  }
  try {
    const user = await sdk.authenticateRequest(req);
    // Same rule as adminProcedure: superadmin implies admin.
    if (!user || (user.role !== "admin" && user.role !== "superadmin")) {
      res.status(403).json({ error: "Admin access required" });
      return;
    }
    next();
  } catch {
    res.status(401).json({ error: "Unauthorized" });
  }
}

// GET /api/admin/buffer/profiles
router.get("/profiles", requireAdmin, async (_req: Request, res: Response): Promise<void> => {
  const token = await getBufferAccessToken();
  if (!token) {
    res.status(503).json({ error: "Buffer not configured" });
    return;
  }

  try {
    const response = await fetch(`${BUFFER_BASE}/profiles.json?access_token=${encodeURIComponent(token)}`);
    if (!response.ok) {
      const text = await response.text();
      res.status(response.status).json({ error: text });
      return;
    }
    const profiles = await response.json();
    res.json(profiles);
  } catch (err) {
    console.error("[Buffer] profiles error:", err);
    res.status(500).json({ error: "Failed to fetch Buffer profiles" });
  }
});

// POST /api/admin/buffer/token, save a new access token to the DB
router.post("/token", requireAdmin, async (req: Request, res: Response): Promise<void> => {
  const { token } = req.body as { token?: string };
  if (!token || typeof token !== "string" || token.trim().length < 10) {
    res.status(400).json({ error: "A valid token is required" });
    return;
  }
  try {
    await setSiteSetting("buffer_access_token", token.trim());
    res.json({ ok: true });
  } catch (err) {
    console.error("[Buffer] token save error:", err);
    res.status(500).json({ error: "Failed to save token" });
  }
});

type BufferPostJob = { profileId: string; text: string };

function resolvePostJobs(body: {
  text?: string;
  profileIds?: string[];
  posts?: Array<{ profileId?: string; text?: string }>;
}): BufferPostJob[] | null {
  if (Array.isArray(body.posts) && body.posts.length > 0) {
    const jobs: BufferPostJob[] = [];
    for (const p of body.posts) {
      if (!p?.profileId || typeof p.profileId !== "string") return null;
      if (!p?.text || typeof p.text !== "string" || !p.text.trim()) return null;
      jobs.push({ profileId: p.profileId, text: p.text });
    }
    return jobs;
  }
  if (
    typeof body.text === "string" &&
    body.text.trim() &&
    Array.isArray(body.profileIds) &&
    body.profileIds.length > 0
  ) {
    return body.profileIds.map((profileId) => ({ profileId, text: body.text as string }));
  }
  return null;
}

// POST /api/admin/buffer/post
router.post("/post", requireAdmin, async (req: Request, res: Response): Promise<void> => {
  const token = await getBufferAccessToken();
  if (!token) {
    res.status(503).json({ error: "Buffer not configured" });
    return;
  }

  const { link, imageUrl, scheduledAt } = req.body as {
    link?: string;
    imageUrl?: string;
    scheduledAt?: string;
    text?: string;
    profileIds?: string[];
    posts?: Array<{ profileId: string; text: string }>;
  };

  const jobs = resolvePostJobs(req.body as {
    text?: string;
    profileIds?: string[];
    posts?: Array<{ profileId?: string; text?: string }>;
  });
  if (!jobs) {
    res.status(400).json({ error: "posts, or text with profileIds, are required" });
    return;
  }

  const results: Array<{ profileId: string; success: boolean; updateId?: string; error?: string }> = [];

  for (const job of jobs) {
    try {
      const params = new URLSearchParams();
      params.append("access_token", token);
      params.append("profile_ids[]", job.profileId);
      params.append("text", job.text);
      appendBufferMedia(params, { link, imageUrl });
      if (scheduledAt) {
        params.append("scheduled_at", scheduledAt);
        params.append("now", "false");
      } else {
        params.append("now", "true");
      }

      const response = await fetch(`${BUFFER_BASE}/updates/create.json`, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: params.toString(),
      });

      if (!response.ok) {
        const errText = await response.text();
        results.push({ profileId: job.profileId, success: false, error: errText });
      } else {
        const data = await response.json() as { updates?: Array<{ id?: string }>; update?: { id?: string } };
        const updateId =
          data.update?.id ??
          (Array.isArray(data.updates) && data.updates[0]?.id ? data.updates[0].id : undefined);
        results.push({ profileId: job.profileId, success: true, updateId });
      }
    } catch (err) {
      results.push({ profileId: job.profileId, success: false, error: String(err) });
    }
  }

  res.json({ results });
});

export default router;

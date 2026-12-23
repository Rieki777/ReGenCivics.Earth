// server/routes/global.ts
import { protectedProcedure, publicProcedure, rateLimited, router } from "../_core/trpc";
import { z } from "zod";
import * as db from "../db";
import { getDb } from "../db";
import { TRPCError } from "@trpc/server";
import { and, eq, sql, like, or } from "drizzle-orm";
import { forumPosts, campaigns as campaignsTable } from "../../drizzle/schema";
import { checkRateLimit } from "../rate-limit";
import { publicCampaignSql } from "../lib/project-steward";
import { ENV } from "../_core/env";
import { nanoid } from "nanoid";
import { storagePut, storageStreamRange } from "../storage";
import { CHAT_SYSTEM_PROMPT } from "../_core/oauth";
import { invokeLLM } from "../_core/llm";
import { getGuideWorldviewPreamble } from "../lib/worldview";
import { generateImage, buildImagePrompt, type ContentType } from "../_core/imageGeneration";
import type { Express } from "express";
import { registerPictures } from "../lib/pictures";

export const globalSearchRouter = router({
  query: publicProcedure
    .input(z.object({ q: z.string().min(2).max(100) }))
    .query(async ({ input }) => {
      const term = `%${input.q}%`;
      const dbConn = await getDb();
      if (!dbConn) return { forumPosts: [], campaigns: [] };

      const [forumResults, campaignResults] = await Promise.all([
        dbConn.select({ id: forumPosts.id, title: forumPosts.title })
          .from(forumPosts)
          .where(and(
            eq(forumPosts.isHidden, false),
            or(like(forumPosts.title, term), like(forumPosts.content, term)),
          ))
          .limit(5),
        dbConn.select({ id: campaignsTable.id, title: campaignsTable.title })
          .from(campaignsTable)
          // Public campaigns only (server/lib/project-steward.ts). Before
          // 2026-09-24 this matched drafts and the review queue too.
          .where(and(
            publicCampaignSql,
            or(
              like(campaignsTable.title, term),
              like(campaignsTable.description, term),
            ),
          ))
          .limit(5),
      ]);

      return {
        forumPosts: forumResults.map(r => ({ id: r.id, title: r.title ?? '', url: `/community/post/${r.id}` })),
        campaigns: campaignResults.map(r => ({ id: r.id, title: r.title ?? '', url: `/crowd-pooling-projects/${r.id}` })),
      };
    }),
});

// Map of allowed MIME types to their magic bytes (base64 prefix)
const ALLOWED_MIME_PREFIXES: Record<string, string[]> = {
  'image/jpeg': ['/9j/'],
  'image/png': ['iVBORw0KGgo'],
  'image/webp': ['UklGR'],
  'image/gif': ['R0lGOD'],
  'application/pdf': ['JVBERi0'],
  // Word docs and Excel are zip-based, harder to check by magic bytes - allow by extension only
};

function validateMimeVsContent(base64Data: string, claimedType: string): boolean {
  // For types we can check, verify the magic bytes match
  const prefixes = ALLOWED_MIME_PREFIXES[claimedType];
  if (!prefixes) return true; // Can't check this type, allow it
  const dataStart = base64Data.substring(0, 20);
  return prefixes.some(prefix => dataStart.startsWith(prefix));
}

export const filesRouter = router({
  upload: protectedProcedure
    .use(rateLimited({ windowMs: 60 * 1000, max: 30 }))
    .input(z.object({
      fileName: z.string(),
      fileData: z.string(), // Base64 encoded
      contentType: z.string(),
    }))
    .mutation(async ({ ctx, input }) => {
      // Generate unique file key with user ID prefix
      const ext = input.fileName.split('.').pop() || 'bin';
      const fileKey = `uploads/${ctx.user.id}/${nanoid()}.${ext}`;

      // Validate that file content matches declared MIME type
      if (!validateMimeVsContent(input.fileData, input.contentType)) {
        throw new TRPCError({ code: 'BAD_REQUEST', message: 'File content does not match its declared type.' });
      }

      // Decode base64 to buffer
      const buffer = Buffer.from(input.fileData, 'base64');

      // Upload to S3
      const result = await storagePut(fileKey, buffer, input.contentType);

      return {
        url: result.url,
        key: result.key,
        fileName: input.fileName,
      };
    }),
});

// User-facing image generation (authenticated, not admin-only)
export const imagesRouter = router({
  generate: protectedProcedure
    .input(z.object({
      context: z.enum(["forum", "quest", "campaign", "blog", "video", "profile", "default"]),
      title: z.string().min(1).max(200),
      description: z.string().max(300).optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      await checkRateLimit(ctx, "image_generate");
      const result = await generateImage({
        contentType: input.context as ContentType,
        contentId: `user-${ctx.user.id}-${Date.now()}`,
        contextText: buildImagePrompt(input.context as ContentType, input.title, input.description),
        temp: true,
      });
      return { url: result.url, key: result.key };
    }),
});

export const chatRouter = router({
  ask: publicProcedure
    .input(z.object({
      messages: z.array(z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string(),
      })).max(20),
    }))
    .mutation(async ({ ctx, input }) => {
      await checkRateLimit(ctx, "chat_ask");
      // Worldview Pack (the Mycelium): same fail-soft grounding as the
      // streaming Guide endpoint; "" when no pack has been uploaded.
      const worldviewPreamble = await getGuideWorldviewPreamble().catch(() => "");
      const llmMessages = [
        { role: "system" as const, content: CHAT_SYSTEM_PROMPT + worldviewPreamble },
        ...input.messages.map(m => ({
          role: m.role as "user" | "assistant",
          content: m.content,
        })),
      ];

      const response = await invokeLLM({ messages: llmMessages });
      const content = response.choices?.[0]?.message?.content
        ?? "I am not sure how to help with that. Please try rephrasing your question.";
      return { content };
    }),
});

// ─── Image optimization route ────────────────────────────────────────────────
export function registerImageOptimization(app: Express) {
  // Same-origin, range-capable proxy for the ship treasure-map basemap. The
  // 2GB PMTiles archive lives in R2 at ship/basemap.pmtiles; R2's custom domain
  // does not serve that sub-path, so protomaps-leaflet reads it from here via
  // HTTP range requests. Streamed straight from R2 with the Range header passed
  // through (206 + Content-Range), no re-encode, long cache.
  app.get('/api/ship/basemap.pmtiles', async (req, res) => {
    try {
      const range = typeof req.headers.range === 'string' ? req.headers.range : undefined;
      const { body, contentType, contentLength, contentRange, statusCode } = await storageStreamRange('ship/basemap.pmtiles', range);
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Content-Type', contentType || 'application/octet-stream');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.setHeader('Access-Control-Allow-Origin', '*');
      if (contentRange) res.setHeader('Content-Range', contentRange);
      if (contentLength != null) res.setHeader('Content-Length', String(contentLength));
      res.status(statusCode);
      body.on('error', () => { if (!res.headersSent) res.status(502); res.end(); });
      body.pipe(res);
    } catch (err: any) {
      const notFound = err?.name === 'NoSuchKey' || err?.$metadata?.httpStatusCode === 404;
      res.status(notFound ? 404 : 502).json({ error: notFound ? 'basemap not uploaded yet' : 'basemap proxy error' });
    }
  });

  // /img/<width>/<key> and the older /api/img (ADR-95).
  registerPictures(app);
}

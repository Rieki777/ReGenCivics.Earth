/**
 * Image generation via Cloudflare Workers AI (Flux)
 * Worker: workers/image-gen/src/index.ts
 * Deploy instructions: see workers/image-gen/README (run: npx wrangler deploy from that directory)
 */
import { TRPCError } from "@trpc/server";
import { ENV } from "./env";

export type ContentType = "forum" | "quest" | "campaign" | "blog" | "video" | "profile" | "default";

export type GenerateImageOptions = {
  contentType: ContentType;
  contentId: string | number;
  contextText: string;
  /** Set true to store as a temp variation (for admin image studio) */
  temp?: boolean;
};

export type GenerateImageResponse = {
  key: string;
  url: string;
};

const BASE_THEME = `solarpunk regenerative world where ancient golden-age civilizations are overgrown with cascading life, massive ancient trees coated in moss and bioluminescent mycelium, glowing teal mushrooms, mycorrhizal network threadwork visible in soil and bark, fruiting plants and abundant layered gardens, birds and animals present at every scale, diverse life teeming at all levels, warm golden amber light emanating from within the canopy and from distant golden-spired living cities, deep forest green tones, golden accents and highlights, hyperrealistic magical realism, detailed fantasy concept art, photorealistic texture and specificity, ultra detailed, 4K, the scene feels real but more alive than reality, as if life's volume has been turned all the way up`;

const PREFIXES: Record<ContentType, string> = {
  blog: "A detailed magical realism scene depicting",
  quest: "A richly illustrated quest card scene showing a player in the act of",
  campaign: "A wide panoramic view of a regenerative landscape where",
  forum: "A real-looking gathering of diverse people in a living space where",
  video: "A cinematic landscape portal scene, as if the viewer is stepping through into",
  profile: "A photorealistic person standing within a regenerative landscape, surrounded by",
  default: "A lush regenerative scene within the ReGen Civics world, showing",
};

export function buildImagePrompt(
  contentType: ContentType,
  title: string,
  description?: string,
): string {
  const prefix = PREFIXES[contentType];
  const context = [title, description?.slice(0, 150)].filter(Boolean).join(", ");
  return `${prefix} ${context}, ${BASE_THEME}`;
}

// ── The day's ceiling ────────────────────────────────────────────────────────
// How many pictures the site makes in a day, across every generateImage call:
// each new forum post and campaign, the Generate button in the picture picker,
// the admin studio and the owner's publications. ./llm.ts has the same kind of
// ceiling for text. The count lives in this process and starts again at
// midnight UTC, or when the server restarts.
//
// A thousand is nearly twice a very large day: a hall of 120 people who each
// write a post and use the picker's three tries (480), plus twenty rounds of
// four in the studio (80).
const DEFAULT_DAILY_IMAGES = 1000;
const HOUR_MS = 60 * 60_000;

/** IMAGE_GEN_DAILY_BUDGET when it is a whole number (0 means no ceiling), otherwise the default. */
function dailyImages(): number {
  const set = process.env.IMAGE_GEN_DAILY_BUDGET ?? "";
  return /^\d+$/.test(set) ? Number(set) : DEFAULT_DAILY_IMAGES;
}

const today = { day: "", made: 0, logged: false };

/** The day's pictures are used up. countImage has already logged it, once. */
class NoPicturesLeftToday extends TRPCError {}

/** For a picture made in the background: logs why it's missing. The day's ceiling adds nothing to its own line. */
export function logPictureFailure(what: string, error: unknown): void {
  if (error instanceof NoPicturesLeftToday) return;
  console.error(`Image gen failed for ${what}:`, error);
}

/** Counts one picture, or throws when the day's are used up. A try the worker fails counts too: it may have been paid for. */
function countImage(): void {
  const now = new Date();
  const day = now.toISOString().slice(0, 10);
  if (today.day !== day) Object.assign(today, { day, made: 0, logged: false });

  const max = dailyImages();
  if (max > 0 && today.made >= max) {
    if (!today.logged) {
      today.logged = true;
      console.error(`[image-gen] The day's ${max} pictures are used up. More at midnight UTC. IMAGE_GEN_DAILY_BUDGET sets the number.`);
    }
    const left = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1) - now.getTime();
    const minutes = Math.ceil(left / 60_000);
    const wait = left > HOUR_MS ? `${Math.ceil(left / HOUR_MS)} hours` : `${minutes} minute${minutes === 1 ? "" : "s"}`;
    throw new NoPicturesLeftToday({
      code: "SERVICE_UNAVAILABLE",
      message: `The site has made as many pictures as it can for today. Please try again in about ${wait}.`,
    });
  }
  today.made += 1;
}

export async function generateImage(options: GenerateImageOptions): Promise<GenerateImageResponse> {
  const rawUrl = ENV.imageGenWorkerUrl;
  const secret = ENV.imageGenSecret;

  if (!rawUrl || !secret) {
    throw new Error("Image generation not configured: set IMAGE_GEN_WORKER_URL (full URL with https://) and IMAGE_GEN_SECRET env vars");
  }

  countImage();

  // Guard against missing protocol (env var set without https://)
  const workerUrl = rawUrl.startsWith("http") ? rawUrl : `https://${rawUrl}`;

  const response = await fetch(workerUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${secret}`,
    },
    body: JSON.stringify(options),
  });

  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`Image generation worker returned ${response.status}: ${detail}`);
  }

  return response.json() as Promise<GenerateImageResponse>;
}

/**
 * What a picture that wasn't made leaves in the log. On its own, away from
 * server/_core/imageGeneration.ts, because two dozen tests stand in for that
 * file and none of them wants to stand in for this.
 */
import { TRPCError } from "@trpc/server";

/** The day's pictures are used up. countImage (imageGeneration.ts) has already logged it, once. */
export class NoPicturesLeftToday extends TRPCError {}

/** For a picture made in the background: logs why it's missing. The day's ceiling adds nothing to its own line. */
export function logPictureFailure(what: string, error: unknown): void {
  if (error instanceof NoPicturesLeftToday) return;
  console.error(`Image gen failed for ${what}:`, error);
}

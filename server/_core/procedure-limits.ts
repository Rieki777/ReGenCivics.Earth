/**
 * How often one person can call each limited tRPC procedure.
 *
 * One line per procedure, by the name it has in server/routers.ts. Every
 * procedure kind in server/_core/trpc.ts checks this table before anything
 * else, so a new limit is a new line here and nothing else to remember. Each
 * call counts once, sent alone or in a bundle.
 *
 * - Signed in, calls count for the account, so a room of people on one Wi-Fi
 *   never share a count. Signed out, they count for the visitor's address
 *   (server/_core/client-ip.ts).
 * - A call that is then refused for another reason ("please sign in", a form
 *   field left empty) still counts. Choose a number with room for retries.
 * - A call refused here does not count, so asking again never makes the wait
 *   longer (checkKeyedLimit in server/rate-limit.ts).
 *
 * Choosing a number: think of the quickest real person on the page. A switch
 * or a like is tapped several times in a row; a form is sent once or twice.
 *
 * One number per procedure, in one place. Some procedures count their own
 * callers, and a line here on top would be a second number with a second wait:
 *
 * - generalInquiries.submit and investorInquiries.submit, the contact forms,
 *   call checkRateLimit (server/rate-limit.ts): 7 in 15 minutes. An hour's
 *   limit here would tell the next person on a shared connection to come back
 *   in an hour when a quarter of an hour is enough.
 * - campaigns.submitContribution calls checkOfferLimit, which knows a shared
 *   connection from one person.
 * - rateLimited() in ./trpc.ts goes on a single procedure.
 *
 * newsletter.subscribe and applications.submit call checkRateLimit and have a
 * line here too. The newsletter's two waits are the same 15 minutes, and only
 * someone signed in can send an application, so its hour is theirs alone.
 *
 * Tests: server/procedure-limits.test.ts, and
 * server/procedure-limits-names.test.ts, which fails when a name here is not a
 * procedure of the site.
 */
import { TRPCError } from "@trpc/server";
import { checkKeyedLimit, waitMessage } from "../rate-limit";
import { clientIp } from "./client-ip";
import type { TrpcContext } from "./context";

export type ProcedureLimit = { max: number; windowMs: number };

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const perMinute = (max: number): ProcedureLimit => ({ max, windowMs: MINUTE });
const perHour = (max: number): ProcedureLimit => ({ max, windowMs: HOUR });

export const PROCEDURE_LIMITS: Readonly<Record<string, ProcedureLimit>> = {
  // Forms anyone can send
  "newsletter.subscribe": { max: 5, windowMs: 15 * MINUTE },
  "applications.submit": perHour(10),

  // Forum and messages
  "forum.createPost": perMinute(5),
  "forum.createReply": perMinute(10),
  "forum.updatePost": perMinute(10),
  "forum.deletePost": perMinute(5),
  "forum.deleteReply": perMinute(10),
  "forum.toggleLike": perMinute(30),
  "messages.messages.send": perMinute(50),
  // Each one holds a line to the database while it waits for the last.
  "messages.conversations.getOrCreate": perMinute(20),

  // Profiles
  "forum.updateProfile": perMinute(10),
  "userProfiles.updateProfile": perMinute(10),
  // The ten Welcome Aboard quests are ticked one tap at a time, and each tick saves.
  "playerProfiles.update": perMinute(30),
  // On and off: a switch on the profile page.
  "playerProfiles.setStoryteller": perMinute(20),

  // Contributions, gratitude and tokens
  "playerContributions.create": perMinute(10),
  "gratitude.send": perMinute(10),
  // A claim moves tokens from the private ledger to a Hypha handoff.
  "playerProfiles.requestClaim": perMinute(5),
  "hyphaBridge.create": perHour(5),

  // Invites
  // Sent when an invite link opens, mostly by people without an account yet. A
  // hall or a school opens one link together, on one connection.
  "sharing.recordReferral": perMinute(120),
  "sharing.attributeSignup": perHour(10),

  // Proposals and campaigns
  "proposals.create": perHour(5),
  "proposals.signalVote": perMinute(20),
  "campaigns.create": perHour(10),
  "campaigns.updateDraft": perMinute(20),

  // Governance
  "governance.requestPromotion": perHour(3),
  "governance.coSignPromotion": perHour(10),
  "governance.watchForReady": perMinute(20),
  "governance.parkInBackField": perMinute(10),
  "governance.promoteFromBackField": perHour(5),
  "governance.createStrawPoll": perMinute(5),
  "governance.voteStrawPoll": perMinute(30),
  // The form only learns that an address is taken by trying it, so leave room to try a few.
  "governance.createTenant": perHour(10),
  "governance.joinTenant": perHour(10),
  "governance.addLineage": perHour(5),
  "governance.suggestTemplate": perMinute(5),
  "governance.draftDecision": perMinute(3),
  // The same switch as playerProfiles.setStoryteller.
  "governance.toggleStorytellerOptIn": perMinute(20),
  "governance.publishStorytellerNarrative": perHour(5),
  "governance.postPreMortemConcern": perMinute(10),
  "governance.setDelegation": perHour(10),
  "governance.revokeDelegation": perHour(10),
};

/**
 * Count one call to `name`, and throw TOO_MANY_REQUESTS when it is over its
 * limit. Redis holds the counts when it is connected, this process when it is
 * not.
 *
 * Only a call that came in over a connection counts. Server code that uses
 * createCaller (jobs, tests) has no connection behind it and is never limited.
 */
export async function countNamedCall(name: string, ctx: TrpcContext): Promise<void> {
  const limit = Object.hasOwn(PROCEDURE_LIMITS, name) ? PROCEDURE_LIMITS[name] : undefined;
  if (!limit || !ctx?.req?.socket) return;

  const accountId = ctx.user?.id;
  const signedIn = accountId != null;
  const who = signedIn ? `u:${accountId}` : `ip:${clientIp(ctx.req)}`;
  const { allowed, retryAfterMs } = await checkKeyedLimit(`procedure:${name}:${who}`, limit.max, limit.windowMs);
  if (!allowed) {
    throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: waitMessage(signedIn, retryAfterMs) });
  }
}

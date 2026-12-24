import { NOT_ADMIN_ERR_MSG, UNAUTHED_ERR_MSG } from '@shared/const';
import { initTRPC, TRPCError } from "@trpc/server";
import superjson from "superjson";
import type { TrpcContext } from "./context";
import { fromAnotherSite } from "./our-pages";
import { ENV } from "./env";
import { checkKeyedLimit, waitMessage } from "../rate-limit";
import { clientIp } from "./client-ip";
import { countNamedCall } from "./procedure-limits";
import { getBountyPermission } from "../db/bounties";
import { isAdminRole } from "@shared/adminRole";
import { wordsForPeople } from "./error-words";

const t = initTRPC.context<TrpcContext>().create({
  transformer: superjson,
  // Words that were never meant for people stay here (./error-words.ts). The
  // log and Sentry get the cause (server/_core/index.ts).
  errorFormatter({ shape, error }) {
    const said = wordsForPeople(error);
    if (!said) return shape;
    const { stack, ...rest } = shape.data;
    const data = said.field ? { ...rest, field: said.field } : rest;
    return { ...shape, message: said.message, data: said.ours || stack === undefined ? data : { ...data, stack } };
  },
});

export const router = t.router;

/**
 * The limits on named procedures, from the table in ./procedure-limits.ts.
 * First in every procedure kind below, so it runs before the page check, the
 * sign-in check and any lookup. tRPC runs it once per call, with the
 * procedure's own name in `path`.
 */
const namedLimit = t.middleware(async ({ ctx, path, next }) => {
  await countNamedCall(path, ctx);
  return next();
});

/**
 * Per-procedure rate limit middleware. Buckets by (procedure path, userId|ip).
 *
 * Per-procedure: tRPC's `t.middleware` runs once per procedure invocation,
 * including for each entry in a batched `httpBatchLink` request. So a
 * client batching `forum.createPost,forum.createPost,...` into one HTTP
 * request triggers this middleware once per repeat, not once per request.
 *
 * Counting is `checkKeyedLimit` (server/rate-limit.ts), the same as for the
 * table: Redis holds the counts when it is connected, this process when it is
 * not. A refused call does not count, so trying again never makes the wait
 * longer. The refusal is the table's own sentence, with the wait in it.
 *
 * A procedure with a line in ./procedure-limits.ts needs none of this: the
 * table is the one place for its number.
 *
 * Example:
 *   submit: protectedProcedure
 *     .use(rateLimited({ windowMs: 60_000, max: 5 }))
 *     .mutation(...)
 */
export function rateLimited(opts: { windowMs: number; max: number }) {
  return t.middleware(async ({ ctx, path, next }) => {
    const userId = ctx.user?.id;
    // The visitor, not req.ip: in production req.ip is one of a few shared
    // proxy addresses, which put every anonymous visitor on one counter per
    // procedure (see client-ip.ts). Found 2026-09-28 while building the Season
    // Schedule vote, where a handful of projects voting in the same minute
    // would have locked each other out.
    const bucket = userId ? `u:${userId}` : `ip:${ctx.req ? clientIp(ctx.req) : 'unknown'}`;
    const key = `trpc-rl:${path}:${bucket}`;

    const { allowed, retryAfterMs } = await checkKeyedLimit(key, opts.max, opts.windowMs);
    if (!allowed) {
      throw new TRPCError({ code: 'TOO_MANY_REQUESTS', message: waitMessage(Boolean(userId), retryAfterMs) });
    }
    return next();
  });
}

/**
 * A change made with somebody's sign-in has to come from a page of ours
 * (./our-pages.ts). Without a sign-in there is nothing to misuse.
 */
const fromOurPages = t.middleware(({ ctx, next, type, path }) => {
  // No request at all when server code calls a procedure through createCaller.
  const headers = (ctx.req as TrpcContext["req"] | undefined)?.headers;
  if (type === "mutation" && ctx.user && headers && fromAnotherSite(headers)) {
    // Said in the log, so that turning away somebody honest is noticed.
    console.warn(`[our-pages] refused ${path}: page ${String(headers.origin).slice(0, 120)}, asked at ${String(headers.host).slice(0, 120)}`);
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "This request didn't come from one of our own pages, so nothing was changed. Please open regencivics.earth and try again.",
    });
  }
  return next();
});

/** What every procedure kind starts with. Build a new kind from this, never from t.procedure. */
const baseProcedure = t.procedure.use(namedLimit).use(fromOurPages);

export const publicProcedure = baseProcedure;

const requireUser = t.middleware(async opts => {
  const { ctx, next } = opts;

  if (!ctx.user) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: UNAUTHED_ERR_MSG });
  }

  return next({
    ctx: {
      ...ctx,
      user: ctx.user,
    },
  });
});

export const protectedProcedure = baseProcedure.use(requireUser);

export const adminProcedure = baseProcedure.use(
  t.middleware(async opts => {
    const { ctx, next } = opts;

    if (!ctx.user || !isAdminRole(ctx.user.role)) {
      throw new TRPCError({ code: "FORBIDDEN", message: NOT_ADMIN_ERR_MSG });
    }

    return next({
      ctx: {
        ...ctx,
        user: ctx.user,
      },
    });
  }),
);

export const superadminProcedure = baseProcedure.use(
  t.middleware(async opts => {
    const { ctx, next } = opts;

    if (!ctx.user || ctx.user.role !== 'superadmin') {
      throw new TRPCError({ code: "FORBIDDEN", message: NOT_ADMIN_ERR_MSG });
    }

    return next({
      ctx: {
        ...ctx,
        user: ctx.user,
      },
    });
  }),
);

/**
 * Owner procedure: Rye and only Rye. Deliberately NOT adminProcedure (that
 * passes for any admin or superadmin); Harvest captures are the owner's
 * private data. Compares ctx.user.id to ENV.ownerUserId and fails closed
 * when OWNER_USER_ID is unset, so a missing env var can never widen access.
 */
export const ownerProcedure = baseProcedure.use(requireUser).use(
  t.middleware(async opts => {
    const { ctx, next } = opts;
    if (!ENV.ownerUserId || ctx.user!.id !== ENV.ownerUserId) {
      throw new TRPCError({ code: "FORBIDDEN", message: "Owner access required" });
    }
    return next({ ctx: { ...ctx, user: ctx.user! } });
  }),
);

/**
 * Maintainer procedure: requires canAccept in bounty_permissions.
 * Any signed-in user empowered by the owner to accept/decline proposals.
 */
export const maintainerProcedure = baseProcedure.use(requireUser).use(
  t.middleware(async opts => {
    const { ctx, next } = opts;
    const perm = await getBountyPermission(ctx.user!.id);
    if (!perm || !perm.canAccept) {
      throw new TRPCError({ code: "FORBIDDEN", message: "Bounty maintainer access required" });
    }
    return next({ ctx: { ...ctx, user: ctx.user! } });
  }),
);

/**
 * Reverser procedure: requires canReverse in bounty_permissions.
 * Used for reversing payouts during the settlement hold window.
 */
export const reverserProcedure = baseProcedure.use(requireUser).use(
  t.middleware(async opts => {
    const { ctx, next } = opts;
    const perm = await getBountyPermission(ctx.user!.id);
    if (!perm || !perm.canReverse) {
      throw new TRPCError({ code: "FORBIDDEN", message: "Bounty reverser access required" });
    }
    return next({ ctx: { ...ctx, user: ctx.user! } });
  }),
);

/**
 * What a person reads when something fails. Pages show an error's message as it
 * comes, so words that were never meant for people stay here: a question to the
 * database with its values, an address on our network, a fault in our own code,
 * zod's raw list of issues. A sentence somebody wrote for people goes through.
 *
 * The one place for this. Several routers copy `err.message` into a new error,
 * so the words are looked at as well as the cause.
 */
import type { TRPCError } from "@trpc/server";
import { DrizzleQueryError } from "drizzle-orm";
import { ZodError } from "zod";

/** What a person reads when the fault is ours. */
export const OUR_TROUBLE = "Something went wrong on our side. Please try again in a moment.";

/** Codes that Node, the network and MySQL put on their errors, and the way they talk. */
const MACHINE_CODE = /^(E[A-Z]{3,}|ER_\w+|ERR_\w+|PROTOCOL_\w+|UND_ERR\w*)$/;
const MACHINE_WORDS = /Failed query:|\bE(?:CONNREFUSED|CONNRESET|TIMEDOUT|NOTFOUND|PIPE|HOSTUNREACH|AI_AGAIN)\b|\bER_[A-Z_]{3,}\b/;

function oursToFix(error: TRPCError): boolean {
  if (MACHINE_WORDS.test(error.message)) return true;
  const cause = error.cause;
  if (cause instanceof DrizzleQueryError) return true;
  // Thrown as it was. With its own words around it, a router wrote those for people.
  if (!cause || cause.message !== error.message) return false;
  if (cause instanceof TypeError || cause instanceof SyntaxError || cause instanceof RangeError || cause instanceof ReferenceError) return true;
  return "code" in cause && typeof cause.code === "string" && MACHINE_CODE.test(cause.code);
}

/** Every "at" line of a stack is ours. The words before them are not: they can be somebody's letter. */
export function brokeAt(error: { message: string; stack?: string }): string | undefined {
  const stack = error.stack ?? "";
  const words = stack.indexOf(error.message);
  if (words < 0) return undefined;
  return stack.slice(words + error.message.length).split("\n").find((line) => line.trim().startsWith("at "))?.trim().slice(0, 200);
}

/** The driver's code: on the cause, or among the words where a router copied them into its own error. */
export function faultCode(error: TRPCError): string | undefined {
  for (let e = error.cause as { code?: unknown; cause?: unknown } | undefined, deep = 0; e && deep < 4; e = e.cause as typeof e, deep++) {
    if (typeof e.code === "string" && MACHINE_CODE.test(e.code)) return e.code;
  }
  return error.message.match(/\b(?:ER_[A-Z_]{3,}|E(?:CONNREFUSED|CONNRESET|TIMEDOUT|NOTFOUND|PIPE|HOSTUNREACH|AI_AGAIN))\b/)?.[0];
}

/** "categoryId" and "contact_name" as a person would say them. */
function fieldName(path: PropertyKey[]): string | null {
  const last = path.filter((part): part is string => typeof part === "string").at(-1);
  if (!last) return null;
  const words = last.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ").toLowerCase().replace(/ (id|url)$/, "");
  return words.trim() || null;
}

/** Zod's own sentences start like this. Anything else was written by us, for people. */
const ZOD_TALK = /^(Too (big|small)|Invalid|Unrecognized|Expected|Required$)/;

function aboutTheirAnswer(cause: ZodError): string {
  const issue = cause.issues[0];
  if (!issue) return "Please check what you filled in, and try again.";
  if (!ZOD_TALK.test(issue.message)) return issue.message;
  const field = fieldName(issue.path);
  const the = field ? `The ${field}` : "That";
  if (issue.code === "too_big" && issue.origin === "string") return `${the} is too long. It can have up to ${Number(issue.maximum).toLocaleString("en-US")} characters.`;
  if (issue.code === "too_small" && issue.origin === "string") {
    return Number(issue.minimum) <= 1 ? `${the} is still empty.` : `${the} is too short. It needs at least ${Number(issue.minimum).toLocaleString("en-US")} characters.`;
  }
  return field ? `Please check the ${field}, and try again.` : "Please check what you filled in, and try again.";
}

/**
 * The words for a person, or null when the error's own are fine. `ours`: hide
 * where it broke as well. `field`: which answer the words are about, so that a
 * form can put them beside it.
 */
export function wordsForPeople(error: TRPCError): { message: string; ours: boolean; field?: string } | null {
  const { cause, message } = error;
  if (cause instanceof ZodError && cause.message === message) {
    // What they sent didn't fit. Anywhere past that door the answer that didn't
    // fit was one of ours.
    return error.code === "BAD_REQUEST" ? { message: aboutTheirAnswer(cause), ours: false, field: cause.issues[0]?.path[0]?.toString() } : { message: OUR_TROUBLE, ours: true };
  }
  if (/^\[\s*\{[\s\S]*"code":/.test(message)) return { message: "Please check what you filled in, and try again.", ours: false };
  if (oursToFix(error)) return { message: OUR_TROUBLE, ours: true };
  return null;
}

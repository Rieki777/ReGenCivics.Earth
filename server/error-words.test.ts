/**
 * What a page is told when something fails: a sentence, never the question to
 * the database, its values, an address on our network or zod's raw list. A
 * person starting a conversation was shown "Failed query: insert into ..."
 * (found by the member walk, 2026-12-23), and the review of that fix found
 * thirteen more ways for such words to get through.
 */
import { describe, expect, it } from "vitest";
import { DrizzleQueryError } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import { z } from "zod";
import { publicProcedure, router } from "./_core/trpc";
import { brokeAt, faultCode, OUR_TROUBLE } from "./_core/error-words";

const query = () => new DrizzleQueryError("insert into `users` values (?)", ["ana@meadow.example"], new Error("Unknown column"));
const refused = () => Object.assign(new Error("connect ECONNREFUSED 10.0.0.7:3306"), { code: "ECONNREFUSED" });
const fails = (make: () => unknown) => publicProcedure.query(() => { throw make(); });

const app = router({
  query: fails(query),
  queryCopied: fails(() => new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: query().message })),
  queryCopiedOtherCode: fails(() => new TRPCError({ code: "PRECONDITION_FAILED", message: query().message })),
  queryInASentence: fails(() => new Error(`Could not save: ${query().message}`)),
  connection: fails(refused),
  connectionCopied: fails(() => new TRPCError({ code: "PRECONDITION_FAILED", message: refused().message })),
  ourCode: publicProcedure.query(() => (undefined as unknown as { rows: string[] }).rows[0]),
  badJson: publicProcedure.query(() => JSON.parse('{"private": words of ana') as string),
  badAnswerInside: publicProcedure.query(() => z.object({ email: z.string().email() }).parse({ email: "ana@meadow" }).email),
  ours: fails(() => new Error("You already voted.")),
  oursAround: fails(() => new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Your words are safe, try again.", cause: refused() })),
  form: publicProcedure
    .input(z.object({ content: z.string().min(1).max(5000), categoryId: z.number(), title: z.string().min(3, "Give it a title people can find.") }))
    .query(() => "ok"),
});
const ask = async (name: string, input?: unknown) => {
  const answer = await fetchRequestHandler({
    endpoint: "/t", router: app,
    req: new Request(`http://localhost/t/${name}${input === undefined ? "" : `?input=${encodeURIComponent(JSON.stringify({ json: input }))}`}`),
    createContext: () => ({ user: null, authMethod: null, req: { headers: {}, ip: "10.92.0.3" }, res: {} }) as never,
  });
  const words = await answer.text();
  const said = (JSON.parse(words) as { error: { json: { message: string; data: { field?: string } } } }).error.json;
  return { words, message: said.message, field: said.data.field };
};

describe("an error on its way to a page", () => {
  it.each(["query", "queryCopied", "queryCopiedOtherCode", "queryInASentence", "connection", "connectionCopied", "ourCode", "badJson", "badAnswerInside"])("%s: a sentence, and nothing of what broke", async (name) => {
    const { message, words } = await ask(name);
    expect(message).toBe(OUR_TROUBLE);
    expect(words).not.toMatch(/insert into|meadow|Unknown column|10\.0\.0\.7|undefined|words of ana|"stack"/);
  });

  it("keeps words written for people", async () => {
    expect((await ask("ours")).message).toBe("You already voted.");
    expect((await ask("oursAround")).message).toBe("Your words are safe, try again.");
  });

  it.each([
    [{ content: "a".repeat(5001), categoryId: 1, title: "Beans" }, "The content is too long. It can have up to 5,000 characters."],
    [{ content: "", categoryId: 1, title: "Beans" }, "The content is still empty."],
    [{ content: "Hello", categoryId: null, title: "Beans" }, "Please check the category, and try again."],
    [{ content: "Hello", categoryId: 1, title: "B" }, "Give it a title people can find."],
  ])("says what is wrong with an answer, case %#", async (input, sentence) => {
    expect((await ask("form", input)).message).toBe(sentence);
  });

  it("names the answer it is about, so that a form can put the words beside it", async () => {
    expect((await ask("form", { content: "", categoryId: 1, title: "Beans" })).field).toBe("content");
    expect((await ask("ours")).field).toBeUndefined();
  });
});

describe("what the log keeps of an error", () => {
  const letter = "Hello Lena, meet me\nat the old barn. The door code is 4411, please keep it to yourself.";

  it("is where it broke, and never a line of somebody's letter", () => {
    const error = new DrizzleQueryError("insert into `directMessages` values (?)", [letter], refused());
    expect(brokeAt(error)).toMatch(/^at /);
    expect(brokeAt(error)).not.toMatch(/barn|4411/);
    // Words changed after the error was made can't be told from the stack.
    const changed = new Error(letter);
    void changed.stack;
    changed.message = "something else";
    expect(brokeAt(changed)).toBeUndefined();
  });

  it("is the reason, also where a router copied the words into an error of its own", () => {
    expect(faultCode(new TRPCError({ code: "INTERNAL_SERVER_ERROR", cause: new DrizzleQueryError("select 1", [], refused()) }))).toBe("ECONNREFUSED");
    expect(faultCode(new TRPCError({ code: "PRECONDITION_FAILED", message: refused().message }))).toBe("ECONNREFUSED");
    expect(faultCode(new TRPCError({ code: "PRECONDITION_FAILED", message: "Failed query: select EXISTS (select 1)" }))).toBeUndefined();
  });
});

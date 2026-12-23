import { describe, expect, it } from "vitest";
import { GuideError, readGuideAnswer } from "./guideAnswer";

/** A stream that arrives in these pieces, as the network cuts it. */
const answer = (pieces: string[], status = 200) =>
  new Response(
    new ReadableStream({
      start(controller) {
        for (const p of pieces) controller.enqueue(new TextEncoder().encode(p));
        controller.close();
      },
    }),
    { status },
  );
async function read(response: Response) {
  let text = "";
  const error = await readGuideAnswer(response, (t) => { text += t; }).then(() => null, (e: unknown) => e);
  return { text, error };
}

describe("the guide's answer", () => {
  it("comes through whole, however the network cuts it", async () => {
    const got = await read(answer(['data: {"content":"Hel', 'lo"}\n\ndata: {"content":" there"}\n', "\ndata: [DONE]\n\n"]));
    expect(got).toEqual({ text: "Hello there", error: null });
  });

  it("is an error when the server says the AI failed, though it answered 200", async () => {
    const got = await read(answer(['data: {"error":"Stream failed"}\n\n']));
    expect(got.text).toBe("");
    expect(got.error).toMatchObject({ kind: "failed" });
  });

  it("keeps the words that arrived before it broke off, and still says it broke off", async () => {
    const got = await read(answer(['data: {"content":"The game is"}\n\n', 'data: {"error":"Stream failed"}\n\n']));
    expect(got.text).toBe("The game is");
    expect(got.error).toBeInstanceOf(GuideError);
  });

  it("is an error when nothing was said at all", async () => {
    expect((await read(answer(["data: [DONE]\n\n"]))).error).toMatchObject({ kind: "failed" });
  });

  it("tells too many questions from a failure", async () => {
    expect((await read(answer(['{"error":"Too many requests"}'], 429))).error).toMatchObject({ kind: "busy" });
    expect((await read(answer(["oops"], 502))).error).toMatchObject({ kind: "failed" });
  });
});

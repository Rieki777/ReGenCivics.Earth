/**
 * The one way from the site to its own server (main.tsx gives it to tRPC).
 *
 * A browser words a lost connection for the people who build it ("Failed to
 * fetch", "Load failed"), and a gateway that can't reach the server answers
 * with a page of its own ("Unexpected token '<'"). Fifteen screens print an
 * error's message as it comes, so it gets its words here, where it starts.
 */
/** It also stands behind a page's own first words: "Your vote did not go through. No answer came back. …" */
export const NO_ANSWER_MSG = "No answer came back. Check your connection, then try again.";

const noAnswer = (cause: unknown) => new Error(NO_ANSWER_MSG, { cause });
/** What tRPC sends: a list of answers, or one with a result or an error in it. */
const isOurs = (said: unknown) => Array.isArray(said) || (typeof said === "object" && said !== null && ("result" in said || "error" in said));

export async function askServer(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  // A page that was left takes its question back. That is no lost connection.
  const plainly = (error: unknown) => (init?.signal?.aborted ? error : noAnswer(error));
  let answer: Response;
  try {
    answer = await globalThis.fetch(input, { ...(init ?? {}), credentials: "include" });
  } catch (error) {
    throw plainly(error);
  }
  const read = answer.json.bind(answer);
  answer.json = async () => {
    let said: unknown;
    try {
      said = await read();
    } catch (error) {
      throw plainly(error);
    }
    if (!isOurs(said)) throw noAnswer(said);
    return said;
  };
  return answer;
}

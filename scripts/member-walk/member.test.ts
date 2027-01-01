/**
 * Which steps of the member's walk wait for which. Nothing is walked here: each
 * step only says whether it was reached, and one of them is told to fail.
 */
import { expect, it, vi } from "vitest";
// @ts-expect-error a plain script, without types
import member from "./member.mjs";

const walk = vi.hoisted(() => ({ failing: "", reached: [] as string[] }));

vi.mock("./walker.mjs", () => {
  // Stands in for the page and everything on it: any name, called or not.
  const anything: any = new Proxy(() => {}, { get: (_, name) => (name === "then" ? undefined : anything), apply: () => anything });
  const step = async (did: string, _expects: string, _act: unknown, { after = true } = {}) => {
    if (!after) return false;
    walk.reached.push(did);
    return did !== walk.failing;
  };
  return { arrive: async () => new Proxy({}, { get: (_, name) => (name === "then" ? undefined : name === "step" ? step : anything) }) };
});

async function reachedWhenFailing(did: string) {
  walk.failing = did;
  walk.reached = [];
  await member("phone");
  expect(walk.reached).toContain(did);
  return walk.reached;
}

const SEND = "Sends the application";
const ONCE_SENT = [
  "Follows the link to their application",
  "Looks again while the answer is lost, and tries once more",
  "Loses the signal while the page opens, and gets it back",
  "Finds the letter about the application",
];

it("sends nothing from a form that never got back to its last page", async () => {
  const reached = await reachedWhenFailing("Saves the draft and loads the page again");
  for (const did of [SEND, ...ONCE_SENT]) expect(reached).not.toContain(did);
  expect(reached).toContain("Opens the letter of intent");
});

it.each(["Adds a planting plan of 3 MB", "Looks for the planting plan and opens it"])("still sends the application when this fails: %s", async (did) => {
  expect(await reachedWhenFailing(did)).toEqual(expect.arrayContaining([SEND, ...ONCE_SENT]));
});

it("looks for no application that was never sent", async () => {
  const reached = await reachedWhenFailing(SEND);
  for (const did of ONCE_SENT) expect(reached).not.toContain(did);
});

/**
 * A provider that turns our key away (server/_core/llm.ts, server/lib/aiKeyAlert.ts).
 *
 * On 2026-12-23 OpenRouter answered every question with 401 "User not found."
 * and the site never asked anybody else, for hours. These tests refuse the key
 * at one provider or both and look at who is asked, what a visitor reads, and
 * what the owner is told.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const sdk = vi.hoisted(() => ({
  asked: [] as string[],
  /** The error each host answers with; none means it answers. */
  refuse: {} as Record<string, unknown>,
}));

vi.mock("@anthropic-ai/sdk", () => {
  class FakeAnthropic {
    host: string;
    constructor(opts: { baseURL?: string }) {
      this.host = opts.baseURL?.includes("openrouter.ai") ? "openrouter" : "anthropic";
    }
    private answer() {
      sdk.asked.push(this.host);
      if (sdk.refuse[this.host]) throw sdk.refuse[this.host];
    }
    messages = {
      create: async () => {
        this.answer();
        return { content: [{ type: "text", text: `hello from ${this.host}` }] };
      },
      stream: () => {
        const answer = () => this.answer();
        const host = this.host;
        return (async function* () {
          answer();
          yield { type: "content_block_delta", delta: { type: "text_delta", text: `hello from ${host}` } };
        })();
      },
    };
  }
  return { default: FakeAnthropic };
});

const settings = vi.hoisted(() => new Map<string, string>());
vi.mock("./db", () => ({
  getSiteSetting: vi.fn(async (key: string) => settings.get(key) ?? null),
  setSiteSetting: vi.fn(async (key: string, value: string) => { settings.set(key, value); }),
}));
const owner = vi.hoisted(() => ({ letters: [] as Array<{ title: string; content: string }>, accepts: true }));
vi.mock("./_core/notification", () => ({
  notifyOwner: vi.fn(async (letter: { title: string; content: string }) => { owner.letters.push(letter); return owner.accepts; }),
}));

import { invokeLLM, isFailoverError, isRefusedKey, LLMUnavailableError, streamLLM, _forgetRefusedKeysForTests } from "./_core/llm";
import { reportRefusedKey, _resetAiKeyAlertForTests } from "./lib/aiKeyAlert";
import { ENV } from "./_core/env";

/** What OpenRouter answered on the day. */
const REFUSED = Object.assign(new Error('401 {"type":"error","error":{"type":"authentication_error","message":"User not found."}}'), {
  status: 401,
  error: { type: "error", error: { type: "authentication_error", message: "User not found." } },
});
const NOON = new Date("2026-12-23T12:00:00Z");
const ask = [{ role: "user" as const, content: "hi" }];
const invoke = async () => (await invokeLLM({ messages: ask })).choices[0]!.message.content;
const stream = async () => { let text = ""; await streamLLM({ messages: ask }, (t) => { text += t; }); return text; };

let keys: Pick<typeof ENV, "openrouterApiKey" | "anthropicApiKey" | "llmModelLightFree">;
beforeEach(() => {
  keys = { openrouterApiKey: ENV.openrouterApiKey, anthropicApiKey: ENV.anthropicApiKey, llmModelLightFree: ENV.llmModelLightFree };
  Object.assign(ENV, { openrouterApiKey: "test-key", anthropicApiKey: "test-key-2", llmModelLightFree: "" });
  sdk.asked.length = 0;
  sdk.refuse = {};
  settings.clear();
  owner.letters.length = 0;
  owner.accepts = true;
  _forgetRefusedKeysForTests();
  _resetAiKeyAlertForTests();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.useFakeTimers({ toFake: ["Date"], now: NOON });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  Object.assign(ENV, keys);
});

describe("one provider refuses our key", () => {
  beforeEach(() => { sdk.refuse = { openrouter: REFUSED }; });

  it.each([["a whole answer", invoke], ["an answer as it is written", stream]])("the other one gives %s", async (_name, question) => {
    expect(await question()).toBe("hello from anthropic");
    expect(sdk.asked).toEqual(["openrouter", "anthropic"]);
  });

  it("the next question goes straight to the one that works, and the first gets another try after ten minutes", async () => {
    await invoke();
    sdk.asked.length = 0;
    await stream();
    expect(sdk.asked).toEqual(["anthropic"]);
    vi.setSystemTime(NOON.getTime() + 11 * 60_000);
    sdk.asked.length = 0;
    await invoke();
    expect(sdk.asked).toEqual(["openrouter", "anthropic"]);
  });

  it("the owner is told once a day, whichever server meets it", async () => {
    await invoke();
    await vi.waitFor(() => expect(settings.size).toBe(1));
    expect(owner.letters).toHaveLength(1);
    expect(owner.letters[0]!.title).toBe("The site's OpenRouter key is refused");
    expect(owner.letters[0]!.content).toContain("The site asks Anthropic instead.");
    // The other server, which remembers nothing of this one.
    _resetAiKeyAlertForTests();
    await reportRefusedKey("openrouter", "anthropic", new Date(NOON.getTime() + 60 * 60_000));
    expect(owner.letters).toHaveLength(1);
    await reportRefusedKey("openrouter", "anthropic", new Date(NOON.getTime() + 25 * 60 * 60_000));
    expect(owner.letters).toHaveLength(2);
  });

  it("a letter that did not go out is tried again an hour later", async () => {
    owner.accepts = false;
    await reportRefusedKey("openrouter", "anthropic", NOON);
    await reportRefusedKey("openrouter", "anthropic", new Date(NOON.getTime() + 30 * 60_000));
    expect(owner.letters).toHaveLength(1);
    owner.accepts = true;
    await reportRefusedKey("openrouter", "anthropic", new Date(NOON.getTime() + 61 * 60_000));
    expect(owner.letters).toHaveLength(2);
    expect(settings.size).toBe(1);
  });
});

describe("both refuse", () => {
  beforeEach(() => { sdk.refuse = { openrouter: REFUSED, anthropic: Object.assign(new Error("invalid x-api-key"), { status: 401 }) }; });

  it.each([["a whole answer", invoke], ["an answer as it is written", stream]])("a visitor who wants %s reads plain words, and the log keeps the reason", async (_name, question) => {
    const err = await question().then(() => null, (e: unknown) => e as Error);
    expect(err).toBeInstanceOf(LLMUnavailableError);
    expect(err!.message).toBe("The AI can't answer right now. Please try again in a little while.");
    expect(err!.message).not.toMatch(/key|User not found|401/);
    expect((err!.cause as Error).message).toBe("invalid x-api-key");
  });

  it("the owner reads that the answers have stopped", async () => {
    await invoke().catch(() => {});
    await vi.waitFor(() => expect(owner.letters.map((l) => l.title)).toContain("AI answers on the site have stopped"));
  });
});

describe("a provider that is down", () => {
  it.each([
    ["answers 502", Object.assign(new Error("Bad gateway"), { status: 502 })],
    ["takes too long", Object.assign(new Error("Request timeout"), { status: 408 })],
    ["can't be reached", Object.assign(new Error("Connection error."), { status: undefined, cause: new Error("ECONNREFUSED") })],
    ["is out of budget", Object.assign(new Error("403"), { status: 403, error: { error: { message: "Budget limit exceeded (weekly limit)" } } })],
  ])("%s: the other one answers, and the owner gets no letter about a key", async (_name, trouble) => {
    sdk.refuse = { openrouter: trouble };
    expect(await invoke()).toBe("hello from anthropic");
    expect(await stream()).toBe("hello from anthropic");
    expect(sdk.asked).toEqual(["openrouter", "anthropic", "openrouter", "anthropic"]);
    expect(owner.letters).toEqual([]);
  });

  it("the log says what each one answered", async () => {
    sdk.refuse = { openrouter: REFUSED, anthropic: Object.assign(new Error("400"), { status: 400, error: { error: { message: "Your credit balance is too low" } } }) };
    await invoke().catch(() => {});
    const log = [...vi.mocked(console.warn).mock.calls, ...vi.mocked(console.error).mock.calls].flat().map(String).join("\n");
    expect(log).toContain("User not found.");
    expect(log).toContain("Your credit balance is too low");
  });
});

describe("what counts as a refused key", () => {
  it("a 401, and a 403 about the key", () => {
    expect(isRefusedKey({ status: 401, message: "User not found." })).toBe(true);
    expect(isRefusedKey({ status: 403, message: "This API key is disabled" })).toBe(true);
    expect(isFailoverError({ status: 401, message: "invalid x-api-key" })).toBe(true);
  });

  it("not a message the provider's moderation turned down: nobody else is asked", async () => {
    const flagged = Object.assign(new Error("Your chosen model requires moderation and your input was flagged"), { status: 403 });
    expect(isRefusedKey(flagged)).toBe(false);
    sdk.refuse = { openrouter: flagged };
    await expect(invoke()).rejects.toBeInstanceOf(LLMUnavailableError);
    expect(sdk.asked).toEqual(["openrouter"]);
  });

  it("not a refusal that only repeats the word key from the question", () => {
    expect(isRefusedKey({ status: 403, message: '403 {"error":{"message":"Blocked by a guardrail"},"input":"what is the key to a good soil?"}', error: { error: { message: "Blocked by a guardrail" } } })).toBe(false);
  });

  it("not a mistake of ours", () => {
    expect(isRefusedKey({ status: 400, message: "messages: at least one message is required" })).toBe(false);
    expect(isRefusedKey(new Error("could not parse JSON"))).toBe(false);
    expect(isRefusedKey(undefined)).toBe(false);
  });
});

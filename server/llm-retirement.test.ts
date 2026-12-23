/**
 * Retired models (ADR-43, ADR-45).
 *
 * OpenAI and OpenRouter stop serving openai/gpt-4o-mini on 2027-01-14, and the
 * tier variables on the server still name it. These tests hold a fixed clock on
 * both sides of that date and look at the request that actually leaves, so the
 * site keeps answering without anybody editing a variable that morning.
 */
import { describe, it, expect, beforeEach, afterEach, vi, type MockInstance } from "vitest";

const sdk = vi.hoisted(() => ({
  /** Every request body, with the host it was sent to. */
  sent: [] as Array<{ host: "openrouter" | "anthropic"; body: any }>,
  /** Set to throw instead of answering; return undefined to answer normally. */
  failWith: null as null | ((host: string, body: any) => unknown),
}));

vi.mock("@anthropic-ai/sdk", () => {
  class FakeAnthropic {
    host: "openrouter" | "anthropic";
    constructor(opts: { baseURL?: string }) {
      this.host = opts.baseURL?.includes("openrouter.ai") ? "openrouter" : "anthropic";
    }
    private answer(body: any) {
      sdk.sent.push({ host: this.host, body });
      const err = sdk.failWith?.(this.host, body);
      if (err) throw err;
    }
    messages = {
      create: async (body: any) => {
        this.answer(body);
        return body.tools
          ? { content: [{ type: "tool_use", name: body.tools[0].name, input: { ok: true } }] }
          : { content: [{ type: "text", text: '{"ok":true}' }] };
      },
      stream: (body: any) => {
        const answer = () => this.answer(body);
        return (async function* () {
          answer();
          yield { type: "content_block_delta", delta: { type: "text_delta", text: "hello" } };
        })();
      },
    };
  }
  return { default: FakeAnthropic };
});

import {
  invokeLLM,
  streamLLM,
  isFailoverError,
  resolveRetiredModel,
  RETIRED_MODELS,
  _providerChainForTests,
  _resetModelNoticesForTests,
} from "./_core/llm";
import { ENV } from "./_core/env";

const DAY_BEFORE = new Date("2027-01-13T23:59:59Z");
const THE_DAY = new Date("2027-01-14T00:00:00Z");
const MONTHS_AFTER = new Date("2027-06-01T12:00:00Z");

const ask = [{ role: "user" as const, content: "hi" }];
const schema = { name: "reply", schema: { type: "object", properties: { ok: { type: "boolean" } } } };

let saved: Pick<
  typeof ENV,
  "openrouterApiKey" | "anthropicApiKey" | "llmModelLight" | "llmModelStandard" | "llmModelComplex" | "llmModelLightFree"
>;
let warn: MockInstance<typeof console.warn>;

beforeEach(() => {
  saved = {
    openrouterApiKey: ENV.openrouterApiKey,
    anthropicApiKey: ENV.anthropicApiKey,
    llmModelLight: ENV.llmModelLight,
    llmModelStandard: ENV.llmModelStandard,
    llmModelComplex: ENV.llmModelComplex,
    llmModelLightFree: ENV.llmModelLightFree,
  };
  ENV.openrouterApiKey = "test-key";
  ENV.anthropicApiKey = "test-key-2";
  ENV.llmModelStandard = "openai/gpt-4o-mini";
  ENV.llmModelComplex = "openai/gpt-4o-mini";
  ENV.llmModelLightFree = "";
  sdk.sent.length = 0;
  sdk.failWith = null;
  _resetModelNoticesForTests();
  warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.useFakeTimers({ toFake: ["Date"] });
});

afterEach(() => {
  vi.useRealTimers();
  warn.mockRestore();
  Object.assign(ENV, saved);
  for (const key of Object.keys(RETIRED_MODELS)) if (key.startsWith("test/")) delete RETIRED_MODELS[key];
});

describe("the real list", () => {
  const NOTICE = [
    "openai/gpt-4o",
    "openai/gpt-4o-2024-08-06",
    "openai/gpt-4o-2024-11-20",
    "openai/gpt-4o-mini",
    "openai/gpt-4o-mini-2024-07-18",
    "openai/gpt-4.1",
    "openai/gpt-4.1-2025-04-14",
    "openai/gpt-4.1-mini",
    "openai/gpt-4.1-mini-2025-04-14",
  ];

  it("gives every model in the January notice a harness-passed replacement from the 14th", () => {
    const passed = Object.values(RETIRED_MODELS)
      .flatMap((r) => r.replacements)
      .filter((r) => r.passedHarness)
      .map((r) => r.model);
    for (const id of NOTICE) {
      expect(passed, id).toContain(resolveRetiredModel(id, THE_DAY));
      expect(passed, id).toContain(resolveRetiredModel(id, MONTHS_AFTER));
    }
  });

  it("covers variant suffixes and stray spaces in a Railway variable", () => {
    const target = resolveRetiredModel("openai/gpt-4o-mini", THE_DAY);
    expect(resolveRetiredModel("openai/gpt-4o-mini:floor", THE_DAY)).toBe(target);
    expect(resolveRetiredModel(" OpenAI/gpt-4o-mini ", THE_DAY)).toBe(target);
  });

  it("leaves models that are staying alone, on any date", () => {
    for (const id of ["google/gemini-2.5-flash-lite", "openai/gpt-6-luna", "openai/gpt-4.1-nano", "google/gemini-3.5-flash"]) {
      expect(resolveRetiredModel(id, MONTHS_AFTER), id).toBe(id);
    }
  });

  it("never points at a slug this OpenRouter account cannot reach, or at another retired model", () => {
    for (const [id, entry] of Object.entries(RETIRED_MODELS)) {
      expect(entry.retiresOn, id).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      for (const r of entry.replacements) {
        expect(r.model, id).not.toMatch(/^(anthropic\/|claude-)/);
        expect(RETIRED_MODELS[r.model], `${id} -> ${r.model}`).toBeUndefined();
        if (r.passedHarness) expect(r.passedHarness, r.model).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      }
    }
  });
});

describe("which replacement is used, and when", () => {
  it("keeps the named model until its last day while the first choice is untested", () => {
    RETIRED_MODELS["test/old"] = {
      retiresOn: "2027-01-14",
      replacements: [
        { model: "test/first-choice", passedHarness: null },
        { model: "test/standby", passedHarness: "2026-07-17" },
      ],
    };
    expect(resolveRetiredModel("test/old", DAY_BEFORE)).toBe("test/old");
    expect(resolveRetiredModel("test/old", THE_DAY)).toBe("test/standby");
  });

  it("moves early once the first choice has passed the harness", () => {
    RETIRED_MODELS["test/old"] = {
      retiresOn: "2027-01-14",
      replacements: [
        { model: "test/first-choice", passedHarness: "2026-12-28" },
        { model: "test/standby", passedHarness: "2026-07-17" },
      ],
    };
    expect(resolveRetiredModel("test/old", DAY_BEFORE)).toBe("test/first-choice");
    expect(resolveRetiredModel("test/old", THE_DAY)).toBe("test/first-choice");
  });

  it("skips a replacement that has itself been retired by then", () => {
    RETIRED_MODELS["test/old"] = {
      retiresOn: "2027-01-14",
      replacements: [
        { model: "test/also-old", passedHarness: "2026-12-28" },
        { model: "test/standby", passedHarness: "2026-07-17" },
      ],
    };
    RETIRED_MODELS["test/also-old"] = { retiresOn: "2027-03-01", replacements: [] };
    expect(resolveRetiredModel("test/old", THE_DAY)).toBe("test/also-old");
    expect(resolveRetiredModel("test/old", MONTHS_AFTER)).toBe("test/standby");
  });

  it("answers null when nothing has passed, so the caller can fall through", () => {
    RETIRED_MODELS["test/old"] = {
      retiresOn: "2027-01-14",
      replacements: [{ model: "test/first-choice", passedHarness: null }],
    };
    expect(resolveRetiredModel("test/old", DAY_BEFORE)).toBe("test/old");
    expect(resolveRetiredModel("test/old", THE_DAY)).toBeNull();
  });
});

describe("the request that leaves the server", () => {
  // Read from the list so these hold on the day somebody records a pass for the
  // first choice, which moves the "before" answer early on purpose.
  const first = () => RETIRED_MODELS["openai/gpt-4o-mini"].replacements[0];
  const before = () => (first().passedHarness ? first().model : "openai/gpt-4o-mini");

  it("changes model on the 14th for plain, structured and streamed calls", async () => {
    vi.setSystemTime(DAY_BEFORE);
    await invokeLLM({ messages: ask });
    expect(sdk.sent.map((s) => s.body.model)).toEqual([before()]);

    sdk.sent.length = 0;
    vi.setSystemTime(THE_DAY);
    await invokeLLM({ messages: ask });
    await invokeLLM({ messages: ask, task: "complex", outputSchema: schema });
    let streamed = "";
    await streamLLM({ messages: ask }, (t) => (streamed += t));
    expect(streamed).toBe("hello");
    const target = resolveRetiredModel("openai/gpt-4o-mini", THE_DAY);
    expect(target).not.toBe("openai/gpt-4o-mini");
    expect(sdk.sent.map((s) => [s.host, s.body.model])).toEqual([
      ["openrouter", target],
      ["openrouter", target],
      ["openrouter", target],
    ]);
  });

  it("still sends the pictures, for the ship cook and the shipwright", async () => {
    vi.setSystemTime(THE_DAY);
    await invokeLLM({
      messages: [{ role: "user", content: "what is this?", imageUrls: ["https://assets.regencivics.earth/x.jpg"] }],
      outputSchema: schema,
    });
    expect(sdk.sent[0].body.model).not.toBe("openai/gpt-4o-mini");
    expect(sdk.sent[0].body.messages[0].content[0]).toEqual({
      type: "image",
      source: { type: "url", url: "https://assets.regencivics.earth/x.jpg" },
    });
  });

  it("says so in the log once, naming the variable's model, the date and the new model", async () => {
    vi.setSystemTime(THE_DAY);
    await invokeLLM({ messages: ask });
    await invokeLLM({ messages: ask });
    const lines = warn.mock.calls.map((c: unknown[]) => String(c[0]));
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/^\[llm\] [^\n]+$/);
    expect(lines[0]).toContain("standard tier");
    expect(lines[0]).toContain("openai/gpt-4o-mini");
    expect(lines[0]).toContain("2027-01-14");
    expect(lines[0]).toContain(String(resolveRetiredModel("openai/gpt-4o-mini", THE_DAY)));
  });

  it("gives warning before the date, and says what will happen on it", async () => {
    RETIRED_MODELS["test/old"] = { retiresOn: "2027-01-14", replacements: [{ model: "test/new", passedHarness: null }] };
    ENV.llmModelStandard = "test/old";
    vi.setSystemTime(DAY_BEFORE);
    await invokeLLM({ messages: ask });
    expect(sdk.sent.map((s) => s.body.model)).toEqual(["test/old"]);
    expect(warn.mock.calls).toEqual([
      ["[llm] standard tier names test/old, which retires on 2027-01-14. From that day it uses the Anthropic failover."],
    ]);
  });

  it("goes straight to the Anthropic failover when no replacement has passed", async () => {
    RETIRED_MODELS["test/old"] = { retiresOn: "2027-01-14", replacements: [{ model: "test/new", passedHarness: null }] };
    ENV.llmModelStandard = "test/old";
    vi.setSystemTime(THE_DAY);
    const res = await invokeLLM({ messages: ask });
    expect(res.choices[0].message.content).toBe('{"ok":true}');
    expect(sdk.sent.map((s) => s.host)).toEqual(["anthropic"]);
    expect(warn.mock.calls.map((c: unknown[]) => String(c[0])).join("\n")).toMatch(/no replacement has passed/);
  });

  it("still tries the retired name when there is no failover key, because an empty chain helps nobody", () => {
    RETIRED_MODELS["test/old"] = { retiresOn: "2027-01-14", replacements: [] };
    ENV.llmModelStandard = "test/old";
    ENV.anthropicApiKey = "";
    vi.setSystemTime(THE_DAY);
    expect(_providerChainForTests("standard")).toEqual([{ provider: "openrouter", model: "test/old" }]);
    expect(String(warn.mock.calls[0][0])).toContain("No failover key is set");
  });

  it("drops a retired model from the free lane instead of paying for its replacement twice", () => {
    ENV.llmModelLight = "google/gemini-2.5-flash-lite";
    ENV.llmModelLightFree = "openai/gpt-4o-mini:free";
    vi.setSystemTime(THE_DAY);
    const chain = _providerChainForTests("light").map((c) => c.model);
    expect(chain[0]).toBe("google/gemini-2.5-flash-lite");
    expect(chain).toHaveLength(2);
  });
});

describe("a model that disappears without warning", () => {
  // The SDK builds err.message as `${status} ${JSON body}` and leaves the body
  // on err.error, so these are the shapes isFailoverError really receives.
  const sdkError = (status: number, message: string) => {
    const body = { type: "error", error: { type: "not_found_error", message } };
    return Object.assign(new Error(`${status} ${JSON.stringify(body)}`), { status, error: body });
  };

  it("fails over on OpenRouter's wording for a model nobody serves any more", () => {
    // Neither "model" nor "provider" appears in this one, so the old check let
    // it through as an ordinary error and the visitor got the failure.
    expect(isFailoverError(sdkError(404, "No endpoints found for openai/gpt-4o-mini."))).toBe(true);
    expect(isFailoverError(sdkError(503, "There is no available model provider that meets your routing requirements."))).toBe(true);
    expect(isFailoverError(sdkError(410, "Gone"))).toBe(true);
    expect(isFailoverError(sdkError(400, "The model `gpt-4o-mini` has been retired."))).toBe(true);
    expect(isFailoverError(sdkError(400, "The model `gpt-4o-mini` has been deprecated, learn more here"))).toBe(true);
  });

  it("still surfaces an ordinary bad request that mentions a deprecated parameter", () => {
    expect(isFailoverError(sdkError(400, "`temperature` is deprecated for this model."))).toBe(false);
    expect(isFailoverError(sdkError(400, "messages: at least one message is required"))).toBe(false);
    expect(isFailoverError(sdkError(404, "route not found"))).toBe(false);
  });

  it("answers the visitor from the failover when the primary has vanished", async () => {
    vi.setSystemTime(DAY_BEFORE);
    sdk.failWith = (host, body) =>
      host === "openrouter" ? sdkError(404, `No endpoints found for ${body.model}.`) : undefined;
    const res = await invokeLLM({ messages: ask, outputSchema: schema });
    expect(res.choices[0].message.content).toBe('{"ok":true}');
    expect(sdk.sent.map((s) => s.host)).toEqual(["openrouter", "anthropic"]);
  });
});

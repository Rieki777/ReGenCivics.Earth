import Anthropic from "@anthropic-ai/sdk";
import { reportRefusedKey } from "../lib/aiKeyAlert";
import { ENV } from "./env";

export type Role = "system" | "user" | "assistant";

export type Message = {
  role: Role;
  content: string;
  /**
   * Optional image URLs attached to this message (user turns only). Each becomes
   * an image block ahead of the text, so vision-capable models actually see the
   * picture. URLs must be publicly reachable (our R2 asset domain qualifies);
   * callers are responsible for only passing our own asset URLs.
   */
  imageUrls?: string[];
};

/**
 * Task tiers for cheapest-model-for-the-job routing (ADR-43). Call sites tag
 * each call with the kind of work it is; the OpenRouter path picks the least
 * expensive model that handles that tier well. Untagged calls get "standard".
 *
 * - "light": classification, routing, tagging, alt text, translation, small
 *   JSON extraction. Quality bar is modest; volume can be high.
 * - "standard": persona chat, guides, companions, writing in voice, transcript
 *   summaries, structured form turns. The default.
 * - "complex": governance synthesis, decision drafting, executive briefings.
 *   Low volume, reasoning-heavy, worth a frontier model.
 */
export type LLMTask = "light" | "standard" | "complex";

export type JsonSchema = {
  name: string;
  schema: Record<string, unknown>;
  strict?: boolean;
};

export type OutputSchema = JsonSchema;

export type ResponseFormat =
  | { type: "text" }
  | { type: "json_object" }
  | { type: "json_schema"; json_schema: JsonSchema };

export type InvokeParams = {
  messages: Message[];
  maxTokens?: number;
  max_tokens?: number;
  outputSchema?: OutputSchema;
  output_schema?: OutputSchema;
  responseFormat?: ResponseFormat;
  response_format?: ResponseFormat;
  /** Cheapest-model routing tier; defaults to "standard". See LLMTask. */
  task?: LLMTask;
};

// OpenAI-compatible result shape maintained for backwards compatibility
export type InvokeResult = {
  id: string;
  created: number;
  model: string;
  choices: Array<{
    index: number;
    message: {
      role: "assistant";
      content: string;
    };
    finish_reason: string | null;
  }>;
};

// OpenRouter serves the Anthropic Messages protocol at /api/v1/messages, so the
// SDK works unchanged: baseURL swaps the host, authToken sends the OpenRouter
// key as a Bearer header (OpenRouter rejects x-api-key auth). OpenRouter is the
// PRIMARY provider (ADR-43): every call routes there with the cheapest model
// for its task tier, and first-party Anthropic is the failover.
const OPENROUTER_BASE_URL = "https://openrouter.ai/api";

// Anthropic model for the direct (failover) path. Fast and inexpensive, and it
// supports the tool-forced structured output the companion relies on. Override
// with AI_MODEL set to any bare `claude-*` id.
const DEFAULT_ANTHROPIC_MODEL = "claude-haiku-4-5-20251001";

export function isLLMConfigured(): boolean {
  return Boolean(ENV.openrouterApiKey || ENV.anthropicApiKey);
}

// ── Global cost circuit-breaker ──────────────────────────────────────────────
// Site-wide daily ceilings across EVERY invokeLLM/streamLLM call, so a runaway
// feature, a retry loop, or a bot hammering a public AI surface cannot burn
// unbounded spend. This closes the "no global cost circuit-breaker" gap flagged
// in .ai/docs/security/AI-AUTOMATION-RISKS.md.
//
// Counters live in memory and reset at midnight UTC (same trade-off as the
// videoSummary rate limiter: a restart resets them, which is acceptable for a
// safety net whose ceilings are far above normal daily use). Tokens are
// estimated at ~4 chars per token on both input and output; the estimate only
// needs to be right within 2x for a ceiling to do its job.

export class LLMBudgetExceededError extends Error {
  constructor(which: "calls" | "tokens", used: number, budget: number) {
    super(
      `LLM daily ${which} budget exceeded (${used} >= ${budget}). ` +
        `Resets at midnight UTC. Raise LLM_DAILY_${which === "calls" ? "CALL" : "TOKEN"}_BUDGET if intentional.`
    );
    this.name = "LLMBudgetExceededError";
  }
}

/** No provider answered. The provider's own error is the cause, for the log. */
export class LLMUnavailableError extends Error {
  constructor(cause: unknown) {
    super("The AI can't answer right now. Please try again in a little while.", { cause });
    this.name = "LLMUnavailableError";
  }
}

const budget = {
  day: new Date().toISOString().slice(0, 10),
  calls: 0,
  estTokens: 0,
  trippedAt: null as string | null,
};

function rollBudgetDay() {
  const today = new Date().toISOString().slice(0, 10);
  if (budget.day !== today) {
    budget.day = today;
    budget.calls = 0;
    budget.estTokens = 0;
    budget.trippedAt = null;
  }
}

export function estimateTokens(text: string): number {
  return Math.ceil((text?.length ?? 0) / 4);
}

/** Throws LLMBudgetExceededError when a daily ceiling is hit. Call before dispatch. */
function checkLLMBudget(inputChars: number): void {
  rollBudgetDay();
  const callCap = ENV.llmDailyCallBudget;
  const tokenCap = ENV.llmDailyTokenBudget;
  if (callCap > 0 && budget.calls >= callCap) {
    if (!budget.trippedAt) {
      budget.trippedAt = new Date().toISOString();
      console.error(`[llm] DAILY CALL BUDGET TRIPPED at ${budget.trippedAt} (${budget.calls}/${callCap})`);
    }
    throw new LLMBudgetExceededError("calls", budget.calls, callCap);
  }
  const incoming = Math.ceil(inputChars / 4);
  if (tokenCap > 0 && budget.estTokens + incoming >= tokenCap) {
    if (!budget.trippedAt) {
      budget.trippedAt = new Date().toISOString();
      console.error(`[llm] DAILY TOKEN BUDGET TRIPPED at ${budget.trippedAt} (~${budget.estTokens}/${tokenCap})`);
    }
    throw new LLMBudgetExceededError("tokens", budget.estTokens + incoming, tokenCap);
  }
}

function recordLLMUsage(inputChars: number, outputChars: number): void {
  rollBudgetDay();
  budget.calls += 1;
  budget.estTokens += Math.ceil((inputChars + outputChars) / 4);
}

/** Read-only budget snapshot for admin surfaces and tests. */
export function getLLMBudgetStatus() {
  rollBudgetDay();
  return {
    day: budget.day,
    calls: budget.calls,
    callBudget: ENV.llmDailyCallBudget,
    estTokens: budget.estTokens,
    tokenBudget: ENV.llmDailyTokenBudget,
    trippedAt: budget.trippedAt,
  };
}

/** Test-only reset. */
export function _resetLLMBudgetForTests(): void {
  budget.day = new Date().toISOString().slice(0, 10);
  budget.calls = 0;
  budget.estTokens = 0;
  budget.trippedAt = null;
}

// Exported for tests only: exercise the breaker without a network call.
export const _llmBudgetInternals = { checkLLMBudget, recordLLMUsage };

function totalInputChars(messages: Message[]): number {
  let n = 0;
  for (const m of messages) n += m.content?.length ?? 0;
  return n;
}

/**
 * Convert one of our messages to the Anthropic wire shape. Text-only messages
 * pass the string straight through; messages carrying imageUrls become a block
 * array (images first, then the text) so the model sees the pictures.
 */
function toAnthropicMessage(m: Message): { role: "user" | "assistant"; content: string | Anthropic.ContentBlockParam[] } {
  const role = m.role as "user" | "assistant";
  if (!m.imageUrls?.length) return { role, content: m.content };
  const blocks: Anthropic.ContentBlockParam[] = m.imageUrls
    .slice(0, 4)
    .map((url) => ({ type: "image" as const, source: { type: "url" as const, url } }));
  blocks.push({ type: "text" as const, text: m.content });
  return { role, content: blocks };
}

type Provider = "anthropic" | "openrouter";
interface ProviderEntry {
  provider: Provider;
  client: Anthropic;
  model: string;
}

let _anthropic: Anthropic | null = null;
let _openrouter: Anthropic | null = null;

function anthropicClient(): Anthropic {
  if (!_anthropic) _anthropic = new Anthropic({ apiKey: ENV.anthropicApiKey });
  return _anthropic;
}

function openrouterClient(): Anthropic {
  if (!_openrouter) {
    _openrouter = new Anthropic({
      // When the other provider can stand in, don't keep a person waiting on
      // this one: two minutes at most (the SDK's own limit is ten), and no
      // second try of the same question.
      ...(ENV.anthropicApiKey ? { timeout: 2 * 60 * 1000, maxRetries: 0 } : {}),
      // apiKey MUST be null, not merely omitted. The SDK falls back to
      // process.env.ANTHROPIC_API_KEY when apiKey is undefined and sends it as
      // an x-api-key header alongside our Bearer token. OpenRouter reads that
      // header as an Anthropic BYOK credential and pins routing to the
      // anthropic provider, so every non-Anthropic model then 404s with "No
      // allowed providers are available for the selected model"
      // (available_providers: google-vertex/google-ai-studio,
      // requested_providers: anthropic).
      //
      // That silently disabled OpenRouter for ALL THREE tiers on production:
      // light, standard and complex each 404'd and failed over to first-party
      // Anthropic, so every LLM call in the app ran on the failover model while
      // ADR-43's cheapest-model routing looked configured and did nothing. It
      // only reproduces when ANTHROPIC_API_KEY is present in the environment,
      // which is why local runs without that key never showed it.
      //
      // It also meant our Anthropic key was transmitted to OpenRouter on every
      // request. Verified 2026-07-24 by intercepting the outbound request.
      apiKey: null,
      authToken: ENV.openrouterApiKey,
      baseURL: OPENROUTER_BASE_URL,
      defaultHeaders: {
        "HTTP-Referer": "https://regencivics.earth",
        "X-Title": "ReGen Civics",
      },
    });
  }
  return _openrouter;
}

/** Test hook: the OpenRouter client must never carry an Anthropic api key. */
export function _openrouterClientForTests(): { apiKey: unknown; authToken: unknown } {
  const c = openrouterClient() as unknown as { apiKey: unknown; authToken: unknown };
  return { apiKey: c.apiKey, authToken: c.authToken };
}

function anthropicModel(): string {
  // Bare claude-* id. Respect AI_MODEL only when it names one (AI_MODEL is often
  // "openrouter/auto", which is not valid against the first-party API).
  return ENV.aiModel.startsWith("claude-") ? ENV.aiModel : DEFAULT_ANTHROPIC_MODEL;
}

// ── Reasoning-aware plumbing (ADR-45 part 3) ─────────────────────────────────
// Reasoning/thinking models break the classic call shapes: they reject forced
// tool_choice ("tool_choice 'specified' is incompatible with thinking
// enabled"), and their reasoning tokens consume small max_tokens budgets
// before any visible text emerges. For models matching the pattern in env.ts
// we: (1) request structured output as schema-in-prompt JSON instead of a
// forced tool, (2) floor max_tokens so the answer survives the thinking,
// (3) ask OpenRouter to exclude reasoning from the returned content, and
// (4) join every text block rather than reading only the first.

/** Floor for reasoning-model calls; thinking can eat thousands of tokens. */
const REASONING_MIN_TOKENS = 4096;

/** True when this model needs the reasoning-aware call shapes. Exported for tests. */
export function isReasoningModel(model: string): boolean {
  try {
    return new RegExp(ENV.llmReasoningModelPattern, "i").test(model);
  } catch {
    return false;
  }
}

/** OpenRouter-only extra body: reason internally, return clean text blocks. */
const REASONING_BODY = { reasoning: { exclude: true } };

function joinTextBlocks(content: Array<{ type: string; text?: string }>): string {
  return content
    .filter((b): b is { type: "text"; text: string } => b.type === "text" && typeof (b as any).text === "string")
    .map((b) => b.text)
    .join("");
}

/**
 * Pull the first JSON object out of model text (reasoning models answer
 * schema-in-prompt requests as text, sometimes fenced). Returns null when
 * nothing parseable is found. Exported for tests.
 */
export function extractJsonObject(text: string): Record<string, unknown> | null {
  const cleaned = text.replace(/```(?:json)?/gi, "").trim();
  const start = cleaned.indexOf("{");
  if (start === -1) return null;
  // Try progressively shorter suffixes from the last closing brace inward.
  for (let end = cleaned.lastIndexOf("}"); end > start; end = cleaned.lastIndexOf("}", end - 1)) {
    try {
      const parsed = JSON.parse(cleaned.slice(start, end + 1));
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed as Record<string, unknown>;
    } catch {
      // keep shrinking
    }
  }
  return null;
}

/**
 * Cheapest OpenRouter model that handles the tier well (ADR-43). Defaults live
 * in env.ts and are overridable per tier with LLM_MODEL_LIGHT / _STANDARD /
 * _COMPLEX Railway vars. Exported for tests.
 */
export function pickOpenRouterModel(task: LLMTask): string {
  switch (task) {
    case "light":
      return ENV.llmModelLight;
    case "complex":
      return ENV.llmModelComplex;
    default:
      return ENV.llmModelStandard;
  }
}

// ── Retired models ───────────────────────────────────────────────────────────
// A tier variable set on the server can go on naming a model after its maker
// switches it off, and changing a default in env.ts does nothing for a variable
// that is already set. So the switch happens here, by date, and nobody has to
// edit a variable that morning.
//
// `replacements` is in order of preference, and ADR-45 decides who may be used:
// only a model with a `passedHarness` date ever receives a request.
//   - From `retiresOn` (midnight UTC) on, the first one that has passed is used.
//   - Before that date the named model keeps working, unless the FIRST choice
//     has passed. Then the move happens straight away, with time to spare.
//   - If none has passed by the date, the tier goes to the Anthropic failover.
//
// To move to the first choice: run
//   npx tsx scripts/eval-llm-candidates.ts --model openai/gpt-6-luna --tier all
// and, when every prompt passes, put that day's date in `passedHarness`.

export type RetiredModel = {
  /** First day the model may not answer, YYYY-MM-DD, read as midnight UTC. */
  retiresOn: string;
  replacements: Array<{
    model: string;
    /** Day it passed every golden prompt (`--tier all`), or null if it has not. */
    passedHarness: string | null;
  }>;
};

// OpenAI and OpenRouter both name gpt-6-luna for all four (notices of October
// 2026). It costs less than gpt-4o-mini ($0.10/$0.50 per M against $0.15/$0.60)
// and it is a reasoning model, so it gets the call shapes above. It has not been
// through the harness yet. gemini-2.5-flash-lite has (5/5, ADR-45), it already
// carries the light tier, and Google lists no end date for it. Its pass is older
// than the harness's photo prompt, so run it once more when a key is at hand.
const GPT_4_SUCCESSORS: RetiredModel["replacements"] = [
  { model: "openai/gpt-6-luna", passedHarness: null },
  { model: "google/gemini-2.5-flash-lite", passedHarness: "2026-07-17" },
];

/** Keyed by the plain slug; dated and `:variant` forms are matched to it. */
export const RETIRED_MODELS: Record<string, RetiredModel> = {
  "openai/gpt-4o": { retiresOn: "2027-01-14", replacements: GPT_4_SUCCESSORS },
  "openai/gpt-4o-mini": { retiresOn: "2027-01-14", replacements: GPT_4_SUCCESSORS },
  "openai/gpt-4.1": { retiresOn: "2027-01-14", replacements: GPT_4_SUCCESSORS },
  "openai/gpt-4.1-mini": { retiresOn: "2027-01-14", replacements: GPT_4_SUCCESSORS },
};

/** "openai/gpt-4o-mini-2024-07-18:floor" and "openai/gpt-4o-mini" are one model. */
function retirementOf(model: string): RetiredModel | undefined {
  const slug = model.trim().toLowerCase().replace(/:.*$/, "").replace(/-\d{4}-\d{2}-\d{2}$/, "");
  return Object.hasOwn(RETIRED_MODELS, slug) ? RETIRED_MODELS[slug] : undefined;
}

function hasRetired(entry: RetiredModel | undefined, now: Date): boolean {
  return entry !== undefined && now.getTime() >= Date.parse(entry.retiresOn);
}

/**
 * The model to ask for when a tier names `model`: the same one, its tested
 * replacement, or null when it is gone and nothing tested can take over.
 */
export function resolveRetiredModel(model: string, now: Date = new Date()): string | null {
  const entry = retirementOf(model);
  if (!entry) return model;
  const usable = entry.replacements.filter((r) => r.passedHarness && !hasRetired(retirementOf(r.model), now));
  if (hasRetired(entry, now)) return usable[0]?.model ?? null;
  return usable[0] && usable[0] === entry.replacements[0] ? usable[0].model : model;
}

// One line per situation per server start. These run on every AI call.
const modelNotices = new Set<string>();
function noticeOnce(line: string): void {
  if (modelNotices.has(line)) return;
  modelNotices.add(line);
  console.warn(line);
}

/** Test-only reset. */
export function _resetModelNoticesForTests(): void {
  modelNotices.clear();
}

/**
 * The tier's OpenRouter model after retirements. Null means its model is gone
 * and nothing tested replaces it, so the chain skips a call that would fail and
 * starts at Anthropic. With no Anthropic key there is nowhere else to go, and
 * the retired name is still worth asking for.
 */
function openRouterModelFor(task: LLMTask): string | null {
  const named = pickOpenRouterModel(task);
  const entry = retirementOf(named);
  if (!entry) return named;
  const now = new Date();
  const model = resolveRetiredModel(named, now);
  const gone = hasRetired(entry, now);
  const what = `[llm] ${task} tier names ${named}, which ${gone ? "retired" : "retires"} on ${entry.retiresOn}`;
  if (model === named) {
    const next = resolveRetiredModel(named, new Date(entry.retiresOn));
    noticeOnce(`${what}. From that day it uses ${next ?? "the Anthropic failover"}.`);
  } else if (model) {
    noticeOnce(`${what}. Using ${model} instead.`);
  } else {
    const instead = ENV.anthropicApiKey ? "Using the Anthropic failover" : "No failover key is set, so still asking for it";
    noticeOnce(`${what}, and no replacement has passed the eval harness. ${instead}.`);
    return ENV.anthropicApiKey ? null : named;
  }
  return model;
}

/**
 * The ordered provider chain (ADR-43). OpenRouter runs FIRST when its key is
 * set, with the per-task cheapest model, or its tested replacement once that
 * model has retired; first-party Anthropic is the automatic fallback when
 * OpenRouter errors on credit/quota/rate limits or model routing (see
 * isFailoverError). If only one key is present, the chain has a single entry.
 */
function providerChain(task: LLMTask): ProviderEntry[] {
  const chain: ProviderEntry[] = [];
  if (ENV.openrouterApiKey) {
    // Opt-in free lane for the light tier: try the $0 variant first and fall
    // through to the paid light model when the free endpoint rate-limits (429)
    // or has no allowed provider under the account's data policy. Off unless
    // LLM_MODEL_LIGHT_FREE is set (see env.ts privacy gate).
    // A retired free model is dropped: the paid tier below already covers it.
    const free = task === "light" ? ENV.llmModelLightFree : "";
    if (free && resolveRetiredModel(free) === free) {
      chain.push({ provider: "openrouter", client: openrouterClient(), model: free });
    }
    const model = openRouterModelFor(task);
    if (model) chain.push({ provider: "openrouter", client: openrouterClient(), model });
  }
  if (ENV.anthropicApiKey) {
    chain.push({ provider: "anthropic", client: anthropicClient(), model: anthropicModel() });
  }
  if (chain.length === 0) {
    throw new Error("Neither ANTHROPIC_API_KEY nor OPENROUTER_API_KEY is configured");
  }
  return chain;
}

/**
 * A provider that refused our key goes last for a while, so that nobody waits
 * for the same refusal on every question. A new key means a new server, which
 * starts without this.
 */
const REFUSED_FOR_MS = 10 * 60 * 1000;
const refusedUntil = new Map<ProviderEntry["provider"], number>();

/** The chain in the order to ask it now. */
function askingOrder(task: LLMTask): ProviderEntry[] {
  const refused = (e: ProviderEntry) => (refusedUntil.get(e.provider) ?? 0) > Date.now();
  const chain = providerChain(task);
  return [...chain.filter((e) => !refused(e)), ...chain.filter(refused)];
}

/** Test-only reset. */
export function _forgetRefusedKeysForTests(): void {
  refusedUntil.clear();
}

/**
 * What to do with an error from `chain[i]`: "next" to ask the next provider, or
 * the error to throw. A refused key is remembered and the owner is told.
 */
function afterError(err: unknown, chain: ProviderEntry[], i: number): "next" | { error: unknown } {
  const { provider } = chain[i];
  const next = chain[i + 1];
  if (isRefusedKey(err)) {
    refusedUntil.set(provider, Date.now() + REFUSED_FOR_MS);
    const standIn = chain.find((e) => e.provider !== provider && (refusedUntil.get(e.provider) ?? 0) <= Date.now());
    void reportRefusedKey(provider, standIn?.provider ?? null);
  }
  const said = `${(err as any)?.status ?? "no answer"}: ${providerMessage(err)}`;
  if (next && isFailoverError(err)) {
    console.warn(`[llm] ${provider} did not answer (${said}). Asking ${next.provider}.`);
    return "next";
  }
  // A provider's own error names the provider and what it refused. That is for
  // our log, and the visitor gets plain words.
  if (typeof (err as any)?.status !== "number" && !isUnreachable(err)) return { error: err };
  console.error(`[llm] no AI answer. ${provider} said ${said}`);
  return { error: new LLMUnavailableError(err) };
}

/** Test-only view of the resolved chain (provider + model per hop). */
export function _providerChainForTests(task: LLMTask): Array<{ provider: string; model: string }> {
  return providerChain(task).map((e) => ({ provider: e.provider, model: e.model }));
}

/**
 * True when an error means the current provider is out of credits, over quota,
 * rate limited, overloaded, or cannot route the requested model, so trying the
 * next provider in the chain is worth it. Anthropic returns a 400 with a
 * "credit balance is too low" message when a workspace runs out of credits;
 * rate limits are 429 and overload is 529. With OpenRouter primary (ADR-43),
 * model-routing failures (a deprecated slug 404, or OpenRouter's "No allowed
 * providers are available for the selected model") also fail over: they took
 * every AI feature down at once on 2026-07-14, and the direct Anthropic path
 * still works when they happen. So does a refused key (isRefusedKey), which
 * did the same on 2026-12-23, and a provider that is down or can't be
 * reached. A retired model arrives as "No endpoints found
 * for openai/gpt-4o-mini", which says neither "model" nor "provider", so that
 * wording is matched by name. Other ordinary errors (a bad request) do NOT
 * fail over, so real bugs still surface. Exported for testing.
 */
export function isFailoverError(err: any): boolean {
  const status = err?.status ?? err?.statusCode;
  if (status === 402 || status === 408 || status === 410 || status === 429 || isRefusedKey(err)) return true;
  if (status >= 500 || isUnreachable(err)) return true;
  const msg = providerMessage(err).toLowerCase();
  if (status === 404) return /model|provider|no endpoints/.test(msg);
  if (/no allowed providers|no endpoints found|no available model provider|not a valid model/.test(msg)) return true;
  // "The model X has been retired", in whichever word the maker chose. "model"
  // has to come first, so "`temperature` is deprecated for this model" stays an
  // ordinary bad request.
  if (/\bmodel\b.*\b(deprecated|retired|decommissioned|discontinued|no longer (available|supported))\b/.test(msg)) return true;
  return /credit|billing|quota|budget|insufficient|balance|payment required|rate limit|over.?loaded/.test(msg);
}

/**
 * What the provider said. The SDK's own message is the whole answer as text,
 * the question it repeats included, so the provider's sentence comes first.
 */
function providerMessage(err: any): string {
  return String(err?.error?.error?.message ?? err?.error?.message ?? err?.message ?? "");
}

/** The question never got there: the SDK's connection errors carry no status, and its timeouts say so. */
function isUnreachable(err: any): boolean {
  return err != null && err.status === undefined && /^(connection error|request timed out)/i.test(String(err.message ?? ""));
}

/**
 * The provider turned our key away: revoked, deleted, or mistyped in the
 * settings. A 403 counts only when it is about the key, because OpenRouter also
 * answers 403 to a message its moderation flagged, and another provider is no
 * way around that.
 */
export function isRefusedKey(err: any): boolean {
  const status = err?.status ?? err?.statusCode;
  if (status === 401) return true;
  if (status !== 403) return false;
  const msg = providerMessage(err).toLowerCase();
  return /\bkey\b|credential|permission|disabled/.test(msg) && !/moderation|flagged/.test(msg);
}

async function withRetry<T>(fn: () => Promise<T>, retries = 3): Promise<T> {
  for (let attempt = 0; attempt < retries; attempt++) {
    try {
      return await fn();
    } catch (err: any) {
      const isOverloaded = err?.status === 529 || err?.error?.type === "overloaded_error";
      if (isOverloaded && attempt < retries - 1) {
        await new Promise(r => setTimeout(r, 2000 * Math.pow(2, attempt)));
        continue;
      }
      throw err;
    }
  }
  throw new Error("withRetry: exhausted retries");
}

/**
 * Run a non-streaming request against the provider chain, failing over to the
 * next provider when the current one signals credit/quota/rate limits.
 */
async function withProviderFailover<T>(task: LLMTask, run: (entry: ProviderEntry) => Promise<T>): Promise<T> {
  const chain = askingOrder(task);
  for (let i = 0; ; i++) {
    try {
      return await withRetry(() => run(chain[i]));
    } catch (err) {
      const then = afterError(err, chain, i);
      if (then !== "next") throw then.error;
    }
  }
}

export async function streamLLM(
  params: Pick<InvokeParams, "messages" | "maxTokens" | "max_tokens" | "task">,
  onChunk: (text: string) => void
): Promise<void> {
  const maxTokens = params.maxTokens ?? params.max_tokens ?? 8096;
  const inputChars = totalInputChars(params.messages);
  checkLLMBudget(inputChars);
  let outputChars = 0;

  const systemMessage = params.messages.find((m) => m.role === "system")?.content;
  const conversationMessages = params.messages
    .filter((m) => m.role !== "system")
    .map(toAnthropicMessage);

  const chain = askingOrder(params.task ?? "standard");
  for (let i = 0; ; i++) {
    const { provider, client, model } = chain[i];
    const reasoning = provider === "openrouter" && isReasoningModel(model);
    let emitted = false;
    try {
      const stream = client.messages.stream({
        model,
        max_tokens: reasoning ? Math.max(maxTokens, REASONING_MIN_TOKENS) : maxTokens,
        ...(systemMessage ? { system: systemMessage } : {}),
        messages: conversationMessages,
        ...(reasoning ? REASONING_BODY : {}),
      } as Anthropic.MessageStreamParams);
      for await (const event of stream) {
        if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
          emitted = true;
          outputChars += event.delta.text.length;
          onChunk(event.delta.text);
        }
      }
      recordLLMUsage(inputChars, outputChars);
      return;
    } catch (err) {
      // Only fail over before any text reached the client. Credit/quota errors
      // happen at request time (before the first chunk), so the case we care
      // about still fails over; failing over mid-stream would double the answer.
      if (emitted) throw err;
      const then = afterError(err, chain, i);
      if (then !== "next") throw then.error;
    }
  }
}

export async function invokeLLM(params: InvokeParams): Promise<InvokeResult> {
  const {
    messages,
    outputSchema,
    output_schema,
    responseFormat,
    response_format,
  } = params;
  const maxTokens = params.maxTokens ?? params.max_tokens ?? 8096;
  const inputChars = totalInputChars(messages);
  checkLLMBudget(inputChars);

  // Extract system message (Anthropic takes it as a separate param)
  const systemMessage = messages.find((m) => m.role === "system")?.content;
  const conversationMessages = messages
    .filter((m) => m.role !== "system")
    .map(toAnthropicMessage);

  // Determine if structured JSON output is needed
  const schema = outputSchema ?? output_schema;
  const format = responseFormat ?? response_format;
  const jsonSchema =
    schema ??
    (format?.type === "json_schema" ? format.json_schema : undefined);

  const { responseText, usedModel } = await withProviderFailover(params.task ?? "standard", async ({ provider, client, model }) => {
    const reasoning = provider === "openrouter" && isReasoningModel(model);
    const effectiveMax = reasoning ? Math.max(maxTokens, REASONING_MIN_TOKENS) : maxTokens;
    const extraBody = reasoning ? REASONING_BODY : {};

    if (jsonSchema) {
      if (reasoning) {
        // Reasoning endpoints reject forced tool_choice, so ask for the JSON
        // in the prompt and parse it out of the text answer.
        const schemaInstruction =
          `Respond with ONLY a single JSON object that matches this JSON Schema (no prose, no code fences):\n` +
          JSON.stringify(jsonSchema.schema);
        const system = systemMessage ? `${systemMessage}\n\n${schemaInstruction}` : schemaInstruction;
        const response = await client.messages.create({
          model,
          max_tokens: effectiveMax,
          system,
          messages: conversationMessages,
          ...extraBody,
        } as Anthropic.MessageCreateParamsNonStreaming);
        const parsed = extractJsonObject(joinTextBlocks(response.content));
        if (!parsed) throw new Error("Expected a JSON object in reasoning-model structured response");
        return { responseText: JSON.stringify(parsed), usedModel: model };
      }

      // Non-reasoning models: tool forcing stays the most reliable shape.
      const tool: Anthropic.Tool = {
        name: jsonSchema.name,
        description: "Return the structured response as specified",
        input_schema: jsonSchema.schema as Anthropic.Tool["input_schema"],
      };

      const response = await client.messages.create({
        model,
        max_tokens: effectiveMax,
        ...(systemMessage ? { system: systemMessage } : {}),
        messages: conversationMessages,
        tools: [tool],
        tool_choice: { type: "tool", name: jsonSchema.name },
      });

      const toolUse = response.content.find((b) => b.type === "tool_use");
      if (!toolUse || toolUse.type !== "tool_use") {
        throw new Error("Expected tool_use block in structured output response");
      }
      return { responseText: JSON.stringify(toolUse.input), usedModel: model };
    }

    const response = await client.messages.create({
      model,
      max_tokens: effectiveMax,
      ...(systemMessage ? { system: systemMessage } : {}),
      messages: conversationMessages,
      ...extraBody,
    } as Anthropic.MessageCreateParamsNonStreaming);
    const text = joinTextBlocks(response.content);
    return { responseText: text, usedModel: model };
  });

  recordLLMUsage(inputChars, responseText.length);

  return {
    id: `msg_${Date.now()}`,
    created: Math.floor(Date.now() / 1000),
    model: usedModel,
    choices: [
      {
        index: 0,
        message: { role: "assistant", content: responseText },
        finish_reason: "stop",
      },
    ],
  };
}

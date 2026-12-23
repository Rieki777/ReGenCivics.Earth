/**
 * Tells the owner when an AI provider turns our key away.
 *
 * On 2026-12-23 one provider refused the site's key for hours. Every AI answer
 * failed, the guide showed an empty bubble, and nobody was told. Now the next
 * provider answers (server/_core/llm.ts), and the owner gets one letter a day
 * until somebody puts a working key in the settings.
 */
const NAMES = {
  openrouter: { label: "OpenRouter", site: "openrouter.ai", variable: "OPENROUTER_API_KEY" },
  anthropic: { label: "Anthropic", site: "console.anthropic.com", variable: "ANTHROPIC_API_KEY" },
} as const;
export type AIProvider = keyof typeof NAMES;

const DAY_MS = 24 * 60 * 60 * 1000;
/** Every AI call meets the refusal, so this server looks at most this often. */
const LOOK_EVERY_MS = 60 * 60 * 1000;
const lookedAt = new Map<AIProvider, number>();

/** Test-only reset. */
export function _resetAiKeyAlertForTests(): void {
  lookedAt.clear();
}

export function refusedKeyLetter(provider: AIProvider, standIn: AIProvider | null): { title: string; content: string } {
  const { label, site, variable } = NAMES[provider];
  return {
    title: standIn ? `The site's ${label} key is refused` : "AI answers on the site have stopped",
    content: [
      `${label} turns away the key the site sends it.`,
      standIn
        ? `The site asks ${NAMES[standIn].label} instead. Ask the guide a question to see that it answers.`
        : "No other provider can stand in, so the guide, the tutors, the translations and every AI draft are down.",
      "",
      `To fix it: make a new key at ${site}, put it in Railway as ${variable} on the ReGenCivics.Earth service, and delete the old one.`,
      "",
      "You get this letter once a day until the key works.",
    ].join("\n"),
  };
}

/**
 * Says it in the log and writes to the owner, once a day for both servers
 * together. Never throws: whoever asked the AI something is waiting.
 */
export async function reportRefusedKey(provider: AIProvider, standIn: AIProvider | null, now: Date = new Date()): Promise<void> {
  const last = lookedAt.get(provider);
  if (last !== undefined && now.getTime() - last < LOOK_EVERY_MS) return;
  lookedAt.set(provider, now.getTime());
  const { title, content } = refusedKeyLetter(provider, standIn);
  console.error(`[llm] ${title}. ${content.split("\n")[0]} Set ${NAMES[provider].variable}.`);
  try {
    // Loaded when needed: the letter's own code asks the AI for nothing, but
    // both sides are imported by half the server.
    const [{ getSiteSetting, setSiteSetting }, { notifyOwner }] = await Promise.all([import("../db"), import("../_core/notification")]);
    const setting = `ai_key_refused_told_${provider}`;
    const told = Date.parse((await getSiteSetting(setting)) ?? "");
    if (Number.isFinite(told) && now.getTime() - told < DAY_MS) return;
    if (await notifyOwner({ title, content })) await setSiteSetting(setting, now.toISOString());
  } catch (err) {
    console.error("[llm] could not tell the owner about the refused key:", err);
  }
}

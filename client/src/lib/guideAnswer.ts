/**
 * Reads the guide's answer from /api/chat/stream while it is being written.
 *
 * The server has already answered 200 when the AI fails, so it says so inside
 * the stream. The guide used to read only the words, and a failed answer left
 * an empty bubble: for hours on 2026-12-23, on every page.
 */
export const GUIDE_SAYS = {
  failed: "Sorry, I can't answer right now. Please try again in a little while, or [write to us](/connect).",
  busy: "That's a lot of questions at once. Give me a minute, then ask again.",
  /** Added below an answer that broke off. */
  stopped: "\n\nI lost my thread there. Please ask me again.",
} as const;

export class GuideError extends Error {
  constructor(readonly kind: "failed" | "busy") {
    super(`The guide's answer: ${kind}`);
    this.name = "GuideError";
  }
}

/** Hands on each piece of the answer. Throws GuideError when there is none, or when it broke off. */
export async function readGuideAnswer(response: Response, onText: (text: string) => void): Promise<void> {
  if (response.status === 429) throw new GuideError("busy");
  if (!response.ok || !response.body) throw new GuideError("failed");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let said = false;
  let failed = false;
  const read = (line: string) => {
    if (!line.startsWith("data: ")) return;
    const data = line.slice(6);
    if (data === "[DONE]") return;
    try {
      const parsed = JSON.parse(data) as { content?: string; error?: string };
      if (parsed.error) failed = true;
      if (parsed.content) {
        said = true;
        onText(parsed.content);
      }
    } catch {
      // A line cut short says nothing.
    }
  };
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    lines.forEach(read);
  }
  read(buffer);
  if (failed || !said) throw new GuideError("failed");
}

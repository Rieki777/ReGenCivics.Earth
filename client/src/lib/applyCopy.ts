/**
 * The copy of a land project's application that this browser keeps, for words
 * that haven't reached the server yet. In a file of its own, because signing
 * out takes it away (useAuth) and the application page is large.
 *
 * It says whose it is. Without that, the next person on a shared computer
 * opened /apply on somebody else's answers, and three seconds later they were
 * saved under their name (2026-12-24).
 */
const KEY = "regen_apply_draft";

export type ApplyCopy = {
  answers: Record<string, unknown>;
  savedAt: number | null;
  /** When the saved row this copy was written against was last changed. */
  seen: number | null;
  /** The fields that weren't on the server. None in a copy from before 24 December 2026. */
  unsaved: string[] | null;
};

const number = (v: unknown) => (typeof v === "number" ? v : null);

/** The copy of this account, or one from before copies said whose they are. */
export function readApplyCopy(userId: number): ApplyCopy | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const { _for, _savedAt, _seen, _unsaved, ...answers } = JSON.parse(raw) as Record<string, unknown>;
    if (_for !== undefined && _for !== userId) return null;
    return { answers, savedAt: number(_savedAt), seen: number(_seen), unsaved: Array.isArray(_unsaved) ? _unsaved.map(String) : null };
  } catch { return null; }
}

export function writeApplyCopy(userId: number, answers: object, unsaved: string[], seen: number | null): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...answers, _for: userId, _savedAt: Date.now(), _seen: seen, _unsaved: unsaved }));
  } catch { /* no room, or storage is blocked */ }
}

export function dropApplyCopy(): void {
  try { localStorage.removeItem(KEY); } catch { /* storage is blocked */ }
}

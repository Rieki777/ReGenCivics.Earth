/**
 * The head of a quest's own address, /quest/:slug: its title, and the first
 * sentence of its description. The page sets it and the server answers with
 * it (server/lib/pageHead.ts), from the same quests.
 */
import { toSlug } from "@/utils/songSlug";

export interface NamedQuest {
  id?: number | string;
  questId?: string;
  slug?: string;
  title: string;
  description: string;
}

/** The names a quest goes by, the ones server/lib/recordExists.ts counts as a quest's. */
const answersTo = (quest: NamedQuest, name: string): boolean =>
  quest.slug === name ||
  quest.questId === name ||
  (quest.id !== undefined && (String(quest.id) === name || `quest-${quest.id}` === name)) ||
  toSlug(quest.title) === name;

/** Null for a name that no quest in the lists goes by. */
export function questHead(name: string, quests: readonly NamedQuest[]): { title: string; description: string } | null {
  const quest = quests.find((q) => answersTo(q, name.toLowerCase()));
  if (!quest) return null;
  return { title: quest.title, description: /^.*?[.!?](?=\s|$)/.exec(quest.description)?.[0] ?? quest.description };
}

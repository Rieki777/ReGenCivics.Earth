/**
 * After a forum post or one of its replies was edited, hidden, put back or
 * removed: this server process holds neither the post's words
 * (server/_core/crawler-content.ts) nor its standing (recordQuestions.ts) any
 * longer, so the next visitor gets what stands now. Another process keeps its
 * own for ten minutes at most.
 */
import { forgetForumWords } from "../_core/crawler-content";
import { forgetStanding } from "./recordQuestions";

export function forgetForumPost(id: number): void {
  forgetForumWords(id);
  forgetStanding("/community/post/:id", String(id));
}

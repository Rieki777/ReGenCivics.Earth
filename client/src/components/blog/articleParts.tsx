/**
 * A blog post's text, cut where a designed block stands in it. The page draws
 * the parts (pages/BlogPost.tsx), and the server writes the post's words from
 * the same parts (server/_core/blog-words.tsx).
 */
import type { ReactElement } from "react";
import { AnimalPopulationInfographic } from "@/components/AnimalPopulationInfographic";
import { FoodProductionInfographic } from "@/components/FoodProductionInfographic";
import { ArticleQuestCTA, SteeringEmotions, WatchTgsCurrie, WatchTgsHamant } from "@/components/blog/PlaysArticleBlocks";
import { ClaimSeedsCTA, FraudWarningCallout, NineFormsOfCapital } from "@/components/blog/SeedsContributionBlocks";
import { ShipArticleCTA, ShipPullQuote, ShipQuestSteps } from "@/components/blog/ShipArticleBlocks";

/** A paragraph that is one of these names stands for its block. */
export const SPECIAL_MARKERS: Record<string, ReactElement> = {
  '[FOOD_PRODUCTION_INFOGRAPHIC]': <FoodProductionInfographic />,
  '[ANIMAL_POPULATION_INFOGRAPHIC]': <AnimalPopulationInfographic />,
  '[CLAIM_SEEDS_BUTTON]': <ClaimSeedsCTA />,
  '[NINE_FORMS_OF_CAPITAL]': <NineFormsOfCapital />,
  '[FRAUD_WARNING]': <FraudWarningCallout />,
  '[SHIP_QUEST_STEPS]': <ShipQuestSteps />,
  '[SHIP_PULLQUOTE]': <ShipPullQuote />,
  '[SHIP_CTA]': <ShipArticleCTA />,
  '[WATCH_TGS_CURRIE]': <WatchTgsCurrie />,
  '[WATCH_TGS_HAMANT]': <WatchTgsHamant />,
  '[STEERING_EMOTIONS]': <SteeringEmotions />,
  '[PLAY_QUEST_CTA]': <ArticleQuestCTA />,
};

export type ArticlePart = { type: "markdown"; text: string } | { type: "component"; key: string };

/**
 * Consecutive paragraphs without a block stay one piece of markdown, so a
 * numbered list with gaps between its items stays one list and counts on.
 */
export function articleParts(content: string): ArticlePart[] {
  const parts: ArticlePart[] = [];
  for (const para of content.split("\n\n")) {
    const key = para.trim();
    const last = parts[parts.length - 1];
    if (SPECIAL_MARKERS[key] !== undefined) parts.push({ type: "component", key });
    else if (last?.type === "markdown") last.text += "\n\n" + para;
    else parts.push({ type: "markdown", text: para });
  }
  return parts;
}

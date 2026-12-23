import { trpc } from "@/lib/trpc";
import { UpQuestsView } from "./UpQuestsView";

/** The 16 Quests. What the page looks like is in UpQuestsView, which the server draws first. */
export default function UpQuests() {
  const overview = trpc.upGame.overview.useQuery(undefined, { staleTime: 30_000 });
  const upgrades = overview.data?.upgrades ?? [];
  return (
    <UpQuestsView upgradeCount={(slug) => (overview.isLoading ? null : upgrades.filter((u) => u.questSlugs.includes(slug)).length)} />
  );
}

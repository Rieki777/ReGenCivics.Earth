import { trpc } from "@/lib/trpc";
import { getUpQuest } from "@shared/upGame";
import { UpgradeCard, useMySignals } from "./upUi";
import { UpQuestView } from "./UpQuestView";
import UpNotFound from "./UpNotFound";

/** One Quest's page. What it looks like is in UpQuestView, which the server draws first. */
export default function UpQuest({ slug }: { slug: string }) {
  const quest = getUpQuest(slug);
  const overview = trpc.upGame.overview.useQuery(undefined, { staleTime: 30_000 });
  const mine = useMySignals();
  if (!quest) return <UpNotFound />;
  return (
    <UpQuestView
      quest={quest}
      upgrades={overview.isLoading ? null : (overview.data?.upgrades ?? []).filter((u) => u.questSlugs.includes(quest.slug))}
      card={(u) => <UpgradeCard upgrade={u} mine={mine.bySlug.get(u.slug)} />}
    />
  );
}

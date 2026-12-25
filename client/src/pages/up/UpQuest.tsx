import { trpc } from "@/lib/trpc";
import { getUpGame, getUpQuest } from "@shared/upGame";
import { MissionCard, SeatLegend } from "./upOrbit";
import { useMySignals } from "./upUi";
import { DidNotLoad, didNotLoad } from "./UpDidNotLoad";
import { useJoinQuest } from "./useJoinQuest";
import { UpQuestView } from "./UpQuestView";
import { UpQuestRest } from "./UpQuestRest";
import UpNotFound from "./UpNotFound";

/** One Quest's page. Its top is in UpQuestView, which the server draws first; the rest is in UpQuestRest. */
export default function UpQuest({ slug }: { slug: string }) {
  const quest = getUpQuest(slug);
  const overview = trpc.upGame.overview.useQuery(undefined, { staleTime: 30_000 });
  // On its own request, so the missions never wait for the Council.
  const council = trpc.upCouncil.council.useQuery({ questSlug: slug }, { enabled: Boolean(quest), staleTime: 30_000, trpc: { context: { skipBatch: true } } });
  const mine = useMySignals();
  const join = useJoinQuest(quest);
  if (!quest) return <UpNotFound />;
  const upgrades = overview.data?.upgrades.filter((u) => u.questSlugs.includes(quest.slug)) ?? null;
  return (
    <UpQuestView
      quest={quest}
      join={join}
      upgrades={upgrades}
      failed={didNotLoad(overview) ? <DidNotLoad query={overview} focusId="up-q-upgrades">This Quest's missions didn't load.</DidNotLoad> : undefined}
      card={(u) => <MissionCard mission={u} mine={mine.bySlug.get(u.slug)} here={quest.slug} />}
      legend={<SeatLegend />}
    >
      <UpQuestRest
        quest={quest}
        people={council.data?.members ?? null}
        failed={didNotLoad(council) ? <DidNotLoad query={council} focusId="up-q-council">This Council didn't load.</DidNotLoad> : undefined}
        showGame={Boolean(getUpGame(quest.gameSlug)) || upgrades?.length !== 0}
      />
    </UpQuestView>
  );
}

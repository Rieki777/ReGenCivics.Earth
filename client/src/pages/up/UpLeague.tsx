import { Link } from "wouter";
import { trpc } from "@/lib/trpc";
import { getUpLeague, upQuestsInLeague } from "@shared/upGame";
import { leagueInWords, leagueKey, questInWords, questLineKey } from "@shared/upWords";
import { ElementLabel, UpgradeCard, useMySignals } from "./upUi";
import { DidNotLoad, didNotLoad } from "./UpDidNotLoad";
import { Marked, useUpWords, Word } from "./UpWords";
import UpNotFound from "./UpNotFound";

export default function UpLeague({ league: key }: { league: string }) {
  const words = useUpWords();
  const known = getUpLeague(key);
  const overview = trpc.upGame.overview.useQuery(undefined, { staleTime: 30_000 });
  const mine = useMySignals();
  if (!known) return <UpNotFound />;
  const league = leagueInWords(known, words);
  const quests = upQuestsInLeague(league.key);
  const slugs = new Set(quests.map((q) => q.slug));
  const upgrades = overview.data?.upgrades.filter((u) => u.questSlugs.some((s) => slugs.has(s)));

  return (
    <>
      <section className="up-hero">
        <div className="up-wrap">
          <p className="up-eyebrow"><ElementLabel league={league.key}>{league.day}</ElementLabel></p>
          <h1 className="up-h1">{league.name}</h1>
          <p className="up-lead">
            <Marked k={leagueKey(league.key, "holds")}>{league.holds}</Marked>. <Marked k={leagueKey(league.key, "dayLine")}>{league.dayLine}</Marked>{" "}
            <Marked k={leagueKey(league.key, "leads")}>{league.leads}</Marked>
          </p>
          <div className="up-grid up-grid-4">
            {quests.map((q) => (
              <div key={q.slug} className={`up-card up-card-${league.key}`}>
                <h2 className="up-h3"><Link href={`/quests/${q.slug}`} className="up-heading-link">{q.name}</Link></h2>
                <p className="up-muted up-small" style={{ margin: 0 }}><Marked k={questLineKey(q.slug)}>{questInWords(q, words).line}</Marked></p>
              </div>
            ))}
          </div>
        </div>
      </section>
      <section className="up-section" aria-labelledby="up-l-upgrades">
        <div className="up-wrap">
          <h2 className="up-h2" id="up-l-upgrades"><Word k="page.league.upgradesTitle" fill={{ League: league.name }} /></h2>
          {didNotLoad(overview) ? (
            <DidNotLoad query={overview} focusId="up-l-upgrades">These Upgrades didn't load.</DidNotLoad>
          ) : !upgrades ? (
            <p className="up-muted up-loading-rest">Loading the Upgrades.</p>
          ) : upgrades.length === 0 ? (
            <p className="up-muted">No Upgrades here yet.</p>
          ) : (
            <div className="up-grid up-grid-2">
              {upgrades.map((u) => (
                <UpgradeCard key={u.slug} upgrade={u} mine={mine.bySlug.get(u.slug)} />
              ))}
            </div>
          )}
        </div>
      </section>
    </>
  );
}

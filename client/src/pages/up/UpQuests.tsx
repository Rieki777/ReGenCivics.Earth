import { Link } from "wouter";
import { trpc } from "@/lib/trpc";
import { UP_LEAGUES, upQuestsInLeague } from "@shared/upGame";
import { ElementLabel } from "./upUi";

export default function UpQuests() {
  const overview = trpc.upGame.overview.useQuery(undefined, { staleTime: 30_000 });
  const upgrades = overview.data?.upgrades ?? [];
  const countFor = (slug: string) => upgrades.filter((u) => u.questSlugs.includes(slug)).length;

  return (
    <section className="up-hero">
      <div className="up-wrap">
        <p className="up-eyebrow">The 16 Gaian Quests</p>
        <h1 className="up-h1">Collective missions, held in the commons</h1>
        <p className="up-lead">
          No organisation owns a Quest. Each one gathers everything 43 UP Games imagined about it, and each now has its own UP Game. Choose a Quest
          to see its Upgrades and signal the ones you want to work on.
        </p>
        <div className="up-stack" style={{ gap: 28 }}>
          {UP_LEAGUES.map((league) => (
            <section key={league.key} aria-labelledby={`up-l-${league.key}`}>
              <h2 className="up-h2" id={`up-l-${league.key}`}>
                <Link href={`/leagues/${league.key}`} className="up-heading-link">
                  <ElementLabel league={league.key}>{league.name}</ElementLabel>
                </Link>
              </h2>
              <p className="up-p up-muted">{league.holds}. {league.leads}</p>
              <div className="up-grid up-grid-2">
                {upQuestsInLeague(league.key).map((q) => (
                  <div key={q.slug} className={`up-card up-card-${league.key}`}>
                    <div className="up-row" style={{ justifyContent: "space-between" }}>
                      <h3 className="up-h3">
                        <Link href={`/quests/${q.slug}`} className="up-heading-link">{q.name}</Link>
                      </h3>
                      {q.launches2027 ? (
                        <span className="up-badge up-badge-launch">Launches 2027</span>
                      ) : (
                        <span className="up-badge up-badge-later">Within two years</span>
                      )}
                    </div>
                    <p className="up-muted" style={{ margin: "0 0 6px" }}>{q.line}</p>
                    <p className="up-small" style={{ margin: 0 }}>
                      {countFor(q.slug) === 1 ? "1 Upgrade so far" : `${countFor(q.slug)} Upgrades so far`}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      </div>
    </section>
  );
}

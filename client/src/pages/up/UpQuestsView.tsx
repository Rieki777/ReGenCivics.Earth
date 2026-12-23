import { Link } from "wouter";
import { UP_LEAGUES, upQuestsInLeague } from "@shared/upGame";
import { ElementLabel } from "./upMarks";

/** While the count is on its way the line keeps its height and says so, rather than claiming 0. */
function countLine(n: number | null): string {
  if (n === null) return "Counting its Upgrades";
  return n === 1 ? "1 Upgrade so far" : `${n} Upgrades so far`;
}

/**
 * The 16 Quests, as drawn from what it is given. The server renders it as the
 * page's first paint (server/_core/up-first-paint.tsx) and UpQuests.tsx
 * renders it again with the counts, so it may not import anything that needs a
 * browser: no tRPC, no auth, no upUi. `upgradeCount` gives null until the
 * Upgrades have loaded, which is all the server ever draws.
 */
export function UpQuestsView({ upgradeCount }: { upgradeCount: (questSlug: string) => number | null }) {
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
                      {countLine(upgradeCount(q.slug))}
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

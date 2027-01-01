import { Link } from "wouter";
import { UP_LEAGUES, upQuestsInLeague, upQuestStage } from "@shared/upGame";
import { leagueInWords, leagueKey, questInWords, questLineKey } from "@shared/upWords";
import { ElementLabel } from "./upMarks";
import { Marked, useUpWords, Word } from "./UpWords";

/** What is known of a Quest's count: null while it is on its way, "unknown" when it didn't load. */
type UpgradeCount = number | null | "unknown";

/** Without a count the line keeps its height and says something true, rather than claiming 0. */
function countLine(n: UpgradeCount): string {
  if (n === null) return "Counting its Upgrades";
  if (n === "unknown") return "Open it to see its Upgrades";
  return n === 1 ? "1 Upgrade so far" : `${n} Upgrades so far`;
}

/**
 * The 16 Quests, as drawn from what it is given. The server renders it as the
 * page's first paint (server/_core/up-first-paint.tsx) and UpQuests.tsx
 * renders it again with the counts, so it may not import anything that needs a
 * browser: no tRPC, no auth, no upUi. `upgradeCount` gives null until the
 * Upgrades have loaded, which is all the server ever draws.
 */
export function UpQuestsView({ upgradeCount }: { upgradeCount: (questSlug: string) => UpgradeCount }) {
  const words = useUpWords();
  return (
    <section className="up-hero">
      <div className="up-wrap">
        <p className="up-eyebrow"><Word k="page.quests.eyebrow" /></p>
        <h1 className="up-h1"><Word k="page.quests.title" /></h1>
        <p className="up-lead"><Word k="page.quests.lead" /></p>
        <div className="up-stack" style={{ gap: 28 }}>
          {UP_LEAGUES.map((l) => leagueInWords(l, words)).map((league) => (
            <section key={league.key} aria-labelledby={`up-l-${league.key}`}>
              <h2 className="up-h2" id={`up-l-${league.key}`}>
                <Link href={`/leagues/${league.key}`} className="up-heading-link">
                  <ElementLabel league={league.key}>{league.name}</ElementLabel>
                </Link>
              </h2>
              <p className="up-p up-muted">
                <Marked k={leagueKey(league.key, "holds")}>{league.holds}</Marked>. <Marked k={leagueKey(league.key, "leads")}>{league.leads}</Marked>
              </p>
              <div className="up-grid up-grid-2">
                {upQuestsInLeague(league.key).map((q) => (
                  <div key={q.slug} className={`up-card up-card-${league.key}`}>
                    <div className="up-row" style={{ justifyContent: "space-between", marginBottom: 8 }}>
                      <h3 className="up-h3">
                        <Link href={`/quests/${q.slug}`} className="up-heading-link">{q.name}</Link>
                      </h3>
                      <span className={`up-badge ${q.stage === "launching" ? "up-badge-launch" : "up-badge-later"}`}>{upQuestStage(q).badge}</span>
                    </div>
                    <p className="up-muted" style={{ margin: "0 0 6px" }}><Marked k={questLineKey(q.slug)}>{questInWords(q, words).line}</Marked></p>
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

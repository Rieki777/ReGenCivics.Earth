import { Link } from "wouter";
import { getUpQuest, UP_GAMES_2027, UP_LINKS } from "@shared/upGame";
import { formatDateRange } from "./upUi";

export default function UpGames() {
  const today = new Date().toISOString().slice(0, 10);
  return (
    <section className="up-hero">
      <div className="up-wrap">
        <p className="up-eyebrow">UP Games in 2027</p>
        <h1 className="up-h1">Twelve games, each a chapter of the story</h1>
        <p className="up-lead">
          An UP Game is a six-day rite of passage. Between 24 and 100 Gaians enter as individuals and leave as elemental teams, having designed a
          thriving civilisation and lived inside it. A quarter of every game's places are scholarships.
        </p>
        <p className="up-p">
          <a className="up-btn" href={UP_LINKS.apply}>Apply to play</a>
        </p>
        <ol className="up-list" style={{ marginTop: 24 }}>
          {UP_GAMES_2027.map((g) => {
            const quest = g.questSlug ? getUpQuest(g.questSlug) : undefined;
            const past = g.end < today;
            return (
              <li key={g.slug}>
                <div className="up-row" style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
                  <div>
                    <h2 className="up-h3">{g.title}</h2>
                    <p className="up-muted" style={{ margin: 0 }}>{g.place}</p>
                    {g.note && <p className="up-small" style={{ margin: "4px 0 0" }}>{g.note}</p>}
                    {quest && (
                      <p className="up-small" style={{ margin: "4px 0 0" }}>
                        The <Link href={`/quests/${quest.slug}`}>{quest.name}</Link> Quest's game.
                      </p>
                    )}
                  </div>
                  <p style={{ margin: 0, fontWeight: 700 }}>
                    {formatDateRange(g.start, g.end)}
                    {past ? " (played)" : ""}
                  </p>
                </div>
              </li>
            );
          })}
        </ol>
        <p className="up-small up-muted" style={{ marginTop: 16 }}>
          Target dates. Each Quest game aims to be backed by its partners before it runs.
        </p>
      </div>
    </section>
  );
}

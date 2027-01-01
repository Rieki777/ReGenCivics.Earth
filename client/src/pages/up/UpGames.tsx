import { Link } from "wouter";
import { getUpQuest, UP_GAMES_2027, UP_LINKS } from "@shared/upGame";
import { gameInWords, gameNoteKey } from "@shared/upWords";
import { formatDateRange } from "./upUi";
import { Marked, useUpWords, Word } from "./UpWords";

export default function UpGames() {
  const words = useUpWords();
  const today = new Date().toISOString().slice(0, 10);
  return (
    <section className="up-hero">
      <div className="up-wrap">
        <p className="up-eyebrow"><Word k="page.games.eyebrow" /></p>
        <h1 className="up-h1"><Word k="page.games.title" /></h1>
        <p className="up-lead"><Word k="page.games.lead" /></p>
        <p className="up-p">
          <a className="up-btn" href={UP_LINKS.apply}><Word k="page.games.apply" /></a>
        </p>
        <ol className="up-list" style={{ marginTop: 24 }}>
          {UP_GAMES_2027.map((known) => {
            const g = gameInWords(known, words);
            const quest = g.questSlug ? getUpQuest(g.questSlug) : undefined;
            const past = g.end < today;
            return (
              <li key={g.slug}>
                <div className="up-row" style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
                  <div>
                    <h2 className="up-h3">{g.title}</h2>
                    <p className="up-muted" style={{ margin: 0 }}>{g.place}</p>
                    {g.note && <p className="up-small" style={{ margin: "4px 0 0" }}><Marked k={gameNoteKey(g.slug)}>{g.note}</Marked></p>}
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
        <p className="up-small up-muted" style={{ marginTop: 16 }}><Word k="page.games.dates" /></p>
      </div>
    </section>
  );
}

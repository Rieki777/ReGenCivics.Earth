import { Link } from "wouter";
import { CouncilNest } from "./UpCouncilArt";
import { UP_COUNCIL_ROLES, UP_LINKS, UP_MOVES } from "@shared/upGame";
import { moveInWords, moveKey, roleInWords, roleKey, tenWays } from "@shared/upWords";
import { Marked, useUpWords, Word } from "./UpWords";

const STATUS_TEXT = { live: "On this site now", curators: "Curators, until the Councils sit", later: "Later" } as const;

export default function UpHowItWorks() {
  const words = useUpWords();
  return (
    <>
      <section className="up-hero">
        <div className="up-wrap">
          <p className="up-eyebrow"><Word k="page.how.eyebrow" /></p>
          <h1 className="up-h1"><Word k="page.how.title" /></h1>
          <p className="up-lead"><Word k="page.how.lead" /></p>
          <ol className="up-moves">
            {UP_MOVES.map((m) => moveInWords(m, words)).map((m) => (
              <li key={m.key}>
                <div className="up-card">
                  <div className="up-row" style={{ justifyContent: "space-between" }}>
                    <h2 className="up-h3">{m.name}</h2>
                    <span className={`up-badge ${m.status === "later" ? "up-badge-later" : "up-badge-launch"}`}>{STATUS_TEXT[m.status]}</span>
                  </div>
                  <p className="up-p" style={{ margin: "0 0 6px" }}><Marked k={moveKey(m.key, "line")}>{m.line}</Marked></p>
                  <p className="up-muted up-small" style={{ margin: 0 }}><Marked k={moveKey(m.key, "here")}>{m.here}</Marked></p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="up-section" aria-labelledby="up-hiw-teams">
        <div className="up-wrap">
          <div className="up-grid up-grid-2">
            <div className="up-card">
              <h2 className="up-h2" id="up-hiw-teams"><Word k="page.how.teamsTitle" /></h2>
              <p className="up-p"><Word k="page.how.teamsForm" /></p>
              <p className="up-p"><Word k="page.how.teamsMix" /></p>
              <p className="up-p" style={{ margin: 0 }}><Word k="page.how.teamsCircles" /></p>
            </div>
            <div className="up-card">
              <h2 className="up-h2"><Word k="page.how.starsTitle" /></h2>
              <p className="up-p"><Word k="page.how.starsEarn" /></p>
              <p className="up-p" style={{ margin: 0 }}><Word k="page.how.starsLimits" /></p>
            </div>
            <div className="up-card">
              <h2 className="up-h2"><Word k="page.how.councilsTitle" /></h2>
              <p className="up-p"><Word k="page.how.councilsText" /></p>
              <p className="up-p"><Word k="page.how.councilsOpen" /></p>
              <ul className="up-list">
                {UP_COUNCIL_ROLES.map((r) => roleInWords(r, words)).map((r) => (
                  <li key={r.key}><strong>{r.name}.</strong> <span className="up-muted"><Marked k={roleKey(r.key)}>{r.line}</Marked></span></li>
                ))}
              </ul>
            </div>
            <div className="up-card">
              <h2 className="up-h2">Your consent</h2>
              <p className="up-p">
                Your passport holds three switches, all off until you turn them on: whether Gaia may recall your words from the games, whether
                your words carry your name, and whether you'd like a personal agent. You can download your passport or delete it from the passport page,
                any time.
              </p>
              <p className="up-p" style={{ margin: 0 }}>
                Gaia, United Planet's collective intelligence, lives at <a href={UP_LINKS.gaia}>unitedplan.et</a>.
              </p>
            </div>
          </div>
        </div>
      </section>

      <section className="up-section" aria-labelledby="up-hiw-nest">
        <div className="up-wrap">
          <h2 className="up-h2" id="up-hiw-nest"><Word k="page.how.nestTitle" /></h2>
          <p className="up-p up-muted"><Word k="page.how.nestText" /></p>
          <CouncilNest />
        </div>
      </section>

      <section className="up-section" aria-labelledby="up-hiw-ways">
        <div className="up-wrap">
          <h2 className="up-h2" id="up-hiw-ways"><Word k="page.how.waysTitle" /></h2>
          <ol className="up-moves">
            {tenWays(words).map((w) => (
              <li key={w.key}><p className="up-p" style={{ margin: "8px 0 0" }}><Marked k={w.key}>{w.way}</Marked></p></li>
            ))}
          </ol>
          <blockquote className="up-oath" style={{ marginTop: 28 }}>
            <Word k="page.home.oath" />
            <cite><Word k="page.home.oathTitle" /></cite>
          </blockquote>
          <p className="up-p" style={{ marginTop: 20 }}>
            <Link href="/passport" className="up-btn"><Word k="page.how.button" /></Link>
          </p>
        </div>
      </section>
    </>
  );
}

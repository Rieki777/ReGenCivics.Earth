import { upNowLine } from "@shared/upGame";
import { pageWord } from "@shared/upPageWords";
import { useUpWords, Word } from "./UpWords";

/**
 * The home page's hero: the headline over a planet's horizon, and the 2027
 * timeline. The server renders this component, with the nav, as the first
 * paint for visitors without a session (server/_core/up-first-paint.tsx), so
 * the headline shows before any JavaScript has loaded. It may not import
 * anything that needs a browser: no tRPC, no auth, no upUi.
 */
export function UpHomeHero({ now = new Date() }: { now?: Date }) {
  const words = useUpWords();
  return (
    <section className="up-orbit-hero" aria-labelledby="up-hero-title">
      <div className="up-wrap up-orbit-hero-text">
        <p className="up-eyebrow"><Word k="page.home.heroEyebrow" /></p>
        <h1 className="up-orbit-title" id="up-hero-title">
          <Word k="page.home.heroTitle" /> <span><Word k="page.home.heroTitleTwo" /></span>
        </h1>
        <p className="up-orbit-lead"><Word k="page.home.heroText" /></p>
        <div className="up-row up-orbit-ctas">
          <a href="#up-missions" className="up-btn up-btn-lg"><Word k="page.home.heroMissions" /></a>
          <a href="#up-quests" className="up-btn up-btn-ghost up-btn-lg"><Word k="page.home.heroQuests" /></a>
        </div>
      </div>
      <div className="up-horizon">
        <div className="up-horizon-planet" aria-hidden="true" />
        <ol className="up-timeline">
          <li>
            <span className="up-timeline-dot" aria-hidden="true" />
            {/* The archive's own numbers, so an edit there reaches here. */}
            <strong><Word k="page.home.pastTitle" fill={{ games: pageWord("page.home.games", words) }} /></strong>
            <span><Word k="page.home.pastText" fill={{ countries: pageWord("page.home.countries", words) }} /></span>
          </li>
          <li className="up-timeline-now">
            <span className="up-timeline-dot" aria-hidden="true">
              <span className="up-pulse" />
            </span>
            <strong><Word k="page.home.nowTitle" /></strong>
            <span>{upNowLine(now)}</span>
          </li>
          <li>
            <span className="up-timeline-dot" aria-hidden="true" />
            <strong><Word k="page.home.futureTitle" /></strong>
            <span><Word k="page.home.futureText" /></span>
          </li>
        </ol>
      </div>
    </section>
  );
}

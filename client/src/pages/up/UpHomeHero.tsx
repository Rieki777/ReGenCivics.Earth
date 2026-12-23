import { upNowLine } from "@shared/upGame";

/**
 * The home page's hero: the headline over a planet's horizon, and the 2027
 * timeline. The server renders this component, with the nav, as the first
 * paint for visitors without a session (server/_core/up-first-paint.tsx), so
 * the headline shows before any JavaScript has loaded. It may not import
 * anything that needs a browser: no tRPC, no auth, no upUi.
 */
export function UpHomeHero({ now = new Date() }: { now?: Date }) {
  return (
    <section className="up-orbit-hero" aria-labelledby="up-hero-title">
      <div className="up-wrap up-orbit-hero-text">
        <p className="up-eyebrow">United Planet · 2027, the year of Quests</p>
        <h1 className="up-orbit-title" id="up-hero-title">
          We don't predict the future. <span>We remember it.</span>
        </h1>
        <p className="up-orbit-lead">
          Choose a mission from the Upgrades surfaced across 43 UP Games, take a seat, and meet the team that remembers it with you.
        </p>
        <div className="up-row up-orbit-ctas">
          <a href="#up-missions" className="up-btn up-btn-lg">Take a seat on a mission</a>
          <a href="#up-quests" className="up-btn up-btn-ghost up-btn-lg">Enter the 16 Quests</a>
        </div>
      </div>
      <div className="up-horizon">
        <div className="up-horizon-planet" aria-hidden="true" />
        <ol className="up-timeline">
          <li>
            <span className="up-timeline-dot" aria-hidden="true" />
            <strong>43 games so far</strong>
            <span>Played in 28 countries, and every one of them filmed.</span>
          </li>
          <li className="up-timeline-now">
            <span className="up-timeline-dot" aria-hidden="true">
              <span className="up-pulse" />
            </span>
            <strong>2027 · You are here</strong>
            <span>{upNowLine(now)}</span>
          </li>
          <li>
            <span className="up-timeline-dot" aria-hidden="true" />
            <strong>The achieved future</strong>
            <span>Where every Gaian speaks from, in the past tense.</span>
          </li>
        </ol>
      </div>
    </section>
  );
}

import { Link } from "wouter";
import { trpc } from "@/lib/trpc";
import { UP_GAIAN_OATH, UP_GAMES_2027, UP_LEAGUES, UP_LINKS, UP_MOVES, UP_QUESTS, upQuestsInLeague } from "@shared/upGame";
import { ElementLabel, formatDateRange, useUpSignIn } from "./upUi";
import { useAuth } from "@/_core/hooks/useAuth";

/** Games still to come, soonest first. */
function upcomingGames(now: Date, count: number) {
  const today = now.toISOString().slice(0, 10);
  return UP_GAMES_2027.filter((g) => g.end >= today).slice(0, count);
}

export default function UpHome() {
  const overview = trpc.upGame.overview.useQuery(undefined, { staleTime: 30_000 });
  const { isAuthenticated } = useAuth();
  const signIn = useUpSignIn();
  const upgrades = overview.data?.upgrades ?? [];
  const named = upgrades.filter((u) => u.status === "proposed" || u.status === "curated").length;
  const curated = upgrades.filter((u) => u.status === "curated").length;
  const signals = upgrades.reduce((n, u) => n + u.signals, 0);
  const launching = UP_QUESTS.filter((q) => q.launches2027).length;

  return (
    <>
      <section className="up-hero">
        <div className="up-wrap">
          <p className="up-eyebrow">United Planet · 2027, the year of Quests</p>
          <h1 className="up-h1">We don't predict the future. We remember it.</h1>
          <p className="up-lead">
            Sixteen Gaian Quests in four elemental Leagues, and the Upgrades surfaced across 43 UP Games. Make your passport, choose the Upgrades
            you want to work on, and meet the people who chose them too.
          </p>
          <div className="up-row">
            {isAuthenticated ? (
              <Link href="/passport" className="up-btn">Your passport</Link>
            ) : (
              <button type="button" className="up-btn" onClick={() => signIn.open("Sign in to make your United Planet passport.")}>
                Make your passport
              </button>
            )}
            <Link href="/quests" className="up-btn up-btn-ghost">See the 16 Quests</Link>
          </div>
        </div>
      </section>

      <section className="up-section" aria-labelledby="up-davos">
        <div className="up-wrap">
          <div className="up-callout">
            <div>
              <p className="up-eyebrow" id="up-davos">Future Quests, Davos</p>
              <p className="up-p">
                17 to 23 January 2027. The 44th UP Game, during the World Economic Forum week. {launching} Quests launch, each with its first Upgrades.
              </p>
            </div>
            <a className="up-btn up-btn-ghost" href={UP_LINKS.futureQuests}>Future Quests on up.game</a>
          </div>
        </div>
      </section>

      <section className="up-section" aria-labelledby="up-score">
        <div className="up-wrap">
          <h2 className="up-h2" id="up-score">One score, for everyone</h2>
          <p className="up-p up-muted">
            The World Game keeps one collective score. Nobody ranks against anybody: the score counts what we do together.
          </p>
          <div className="up-score">
            <div className="up-stat"><span className="up-stat-value">{overview.data?.gaians ?? 0}</span><span className="up-stat-label">Gaians with a passport</span></div>
            <div className="up-stat"><span className="up-stat-value">{signals}</span><span className="up-stat-label">Signals on Upgrades</span></div>
            <div className="up-stat"><span className="up-stat-value">{named}</span><span className="up-stat-label">Upgrades named</span></div>
            <div className="up-stat"><span className="up-stat-value">{curated}</span><span className="up-stat-label">Upgrades curated</span></div>
            <div className="up-stat"><span className="up-stat-value">{overview.data?.teams ?? 0}</span><span className="up-stat-label">Upgrade teams</span></div>
          </div>
        </div>
      </section>

      <section className="up-section" aria-labelledby="up-leagues">
        <div className="up-wrap">
          <h2 className="up-h2" id="up-leagues">Four Leagues, sixteen Quests</h2>
          <p className="up-p up-muted">
            Every team that has played an element makes up its League. Each League holds four Quests: collective missions held in the commons, our
            counterpart to the Sustainable Development Goals, designed from the achieved future.
          </p>
          <div className="up-grid up-grid-4">
            {UP_LEAGUES.map((league) => (
              <div key={league.key} className={`up-card up-card-${league.key}`}>
                <h3 className="up-h3">
                  <Link href={`/leagues/${league.key}`} className="up-heading-link">
                    <ElementLabel league={league.key}>{league.name}</ElementLabel>
                  </Link>
                </h3>
                <p className="up-muted up-small" style={{ margin: 0 }}>{league.holds}</p>
                <ul className="up-quest-list">
                  {upQuestsInLeague(league.key).map((q) => (
                    <li key={q.slug}>
                      <Link href={`/quests/${q.slug}`}>
                        <span>{q.name}</span>
                        {q.launches2027 && <span className="up-badge up-badge-launch">2027</span>}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          <p className="up-small up-muted" style={{ marginTop: 12 }}>
            The 2027 badge marks the {launching} Quests launching at Davos. All sixteen open within two years.
          </p>
        </div>
      </section>

      <section className="up-section" aria-labelledby="up-moves">
        <div className="up-wrap">
          <h2 className="up-h2" id="up-moves">Seven moves</h2>
          <ol className="up-moves">
            {UP_MOVES.map((m) => (
              <li key={m.key}>
                <div>
                  <p className="up-h3" style={{ marginBottom: 2 }}>
                    {m.name} {m.status === "later" && <span className="up-badge up-badge-later">Later</span>}
                  </p>
                  <p className="up-muted" style={{ margin: 0 }}>{m.line}</p>
                </div>
              </li>
            ))}
          </ol>
          <p className="up-p" style={{ marginTop: 16 }}>
            <Link href="/how-it-works" className="up-more-link">How the game works on this site</Link>
          </p>
        </div>
      </section>

      <section className="up-section" aria-labelledby="up-next-games">
        <div className="up-wrap">
          <h2 className="up-h2" id="up-next-games">Coming up</h2>
          <div className="up-grid up-grid-3">
            {upcomingGames(new Date(), 3).map((g) => (
              <div key={g.slug} className="up-card up-card-accent">
                <h3 className="up-h3">{g.title}</h3>
                <p className="up-muted" style={{ margin: 0 }}>{g.place}</p>
                <p style={{ margin: "4px 0 0" }}>{formatDateRange(g.start, g.end)}</p>
              </div>
            ))}
          </div>
          <p className="up-p" style={{ marginTop: 16 }}>
            <Link href="/games" className="up-more-link">All twelve games in 2027</Link>
          </p>
        </div>
      </section>

      <section className="up-section">
        <div className="up-wrap">
          <blockquote className="up-oath">
            {UP_GAIAN_OATH}
            <cite>The Gaian Oath</cite>
          </blockquote>
        </div>
      </section>
    </>
  );
}

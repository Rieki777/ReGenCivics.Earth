import { Link } from "wouter";
import { trpc } from "@/lib/trpc";
import { getUpGame, getUpLeague, getUpQuest, UP_COUNCIL_ROLES, UP_LINKS } from "@shared/upGame";
import { ElementLabel, formatDateRange, UpgradeCard, useMySignals } from "./upUi";
import UpNotFound from "./UpNotFound";

export default function UpQuest({ slug }: { slug: string }) {
  const quest = getUpQuest(slug);
  const overview = trpc.upGame.overview.useQuery(undefined, { staleTime: 30_000 });
  const mine = useMySignals();
  if (!quest) return <UpNotFound />;

  const league = getUpLeague(quest.league)!;
  const game = quest.gameSlug ? getUpGame(quest.gameSlug) : undefined;
  const upgrades = (overview.data?.upgrades ?? []).filter((u) => u.questSlugs.includes(quest.slug));
  const named = upgrades.filter((u) => u.status === "proposed" || u.status === "curated").length;
  const curated = upgrades.filter((u) => u.status === "curated").length;
  const adopted = upgrades.filter((u) => u.teams > 0).length;
  const hostMail = `mailto:${UP_LINKS.email}?subject=${encodeURIComponent(`Co-hosting the ${quest.name} Quest`)}`;

  return (
    <>
      <section className="up-hero">
        <div className="up-wrap">
          <p className="up-eyebrow">
            <Link href={`/leagues/${league.key}`} className="up-heading-link">
              <ElementLabel league={league.key}>{league.name}</ElementLabel>
            </Link>
          </p>
          <h1 className="up-h1">{quest.name}</h1>
          <p className="up-lead">{quest.line}</p>
          <div className="up-row">
            {quest.launches2027 ? (
              <span className="up-badge up-badge-launch">Launches at Davos, January 2027</span>
            ) : (
              <span className="up-badge up-badge-later">Opens within two years</span>
            )}
          </div>
        </div>
      </section>

      <section className="up-section" aria-labelledby="up-q-score">
        <div className="up-wrap">
          <h2 className="up-h2" id="up-q-score">This Quest's score</h2>
          <div className="up-score">
            <div className="up-stat"><span className="up-stat-value">{named}</span><span className="up-stat-label">Upgrades named</span></div>
            <div className="up-stat"><span className="up-stat-value">{curated}</span><span className="up-stat-label">Curated</span></div>
            <div className="up-stat"><span className="up-stat-value">{adopted}</span><span className="up-stat-label">Taken on by a team</span></div>
            <div className="up-stat"><span className="up-stat-value">0</span><span className="up-stat-label">Backed, from 2028</span></div>
            <div className="up-stat"><span className="up-stat-value">0</span><span className="up-stat-label">Verified, from 2028</span></div>
          </div>
        </div>
      </section>

      {game && (
        <section className="up-section" aria-labelledby="up-q-game">
          <div className="up-wrap">
            <div className="up-callout">
              <div>
                <p className="up-eyebrow" id="up-q-game">This Quest's UP Game</p>
                <p className="up-p" style={{ margin: 0 }}>
                  <strong>{game.place}</strong>, {formatDateRange(game.start, game.end)}. Six days to design this future and live inside it.
                </p>
              </div>
              <a className="up-btn up-btn-ghost" href={UP_LINKS.apply}>Apply to play</a>
            </div>
          </div>
        </section>
      )}

      <section className="up-section" aria-labelledby="up-q-upgrades">
        <div className="up-wrap">
          <h2 className="up-h2" id="up-q-upgrades">Upgrades</h2>
          <p className="up-p up-muted">
            An Upgrade is a story of an achieved future, told in a game and credited to the people who said it. Signal the ones you want to work on.
            When enough people signal the same Upgrade, a curator forms them into a team and gives it a first meeting time.
          </p>
          {overview.isLoading ? (
            <p className="up-muted">Loading the Upgrades.</p>
          ) : upgrades.length === 0 ? (
            <div className="up-card">
              <p className="up-p" style={{ margin: 0 }}>
                No Upgrades here yet. The first ones arrive with the Quest's launch. Spoke one in a game? Write to{" "}
                <a href={`mailto:${UP_LINKS.email}`}>{UP_LINKS.email}</a>.
              </p>
            </div>
          ) : (
            <div className="up-grid up-grid-2">
              {upgrades.map((u) => (
                <UpgradeCard key={u.slug} upgrade={u} mine={mine.bySlug.get(u.slug)} />
              ))}
            </div>
          )}
        </div>
      </section>

      <section className="up-section" aria-labelledby="up-q-council">
        <div className="up-wrap">
          <div className="up-grid up-grid-2">
            <div className="up-card">
              <h2 className="up-h2" id="up-q-council">The Quest Council</h2>
              <p className="up-p">
                Twelve people and Gaia curate this Quest's Upgrades and invite teams to take them on. Gaia brings the voices not in the room and
                speaks for the living planet. She never votes: people decide. The first Councils are seated by April 2027.
              </p>
              <ul className="up-list">
                {UP_COUNCIL_ROLES.map((r) => (
                  <li key={r.key}>
                    <strong>{r.name}.</strong> <span className="up-muted">{r.line}</span>
                  </li>
                ))}
              </ul>
              <p className="up-small up-muted" style={{ marginTop: 12 }}>
                Want a seat? Say which roles call you on <Link href="/passport">your passport</Link>.
              </p>
            </div>
            <div className="up-card">
              <h2 className="up-h2">Co-host this Quest</h2>
              <p className="up-p">
                Each Quest has one Quest Host: an organisation that sits on its Council for a year, co-curates its UP Game, and funds the mapping of
                everything the archive holds on this Quest, its Quest agent and its documentary episode.
              </p>
              <a className="up-btn up-btn-ghost" href={hostMail}>Talk to United Planet</a>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}

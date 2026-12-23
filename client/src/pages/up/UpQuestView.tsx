import { Fragment, type ReactNode } from "react";
import { Link } from "wouter";
import { getUpGame, getUpLeague, UP_COUNCIL_ROLES, UP_LINKS, upQuestStage, type UpQuest } from "@shared/upGame";
import { ElementLabel, formatDateRange } from "./upMarks";
import type { UpgradeCardData } from "./upUi";

/**
 * One Quest's page, as drawn from what it is given. The server renders it
 * before any JavaScript has loaded, as the page's first paint
 * (server/_core/up-first-paint.tsx), and UpQuest.tsx renders it again with the
 * Upgrades. So it may not import anything that needs a browser: no tRPC, no
 * auth, no upUi. `upgrades` is null until they have loaded, which is all the
 * server ever draws; `card` draws one Upgrade. Until then the page ends at the
 * Upgrades, so nothing below them moves when they arrive.
 */
export function UpQuestView({
  quest,
  upgrades,
  card,
}: {
  quest: UpQuest;
  upgrades: UpgradeCardData[] | null;
  card?: (upgrade: UpgradeCardData) => ReactNode;
}) {
  const league = getUpLeague(quest.league)!;
  const game = quest.gameSlug ? getUpGame(quest.gameSlug) : undefined;
  const named = (upgrades ?? []).filter((u) => u.status === "proposed" || u.status === "curated").length;
  const curated = (upgrades ?? []).filter((u) => u.status === "curated").length;
  const adopted = (upgrades ?? []).filter((u) => u.teams > 0).length;
  const scored = named + curated + adopted > 0;
  const stage = upQuestStage(quest);
  const partnerMail = `mailto:${UP_LINKS.email}?subject=${encodeURIComponent(`Partnering on the ${quest.name} Quest`)}`;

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
            <span className={`up-badge ${stage.key === "launching" ? "up-badge-launch" : "up-badge-later"}`}>{stage.badge}</span>
            <span className="up-small up-muted">{stage.line}</span>
          </div>
          <div className="up-row" style={{ marginTop: 22 }}>
            <a href="#up-q-upgrades" className="up-btn up-btn-lg">See its Upgrades</a>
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
          {!upgrades ? (
            <p className="up-muted up-loading-rest">Loading the Upgrades.</p>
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
                <Fragment key={u.slug}>{card?.(u)}</Fragment>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* The score opened the page until 2026-12-22, and on every Quest it read
          0 five times, so the first thing a visitor saw was that nobody was
          here. It shows once a count is above 0, and follows the Upgrades, so
          its arrival moves nothing. */}
      {upgrades && upgrades.length > 0 && (
        <section className="up-section" aria-labelledby="up-q-score">
          <div className="up-wrap">
            {scored ? (
              <>
                <h2 className="up-h2" id="up-q-score">This Quest's score</h2>
                <div className="up-score">
                  <div className="up-stat"><span className="up-stat-value">{named}</span><span className="up-stat-label">Upgrades named</span></div>
                  <div className="up-stat"><span className="up-stat-value">{curated}</span><span className="up-stat-label">Curated</span></div>
                  <div className="up-stat"><span className="up-stat-value">{adopted}</span><span className="up-stat-label">Taken on by a team</span></div>
                  <div className="up-stat"><span className="up-stat-value">0</span><span className="up-stat-label">Backed, from 2028</span></div>
                  <div className="up-stat"><span className="up-stat-value">0</span><span className="up-stat-label">Verified, from 2028</span></div>
                </div>
              </>
            ) : (
              <div className="up-callout">
                <div>
                  <h2 className="up-h3" id="up-q-score">Be in the first team</h2>
                  <p className="up-p" style={{ margin: 0 }}>
                    This Quest's first team is still to form. Signal an Upgrade above and you could be in it.
                  </p>
                </div>
                <a className="up-btn up-btn-ghost" href="#up-q-upgrades">Choose an Upgrade</a>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Only once the Upgrades are in. Drawn before them, the Council was pushed
          1,100 pixels down a phone while someone was reading it (2026-12-22). */}
      {upgrades && (
        <section className="up-section" aria-labelledby="up-q-council">
          <div className="up-wrap">
            <div className="up-grid up-grid-2">
              <div className="up-card">
                <h2 className="up-h2" id="up-q-council">The Quest Council</h2>
                <p className="up-p">
                  A Quest opens with a founding Council of up to twelve people, invited by its Steward or by United Planet, with Gaia as the
                  thirteenth member. The Council curates this Quest's Upgrades and invites teams to take them on. Gaia brings the voices not in the
                  room and speaks for the living planet. She never votes: people decide.
                </p>
                <p className="up-p">
                  Taking part is open to everyone with a passport: signal an Upgrade and you can be placed in its team, without the Council's
                  approval. The Council approves roles, such as its own seats.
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
                <h2 className="up-h2">Steward and Partner</h2>
                <p className="up-p">
                  A <strong>Quest Steward</strong> is a person: someone with deep expertise who leads the Quest's launch and its first curation, and
                  gathers its partners.
                </p>
                <p className="up-p">
                  A <strong>Quest Partner</strong> is an organisation that anchors the Quest for a year, sits on its Council and, ideally, co-hosts
                  its UP Game. Its support goes into mapping everything the archive holds on this Quest, into its Quest agent and into its
                  documentary episode.
                </p>
                <a className="up-btn up-btn-ghost" href={partnerMail}>Become a Quest Partner</a>
              </div>
            </div>
          </div>
        </section>
      )}
    </>
  );
}

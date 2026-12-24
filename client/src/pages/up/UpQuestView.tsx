import { Fragment, type ReactNode } from "react";
import { Link } from "wouter";
import { getUpGame, getUpLeague, upQuestStage, type UpQuest } from "@shared/upGame";
import { upQuestIsTold } from "@shared/upQuestFuture";
import { questInWords, questOpening } from "@shared/upWords";
import { ElementLabel } from "./upMarks";
import { QuestRingStill } from "./upRing";
import { UpJoinQuestView, type JoinQuest } from "./UpJoinQuestView";
import { useUpWords } from "./UpWords";
import type { MissionData } from "./upOrbit";

/**
 * The top of one Quest's page: the future it holds, then its missions, as
 * drawn from what it is given. The server renders it before any JavaScript has
 * loaded, as the page's first paint (server/_core/up-first-paint.tsx), and
 * UpQuest.tsx renders it again with the missions. So it may not import
 * anything that needs a browser: no tRPC, no auth, no upUi. `upgrades` is null
 * until they have loaded, which is all the server ever draws; `card` draws one
 * mission. `failed` stands in their place when they didn't load, which is not
 * the same as having none. `children` is the rest of the page
 * (UpQuestRest.tsx): it waits for the missions, so nothing below them moves
 * when they arrive.
 */
export function UpQuestView({
  quest,
  join = { slug: quest.slug, joined: false, count: null },
  upgrades,
  failed,
  card,
  legend,
  children,
}: {
  quest: UpQuest;
  /** Whether this visitor has joined, how many have, and the two acts. The server knows none of it. */
  join?: JoinQuest;
  upgrades: MissionData[] | null;
  failed?: ReactNode;
  card?: (mission: MissionData) => ReactNode;
  /** The key to the five characters on the cards. */
  legend?: ReactNode;
  children?: ReactNode;
}) {
  const league = getUpLeague(quest.league)!;
  const told = upQuestIsTold(quest.slug);
  const words = useUpWords();
  const opening = questOpening(quest.slug, words);
  const stage = upQuestStage(quest);
  const named = (upgrades ?? []).filter((u) => u.status === "proposed" || u.status === "curated").length;
  const curated = (upgrades ?? []).filter((u) => u.status === "curated").length;
  const adopted = (upgrades ?? []).filter((u) => u.teams > 0).length;
  // The score opened the page until 2026-12-22 and read 0 five times, so the
  // first thing a visitor saw was that nobody was here. Only counts above 0
  // show. Backed and Verified join them when they begin, in 2028.
  const score = [
    { n: named, label: named === 1 ? "Upgrade named" : "Upgrades named" },
    { n: curated, label: "Curated" },
    { n: adopted, label: "Taken on by a team" },
  ].filter((s) => s.n > 0);
  // A Quest nobody has told yet has no missions either, so the page never
  // offers any, even in the first paint, before the count is known.
  const none = upgrades ? upgrades.length === 0 : !told;
  const game = getUpGame(quest.gameSlug);
  const heading = failed
    ? "Its missions"
    : !none
      ? "Join one of its missions"
      : game
        ? "Its missions are still to come"
        : "Its missions and its game are still to come";
  const examples = (upgrades ?? []).length > 0 && (upgrades ?? []).every((u) => u.status === "sample");

  return (
    <>
      <section className={`up-hero up-quest-hero up-quest-${quest.league}`}>
        <div className="up-wrap up-quest-top">
          <div>
            <p className="up-eyebrow">
              <Link href={`/leagues/${league.key}`} className="up-heading-link">
                <ElementLabel league={league.key}>{league.name}</ElementLabel>
              </Link>
            </p>
            <h1 className="up-h1">{quest.name}</h1>
            <p className="up-quest-line">{questInWords(quest, words).line}</p>
            {opening && (
              <>
                {opening.draft && <p className="up-small up-quest-label">An example of its achieved future</p>}
                <p className="up-lead up-quest-telling">{opening.telling}</p>
              </>
            )}
            {!told && !opening && (
              <p className="up-lead up-quest-telling">
                Nobody has told this future yet. Its first stories arrive with the Quest's launch, and one of them could be yours.
              </p>
            )}
            {/* The button comes before the launch line: with that above it, the
                button fell below what an iPhone shows with Safari's bars open. */}
            <UpJoinQuestView {...join}>
              {told ? (
                <a href="#up-q-upgrades" className="up-more-link">See its missions</a>
              ) : (
                <Link href="/games" className="up-more-link">Find a game to tell it in</Link>
              )}
            </UpJoinQuestView>
            <div className="up-row up-quest-stage">
              <span className={`up-badge ${stage.key === "launching" ? "up-badge-launch" : "up-badge-later"}`}>{stage.badge}</span>
              <span className="up-small up-muted">{stage.line}</span>
            </div>
          </div>
          <QuestRingStill quest={quest} />
        </div>
      </section>

      <section className="up-band up-quest-missions" aria-labelledby="up-q-upgrades">
        <div className="up-wrap">
          <p className="up-eyebrow">Start here</p>
          <h2 className="up-display" id="up-q-upgrades">{heading}</h2>
          <p className="up-p up-muted">
            Each mission is an Upgrade: a story of an achieved future, told in a game. Join one and you're a Mission Player, and in this Quest
            too. A curator forms teams from each mission's players, mixing the five characters and the elements.
          </p>
          {failed ? (
            failed
          ) : !upgrades ? (
            <div className="up-loading-rest">
              <p className="sr-only">Loading the missions.</p>
              <div className="up-missions" aria-hidden="true">
                <div className="up-mission-ghost" />
                <div className="up-mission-ghost" />
                <div className="up-mission-ghost" />
              </div>
            </div>
          ) : upgrades.length === 0 ? (
            <div className="up-callout up-quest-block">
              <p className="up-p">
                The first missions arrive with this Quest's launch. Until then, the other Quests' missions are open to you
                {game ? "." : ", and any of the twelve games in 2027 can name an Upgrade for this one."}
              </p>
              <div className="up-row">
                <Link href="/quests" className="up-btn up-btn-ghost">See every Quest</Link>
                {!game && <Link href="/games" className="up-btn up-btn-ghost">See the 2027 games</Link>}
              </div>
            </div>
          ) : (
            <>
              {examples && <p className="up-p">These are examples, until this Quest's first Upgrades come out of a game.</p>}
              <div className="up-missions">
                {upgrades.map((u) => (
                  <Fragment key={u.slug}>{card?.(u)}</Fragment>
                ))}
              </div>
              {legend && <div className="up-quest-legend">{legend}</div>}
              {score.length > 0 && (
                <div className="up-quest-score">
                  <h3 className="up-h3" id="up-q-score">This Quest's score</h3>
                  <div className="up-score">
                    {score.map((s) => (
                      <div key={s.label} className="up-stat"><span className="up-stat-value">{s.n}</span><span className="up-stat-label">{s.label}</span></div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </section>

      {(upgrades || failed) && children}
    </>
  );
}

/**
 * The rest of a Quest's page, after its missions: the game, the people who
 * look after it, and the way in for an organisation. The server never draws
 * this part, and none of it shows until the missions have loaded.
 */
import type { ReactNode } from "react";
import { Link } from "wouter";
import { UP_COUNCIL_ROLES, UP_LINKS, afterThe, getUpGame, upDaysUntil, type UpQuest } from "@shared/upGame";
import { councilCountLine, UP_COUNCIL_KIND_LABEL, type UpCouncilKind } from "@shared/upCouncil";
import { CouncilCircle } from "./UpCouncilArt";
import { formatDateRange } from "./upMarks";

export type QuestPerson = { id: number; name: string; kind: UpCouncilKind; councilRole: string | null; organisation: string | null };

function QuestGame({ quest, now }: { quest: UpQuest; now: Date }) {
  const game = getUpGame(quest.gameSlug);
  if (!game) {
    return (
      <div className="up-callout up-quest-block">
        <p className="up-p">Twelve games play in 2027, and any of them can name an Upgrade for this Quest.</p>
        <Link href="/games" className="up-btn up-btn-ghost">See the 2027 games</Link>
      </div>
    );
  }
  const days = upDaysUntil(game.start, now);
  const over = now.toISOString().slice(0, 10) > game.end;
  return (
    <div className="up-ticket up-quest-block">
      <div className="up-ticket-main">
        <p className="up-ticket-kicker">The {afterThe(quest.name)} game</p>
        <h3 className="up-ticket-place">{game.place}</h3>
        <p className="up-ticket-note">Six days to design this future and live inside it.</p>
        <dl className="up-ticket-meta">
          <div><dt>Dates</dt><dd>{formatDateRange(game.start, game.end)}</dd></div>
        </dl>
        <div className="up-row up-ticket-cta">
          {!over && <a className="up-btn" href={UP_LINKS.apply}>Apply to play</a>}
          <Link href="/games" className="up-more-link up-ticket-link">All twelve games in 2027</Link>
        </div>
      </div>
      <div className="up-ticket-stub">
        {over ? (
          <p className="up-ticket-days-label">Played in {game.start.slice(0, 4)}</p>
        ) : days === 0 ? (
          <p className="up-ticket-days">Live</p>
        ) : (
          <div>
            <p className="up-ticket-days-label">Boards in</p>
            <p className="up-ticket-days">{days}</p>
            <p className="up-ticket-days-unit">{days === 1 ? "day" : "days"}</p>
          </div>
        )}
      </div>
    </div>
  );
}

const what = (p: QuestPerson) =>
  p.kind === "member" ? (UP_COUNCIL_ROLES.find((r) => r.key === p.councilRole)?.name ?? "Council Member") : UP_COUNCIL_KIND_LABEL[p.kind];

/**
 * `people` is null while the Council is loading, and `failed` stands in for
 * them when it didn't load. The Council's picture and its words are drawn
 * first. The count, the names and the button come last in the panel, and the
 * section under it waits for them, so nothing a reader can see gets pushed.
 * `showGame` is false when the missions' section has already said that this
 * Quest has neither missions nor a game.
 */
export function UpQuestRest({
  quest,
  people,
  failed,
  showGame = true,
  now = new Date(),
}: {
  quest: UpQuest;
  people: QuestPerson[] | null;
  failed?: ReactNode;
  showGame?: boolean;
  now?: Date;
}) {
  const partnerMail = `mailto:${UP_LINKS.email}?subject=${encodeURIComponent(`Partnering on the ${afterThe(quest.name)} Quest`)}`;
  const councilHref = `/quests/${quest.slug}/council`;
  return (
    <>
      {showGame && (
        <section className="up-section up-quest-part" aria-labelledby="up-q-game">
          <div className="up-wrap">
            <p className="up-eyebrow">Then, in person</p>
            <h2 className="up-display" id="up-q-game">{getUpGame(quest.gameSlug) ? "Play it for six days" : "Its game is still to be set"}</h2>
            <QuestGame quest={quest} now={now} />
          </div>
        </section>
      )}

      <section className="up-band up-band-deep" aria-labelledby="up-q-council">
        <div className="up-wrap up-split up-quest-council">
          <CouncilCircle names={(people ?? []).map((p) => p.name)} />
          <div>
            <p className="up-eyebrow">The people</p>
            <h2 className="up-display" id="up-q-council">Twelve places around Gaia</h2>
            <p className="up-p">
              A <strong>Quest Steward</strong>, someone with deep expertise, leads the launch. The founding Council is up to twelve people,
              invited by the Steward or by United Planet. They curate this Quest's Upgrades and invite teams to take them on. Gaia is the
              thirteenth member: she speaks for the living planet and never votes.
            </p>
            <p className="up-p">You can put yourself forward for a place, or recommend someone you trust.</p>
            {failed ?? <p className="up-council-count">{people ? councilCountLine(people.length) : "Opening the Council."}</p>}
            {people && people.length > 0 && (
              <ul className="up-quest-people" aria-label="Council Members so far">
                {people.map((p) => (
                  <li key={p.id}>
                    <strong>{p.kind === "partner" && p.organisation ? p.organisation : p.name}</strong> <span className="up-muted">{what(p)}</span>
                  </li>
                ))}
              </ul>
            )}
            {(people || failed) && <Link href={councilHref} className="up-btn up-btn-ghost up-quest-meet">Meet this Council</Link>}
          </div>
        </div>
      </section>

      {people || failed ? (
        <section className={`up-quest-partner up-quest-${quest.league}`} aria-labelledby="up-q-partner">
          <div className="up-wrap up-split">
            <div>
              <p className="up-eyebrow">For organisations</p>
              <h2 className="up-display" id="up-q-partner">Become a Quest Partner</h2>
            </div>
            <div>
              <p className="up-lead">
                A Quest Partner is an organisation that anchors the Quest for a year, sits on its Council and, ideally, co-hosts its UP Game. Its
                support goes into mapping everything the archive holds on this Quest, into its Quest agent and into its documentary episode.
              </p>
              <a className="up-btn up-btn-lg" href={partnerMail}>Write to United Planet</a>
            </div>
          </div>
        </section>
      ) : (
        <div className="up-loading-rest" />
      )}
    </>
  );
}

/**
 * The home page for someone with a passport (design direction "C · Your
 * orbit", 2026-12-17): their next team call in their own time zone, their
 * missions with their own character marked, the missions waiting for their
 * character, and their Stars.
 *
 * Seats are aggregates (shared/upSeats.ts). A formed team shows its members'
 * characters and elements, which only its members see, from upGame.me.
 */
import { Link } from "wouter";
import { toast } from "sonner";
import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "../../../../server/routers";
import { ARCHETYPES } from "@shared/archetypes";
import { UP_STAR_AWARDS, getUpQuest, upNextGame, type UpLeagueKey } from "@shared/upGame";
import { UP_SEAT_KEYS, upOpenSeats, upSeatCountLabel, upSeatName, upSeatNeedLine } from "@shared/upSeats";
import { SignalButton, formatLocalMeeting, useUpUrl } from "./upUi";
import { CharacterMark, PassportCard, SeatRow } from "./upOrbit";
import { MyQuestsAndRecord } from "./UpContributions";

type Outputs = inferRouterOutputs<AppRouter>;
type UpMe = Outputs["upGame"]["me"];
type UpTeam = UpMe["teams"][number];
type UpUpgrade = Outputs["upGame"]["overview"]["upgrades"][number];

const STAR_WAYS: { what: string; n: number }[] = [
  { what: "Make your passport", n: UP_STAR_AWARDS.passport },
  { what: "Join a mission", n: UP_STAR_AWARDS.signal },
  { what: "Join a team", n: UP_STAR_AWARDS.team },
  { what: "Someone joins with your link", n: UP_STAR_AWARDS.invitationAccepted },
  { what: "Name an Upgrade, as a curator", n: UP_STAR_AWARDS.upgradeNamed },
];

function questLeague(u: { questSlugs: string[] }): { name: string; league: UpLeagueKey } {
  const q = getUpQuest(u.questSlugs[0]);
  return { name: q?.name ?? "A Quest", league: q?.league ?? "water" };
}

function StarMark() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="up-star-mark">
      <path d="M12 2l2.9 6.6 7.1.6-5.4 4.7 1.6 7L12 17.3 5.8 20.9l1.6-7L2 9.2l7.1-.6z" />
    </svg>
  );
}

function CopyInviteButton({ url }: { url: string }) {
  return (
    <button
      type="button"
      className="up-btn up-btn-small up-btn-ghost"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(url);
          toast.success(`Your link is copied. ${UP_STAR_AWARDS.invitationAccepted} Stars come to you when someone joins with it.`);
        } catch {
          toast.error("Copy didn't work here. Your link is on your passport page.");
        }
      }}
    >
      Copy your invite link
    </button>
  );
}

function TeamSeats({ team }: { team: UpTeam }) {
  return (
    <ul className="up-seats" aria-label={`Your team: ${team.members.length} Mission Players`}>
      {team.members.map((m) => {
        const said = `${m.isYou ? "You" : m.name}, ${m.archetypeKey ? upSeatName(m.archetypeKey) : "character not chosen"}`;
        return (
          <li key={m.userId} title={said} className={`up-seat up-seat-taken up-seat-${m.league ?? "none"}${m.isYou ? " up-seat-you" : ""}`}>
            <CharacterMark archetype={m.archetypeKey ?? "facilitating"} />
            <span className="sr-only">{said}</span>
          </li>
        );
      })}
    </ul>
  );
}

function MyMission({ upgrade, team, signalled, mine, inviteUrl }: { upgrade: UpUpgrade; team: UpTeam | null; signalled: boolean; mine: string | null; inviteUrl: string }) {
  const { name, league } = questLeague(upgrade);
  return (
    <article className={`up-mission up-mission-${league}`}>
      <div className="up-mission-top">
        <span className="up-mission-quest">{name}</span>
        <span className={team ? "up-mission-left up-mission-formed" : "up-mission-left"}>
          {team ? "Team formed" : upSeatCountLabel(upgrade.seats)}
        </span>
      </div>
      <h3 className="up-mission-title">
        <Link href={`/upgrades/${upgrade.slug}`}>{upgrade.title}</Link>
      </h3>
      {team ? <TeamSeats team={team} /> : <SeatRow seats={upgrade.seats} mine={mine} />}
      <p className={team ? "up-mission-need up-mission-met" : "up-mission-need"}>
        {team ? (team.meetingAt ? `Meets ${formatLocalMeeting(team.meetingAt)}.` : "Your team picks a time together.") : upSeatNeedLine(upgrade.seats)}
      </p>
      <div className="up-mission-foot">
        {team ? (
          <Link href="/passport#teams" className="up-btn up-btn-small">Open your team</Link>
        ) : (
          <>
            <CopyInviteButton url={inviteUrl} />
            <SignalButton slug={upgrade.slug} title={upgrade.title} signalled={signalled} teamed={false} idleLabel="Join this mission" onLabel="Joined" />
          </>
        )}
      </div>
    </article>
  );
}

function WaitingMission({ upgrade, mine }: { upgrade: UpUpgrade; mine: string }) {
  const { name, league } = questLeague(upgrade);
  const seat = upSeatName(mine);
  const byKey = new Map(upgrade.seats.map((s) => [s.key, s]));
  return (
    <li className={`up-need up-mission-${league}`}>
      <span className="up-mission-quest">{name}</span>
      <Link href={`/upgrades/${upgrade.slug}`} className="up-need-title">{upgrade.title}</Link>
      <span className="up-need-dots" role="img" aria-label={`${upgrade.seats.length} of 5 characters here, a ${seat} still needed`}>
        {UP_SEAT_KEYS.map((k) => {
          const s = byKey.get(k);
          return <span key={k} className={s ? `up-need-dot up-seat-${s.league ?? "none"}` : k === mine ? "up-need-dot up-need-dot-yours" : "up-need-dot"} />;
        })}
      </span>
      <SignalButton slug={upgrade.slug} title={upgrade.title} signalled={false} teamed={false} idleLabel={`Join as ${/^[AEIOU]/.test(seat) ? "an" : "a"} ${seat}`} onLabel="Joined" />
    </li>
  );
}

export function UpHomeSignedIn({ me, upgrades, firstName }: { me: UpMe; upgrades: UpUpgrade[]; firstName: string | null }) {
  const upUrl = useUpUrl();
  const passport = me.passport;
  const mine = passport?.archetypeKey ?? null;
  const mineName = mine ? upSeatName(mine) : null;
  const inviteUrl = passport ? upUrl(`/join/${passport.inviteCode}`) : upUrl("/passport");
  const now = Date.now();

  const bySlug = new Map(upgrades.map((u) => [u.slug, u]));
  const teamsById = new Map(me.teams.map((t) => [t.id, t]));
  const missions = me.signals
    .map((s) => ({ upgrade: bySlug.get(s.slug), team: s.teamId ? teamsById.get(s.teamId) ?? null : null }))
    .filter((m): m is { upgrade: UpUpgrade; team: UpTeam | null } => Boolean(m.upgrade))
    // Teams first, then the missions closest to complete.
    .sort((a, b) => Number(Boolean(b.team)) - Number(Boolean(a.team)) || b.upgrade.seats.length - a.upgrade.seats.length);
  const nextCall =
    me.teams
      .filter((t) => t.meetingAt && new Date(t.meetingAt).getTime() > now - 60 * 60 * 1000)
      .sort((a, b) => new Date(a.meetingAt!).getTime() - new Date(b.meetingAt!).getTime())[0] ?? null;
  const oneSeat = missions.find((m) => !m.team && upOpenSeats(m.upgrade.seats).length === 1) ?? null;
  const signalledSlugs = new Set(me.signals.map((s) => s.slug));
  const waiting = mine
    ? upgrades
        .filter((u) => u.status !== "retired" && !signalledSlugs.has(u.slug) && u.seats.length > 0 && !u.seats.some((s) => s.key === mine))
        .sort((a, b) => b.seats.length - a.seats.length || b.waiting - a.waiting)
        .slice(0, 4)
    : [];
  const next = upNextGame(new Date(now));
  const place = next?.game.place.split(",")[0] ?? "";

  const subline = nextCall
    ? "Your team has its next call."
    : me.teams.length > 0
      ? "Your team is set."
      : missions.length > 0
        ? "Your missions are gathering their players."
        : "Join your first mission.";
  const elements = nextCall ? new Set(nextCall.members.map((m) => m.league).filter(Boolean)).size : 0;
  const character = ARCHETYPES.find((a) => a.key === mine);

  return (
    <>
      <section className="up-me-hero" aria-labelledby="up-me-title">
        <div className="up-wrap up-me-grid">
          <div className="up-me-text">
            <p className="up-eyebrow">Your orbit</p>
            <h1 className="up-me-title" id="up-me-title">
              Welcome back{firstName ? `, ${firstName}` : ""}. <span>{subline}</span>
            </h1>
            {nextCall && (
              <div className="up-me-call">
                <div className="up-me-call-text">
                  <p className="up-me-call-label">Next call · {nextCall.upgradeTitle}</p>
                  <p className="up-me-call-time">{formatLocalMeeting(nextCall.meetingAt)}</p>
                  <p className="up-me-call-who">
                    {nextCall.members.length} of you{elements > 1 ? `, from ${elements} elements` : ""}.
                  </p>
                </div>
                {nextCall.meetingLink ? (
                  <a className="up-btn up-btn-lg" href={nextCall.meetingLink} target="_blank" rel="noopener noreferrer">Open the call link</a>
                ) : (
                  <Link href="/passport#teams" className="up-btn up-btn-lg">Open your team</Link>
                )}
              </div>
            )}
            <div className="up-me-tiles">
              {next && (
                <div className="up-me-tile">
                  <p className="up-me-tile-label">{next.playing ? "Playing now" : `${place} boards in`}</p>
                  <p className="up-me-tile-value">{next.playing ? next.game.title : `${next.days} ${next.days === 1 ? "day" : "days"}`}</p>
                </div>
              )}
              {oneSeat ? (
                <a href="#up-mine" className="up-me-tile up-me-tile-link">
                  <span className="up-me-tile-label">One player from complete</span>
                  <span className="up-me-tile-value">{oneSeat.upgrade.title}</span>
                </a>
              ) : (
                <a href="#up-waiting" className="up-me-tile up-me-tile-link">
                  <span className="up-me-tile-label">Your missions</span>
                  <span className="up-me-tile-value">{missions.length === 0 ? "Find your first" : `${missions.length} ${missions.length === 1 ? "mission" : "missions"}`}</span>
                </a>
              )}
            </div>
          </div>
          <div className="up-me-card">
            <PassportCard name={firstName} league={passport?.league ?? null} archetypeKey={mine} stars={me.stars.total} signals={me.signals.length} />
          </div>
        </div>
        <div className="up-me-horizon" aria-hidden="true">
          <div className="up-horizon-planet" />
        </div>
      </section>

      <section className="up-band up-me-band" id="up-mine" aria-labelledby="up-mine-h">
        <div className="up-wrap">
          <div className="up-section-head">
            <div>
              <h2 className="up-display" id="up-mine-h">Your missions</h2>
              <p className="up-p up-muted">
                Your character has the white ring. Share your link with someone your mission still needs: when they join with it,{" "}
                {UP_STAR_AWARDS.invitationAccepted} Stars come to you.
              </p>
            </div>
          </div>
          {missions.length > 0 ? (
            <div className="up-missions">
              {missions.map((m) => (
                <MyMission key={m.upgrade.slug} upgrade={m.upgrade} team={m.team} signalled mine={mine} inviteUrl={inviteUrl} />
              ))}
            </div>
          ) : (
            <p className="up-p">
              You haven't joined a mission yet. The missions below are waiting for you, or <Link href="/quests">browse every Quest</Link>.
            </p>
          )}
        </div>
      </section>

      <MyQuestsAndRecord quests={me.quests} />

      <section className="up-section" id="up-waiting" aria-labelledby="up-waiting-h">
        <div className="up-wrap">
          <div className="up-need-head">
            {mine && (
              <span className="up-need-mark" aria-hidden="true">
                <CharacterMark archetype={mine} />
              </span>
            )}
            <div>
              <h2 className="up-display" id="up-waiting-h">{mineName ? `Missions waiting for a ${mineName}` : "Missions waiting for you"}</h2>
              <p className="up-p up-muted">
                {mineName
                  ? `These missions have players already, and no ${mineName} yet.`
                  : "Choose your character on your passport to see which teams are waiting for you."}
              </p>
            </div>
          </div>
          {!mine ? (
            <Link href="/passport" className="up-btn">Choose your character</Link>
          ) : waiting.length > 0 ? (
            <ul className="up-need-list">
              {waiting.map((u) => (
                <WaitingMission key={u.slug} upgrade={u} mine={mine} />
              ))}
            </ul>
          ) : (
            <p className="up-p">
              No team is waiting on a {mineName} right now. <Link href="/quests">Browse the Quests</Link> to start one.
            </p>
          )}
        </div>
      </section>

      <section className="up-band" id="up-stars" aria-labelledby="up-stars-h">
        <div className="up-wrap up-split up-stars">
          <div>
            <p className="up-eyebrow up-eyebrow-air">Your Stars</p>
            <h2 className="up-display" id="up-stars-h">
              {me.stars.total === 1 ? "1 Star in your sky" : `${me.stars.total} Stars in your sky`}
            </h2>
            <p className="up-lead">
              Stars recognise what you give to the game{character ? ` as ${character.name}` : ""}. In 2027 they can't be transferred, exchanged
              or cashed in.
            </p>
            <dl className="up-star-ways">
              {STAR_WAYS.map((w) => (
                <div key={w.what}>
                  <dt>{w.what}</dt>
                  <dd>+{w.n}</dd>
                </div>
              ))}
            </dl>
          </div>
          <div>
            {me.stars.entries.length > 0 ? (
              <ol className="up-star-log" aria-label="Your latest Stars">
                {me.stars.entries.slice(0, 6).map((e) => (
                  <li key={e.id}>
                    <StarMark />
                    <span className="up-star-what">
                      {e.label}
                      <span className="up-star-when">
                        {new Date(e.createdAt).toLocaleDateString(undefined, { day: "numeric", month: "long" })}
                      </span>
                    </span>
                    <span className="up-star-n">+{e.amount}</span>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="up-p up-muted">Your Stars appear here as you play.</p>
            )}
            <p className="up-p">
              <Link href="/passport" className="up-more-link">Your passport, teams and link</Link>
            </p>
          </div>
        </div>
      </section>
    </>
  );
}

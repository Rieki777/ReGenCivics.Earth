import { Link } from "wouter";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { DidNotLoad, didNotLoad } from "./UpDidNotLoad";
import { UP_GAIAN_OATH, UP_LINKS, UP_STAR_AWARDS, getUpQuest, upNextGame } from "@shared/upGame";
import { upFeaturedMissions } from "@shared/upSeats";
import { questInWords } from "@shared/upWords";
import { formatDateRange, upImg, useMySignals, useUpSignIn } from "./upUi";
import { MissionCard, PassportCard, QuestRing, SeatLegend } from "./upOrbit";
import { UpHomeHero } from "./UpHomeHero";
import { UpHomeSignedIn } from "./UpHomeSignedIn";
import { useUpWords } from "./UpWords";

/** Whether the server drew the first paint for a visitor without a session (server/_core/up-first-paint.tsx). Read once, before the app removes it. */
const SERVED_SIGNED_OUT = typeof document !== "undefined" && Boolean(document.querySelector("#up-first-paint[data-signed-out]"));

/**
 * The home page: design direction "A · Mission control" with the Quest ring
 * from "B" (the design canvas of 2026-12-17). The horizon comes first,
 * missions looking for players right after, then the Quests, the passport, the
 * archive, the next game and the Oath. Someone with a finished passport gets
 * "C · Your orbit" instead (UpHomeSignedIn), then the Quests and the next game.
 */
export default function UpHome() {
  const words = useUpWords();
  const overview = trpc.upGame.overview.useQuery(undefined, { staleTime: 30_000 });
  const { isAuthenticated, user, loading: authLoading } = useAuth();
  const me = trpc.upGame.me.useQuery(undefined, { enabled: isAuthenticated, staleTime: 30_000 });
  const mySignals = useMySignals();
  const signIn = useUpSignIn();

  const upgrades = overview.data?.upgrades ?? [];
  const featured = upFeaturedMissions(upgrades, 3);
  // Until a game's own Upgrade is on show, the page says these are examples.
  // It says so while loading too, so the words don't change under a reader.
  const samples = featured.filter((u) => u.status === "sample").length;
  const origin =
    samples === featured.length
      ? "These are examples, until the first Upgrades come out of a game."
      : samples > 0
        ? "The ones marked Sample are examples, until more Upgrades come out of a game."
        : "Each mission is an Upgrade named at an UP Game.";
  const missionCount = (questSlug: string) => upgrades.filter((u) => u.questSlugs.includes(questSlug)).length;
  const totalSignals = upgrades.reduce((n, u) => n + u.signals, 0);

  const now = new Date();
  const next = upNextGame(now);
  const theirs = getUpQuest(next?.game.questSlug);
  const nextQuest = theirs && questInWords(theirs, words);
  const isDavos = next?.game.slug === "future-quests-davos";

  const passport = me.data?.passport ?? null;
  const firstName = (user?.name ?? "").trim().split(/\s+/)[0] || null;
  const passportCta = !isAuthenticated ? (
    <button type="button" className="up-btn up-btn-lg" onClick={() => signIn.open("Sign in to make your United Planet passport.")}>
      Make your passport
    </button>
  ) : (
    <Link href="/passport" className="up-btn up-btn-lg">
      {passport?.completedAt ? "Open your passport" : "Finish your passport"}
    </Link>
  );

  const ring = (
    <section className="up-section up-quests-orbit" id="up-quests" aria-labelledby="up-quests-h">
      <div className="up-wrap up-split">
        <div>
          <p className="up-eyebrow">Four elements · sixteen Quests</p>
          <h2 className="up-display" id="up-quests-h">
            Sixteen Quests circle one planet. <span>Choose the one that calls you.</span>
          </h2>
          <p className="up-lead">
            Every team that has played an element makes up its League, and each League holds four Quests: missions held in the commons,
            designed from the achieved future. Pick a Quest on the ring to see where it plays.
          </p>
          <Link href="/quests" className="up-btn up-btn-ghost">All 16 Quests</Link>
        </div>
        <QuestRing missionCount={missionCount} />
      </div>
    </section>
  );
  const ticket = next ? (
    <section className="up-section" aria-labelledby="up-ticket-h">
      <div className="up-wrap">
        <div className="up-ticket">
          <div className="up-ticket-main">
            <p className="up-ticket-kicker">{next.playing ? "Playing now" : "Boarding"} · {next.game.title}</p>
            <h2 className="up-ticket-place" id="up-ticket-h">{next.game.place}</h2>
            <p className="up-ticket-note">{next.game.note ?? nextQuest?.line ?? "The next UP Game."}</p>
            <dl className="up-ticket-meta">
              <div><dt>Dates</dt><dd>{formatDateRange(next.game.start, next.game.end)}</dd></div>
              {!isDavos && <div><dt>Quest</dt><dd>{nextQuest?.name ?? "Every Quest"}</dd></div>}
            </dl>
            <div className="up-row up-ticket-cta">
              <a className="up-btn" href={isDavos ? UP_LINKS.futureQuests : UP_LINKS.apply}>
                {isDavos ? "Future Quests on up.game" : "Apply to play"}
              </a>
              <Link href="/games" className="up-more-link up-ticket-link">All twelve games in 2027</Link>
            </div>
          </div>
          <div className="up-ticket-stub">
            {next.playing ? (
              <p className="up-ticket-days">Live</p>
            ) : (
              <div>
                <p className="up-ticket-days-label">Boards in</p>
                <p className="up-ticket-days">{next.days}</p>
                <p className="up-ticket-days-unit">{next.days === 1 ? "day" : "days"}</p>
              </div>
            )}
            <img className="up-ticket-mark" src={upImg("up-icon-reverse.png", 128)} alt="" width={56} height={52} />
          </div>
        </div>
      </div>
    </section>
  ) : null;

  // A visitor the server drew a first paint for has no session: show the
  // public page at once. Anyone else may be signed in: wait for their data
  // rather than show the public page and swap it.
  if (!SERVED_SIGNED_OUT && (authLoading || (isAuthenticated && me.isLoading))) {
    return <div className="up-home-wait" aria-hidden="true" />;
  }
  if (isAuthenticated && me.data?.passport?.completedAt) {
    return (
      <>
        <UpHomeSignedIn me={me.data} upgrades={upgrades} firstName={firstName} />
        {ring}
        {ticket}
      </>
    );
  }

  return (
    <>
      <UpHomeHero now={now} />

      <section className="up-band" id="up-missions" aria-labelledby="up-missions-h">
        <div className="up-wrap">
          <div className="up-section-head">
            <div>
              <h2 className="up-display" id="up-missions-h">Missions forming now</h2>
              <p className="up-p up-muted">
                {origin} Join one and you're a Mission Player: a curator forms teams from each
                mission's players, mixing the five characters and the elements.
              </p>
            </div>
            <SeatLegend />
          </div>
          {didNotLoad(overview) ? (
            <DidNotLoad query={overview} focusId="up-missions-h">The missions didn't load.</DidNotLoad>
          ) : !overview.data ? (
            <div className="up-missions" aria-hidden="true">
              <div className="up-mission-ghost" />
              <div className="up-mission-ghost" />
              <div className="up-mission-ghost" />
            </div>
          ) : featured.length > 0 ? (
            <div className="up-missions">
              {featured.map((u) => (
                <MissionCard key={u.slug} mission={u} mine={mySignals.bySlug.get(u.slug)} />
              ))}
            </div>
          ) : (
            <p className="up-p up-muted">Missions appear here as they are named at UP Games.</p>
          )}
          <p className="up-row up-band-links">
            <Link href="/quests" className="up-more-link">Every mission, by Quest</Link>
            <Link href="/how-it-works" className="up-more-link">How a team forms</Link>
          </p>
        </div>
      </section>

      {ring}

      <section className="up-band up-band-deep" aria-labelledby="up-passport-h">
        <div className="up-wrap up-split">
          <PassportCard
            name={isAuthenticated ? firstName : null}
            league={passport?.league ?? null}
            archetypeKey={passport?.archetypeKey ?? null}
            stars={me.data?.stars.total ?? 0}
            signals={me.data?.signals.length ?? 0}
          />
          <div>
            <p className="up-eyebrow">Your passport</p>
            <h2 className="up-display" id="up-passport-h">Your place in the game, worth showing</h2>
            <p className="up-lead">
              Your element, your character, and your Stars drawn as a constellation that grows with every act. Each person you bring in with
              your personal link adds {UP_STAR_AWARDS.invitationAccepted} Stars.
            </p>
            <ol className="up-steps">
              <li><span>01</span>Choose your element and your character</li>
              <li><span>02</span>Join the missions that call you</li>
              <li><span>03</span>Meet your team when a curator forms it</li>
            </ol>
            {passportCta}
          </div>
        </div>
      </section>

      <section className="up-band" aria-labelledby="up-archive-h">
        <div className="up-wrap">
          <h2 className="up-eyebrow" id="up-archive-h">The archive of the future</h2>
          <p className="up-archive-lead">
            Every UP Game is filmed: Gaians living a thriving future, in the past tense. Gaia, United Planet's collective intelligence,
            learns from this archive.
          </p>
          <div className="up-archive-grid">
            <div><p className="up-archive-num">43</p><p className="up-archive-label">UP Games played</p></div>
            <div><p className="up-archive-num">28</p><p className="up-archive-label">countries</p></div>
            <div><p className="up-archive-num">1,000+</p><p className="up-archive-label">Gaians from 100+ nations</p></div>
            <div><p className="up-archive-num">~4,000</p><p className="up-archive-label">hours filmed</p></div>
          </div>
          {/* Out of sight until the counts are in: it said 0 of everything while they loaded, or didn't. */}
          <p className="up-live-score" style={overview.data ? undefined : { visibility: "hidden" }}>
            <span>The score so far:</span>
            <span><strong>{overview.data?.gaians ?? 0}</strong> {overview.data?.gaians === 1 ? "passport" : "passports"}</span>
            <span><strong>{totalSignals}</strong> {totalSignals === 1 ? "mission joined" : "missions joined"}</span>
            <span><strong>{overview.data?.teams ?? 0}</strong> {overview.data?.teams === 1 ? "team formed" : "teams formed"}</span>
          </p>
        </div>
      </section>

      {ticket}

      <section className="up-oath-block" aria-labelledby="up-oath-h">
        <div className="up-pattern" aria-hidden="true" style={{ backgroundImage: `url(${upImg("up-icon-reverse.png", 128)})` }} />
        <div className="up-wrap">
          <h2 className="up-eyebrow" id="up-oath-h">The Gaian Oath</h2>
          <p className="up-oath-text">“{UP_GAIAN_OATH}”</p>
          <div className="up-row up-oath-cta">{passportCta}</div>
        </div>
      </section>
    </>
  );
}

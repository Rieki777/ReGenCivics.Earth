import { Link } from "wouter";
import { CouncilNest } from "./UpCouncilArt";
import { UP_COUNCIL_ROLES, UP_GAIAN_OATH, UP_LINKS, UP_MOVES, UP_STAR_AWARDS, UP_TEAM_SIZE, UP_TEN_WAYS } from "@shared/upGame";

const STATUS_TEXT = { live: "On this site now", curators: "Curators, until the Councils sit", later: "Later" } as const;

export default function UpHowItWorks() {
  return (
    <>
      <section className="up-hero">
        <div className="up-wrap">
          <p className="up-eyebrow">The World Game</p>
          <h1 className="up-h1">Seven moves, one collective score</h1>
          <p className="up-lead">
            Buckminster Fuller imagined a game to make the world work for everyone. United Planet plays it. Everything here is one of seven moves,
            and the score counts what we achieve together, Quest by Quest.
          </p>
          <ol className="up-moves">
            {UP_MOVES.map((m) => (
              <li key={m.key}>
                <div className="up-card">
                  <div className="up-row" style={{ justifyContent: "space-between" }}>
                    <h2 className="up-h3">{m.name}</h2>
                    <span className={`up-badge ${m.status === "later" ? "up-badge-later" : "up-badge-launch"}`}>{STATUS_TEXT[m.status]}</span>
                  </div>
                  <p className="up-p" style={{ margin: "0 0 6px" }}>{m.line}</p>
                  <p className="up-muted up-small" style={{ margin: 0 }}>{m.here}</p>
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
              <h2 className="up-h2" id="up-hiw-teams">Upgrade teams</h2>
              <p className="up-p">
                Signal the Upgrades you want to work on. When at least {UP_TEAM_SIZE.min} people have signalled the same one, a curator forms
                teams of {UP_TEAM_SIZE.min} to {UP_TEAM_SIZE.max}, all at once, so everyone meets their team on the same day.
              </p>
              <p className="up-p">
                Everyone who signals an Upgrade is one of its Mission Players. Teams mix characters (builders, architects, spaceholders, catalysts, storytellers) and elements, the way a good quest party does.
                The first meeting falls at the hour most of the team said they can make, and every member sees it in their own time zone.
              </p>
              <p className="up-p" style={{ margin: 0 }}>
                Circles are planned for 2028. A Circle is a team, or a team of teams: an organisation, a community, a city or a nation working on
                Upgrades together, within one Quest or across several.
              </p>
            </div>
            <div className="up-card">
              <h2 className="up-h2">Stars</h2>
              <p className="up-p">
                Stars are United Planet's currency, and in 2027 they recognise contribution: {UP_STAR_AWARDS.passport} for your passport,{" "}
                {UP_STAR_AWARDS.signal} for each Upgrade you signal, {UP_STAR_AWARDS.team} for joining a team, {UP_STAR_AWARDS.invitationAccepted}{" "}
                for each person you bring in.
              </p>
              <p className="up-p" style={{ margin: 0 }}>
                They can't be transferred, exchanged or cashed in, and this site moves no money. Backing Upgrades with Stars comes later, after legal
                advice.
              </p>
            </div>
            <div className="up-card">
              <h2 className="up-h2">Councils, twelve plus Gaia</h2>
              <p className="up-p">
                Each Quest opens with a founding Council of up to twelve people, invited by its Steward or by United Planet, with Gaia as the
                thirteenth member. The people on it are Council Members. Gaia brings a briefing to every session and can lodge a concern the
                Council must answer. She never votes.
              </p>
              <p className="up-p">
                You don't need a Council's approval to take part. Anyone with a passport can signal a Quest's Upgrades and be placed in a team.
              </p>
              <ul className="up-list">
                {UP_COUNCIL_ROLES.map((r) => (
                  <li key={r.key}><strong>{r.name}.</strong> <span className="up-muted">{r.line}</span></li>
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
          <h2 className="up-h2" id="up-hiw-nest">From twelve people to a planet</h2>
          <p className="up-p up-muted">
            Twelve Councils each send one person to the next. Three steps up, 20,736 people are represented by twelve.
          </p>
          <CouncilNest />
        </div>
      </section>

      <section className="up-section" aria-labelledby="up-hiw-ways">
        <div className="up-wrap">
          <h2 className="up-h2" id="up-hiw-ways">Ten ways we play</h2>
          <ol className="up-moves">
            {UP_TEN_WAYS.map((w) => (
              <li key={w}><p className="up-p" style={{ margin: "8px 0 0" }}>{w}</p></li>
            ))}
          </ol>
          <blockquote className="up-oath" style={{ marginTop: 28 }}>
            {UP_GAIAN_OATH}
            <cite>The Gaian Oath</cite>
          </blockquote>
          <p className="up-p" style={{ marginTop: 20 }}>
            <Link href="/passport" className="up-btn">Make your passport</Link>
          </p>
        </div>
      </section>
    </>
  );
}

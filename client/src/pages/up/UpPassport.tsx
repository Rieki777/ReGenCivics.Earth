import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "wouter";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { ARCHETYPES } from "@shared/archetypes";
import { getUpQuest, UP_COUNCIL_ROLES, UP_LEAGUES, type UpLeagueKey } from "@shared/upGame";
import { UP_COUNCIL_KIND_LABEL } from "@shared/upCouncil";
import { blocksToUtcHours, UP_DAY_PARTS, UP_WEEKDAYS, UP_WEEKDAYS_SHORT, utcHoursToBlocks, type UpBlock } from "@shared/upAvailability";
import { CopyField, ElementLabel, ElementMark, formatLocalMeeting, useUpSignIn, useUpUrl } from "./upUi";
import { UpBioregionField } from "./UpBioregionField";
import { MyContributions, useMyContributions } from "./UpContributions";

type Form = {
  league: UpLeagueKey | null;
  archetypeKey: string | null;
  councilRoles: string[];
  homePlace: string;
  gamesPlayed: string;
  bioregionId: number | null;
  pastGameIds: number[];
  playedEveryGame: boolean;
  consentRecall: boolean;
  consentAttribution: boolean;
  consentAgent: boolean;
  blocks: UpBlock[];
};

const EMPTY: Form = {
  league: null,
  archetypeKey: null,
  councilRoles: [],
  homePlace: "",
  gamesPlayed: "",
  bioregionId: null,
  pastGameIds: [],
  playedEveryGame: false,
  consentRecall: false,
  consentAttribution: false,
  consentAgent: false,
  blocks: [],
};

const blockKey = (b: UpBlock) => `${b.day}:${b.part}`;

function timeZoneName(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "your time zone";
  } catch {
    return "your time zone";
  }
}

export default function UpPassport() {
  const { isAuthenticated, loading, user } = useAuth();
  const signIn = useUpSignIn();

  if (loading) {
    return (
      <section className="up-hero">
        <div className="up-wrap"><p className="up-muted">Opening your passport.</p></div>
      </section>
    );
  }
  if (!isAuthenticated) {
    return (
      <section className="up-hero">
        <div className="up-wrap">
          <p className="up-eyebrow">Your passport</p>
          <h1 className="up-h1">One passport for the whole game</h1>
          <p className="up-lead">
            Your League, your character, the Upgrades you want to work on, your teams and your Stars, in one place. Citizenship of United Planet
            is community membership, never a legal nationality.
          </p>
          <button type="button" className="up-btn" onClick={() => signIn.open("Sign in to make your United Planet passport.")}>
            Sign in to make your passport
          </button>
        </div>
      </section>
    );
  }
  return <PassportBody userName={user?.name ?? ""} />;
}

function PassportBody({ userName }: { userName: string }) {
  const me = trpc.upGame.me.useQuery(undefined, { staleTime: 10_000 });
  const contributions = useMyContributions();
  const utils = trpc.useUtils();
  const url = useUpUrl();
  const offset = useMemo(() => new Date().getTimezoneOffset(), []);
  const [form, setForm] = useState<Form>(EMPTY);
  const [loaded, setLoaded] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const deleteRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!me.data || loaded) return;
    const p = me.data.passport;
    if (p) {
      setForm({
        league: (p.league as UpLeagueKey | null) ?? null,
        archetypeKey: p.archetypeKey,
        councilRoles: p.councilRoles,
        homePlace: p.homePlace ?? "",
        gamesPlayed: p.gamesPlayed ?? "",
        bioregionId: p.bioregionId,
        pastGameIds: p.pastGameIds,
        playedEveryGame: p.playedEveryGame,
        consentRecall: p.consentRecall,
        consentAttribution: p.consentAttribution,
        consentAgent: p.consentAgent,
        blocks: utcHoursToBlocks(p.availability, offset),
      });
    }
    setLoaded(true);
  }, [me.data, loaded, offset]);

  const save = trpc.upGame.savePassport.useMutation({
    onSuccess: (res) => {
      toast.success(res.starsCredited > 0 ? `Passport saved. ${res.starsCredited} Stars for making it.` : "Passport saved.");
      utils.upGame.me.invalidate();
      utils.upGame.overview.invalidate();
    },
    onError: (e) => toast.error(e.message),
  });
  const leave = trpc.upGame.leaveTeam.useMutation({
    onSuccess: () => {
      toast.success("You've left the team.");
      utils.upGame.me.invalidate();
    },
    onError: (e) => toast.error(e.message),
  });
  const del = trpc.upGame.deletePassport.useMutation({
    onSuccess: () => {
      toast.success("Your passport is deleted.");
      setForm(EMPTY);
      setConfirmDelete(false);
      setLoaded(false);
      utils.upContributions.mine.invalidate();
      utils.upGame.me.invalidate();
      utils.upGame.overview.invalidate();
    },
    onError: (e) => toast.error(e.message),
  });

  const selected = new Set(form.blocks.map(blockKey));
  const toggleBlock = (b: UpBlock) =>
    setForm((f) => {
      const has = f.blocks.some((x) => blockKey(x) === blockKey(b));
      return { ...f, blocks: has ? f.blocks.filter((x) => blockKey(x) !== blockKey(b)) : [...f.blocks, b] };
    });
  const toggleRole = (key: string) =>
    setForm((f) => ({ ...f, councilRoles: f.councilRoles.includes(key) ? f.councilRoles.filter((k) => k !== key) : [...f.councilRoles, key] }));

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    save.mutate({
      league: form.league,
      archetypeKey: form.archetypeKey,
      councilRoles: form.councilRoles,
      homePlace: form.homePlace.trim() || null,
      gamesPlayed: form.gamesPlayed.trim() || null,
      bioregionId: form.bioregionId,
      pastGameIds: form.pastGameIds,
      playedEveryGame: form.playedEveryGame,
      consentRecall: form.consentRecall,
      consentAttribution: form.consentAttribution,
      consentAgent: form.consentAgent,
      availability: blocksToUtcHours(form.blocks, offset),
    });
  };

  const download = () => {
    if (!me.data || !contributions.data) return;
    const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), ...me.data, contributions: contributions.data.entries }, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "united-planet-passport.json";
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const data = me.data;
  const firstName = userName.trim().split(/\s+/)[0] || "Gaian";
  const missing = !form.league || !form.archetypeKey;

  return (
    <>
      <section className="up-hero">
        <div className="up-wrap">
          <p className="up-eyebrow">Your passport</p>
          <h1 className="up-h1">Welcome, {firstName}</h1>
          <div className="up-score" style={{ maxWidth: 720 }}>
            <div className="up-stat"><span className="up-stat-value">{data?.stars.total ?? 0}</span><span className="up-stat-label">Stars</span></div>
            <div className="up-stat"><span className="up-stat-value">{data?.signals.length ?? 0}</span><span className="up-stat-label">Upgrades signalled</span></div>
            <div className="up-stat"><span className="up-stat-value">{data?.teams.length ?? 0}</span><span className="up-stat-label">Upgrade teams</span></div>
            <div className="up-stat"><span className="up-stat-value">{data?.invitedCount ?? 0}</span><span className="up-stat-label">People you brought in</span></div>
          </div>
          {data?.isCurator ? (
            <p className="up-p" style={{ marginTop: 16 }}>
              You curate for United Planet. <Link href="/curate">Open the curator tools</Link>.
            </p>
          ) : data?.canEditWords && (
            <p className="up-p" style={{ marginTop: 16 }}>
              You look after United Planet's words. <Link href="/curate">Change them</Link>.
            </p>
          )}
        </div>
      </section>

      {data && data.councils.length > 0 && (
        <section className="up-section" aria-labelledby="up-p-councils">
          <div className="up-wrap">
            <h2 className="up-h2" id="up-p-councils">Your Councils</h2>
            <ul className="up-member-list">
              {data.councils.map((c) => <CouncilPlace key={c.memberId} place={c} />)}
            </ul>
          </div>
        </section>
      )}

      {data && data.teams.length > 0 && (
        <section className="up-section" id="teams" aria-labelledby="up-p-teams">
          <div className="up-wrap">
            <h2 className="up-h2" id="up-p-teams">Your Upgrade teams</h2>
            <div className="up-grid up-grid-2">
              {data.teams.map((t) => (
                <TeamCard key={t.id} team={t} onLeave={() => leave.mutate({ teamId: t.id })} leaving={leave.isPending} />
              ))}
            </div>
          </div>
        </section>
      )}

      <section className="up-section" aria-labelledby="up-p-form">
        <div className="up-wrap">
          <form className="up-card" onSubmit={submit} style={{ maxWidth: 880 }}>
            <h2 className="up-h2" id="up-p-form">Who you are in the game</h2>

            <fieldset className="up-field" style={{ border: 0, padding: 0, margin: "0 0 18px" }}>
              <legend className="up-label">Your element</legend>
              <span className="up-hint" style={{ display: "block", marginBottom: 6 }}>The League you played in, or the one that calls you.</span>
              <div className="up-choices">
                {UP_LEAGUES.map((l) => (
                  <button
                    key={l.key}
                    type="button"
                    className="up-choice"
                    aria-pressed={form.league === l.key}
                    onClick={() => setForm((f) => ({ ...f, league: f.league === l.key ? null : l.key }))}
                  >
                    <span className={`up-element up-element-${l.key}`}><ElementMark league={l.key} /></span>
                    {l.name}
                  </button>
                ))}
              </div>
            </fieldset>

            <fieldset className="up-field" style={{ border: 0, padding: 0, margin: "0 0 18px" }}>
              <legend className="up-label">Your character</legend>
              <span className="up-hint" style={{ display: "block", marginBottom: 6 }}>
                What you bring to a team. Teams form with a mix, the way a good quest party does.
              </span>
              <div className="up-choices">
                {ARCHETYPES.map((a) => (
                  <button
                    key={a.key}
                    type="button"
                    className="up-choice"
                    aria-pressed={form.archetypeKey === a.key}
                    onClick={() => setForm((f) => ({ ...f, archetypeKey: f.archetypeKey === a.key ? null : a.key }))}
                  >
                    <span>
                      {a.name}
                      <span className="up-choice-sub">{a.subtitle}</span>
                    </span>
                  </button>
                ))}
              </div>
            </fieldset>

            <fieldset className="up-field" style={{ border: 0, padding: 0, margin: "0 0 18px" }}>
              <legend className="up-label">Council roles that call you</legend>
              <span className="up-hint" style={{ display: "block", marginBottom: 6 }}>
                Optional. Each Quest Council is up to twelve people. Choose any that fit.
              </span>
              <div className="up-choices">
                {UP_COUNCIL_ROLES.map((r) => (
                  <button
                    key={r.key}
                    type="button"
                    className="up-choice"
                    aria-pressed={form.councilRoles.includes(r.key)}
                    onClick={() => toggleRole(r.key)}
                  >
                    <span>
                      {r.name}
                      <span className="up-choice-sub">{r.line}</span>
                    </span>
                  </button>
                ))}
              </div>
            </fieldset>

            <div className="up-grid up-grid-2">
              <div className="up-field">
                <label className="up-label" htmlFor="up-home">Where you live</label>
                <input id="up-home" className="up-input" maxLength={120} value={form.homePlace} onChange={(e) => setForm((f) => ({ ...f, homePlace: e.target.value }))} placeholder="Town and country" />
              </div>
              <UpBioregionField
                id="up-bioregion"
                label="Your bioregion"
                hint="A Quest names a bioregion once at least three of its people live there. It never says who."
                value={form.bioregionId}
                onChange={(bioregionId) => setForm((f) => ({ ...f, bioregionId }))}
              />
            </div>

            <GamesPlayed
              ids={form.pastGameIds}
              every={form.playedEveryGame}
              other={form.gamesPlayed}
              onChange={(next) => setForm((f) => ({ ...f, ...next }))}
            />

            <fieldset className="up-field" style={{ border: 0, padding: 0, margin: "0 0 18px" }}>
              <legend className="up-label">When you can meet</legend>
              <span className="up-hint" style={{ display: "block", marginBottom: 6 }}>
                Times in {timeZoneName()}. Your team's first meeting falls when most of you are free.
              </span>
              <div className="up-week-scroll">
                <table className="up-week">
                  <thead>
                    <tr>
                      <th scope="col"><span className="sr-only">Day</span></th>
                      {UP_DAY_PARTS.map((p) => (
                        <th key={p.key} scope="col">{p.label.split(",")[0]}<br /><span className="up-small" style={{ fontWeight: 400 }}>{p.label.split(", ")[1]}</span></th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {UP_WEEKDAYS.map((day, d) => (
                      <tr key={day}>
                        <th scope="row">{UP_WEEKDAYS_SHORT[d]}</th>
                        {UP_DAY_PARTS.map((p) => {
                          const b = { day: d, part: p.key };
                          const on = selected.has(blockKey(b));
                          return (
                            <td key={p.key}>
                              <button
                                type="button"
                                className="up-slot"
                                aria-pressed={on}
                                aria-label={`${day}, ${p.label}`}
                                onClick={() => toggleBlock(b)}
                              >
                                {on ? "Free" : ""}
                              </button>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </fieldset>

            <fieldset className="up-field" style={{ border: 0, padding: 0, margin: "0 0 18px" }}>
              <legend className="up-label">Your consent</legend>
              <span className="up-hint" style={{ display: "block" }}>All three start off. Change them whenever you like.</span>
              <label className="up-switch">
                <input type="checkbox" checked={form.consentRecall} onChange={(e) => setForm((f) => ({ ...f, consentRecall: e.target.checked }))} />
                <span><strong>Gaia may recall my words.</strong> <span className="up-muted">What I said in the games can inform Gaia's answers.</span></span>
              </label>
              <label className="up-switch">
                <input type="checkbox" checked={form.consentAttribution} onChange={(e) => setForm((f) => ({ ...f, consentAttribution: e.target.checked }))} />
                <span><strong>Credit me by name.</strong> <span className="up-muted">When my words name an Upgrade, my name goes with them.</span></span>
              </label>
              <label className="up-switch">
                <input type="checkbox" checked={form.consentAgent} onChange={(e) => setForm((f) => ({ ...f, consentAgent: e.target.checked }))} />
                <span><strong>I'd like a personal agent.</strong> <span className="up-muted">An agent that carries my thinking into rooms I'm not in, and only proposes. I decide.</span></span>
              </label>
            </fieldset>

            <div className="up-row">
              <button type="submit" className="up-btn" disabled={save.isPending}>{save.isPending ? "Saving" : "Save my passport"}</button>
              {missing && <span className="up-hint">Choose an element and a character to complete it.</span>}
            </div>
          </form>
        </div>
      </section>

      <section className="up-section" aria-labelledby="up-p-quests">
        <div className="up-wrap">
          <h2 className="up-h2" id="up-p-quests">Quests you've joined</h2>
          {!data || data.quests.length === 0 ? (
            <p className="up-p">None yet. <Link href="/quests">Choose the one that calls you</Link>.</p>
          ) : (
            <ul className="up-list" style={{ maxWidth: 880 }}>
              {data.quests.map((q) => (
                <li key={q.slug} className="up-row" style={{ justifyContent: "space-between" }}>
                  <Link href={`/quests/${q.slug}`} className="up-list-link">{getUpQuest(q.slug)?.name ?? "A Quest"}</Link>
                  <span className="up-small up-muted">Joined {new Date(q.joinedAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <section className="up-section" aria-labelledby="up-p-signals">
        <div className="up-wrap">
          <h2 className="up-h2" id="up-p-signals">Upgrades you want to work on</h2>
          {!data || data.signals.length === 0 ? (
            <p className="up-p">
              None yet. <Link href="/quests">Choose a Quest</Link> and signal the Upgrades that call you.
            </p>
          ) : (
            <ul className="up-list" style={{ maxWidth: 880 }}>
              {data.signals.map((s) => (
                <li key={s.upgradeId} className="up-row" style={{ justifyContent: "space-between" }}>
                  <Link href={`/upgrades/${s.slug}`} className="up-list-link">{s.title}</Link>
                  <span className="up-small up-muted">{s.teamId ? "In a team" : "Waiting for a team"}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <MyContributions joined={(data?.quests ?? []).map((q) => q.slug)} name={userName} />

      <section className="up-section" aria-labelledby="up-p-invite">
        <div className="up-wrap up-measure">
          <div className="up-grid up-grid-2">
            <div className="up-card">
              <h2 className="up-h2" id="up-p-invite">Bring someone in</h2>
              <p className="up-p">Send your personal link to someone who belongs in the game. When they make their passport, it counts for you.</p>
              {data?.passport ? (
                <CopyField id="up-join-link" label="Your personal link" value={url(`/join/${data.passport.inviteCode}`)} />
              ) : (
                <p className="up-hint">Save your passport to get your link.</p>
              )}
            </div>
            <div className="up-card">
              <h2 className="up-h2">Your Stars</h2>
              <p className="up-small up-muted">Stars recognise contribution. They can't be transferred, exchanged or cashed in.</p>
              {!data || data.stars.entries.length === 0 ? (
                <p className="up-p">No Stars yet.</p>
              ) : (
                <ul className="up-list">
                  {data.stars.entries.slice(0, 12).map((e) => (
                    <li key={e.id} className="up-row" style={{ justifyContent: "space-between" }}>
                      <span>{e.label}</span>
                      <strong>+{e.amount}</strong>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      </section>

      <section className="up-section" aria-labelledby="up-p-data">
        <div className="up-wrap up-measure">
          <h2 className="up-h2" id="up-p-data">Your data</h2>
          <p className="up-p">Your words and your passport are yours. Download everything here, or delete your passport.</p>
          <div className="up-row">
            <button type="button" className="up-btn up-btn-ghost" onClick={download} disabled={!data || !contributions.data}>Download my passport</button>
            {data?.passport && !confirmDelete && (
              <button ref={deleteRef} type="button" className="up-btn up-btn-danger" onClick={() => setConfirmDelete(true)}>Delete my passport</button>
            )}
          </div>
          {confirmDelete && (
            <div className="up-callout" role="alertdialog" aria-labelledby="up-del-q" style={{ marginTop: 16 }}>
              <p id="up-del-q" className="up-p" style={{ margin: 0 }}>
                Delete your passport, the Quests you've joined, your signals, your record of what you've done, your Stars and your places in teams? Your
                ReGen Civics sign-in stays.
              </p>
              <div className="up-row">
                <button type="button" className="up-btn up-btn-danger" disabled={del.isPending} onClick={() => del.mutate()}>Yes, delete it</button>
                <button
                  type="button"
                  className="up-btn up-btn-ghost"
                  autoFocus
                  onClick={() => {
                    setConfirmDelete(false);
                    requestAnimationFrame(() => deleteRef.current?.focus());
                  }}
                >
                  Keep it
                </button>
              </div>
            </div>
          )}
        </div>
      </section>
    </>
  );
}

type Team = {
  id: number;
  upgradeSlug: string;
  upgradeTitle: string;
  meetingAt: Date | string | null;
  meetingLink: string | null;
  members: { userId: number; name: string; archetypeKey: string | null; league: string | null; isYou: boolean }[];
};

function TeamCard({ team, onLeave, leaving }: { team: Team; onLeave: () => void; leaving: boolean }) {
  const utils = trpc.useUtils();
  const [link, setLink] = useState(team.meetingLink ?? "");
  const [editing, setEditing] = useState(false);
  const changeRef = useRef<HTMLButtonElement>(null);
  const close = () => {
    setEditing(false);
    requestAnimationFrame(() => changeRef.current?.focus());
  };
  const setMeetingLink = trpc.upGame.setMeetingLink.useMutation({
    onSuccess: () => {
      toast.success("Meeting link saved for the whole team.");
      close();
      utils.upGame.me.invalidate();
    },
    onError: (e) => toast.error(e.message),
  });

  return (
    <article className="up-card up-card-accent">
      <h3 className="up-h3"><Link href={`/upgrades/${team.upgradeSlug}`}>{team.upgradeTitle}</Link></h3>
      <p className="up-p" style={{ marginBottom: 8 }}>
        <strong>First meeting:</strong> {formatLocalMeeting(team.meetingAt)}
      </p>
      {team.meetingLink && (
        <p className="up-p">
          <a className="up-btn up-btn-small" href={team.meetingLink} target="_blank" rel="noopener noreferrer">Open the meeting room</a>
        </p>
      )}
      <ul className="up-list">
        {team.members.map((m) => {
          const character = ARCHETYPES.find((a) => a.key === m.archetypeKey)?.name;
          return (
            <li key={m.userId} className="up-row" style={{ justifyContent: "space-between" }}>
              <span>{m.name}{m.isYou ? " (you)" : ""}</span>
              <span className="up-row up-small up-muted" style={{ gap: 8 }}>
                {character && <span>{character}</span>}
                {m.league && <ElementLabel league={m.league as UpLeagueKey} />}
              </span>
            </li>
          );
        })}
      </ul>
      {editing ? (
        <form
          className="up-stack"
          style={{ marginTop: 12 }}
          onSubmit={(e) => {
            e.preventDefault();
            setMeetingLink.mutate({ teamId: team.id, link: link.trim() });
          }}
        >
          <label className="up-label" htmlFor={`up-link-${team.id}`}>Where your team meets</label>
          <input autoFocus id={`up-link-${team.id}`} className="up-input" type="url" inputMode="url" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://" />
          <div className="up-row">
            <button type="submit" className="up-btn up-btn-small" disabled={setMeetingLink.isPending}>Save link</button>
            <button type="button" className="up-btn up-btn-small up-btn-ghost" onClick={close}>Cancel</button>
          </div>
        </form>
      ) : (
        <div className="up-row" style={{ marginTop: 12 }}>
          <button ref={changeRef} type="button" className="up-btn up-btn-small up-btn-ghost" onClick={() => setEditing(true)}>Change where we meet</button>
          <button type="button" className="up-btn up-btn-small up-btn-danger" onClick={onLeave} disabled={leaving}>Leave the team</button>
        </div>
      )}
    </article>
  );
}

type Place = { memberId: number; questSlug: string; bioregionName: string | null; kind: "member" | "steward" | "partner"; councilRole: string | null; isFounding: boolean };

/** One Council this person sits on, with the badge of having founded it. */
function CouncilPlace({ place }: { place: Place }) {
  const utils = trpc.useUtils();
  const [sure, setSure] = useState(false);
  const quest = getUpQuest(place.questSlug);
  const stepDown = trpc.upCouncil.stepDown.useMutation({
    onSuccess: () => {
      toast.success("You've stepped down. Your name is off the Council's page.");
      utils.upGame.me.invalidate();
      utils.upCouncil.council.invalidate();
    },
    onError: (e) => toast.error(e.message),
  });
  const role = UP_COUNCIL_ROLES.find((r) => r.key === place.councilRole);
  return (
    <li className="up-card up-member up-member-lead">
      <p className="up-member-what">{place.isFounding ? "Founding " : ""}{UP_COUNCIL_KIND_LABEL[place.kind]}</p>
      <h3 className="up-h3">
        <Link href={`/quests/${place.questSlug}/council`} className="up-heading-link">
          {quest?.name ?? "Quest"}{place.bioregionName ? `, ${place.bioregionName}` : ""}
        </Link>
      </h3>
      {role && <p className="up-p up-muted">{role.name}. {role.line}</p>}
      <button
        type="button"
        className={`up-btn up-btn-small ${sure ? "up-btn-danger" : "up-btn-ghost"}`}
        disabled={stepDown.isPending}
        onBlur={() => setSure(false)}
        onClick={() => (sure ? stepDown.mutate({ memberId: place.memberId }) : setSure(true))}
      >
        {sure ? "Press again to step down" : "Step down"}
      </button>
    </li>
  );
}

/** The games already played, as a list to choose from, with room for any it lacks. */
function GamesPlayed({
  ids,
  every,
  other,
  onChange,
}: {
  ids: number[];
  every: boolean;
  other: string;
  onChange: (next: { pastGameIds?: number[]; playedEveryGame?: boolean; gamesPlayed?: string }) => void;
}) {
  const games = trpc.upCouncil.games.list.useQuery(undefined, { staleTime: 5 * 60_000 });
  return (
    <fieldset className="up-field up-fieldset">
      <legend className="up-label">UP Games you've played</legend>
      <div className="up-choices">
        <button type="button" className="up-choice" aria-pressed={every} onClick={() => onChange({ playedEveryGame: !every })}>
          Every single one
        </button>
        {!every &&
          (games.data ?? []).map((g) => {
            const on = ids.includes(g.id);
            return (
              <button key={g.id} type="button" className="up-choice" aria-pressed={on} onClick={() => onChange({ pastGameIds: on ? ids.filter((n) => n !== g.id) : [...ids, g.id] })}>
                <span>
                  {g.title}
                  <span className="up-choice-sub">{g.place}, {g.startsOn.slice(0, 4)}</span>
                </span>
              </button>
            );
          })}
      </div>
      {!every && (
        <>
          <label className="up-label up-games-other" htmlFor="up-games">Any others</label>
          <input id="up-games" className="up-input" maxLength={500} value={other} onChange={(e) => onChange({ gamesPlayed: e.target.value })} placeholder="Where and when" />
        </>
      )}
    </fieldset>
  );
}

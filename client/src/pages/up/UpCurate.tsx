import { lazy, Suspense, useRef, useState } from "react";
import { Link } from "wouter";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { UP_LEAGUES, UP_TEAM_SIZE, upQuestsInLeague, type UpLeagueKey, type UpUpgradeStatus } from "@shared/upGame";
import { CopyField, StatusBadge, useUpSignIn, useUpUrl } from "./upUi";
import { UpPeopleByEmail } from "./UpPeopleByEmail";

// Each opens on its own tab, so the Upgrades tab stays as light as it was.
const CouncilsPanel = lazy(() => import("./UpCurateMore").then((m) => ({ default: m.CouncilsPanel })));
const PartnersPanel = lazy(() => import("./UpCurateMore").then((m) => ({ default: m.PartnersPanel })));
const GamesPanel = lazy(() => import("./UpCurateMore").then((m) => ({ default: m.GamesPanel })));
const ArchivePanel = lazy(() => import("./UpCurateArchive"));
const WordsPanel = lazy(() => import("./UpCurateWords"));

type Tab = "upgrades" | "archive" | "teams" | "councils" | "partners" | "invitations" | "games" | "words" | "curators";

type UpgradeDraft = {
  id?: number;
  title: string;
  story: string;
  questSlugs: string[];
  status: UpUpgradeStatus;
  sourceNote: string;
  /** The words as they were when this form opened, for the server to compare. */
  was?: { title: string; story: string };
};

const BLANK: UpgradeDraft = { title: "", story: "", questSlugs: [], status: "proposed", sourceNote: "" };

export default function UpCurate() {
  const { isAuthenticated, loading } = useAuth();
  const signIn = useUpSignIn();
  const dash = trpc.upGame.curate.dashboard.useQuery(undefined, { enabled: isAuthenticated, retry: false });
  // An editor changes the site's words and nothing else, so without the curator tools they get that tab alone.
  const me = trpc.upGame.me.useQuery(undefined, { enabled: isAuthenticated, staleTime: 30_000 });
  const [tab, setTab] = useState<Tab>("upgrades");

  if (loading || (isAuthenticated && (dash.isLoading || me.isLoading))) {
    return <section className="up-hero"><div className="up-wrap"><p className="up-muted">Opening the curator tools.</p></div></section>;
  }
  if (!isAuthenticated) {
    return (
      <section className="up-hero">
        <div className="up-wrap">
          <h1 className="up-h1">Curator tools</h1>
          <p className="up-lead">Sign in with the account United Planet named as a curator.</p>
          <button type="button" className="up-btn" onClick={() => signIn.open("Sign in to open the curator tools.")}>Sign in</button>
        </div>
      </section>
    );
  }
  if (!dash.data && me.data?.canEditWords) {
    return (
      <section className="up-hero">
        <div className="up-wrap">
          <p className="up-eyebrow">For United Planet's editors</p>
          <h1 className="up-h1">Look after the words</h1>
          <Suspense fallback={<p className="up-muted">Opening.</p>}>
            <WordsPanel />
          </Suspense>
        </div>
      </section>
    );
  }
  if (!dash.data) {
    return (
      <section className="up-hero">
        <div className="up-wrap">
          <h1 className="up-h1">Curator tools</h1>
          <p className="up-lead">These are for United Planet's curators. If you should be one, ask an admin to add the email you sign in with.</p>
          <Link href="/" className="up-btn up-btn-ghost">Go to the start</Link>
        </div>
      </section>
    );
  }

  const tabs: { key: Tab; label: string }[] = [
    { key: "upgrades", label: "Upgrades" },
    { key: "archive", label: "Archive" },
    { key: "teams", label: "Teams" },
    { key: "councils", label: "Councils" },
    { key: "partners", label: "Partners" },
    { key: "invitations", label: "Invitations" },
    { key: "games", label: "Past games" },
    ...(me.data?.canEditWords ? [{ key: "words" as Tab, label: "Words" }] : []),
    ...(dash.data.isAdmin ? [{ key: "curators" as Tab, label: "Curators" }] : []),
  ];

  return (
    <section className="up-hero">
      <div className="up-wrap">
        <p className="up-eyebrow">Curator tools</p>
        <h1 className="up-h1">Look after the Upgrades</h1>
        <p className="up-lead">
          Until the Quest Councils meet, curators name and curate Upgrades, form teams and approve every invitation before it goes out.
        </p>
        <div className="up-tabs" role="tablist" aria-label="Curator tools">
          {tabs.map((t) => (
            <button
              key={t.key}
              type="button"
              role="tab"
              id={`up-tab-${t.key}`}
              aria-selected={tab === t.key}
              aria-controls={`up-panel-${t.key}`}
              className="up-choice"
              onClick={() => setTab(t.key)}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div role="tabpanel" id={`up-panel-${tab}`} aria-labelledby={`up-tab-${tab}`}>
          {tab === "upgrades" && <UpgradesPanel upgrades={dash.data.upgrades} />}
          {tab === "teams" && <TeamsPanel upgrades={dash.data.upgrades} />}
          {tab === "invitations" && <InvitationsPanel invitations={dash.data.invitations} />}
          <Suspense fallback={<p className="up-muted">Opening.</p>}>
            {tab === "archive" && <ArchivePanel />}
            {tab === "councils" && <CouncilsPanel />}
            {tab === "partners" && <PartnersPanel />}
            {tab === "games" && <GamesPanel />}
            {tab === "words" && <WordsPanel />}
          </Suspense>
          {tab === "curators" && dash.data.isAdmin && <CuratorsPanel curators={dash.data.curators} />}
        </div>
      </div>
    </section>
  );
}

type UpgradeRow = {
  id: number;
  slug: string;
  title: string;
  story: string;
  questSlugs: string[];
  status: UpUpgradeStatus;
  sourceNote: string | null;
  signals: number;
  waiting: number;
  teams: number;
};

function UpgradesPanel({ upgrades }: { upgrades: UpgradeRow[] }) {
  const utils = trpc.useUtils();
  const [draft, setDraft] = useState<UpgradeDraft>(BLANK);
  const formRef = useRef<HTMLFormElement>(null);
  const titleRef = useRef<HTMLInputElement>(null);
  const save = trpc.upGame.curate.saveUpgrade.useMutation({
    onSuccess: () => {
      toast.success(draft.id ? "Upgrade saved." : "Upgrade added.");
      setDraft(BLANK);
      utils.upGame.curate.dashboard.invalidate();
      utils.upGame.overview.invalidate();
    },
    onError: (e) => toast.error(e.message),
  });
  const ready = draft.title.trim().length >= 3 && draft.story.trim().length >= 10 && draft.questSlugs.length > 0;
  const toggleQuest = (slug: string) =>
    setDraft((d) => ({
      ...d,
      questSlugs: d.questSlugs.includes(slug) ? d.questSlugs.filter((s) => s !== slug) : d.questSlugs.length >= 4 ? d.questSlugs : [...d.questSlugs, slug],
    }));

  return (
    <div className="up-stack" style={{ gap: 24 }}>
      <form
        ref={formRef}
        className="up-card"
        onSubmit={(e) => {
          e.preventDefault();
          if (!ready) return;
          save.mutate({
            id: draft.id,
            title: draft.title.trim(),
            story: draft.story.trim(),
            questSlugs: draft.questSlugs,
            status: draft.status,
            sourceNote: draft.sourceNote.trim() || null,
            was: draft.was,
          });
        }}
      >
        <h2 className="up-h2">{draft.id ? "Edit the Upgrade" : "Name an Upgrade"}</h2>
        <div className="up-field">
          <label className="up-label" htmlFor="up-u-title">The achieved future, in a line</label>
          <input ref={titleRef} id="up-u-title" className="up-input" maxLength={200} value={draft.title} onChange={(e) => setDraft((d) => ({ ...d, title: e.target.value }))} placeholder="One line, in the past tense" />
        </div>
        <div className="up-field">
          <label className="up-label" htmlFor="up-u-story">The story, in the past tense</label>
          <textarea id="up-u-story" className="up-textarea" maxLength={2000} value={draft.story} onChange={(e) => setDraft((d) => ({ ...d, story: e.target.value }))} placeholder="How it happened, as the person told it in the game" />
        </div>
        <fieldset className="up-field" style={{ border: 0, padding: 0 }}>
          <legend className="up-label">Its Quests</legend>
          <span id="up-u-quests-hint" className="up-hint" style={{ display: "block", marginBottom: 6 }}>One to four. One Upgrade can sit in several Quests.</span>
          {UP_LEAGUES.map((l) => (
            <div key={l.key} className="up-choices" style={{ marginBottom: 8 }} aria-describedby="up-u-quests-hint">
              {upQuestsInLeague(l.key).map((q) => (
                <button key={q.slug} type="button" className="up-choice" aria-pressed={draft.questSlugs.includes(q.slug)} onClick={() => toggleQuest(q.slug)}>
                  {q.name}
                </button>
              ))}
            </div>
          ))}
        </fieldset>
        <div className="up-grid up-grid-2">
          <div className="up-field">
            <label className="up-label" htmlFor="up-u-status">Status</label>
            <select id="up-u-status" className="up-select" value={draft.status} onChange={(e) => setDraft((d) => ({ ...d, status: e.target.value as UpUpgradeStatus }))}>
              <option value="proposed">Proposed</option>
              <option value="curated">Curated</option>
              <option value="sample">Sample</option>
              <option value="retired">Retired (hidden from the site)</option>
            </select>
          </div>
          <div className="up-field">
            <label className="up-label" htmlFor="up-u-source">Who said it, and where</label>
            <input id="up-u-source" className="up-input" maxLength={500} value={draft.sourceNote} onChange={(e) => setDraft((d) => ({ ...d, sourceNote: e.target.value }))} placeholder="Ana Ribeiro, Bhutan 2025" />
          </div>
        </div>
        <p className="up-hint">Credit a person by name only once they have said yes to being named.</p>
        <div className="up-row">
          <button type="submit" className="up-btn" aria-disabled={!ready || save.isPending} disabled={save.isPending}>
            {draft.id ? "Save the Upgrade" : "Add the Upgrade"}
          </button>
          {draft.id && (
            <button type="button" className="up-btn up-btn-ghost" onClick={() => { setDraft(BLANK); titleRef.current?.focus(); }}>
              Start a new one
            </button>
          )}
          {!ready && <span className="up-hint">Needs a line, a story and at least one Quest.</span>}
        </div>
      </form>

      <div className="up-card">
        <h2 className="up-h2">All Upgrades</h2>
        <ul className="up-list">
          {upgrades.map((u) => (
            <li key={u.id} className="up-row" style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
              <div style={{ flex: "1 1 320px" }}>
                <div className="up-row" style={{ gap: 8 }}>
                  <StatusBadge status={u.status} />
                  <strong>{u.title}</strong>
                </div>
                <p className="up-small up-muted" style={{ margin: "4px 0 0" }}>
                  {u.signals} signalled, {u.waiting} waiting, {u.teams} {u.teams === 1 ? "team" : "teams"}
                </p>
              </div>
              <button
                type="button"
                className="up-btn up-btn-small up-btn-ghost"
                aria-label={`Edit ${u.title}`}
                onClick={() => {
                  setDraft({ id: u.id, title: u.title, story: u.story, questSlugs: u.questSlugs, status: u.status, sourceNote: u.sourceNote ?? "", was: { title: u.title, story: u.story } });
                  formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
                  requestAnimationFrame(() => titleRef.current?.focus({ preventScroll: true }));
                }}
              >
                Edit
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function TeamsPanel({ upgrades }: { upgrades: UpgradeRow[] }) {
  const utils = trpc.useUtils();
  const [result, setResult] = useState<string>("");
  const form = trpc.upGame.curate.formTeams.useMutation({
    onSuccess: (r) => {
      setResult(
        r.teamsFormed === 0
          ? `No teams formed. ${r.stillWaiting} ${r.stillWaiting === 1 ? "person is" : "people are"} still waiting for enough others.`
          : `${r.teamsFormed} ${r.teamsFormed === 1 ? "team" : "teams"} formed, ${r.peopleTeamed} people placed. ${r.stillWaiting} still waiting.`,
      );
      utils.upGame.curate.dashboard.invalidate();
      utils.upGame.overview.invalidate();
    },
    onError: (e) => toast.error(e.message),
  });
  const waiting = upgrades.filter((u) => u.status !== "retired" && u.waiting > 0).sort((a, b) => b.waiting - a.waiting);

  return (
    <div className="up-card">
      <h2 className="up-h2">Form Upgrade teams</h2>
      <p className="up-p">
        Teams form from everyone waiting on an Upgrade, all at once, so every member meets their team on the same day. A team needs at least{" "}
        {UP_TEAM_SIZE.min} people and holds up to {UP_TEAM_SIZE.max}. Characters and elements are mixed, and the first meeting falls at the hour
        most members can make. No email goes out: members see their team on their passport.
      </p>
      <div className="up-row" style={{ marginBottom: 16 }}>
        <button type="button" className="up-btn" disabled={form.isPending} onClick={() => form.mutate({})}>
          Form teams for every Upgrade
        </button>
        {result && <span className="up-ok" role="status">{result}</span>}
      </div>
      {waiting.length === 0 ? (
        <p className="up-muted">Nobody is waiting for a team right now.</p>
      ) : (
        <ul className="up-list">
          {waiting.map((u) => (
            <li key={u.id} className="up-row" style={{ justifyContent: "space-between" }}>
              <span>
                <strong>{u.title}</strong>
                <span className="up-small up-muted"> · {u.waiting} waiting</span>
              </span>
              <button
                type="button"
                className="up-btn up-btn-small up-btn-ghost"
                disabled={form.isPending || u.waiting < UP_TEAM_SIZE.min}
                aria-label={`Form teams for ${u.title}`}
                onClick={() => form.mutate({ upgradeId: u.id })}
              >
                {u.waiting < UP_TEAM_SIZE.min ? `Needs ${UP_TEAM_SIZE.min - u.waiting} more` : "Form teams"}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

type InvitationRow = {
  id: number;
  name: string;
  email: string | null;
  league: UpLeagueKey | null;
  gamesPlayed: string | null;
  personalNote: string | null;
  status: "draft" | "approved" | "accepted" | "withdrawn";
  token: string | null;
  createdByName: string;
  approvedByName: string | null;
};

const INVITE_STATUS: Record<InvitationRow["status"], string> = {
  draft: "Waiting for approval",
  approved: "Approved, link is live",
  accepted: "Accepted",
  withdrawn: "Withdrawn",
};

function InvitationsPanel({ invitations }: { invitations: InvitationRow[] }) {
  const utils = trpc.useUtils();
  const url = useUpUrl();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [league, setLeague] = useState<UpLeagueKey | "">("");
  const [games, setGames] = useState("");
  const [note, setNote] = useState("");
  const refresh = () => utils.upGame.curate.dashboard.invalidate();
  const create = trpc.upGame.curate.createInvitation.useMutation({
    onSuccess: () => {
      toast.success("Invitation drafted. A curator approves it before the link works.");
      setName("");
      setEmail("");
      setLeague("");
      setGames("");
      setNote("");
      refresh();
    },
    onError: (e) => toast.error(e.message),
  });
  const approve = trpc.upGame.curate.approveInvitation.useMutation({ onSuccess: refresh, onError: (e) => toast.error(e.message) });
  const withdraw = trpc.upGame.curate.withdrawInvitation.useMutation({ onSuccess: refresh, onError: (e) => toast.error(e.message) });
  const emailOk = email.trim() === "" || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());

  return (
    <div className="up-stack" style={{ gap: 24 }}>
      <form
        className="up-card"
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim() || !emailOk) return;
          create.mutate({
            name: name.trim(),
            email: email.trim() || null,
            league: league || null,
            gamesPlayed: games.trim() || null,
            personalNote: note.trim() || null,
          });
        }}
      >
        <h2 className="up-h2">Draft a personal invitation</h2>
        <p className="up-p up-muted">A first contact never goes out unattended. Every invitation waits until a curator approves it; then its link works and you send it yourself.</p>
        <div className="up-grid up-grid-2">
          <div className="up-field">
            <label className="up-label" htmlFor="up-i-name">Their name</label>
            <input id="up-i-name" className="up-input" maxLength={200} value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="up-field">
            <label className="up-label" htmlFor="up-i-email">Their email</label>
            <span id="up-i-email-hint" className="up-hint">Optional. Kept for curators only.</span>
            <input id="up-i-email" className="up-input" type="email" maxLength={320} value={email} aria-describedby="up-i-email-hint" aria-invalid={!emailOk || undefined} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div className="up-field">
            <label className="up-label" htmlFor="up-i-league">Their element</label>
            <select id="up-i-league" className="up-select" value={league} onChange={(e) => setLeague(e.target.value as UpLeagueKey | "")}>
              <option value="">Not known</option>
              {UP_LEAGUES.map((l) => <option key={l.key} value={l.key}>{l.name}</option>)}
            </select>
          </div>
          <div className="up-field">
            <label className="up-label" htmlFor="up-i-games">Games they played</label>
            <input id="up-i-games" className="up-input" maxLength={500} value={games} onChange={(e) => setGames(e.target.value)} />
          </div>
        </div>
        <div className="up-field">
          <label className="up-label" htmlFor="up-i-note">A personal note</label>
          <textarea id="up-i-note" className="up-textarea" maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} placeholder="What they built, and why the game needs them" />
        </div>
        <button type="submit" className="up-btn" disabled={create.isPending}>Draft the invitation</button>
        {!emailOk && <p className="up-error" role="alert">That email doesn't look complete.</p>}
      </form>

      <div className="up-card">
        <h2 className="up-h2">Invitations</h2>
        {invitations.length === 0 ? (
          <p className="up-muted">None yet.</p>
        ) : (
          <ul className="up-list">
            {invitations.map((inv) => (
              <li key={inv.id}>
                <div className="up-row" style={{ justifyContent: "space-between" }}>
                  <span>
                    <strong>{inv.name}</strong>
                    {inv.email && <span className="up-small up-muted up-break"> · {inv.email}</span>}
                  </span>
                  <span className="up-chip">{INVITE_STATUS[inv.status]}</span>
                </div>
                <p className="up-small up-muted" style={{ margin: "4px 0 8px" }}>
                  Drafted by {inv.createdByName}
                  {inv.approvedByName ? `, approved by ${inv.approvedByName}` : ""}
                </p>
                {inv.token && inv.status === "approved" && (
                  <CopyField id={`up-inv-${inv.id}`} label={`Link for ${inv.name}`} value={url(`/invite/${inv.token}`)} />
                )}
                <div className="up-row">
                  {inv.status === "draft" && (
                    <button type="button" className="up-btn up-btn-small" onClick={() => approve.mutate({ id: inv.id })} disabled={approve.isPending}>
                      Approve
                    </button>
                  )}
                  {(inv.status === "draft" || inv.status === "approved") && (
                    <button type="button" className="up-btn up-btn-small up-btn-ghost" onClick={() => withdraw.mutate({ id: inv.id })} disabled={withdraw.isPending}>
                      Withdraw
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function CuratorsPanel({ curators }: { curators: { userId: number; name: string; email: string }[] }) {
  const utils = trpc.useUtils();
  const refresh = () => utils.upGame.curate.dashboard.invalidate();
  const add = trpc.upGame.curate.addCurator.useMutation({ onError: (e) => toast.error(e.message) });
  const remove = trpc.upGame.curate.removeCurator.useMutation({ onSuccess: refresh, onError: (e) => toast.error(e.message) });
  return (
    <UpPeopleByEmail
      id="up-c-email"
      title="Curators"
      about="Admins of ReGen Civics curate already. Add United Planet's curators by the email they sign in with. They need to have signed in once."
      emailLabel="Curator's email"
      none="No curators added yet."
      people={curators}
      adding={add.isPending}
      onAdd={async (email) => {
        const added = await add.mutateAsync({ email }).catch(() => null);
        if (!added) return false;
        toast.success("Curator added.");
        refresh();
        return true;
      }}
      onRemove={(userId) => remove.mutate({ userId })}
    />
  );
}

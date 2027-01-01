import { useEffect, useState } from "react";
import { Link } from "wouter";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { getUpQuest } from "@shared/upGame";
import { UP_SITE_NAME } from "@shared/upMeta";
import { CopyField, StatusBadge, useUpSignIn, useUpUrl } from "./upUi";
import UpNotFound from "./UpNotFound";
import { formatTimecode } from "@shared/upTranscript";
import { upgradeWordKey } from "@shared/upWordFields";
import { Marked } from "./UpWords";
import { DidNotLoad, didNotLoad } from "./UpDidNotLoad";

export default function UpUpgrade({ slug }: { slug: string }) {
  const query = trpc.upGame.upgrade.useQuery({ slug }, { staleTime: 15_000 });
  const { isAuthenticated } = useAuth();
  const signIn = useUpSignIn();
  const url = useUpUrl();
  const utils = trpc.useUtils();
  const [note, setNote] = useState("");
  const mine = query.data?.mine ?? null;

  useEffect(() => {
    setNote(mine?.note ?? "");
  }, [mine?.note]);

  const upgradeTitle = query.data?.upgrade.title;
  useEffect(() => {
    if (upgradeTitle) document.title = `${upgradeTitle} · ${UP_SITE_NAME}`;
  }, [upgradeTitle]);

  const refresh = () => {
    utils.upGame.upgrade.invalidate();
    utils.upGame.overview.invalidate();
    utils.upGame.me.invalidate();
  };
  const signal = trpc.upGame.signal.useMutation({
    onSuccess: () => {
      toast.success(mine ? "Saved." : "You're a Mission Player now. A curator forms teams from each mission's players.");
      refresh();
    },
    onError: (e) => toast.error(e.message),
  });
  const unsignal = trpc.upGame.unsignal.useMutation({ onSuccess: refresh, onError: (e) => toast.error(e.message) });

  if (didNotLoad(query)) {
    return (
      <section className="up-hero">
        <div className="up-wrap">
          <h1 className="up-h1">This Upgrade didn't load</h1>
          <DidNotLoad query={query}>It may be the connection. Try again in a moment.</DidNotLoad>
        </div>
      </section>
    );
  }
  if (query.data === undefined) {
    return (
      <section className="up-hero">
        <div className="up-wrap"><p className="up-muted">Loading the Upgrade.</p></div>
      </section>
    );
  }
  if (!query.data) return <UpNotFound />;
  const u = query.data.upgrade;

  return (
    <section className="up-hero">
      <div className="up-wrap">
        <p className="up-eyebrow">Upgrade</p>
        <h1 className="up-h1"><Marked k={upgradeWordKey(u.id, "title")}>{u.title}</Marked></h1>
        <p className="up-lead"><Marked k={upgradeWordKey(u.id, "story")}>{u.story}</Marked></p>
        <div className="up-row" style={{ marginBottom: 20 }}>
          <StatusBadge status={u.status} />
          {u.questSlugs.map((s) => {
            const q = getUpQuest(s);
            return q ? <Link key={s} href={`/quests/${s}`} className="up-chip up-chip-link">{q.name}</Link> : null;
          })}
        </div>
        {u.sourceNote && <p className="up-p up-muted up-small">{u.sourceNote}</p>}
        <WhereSaid sources={query.data.sources} />

        <div className="up-grid up-grid-2" style={{ marginTop: 20 }}>
          <div className="up-card">
            <h2 className="up-h2">Who's in</h2>
            <div className="up-score">
              <div className="up-stat"><span className="up-stat-value">{u.signals}</span><span className="up-stat-label">{u.signals === 1 ? "Mission Player" : "Mission Players"}</span></div>
              <div className="up-stat"><span className="up-stat-value">{u.waiting}</span><span className="up-stat-label">waiting for a team</span></div>
              <div className="up-stat"><span className="up-stat-value">{u.teams}</span><span className="up-stat-label">{u.teams === 1 ? "team" : "teams"}</span></div>
            </div>
            <p className="up-small up-muted" style={{ marginTop: 12 }}>
              Counts only. Names stay private until a team forms, and then only your team sees them.
            </p>
          </div>

          <div className="up-card">
            <h2 className="up-h2">Work on it</h2>
            {mine?.teamId ? (
              <>
                <p className="up-p">You're in a team for this Upgrade.</p>
                <Link href="/passport#teams" className="up-btn">See your team</Link>
              </>
            ) : !isAuthenticated ? (
              <>
                <p className="up-p">Sign in, signal this Upgrade, and say what you could bring. When enough people signal, a curator forms a team.</p>
                <button type="button" className="up-btn" onClick={() => signIn.open("Sign in to signal this Upgrade. Your signal is added as soon as you're in.", undefined, { kind: "mission", slug: u.slug })}>
                  Sign in to signal
                </button>
              </>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  signal.mutate({ upgradeSlug: u.slug, note: note.trim() || null });
                }}
              >
                <div className="up-field">
                  <label className="up-label" htmlFor="up-signal-note">What could you bring?</label>
                  <span id="up-signal-note-hint" className="up-hint">Optional. Your team sees this when it forms. Up to 280 characters.</span>
                  <textarea
                    id="up-signal-note"
                    className="up-textarea"
                    maxLength={280}
                    value={note}
                    aria-describedby="up-signal-note-hint"
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="A farm to test on, a network of schools, three days a week"
                  />
                </div>
                <div className="up-row">
                  <button type="submit" className="up-btn" disabled={signal.isPending}>
                    {mine ? "Save" : "I want to work on this"}
                  </button>
                  {mine && (
                    <button
                      type="button"
                      className="up-btn up-btn-ghost"
                      disabled={unsignal.isPending}
                      onClick={() => unsignal.mutate({ upgradeSlug: u.slug })}
                    >
                      Take my signal back
                    </button>
                  )}
                </div>
              </form>
            )}
          </div>
        </div>

        <div style={{ marginTop: 20, maxWidth: 640 }}>
          <CopyField id="up-upgrade-share" label="Share this Upgrade" value={url(`/upgrades/${u.slug}`)} />
        </div>
      </div>
    </section>
  );
}

/** The moment in a game this Upgrade was said, as far as a curator has opened it up. */
function WhereSaid({ sources }: { sources: { id: number; game: { title: string; place: string } | null; speaker: string | null; quote: string | null; startSec: number | null; clipUrl: string | null }[] }) {
  const shown = sources.filter((s) => s.game || s.quote || s.clipUrl);
  if (shown.length === 0) return null;
  return (
    <div className="up-stack up-where-said">
      {shown.map((s) => (
        <blockquote key={s.id} className="up-said">
          {s.quote && <p className="up-p">{s.quote}</p>}
          <footer className="up-small up-muted">
            {[s.speaker, s.game ? `${s.speaker || s.quote ? "in" : "Said in"} ${s.game.title}, ${s.game.place}` : null].filter(Boolean).join(", ") || "Said in an UP Game"}
            {s.clipUrl && (
              <>
                {". "}
                <a href={s.clipUrl} target="_blank" rel="noopener noreferrer">
                  Hear it{s.startSec !== null ? ` at ${formatTimecode(s.startSec)}` : ""}
                </a>
              </>
            )}
          </footer>
        </blockquote>
      ))}
    </div>
  );
}

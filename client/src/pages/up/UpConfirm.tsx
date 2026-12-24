/**
 * Contributions waiting to be confirmed, for a Quest's Steward and the
 * curators (ADR-94). Nobody confirms their own. A decision stays on the page
 * with a way to take it back, because a thumb slips.
 */
import { useEffect, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "../../../../server/routers";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { getUpQuest } from "@shared/upGame";
import { UP_CONTRIBUTION_NOTE_MAX, upDayWords } from "@shared/upContribution";
import { ContributionFor } from "./UpContributions";
import { DidNotLoad, didNotLoad } from "./UpDidNotLoad";
import { useUpSignIn } from "./upUi";

type Waiting = NonNullable<inferRouterOutputs<AppRouter>["upContributions"]["waiting"]>["entries"][number];

function ConfirmCard({ entry, onStale }: { entry: Waiting; onStale: () => void }) {
  const utils = trpc.useUtils();
  const [version, setVersion] = useState(entry.version);
  const [state, setState] = useState<"open" | "writing" | "confirmed" | "sent_back">("open");
  const [note, setNote] = useState("");
  const [wrong, setWrong] = useState("");
  const settled = useRef<HTMLParagraphElement>(null);
  const confirm = useRef<HTMLButtonElement>(null);
  const moved = useRef(false);
  // The pressed button goes, so the keyboard moves to what took its place.
  useEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    if (state === "writing") document.getElementById(`up-note-${entry.id}`)?.focus();
    else (state === "open" ? confirm.current : settled.current)?.focus();
  }, [state, entry.id]);
  const go = (to: typeof state) => {
    moved.current = true;
    setState(to);
  };
  const decide = trpc.upContributions.decide.useMutation({
    onSuccess: (r, sent) => {
      setVersion(r.version);
      go(sent.decision === "confirm" ? "confirmed" : sent.decision === "send_back" ? "sent_back" : "open");
      utils.upContributions.mine.invalidate();
    },
    onError: (e) => {
      toast.error(e.message);
      if (e.data?.code === "CONFLICT" || e.data?.code === "NOT_FOUND") onStale();
    },
  });
  const send = (e: FormEvent) => {
    e.preventDefault();
    if (decide.isPending) return;
    if (note.trim().length < 3) {
      setWrong("Say what would help.");
      document.getElementById(`up-note-${entry.id}`)?.focus();
      return;
    }
    decide.mutate({ decision: "send_back", id: entry.id, version, note: note.trim() });
  };
  const busy = decide.isPending || undefined;
  return (
    <li className="up-card up-confirm">
      <h2 className="up-h3">{entry.who}</h2>
      <p className="up-small up-muted">{upDayWords(entry.doneOn)}. <ContributionFor {...entry} /></p>
      <p className="up-p up-co-what up-break">{entry.what}</p>
      {entry.isYours ? (
        <p className="up-small up-muted">This one is yours, so someone else confirms it.</p>
      ) : state === "confirmed" || state === "sent_back" ? (
        <div className="up-row">
          <p className="up-ok" ref={settled} tabIndex={-1}>{state === "confirmed" ? "Confirmed." : `Sent back to ${entry.who}, with your note.`}</p>
          <button type="button" className="up-btn up-btn-small up-btn-ghost" aria-busy={busy} aria-label={`Undo: ${entry.who}`} onClick={() => !busy && decide.mutate({ decision: "undo", id: entry.id, version })}>Undo</button>
        </div>
      ) : state === "writing" ? (
        <form onSubmit={send} noValidate>
          <div className="up-field">
            <label className="up-label" htmlFor={`up-note-${entry.id}`}>What would help?</label>
            <span className="up-hint" id={`up-note-${entry.id}-hint`}>{entry.who} reads this, and can change it and send it again.</span>
            <textarea id={`up-note-${entry.id}`} className="up-textarea" rows={2} maxLength={UP_CONTRIBUTION_NOTE_MAX} value={note} onChange={(e) => { setNote(e.target.value); setWrong(""); }} aria-invalid={wrong ? true : undefined} aria-describedby={`up-note-${entry.id}-hint${wrong ? ` up-note-${entry.id}-wrong` : ""}`} />
            {wrong && <p className="up-error" id={`up-note-${entry.id}-wrong`} role="alert">{wrong}</p>}
          </div>
          <div className="up-row">
            <button type="submit" className="up-btn up-btn-small" aria-busy={busy}>Send it back</button>
            <button type="button" className="up-btn up-btn-small up-btn-ghost" onClick={() => { setWrong(""); go("open"); }}>Cancel</button>
          </div>
        </form>
      ) : (
        <div className="up-row">
          <button ref={confirm} type="button" className="up-btn up-btn-small" aria-busy={busy} aria-label={`Confirm it: ${entry.who}`} onClick={() => !busy && decide.mutate({ decision: "confirm", id: entry.id, version })}>Confirm it</button>
          <button type="button" className="up-btn up-btn-small up-btn-ghost" aria-label={`Send it back: ${entry.who}`} onClick={() => go("writing")}>Send it back</button>
        </div>
      )}
    </li>
  );
}

const names = (slugs: string[]) => {
  const all = slugs.map((s) => getUpQuest(s)?.name ?? s);
  return all.length < 2 ? (all[0] ?? "") : `${all.slice(0, -1).join(", ")} and ${all[all.length - 1]}`;
};

export default function UpConfirm() {
  const { isAuthenticated, loading } = useAuth();
  const signIn = useUpSignIn();
  // Decided ones stay in place with their Undo, so nothing refreshes by itself.
  const waiting = trpc.upContributions.waiting.useQuery(undefined, { enabled: isAuthenticated, staleTime: Infinity, gcTime: 0, refetchOnWindowFocus: false });
  const data = waiting.data;
  return (
    <section className="up-hero">
      <div className="up-wrap up-measure">
        <p className="up-eyebrow">For Stewards and curators</p>
        <h1 className="up-h1" id="up-confirm-h" tabIndex={-1}>Contributions to confirm</h1>
        {!isAuthenticated ? (
          loading ? <p className="up-p up-muted">Opening the list.</p> : (
            <>
              <p className="up-lead">Sign in to see the contributions waiting for you.</p>
              <button type="button" className="up-btn" onClick={() => signIn.open("Sign in to see the contributions waiting for you.", "/contributions")}>Sign in</button>
            </>
          )
        ) : didNotLoad(waiting) ? (
          <DidNotLoad query={waiting} focusId="up-confirm-h">The list didn't load.</DidNotLoad>
        ) : data === undefined ? (
          <p className="up-p up-muted">Opening the list.</p>
        ) : data === null ? (
          <p className="up-lead">A Quest's Steward and United Planet's curators confirm contributions. Yours are on your passport.</p>
        ) : (
          <>
            <p className="up-lead">
              Someone wrote down what they did{data.quests ? ` for ${names(data.quests)}` : " for a Quest"}. Confirm it if you know it happened. If something needs changing,
              send it back and say what would help. They'll see your first name.
            </p>
            {data.entries.length === 0 ? (
              <p className="up-p">Nothing is waiting.</p>
            ) : (
              <ul className="up-confirm-list">
                {data.entries.map((e) => <ConfirmCard key={`${e.id}:${e.version}`} entry={e} onStale={() => void waiting.refetch()} />)}
              </ul>
            )}
          </>
        )}
      </div>
    </section>
  );
}

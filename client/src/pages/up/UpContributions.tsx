/**
 * What someone did for a Quest, written down by them and confirmed by that
 * Quest's Steward or a curator (ADR-94). The passport holds the whole record;
 * the signed-in home shows the latest. Confirming is in UpConfirm.tsx.
 *
 * It is a record of who did what and when. No Stars and no amounts: any such
 * words go to the legal session before they go here.
 */
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "wouter";
import { toast } from "sonner";
import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "../../../../server/routers";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { getUpQuest, UP_QUESTS } from "@shared/upGame";
import { UP_CONTRIBUTION_FIRST_DAY, UP_CONTRIBUTION_MAX, UP_CONTRIBUTION_NAME_MAX, upDayWords, upLocalDay } from "@shared/upContribution";
import { TwoStep } from "./UpCouncilTools";
import { DidNotLoad, didNotLoad } from "./UpDidNotLoad";

export type Contribution = inferRouterOutputs<AppRouter>["upContributions"]["mine"]["entries"][number];

export function useMyContributions() {
  const { isAuthenticated } = useAuth();
  return trpc.upContributions.mine.useQuery(undefined, { enabled: isAuthenticated, staleTime: 30_000 });
}

/** "Nutritious Food." or "Nutritious Food. Mission: Local school meals." */
export function ContributionFor({ questSlug, upgradeSlug, upgradeTitle }: { questSlug: string; upgradeSlug: string | null; upgradeTitle: string | null }) {
  return (
    <>
      {getUpQuest(questSlug)?.name ?? "A Quest"}.
      {upgradeSlug && upgradeTitle ? <> Mission: <Link href={`/upgrades/${upgradeSlug}`}>{upgradeTitle}</Link>.</> : null}
    </>
  );
}

const STATUS_WORDS = { waiting: "Waiting to be confirmed", confirmed: "Confirmed", sent_back: "Sent back to you" } as const;

export function ContributionStatus({ status }: { status: Contribution["status"] }) {
  return <span className={`up-badge up-badge-${status === "confirmed" ? "curated" : status === "waiting" ? "proposed" : "sample"}`}>{STATUS_WORDS[status]}</span>;
}

type Draft = { id?: number; name: string; what: string; doneOn: string; questSlug: string; upgradeSlug: string };
type Wrong = Partial<Record<"what" | "doneOn" | "questSlug" | "name", string>>;

function ContributionForm({ start, joined, onDone, onCancel }: { start: Draft; joined: readonly string[]; onDone: () => void; onCancel: () => void }) {
  const utils = trpc.useUtils();
  const overview = trpc.upGame.overview.useQuery(undefined, { staleTime: 30_000 });
  const [draft, setDraft] = useState(start);
  const [wrong, setWrong] = useState<Wrong>({});
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => { document.getElementById("up-co-what")?.focus(); }, []);

  const save = trpc.upContributions.save.useMutation({
    onSuccess: () => {
      toast.success("It's on your record, waiting to be confirmed.");
      utils.upContributions.mine.invalidate();
      onDone();
    },
    onError: (e) => toast.error(e.message),
  });
  const missions = (overview.data?.upgrades ?? []).filter((u) => u.questSlugs.includes(draft.questSlug));
  const yours = UP_QUESTS.filter((q) => joined.includes(q.slug));
  const rest = UP_QUESTS.filter((q) => !joined.includes(q.slug));
  const today = upLocalDay();
  /** A field's problem goes as soon as someone changes that field. */
  const change = (more: Partial<Draft>, ...fixed: (keyof Wrong)[]) => {
    setDraft((d) => ({ ...d, ...more }));
    if (fixed.some((k) => wrong[k])) setWrong((w) => ({ ...w, ...Object.fromEntries(fixed.map((k) => [k, undefined])) }));
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (save.isPending) return;
    const next: Wrong = {};
    if (draft.what.trim().length < 3) next.what = "Say what you did, in a sentence or two.";
    if (!draft.doneOn || draft.doneOn > today || draft.doneOn < UP_CONTRIBUTION_FIRST_DAY) next.doneOn = "Choose the day you did it, today or earlier.";
    if (!draft.questSlug) next.questSlug = "Choose the Quest it was for.";
    if (!draft.name.trim() || draft.name.includes("@")) next.name = "Say who did it, so the Steward can tell.";
    setWrong(next);
    const first = (["what", "doneOn", "questSlug", "name"] as const).find((k) => next[k]);
    if (first) {
      form.current?.querySelector<HTMLElement>(`[data-field="${first}"]`)?.focus();
      return;
    }
    save.mutate({ id: draft.id, name: draft.name.trim(), what: draft.what.trim(), doneOn: draft.doneOn, questSlug: draft.questSlug, upgradeSlug: draft.upgradeSlug || null });
  };
  const field = (k: keyof Wrong, hint?: string) => ({
    "data-field": k,
    "aria-invalid": wrong[k] ? true : undefined,
    "aria-describedby": [wrong[k] ? `up-co-${k}-wrong` : "", hint ?? ""].filter(Boolean).join(" ") || undefined,
  });
  const problem = (k: keyof Wrong) => wrong[k] && <p className="up-error" id={`up-co-${k}-wrong`} role="alert">{wrong[k]}</p>;

  return (
    <form ref={form} className="up-card up-co-form" onSubmit={submit} noValidate aria-labelledby="up-co-form-h">
      <h3 className="up-h3" id="up-co-form-h">{draft.id ? "Change what you wrote" : "Write down something you did"}</h3>
      <div className="up-field">
        <label className="up-label" htmlFor="up-co-what">What did you do?</label>
        <span className="up-hint" id="up-co-what-hint">A sentence or two. For example: I cooked lunch for forty people with food from the farm next door.</span>
        <textarea id="up-co-what" className="up-textarea" rows={4} maxLength={UP_CONTRIBUTION_MAX} value={draft.what} onChange={(e) => change({ what: e.target.value }, "what")} {...field("what", "up-co-what-hint")} />
        {problem("what")}
      </div>
      <div className="up-co-pair">
        <div className="up-field">
          <label className="up-label" htmlFor="up-co-when">When?</label>
          <input id="up-co-when" className="up-input up-co-date" type="date" min={UP_CONTRIBUTION_FIRST_DAY} max={today} value={draft.doneOn} onChange={(e) => change({ doneOn: e.target.value }, "doneOn")} {...field("doneOn")} />
          {problem("doneOn")}
        </div>
        <div className="up-field">
          <label className="up-label" htmlFor="up-co-quest">For which Quest?</label>
          <select id="up-co-quest" className="up-select" value={draft.questSlug} onChange={(e) => change({ questSlug: e.target.value, upgradeSlug: "" }, "questSlug")} {...field("questSlug")}>
            <option value="">Choose a Quest</option>
            {yours.length > 0 && <optgroup label="Quests you've joined">{yours.map((q) => <option key={q.slug} value={q.slug}>{q.name}</option>)}</optgroup>}
            <optgroup label={yours.length > 0 ? "Other Quests" : "Every Quest"}>{rest.map((q) => <option key={q.slug} value={q.slug}>{q.name}</option>)}</optgroup>
          </select>
          {problem("questSlug")}
        </div>
      </div>
      {/* Always here, so choosing a Quest doesn't move the buttons under it. */}
      <div className="up-field">
        <label className="up-label" htmlFor="up-co-mission">For one of its missions? <span className="up-muted">Optional</span></label>
        <select id="up-co-mission" className="up-select" value={draft.upgradeSlug} disabled={!draft.questSlug} onChange={(e) => change({ upgradeSlug: e.target.value })}>
          <option value="">{draft.questSlug ? "The Quest as a whole" : "Choose a Quest first"}</option>
          {missions.map((u) => <option key={u.slug} value={u.slug}>{u.title}</option>)}
        </select>
      </div>
      <div className="up-field">
        <label className="up-label" htmlFor="up-co-name">Your name</label>
        <input id="up-co-name" className="up-input" autoComplete="name" maxLength={UP_CONTRIBUTION_NAME_MAX} value={draft.name} onChange={(e) => change({ name: e.target.value }, "name")} {...field("name")} />
        {problem("name")}
      </div>
      <p className="up-small up-muted up-co-who">Only you, that Quest's Steward and United Planet's curators can read it.</p>
      <div className="up-row">
        <button type="submit" className="up-btn" aria-busy={save.isPending || undefined}>{draft.id ? "Send it again" : "Add it to my record"}</button>
        <button type="button" className="up-btn up-btn-ghost" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}

function ContributionItem({ entry, onChange }: { entry: Contribution; onChange: () => void }) {
  const utils = trpc.useUtils();
  const remove = trpc.upContributions.remove.useMutation({
    onSuccess: () => {
      toast.success("It's off your record.");
      utils.upContributions.mine.invalidate();
      document.getElementById("up-p-done")?.focus();
    },
    onError: (e) => toast.error(e.message),
  });
  return (
    <li>
      <div className="up-row">
        <ContributionStatus status={entry.status} />
        <span className="up-small up-muted">{upDayWords(entry.doneOn)}</span>
      </div>
      <p className="up-p up-co-what up-break">{entry.what}</p>
      <p className="up-small up-muted">
        <ContributionFor {...entry} />
        {entry.status === "confirmed" && entry.reviewedBy ? ` Confirmed by ${entry.reviewedBy}.` : ""}
      </p>
      {entry.status === "sent_back" && entry.reviewNote && (
        <p className="up-co-note up-break"><strong>{entry.reviewedBy ?? "A curator"} wrote:</strong> {entry.reviewNote}</p>
      )}
      <div className="up-row">
        {entry.status !== "confirmed" && (
          <button type="button" className={`up-btn up-btn-small ${entry.status === "sent_back" ? "" : "up-btn-ghost"}`} aria-label={`Change it: ${entry.what.slice(0, 80)}`} onClick={onChange}>Change it</button>
        )}
        <TwoStep label="Remove" sure="Press again to remove it" name={entry.what.slice(0, 80)} pending={remove.isPending} onDo={() => remove.mutate({ id: entry.id })} />
      </div>
    </li>
  );
}

/** The passport's record: everything this person wrote down, and a way to add to it. */
export function MyContributions({ joined, name }: { joined: readonly string[]; name: string }) {
  const mine = useMyContributions();
  const [editing, setEditing] = useState<Draft | null>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  // Someone sent here for this section arrives before the sections above it have loaded.
  const arrived = useRef(window.location.hash === "#contributions");
  useEffect(() => {
    if (!arrived.current || !mine.data) return;
    arrived.current = false;
    document.getElementById("contributions")?.scrollIntoView();
  }, [mine.data]);
  // The form took the button's place, so closing it gives the keyboard back,
  // once the button is there again.
  const closed = useRef(false);
  const close = () => {
    closed.current = true;
    setEditing(null);
  };
  useEffect(() => {
    if (editing || !closed.current) return;
    closed.current = false;
    (opener.current ?? heading.current)?.focus();
  }, [editing]);
  const entries = mine.data?.entries ?? [];
  // What they called themself last time, or what their account knows. Never an email.
  const knownAs = entries.find((e) => e.name)?.name ?? (name.includes("@") ? "" : name.trim());
  return (
    <section className="up-section" id="contributions" aria-labelledby="up-p-done">
      <div className="up-wrap up-measure">
        <h2 className="up-h2" id="up-p-done" ref={heading} tabIndex={-1}>What you've done</h2>
        <p className="up-p">
          Write down what you did for a Quest and when. The Quest's Steward or a curator confirms it. This is a record of who did what and when,
          and nothing else.
        </p>
        {mine.data?.reviews && (
          <p className="up-p"><Link href="/contributions" className="up-more-link">{toConfirmWords(mine.data.toConfirm)}</Link></p>
        )}
        {editing ? (
          <ContributionForm key={editing.id ?? "new"} start={editing} joined={joined} onDone={close} onCancel={close} />
        ) : (
          <button
            ref={opener}
            type="button"
            className="up-btn"
            onClick={() => setEditing({ name: knownAs, what: "", doneOn: upLocalDay(), questSlug: joined.length === 1 ? joined[0]! : "", upgradeSlug: "" })}
          >
            Write down something you did
          </button>
        )}
        {didNotLoad(mine) ? (
          <DidNotLoad query={mine} focusId="up-p-done">Your record didn't load.</DidNotLoad>
        ) : !mine.data ? (
          <p className="up-p up-muted">Opening your record.</p>
        ) : entries.length > 0 ? (
          <ul className="up-list up-co-list">
            {entries.filter((e) => e.id !== editing?.id).map((e) => (
              <ContributionItem
                key={e.id}
                entry={e}
                onChange={() => setEditing({ id: e.id, name: e.name, what: e.what, doneOn: e.doneOn, questSlug: e.questSlug, upgradeSlug: e.upgradeSlug ?? "" })}
              />
            ))}
          </ul>
        ) : null}
      </div>
    </section>
  );
}

export function toConfirmWords(n: number): string {
  return n === 0 ? "Contributions you can confirm" : `${n} ${n === 1 ? "contribution is" : "contributions are"} waiting for you to confirm`;
}

/** The home page's short version: the Quests someone has joined, and the last things they did. */
export function MyQuestsAndRecord({ quests }: { quests: readonly { slug: string }[] }) {
  const mine = useMyContributions();
  const latest = (mine.data?.entries ?? []).slice(0, 2);
  return (
    <section className="up-section" id="up-record" aria-labelledby="up-record-h">
      <div className="up-wrap up-split up-record">
        <div>
          <h2 className="up-h2" id="up-record-h">Your Quests</h2>
          {quests.length > 0 ? (
            <ul className="up-record-quests">
              {quests.map((q) => {
                const quest = getUpQuest(q.slug);
                return quest ? <li key={q.slug}><Link href={`/quests/${q.slug}`} className="up-chip up-chip-link">{quest.name}</Link></li> : null;
              })}
            </ul>
          ) : (
            <p className="up-p">You haven't joined a Quest yet. <Link href="/quests">Choose the one that calls you</Link>.</p>
          )}
        </div>
        {/* As tall as two of them from the start, so the page under it stays put when they arrive. */}
        <div className="up-record-done">
          <h2 className="up-h2">What you've done</h2>
          {didNotLoad(mine) ? (
            <DidNotLoad query={mine} focusId="up-record-h">Your record didn't load.</DidNotLoad>
          ) : !mine.data ? (
            <p className="up-p up-muted">Opening your record.</p>
          ) : latest.length > 0 ? (
            <ul className="up-list">
              {latest.map((e) => (
                <li key={e.id}>
                  <p className="up-record-what">{e.what}</p>
                  <p className="up-small up-muted">{upDayWords(e.doneOn)}. {STATUS_WORDS[e.status]}.</p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="up-p">Write down what you did for a Quest and when. Its Steward or a curator confirms it.</p>
          )}
          <Link href="/passport#contributions" className="up-more-link">{latest.length > 0 ? "Your whole record" : "Write down something you did"}</Link>
          {mine.data && mine.data.toConfirm > 0 && <p className="up-p"><Link href="/contributions" className="up-more-link">{toConfirmWords(mine.data.toConfirm)}</Link></p>}
        </div>
      </div>
    </section>
  );
}

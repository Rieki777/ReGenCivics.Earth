/**
 * The curator tools for Councils, Quest Partners and past games. Loaded only
 * when a curator opens one of these tabs (UpCurate.tsx).
 */
import { useEffect, useRef, useState } from "react";
import { Link } from "wouter";
import { toast } from "sonner";
import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "../../../../server/routers";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { getUpQuest, UP_QUESTS } from "@shared/upGame";
import { formatPartnerAmount, partnerTotal, UP_PARTNER_CURRENCIES, UP_PARTNER_INTERESTS, UP_PRIVATE_LINK_DAYS } from "@shared/upCouncil";
import { DidNotLoad, didNotLoad } from "./UpDidNotLoad";
import { CopyField, useUpUrl } from "./upUi";
import UpCouncilTools from "./UpCouncilTools";
import { TwoStep } from "./UpTwoStep";

function QuestSelect({ id, label, value, onChange, waiting }: { id: string; label: string; value: string; onChange: (slug: string) => void; waiting?: Record<string, number> }) {
  return (
    <div className="up-field">
      <label className="up-label" htmlFor={id}>{label}</label>
      <select id={id} className="up-select" value={value} onChange={(e) => onChange(e.target.value)}>
        {UP_QUESTS.map((q) => (
          <option key={q.slug} value={q.slug}>
            {q.name}{waiting?.[q.slug] ? ` (${waiting[q.slug]} to read)` : ""}
          </option>
        ))}
      </select>
    </div>
  );
}

export function CouncilsPanel() {
  const [questSlug, setQuestSlug] = useState("nutritious-food");
  const { isAuthenticated } = useAuth();
  const summary = trpc.upCouncil.manage.summary.useQuery(undefined, { enabled: isAuthenticated });
  return (
    <div className="up-stack up-tools">
      <div className="up-card up-council-form">
        <h2 className="up-h2">Quest Councils</h2>
        <p className="up-p up-muted">
          Each Quest opens with a founding Council of up to twelve. Name its Steward first: from then on they can gather the rest themselves, on
          the Council's own page.
        </p>
        <QuestSelect id="up-cc-quest" label="Quest" value={questSlug} onChange={setQuestSlug} waiting={summary.data?.waiting} />
        <Link href={`/quests/${questSlug}/council`} className="up-more-link">See the Council's page</Link>
      </div>
      <UpCouncilTools key={questSlug} questSlug={questSlug} />
    </div>
  );
}

type Pack = inferRouterOutputs<AppRouter>["upCouncil"]["partners"]["list"][number];
type LineDraft = { label: string; amount: string; note: string };
type PackDraft = { id: number | null; questSlug: string; organisation: string; intro: string; currency: (typeof UP_PARTNER_CURRENCIES)[number]; lines: LineDraft[] };

const BLANK_LINE: LineDraft = { label: "", amount: "", note: "" };
const BLANK_PACK: PackDraft = { id: null, questSlug: "nutritious-food", organisation: "", intro: "", currency: "USD", lines: [BLANK_LINE] };

const draftOf = (p: Pack, asNew: boolean): PackDraft => ({
  id: asNew ? null : p.id,
  questSlug: p.questSlug,
  organisation: asNew ? "" : p.organisation,
  intro: p.intro ?? "",
  currency: (UP_PARTNER_CURRENCIES as readonly string[]).includes(p.currency) ? (p.currency as PackDraft["currency"]) : "USD",
  lines: p.lines.length ? p.lines.map((l) => ({ label: l.label, amount: String(l.amount), note: l.note ?? "" })) : [BLANK_LINE],
});

const wholeAmount = (raw: string): number | null => {
  const digits = raw.replace(/[\s,]/g, "");
  return /^\d{1,9}$/.test(digits) ? Number(digits) : null;
};

export function PartnersPanel() {
  const utils = trpc.useUtils();
  const url = useUpUrl();
  const { isAuthenticated } = useAuth();
  const list = trpc.upCouncil.partners.list.useQuery(undefined, { enabled: isAuthenticated });
  const [draft, setDraft] = useState<PackDraft>(BLANK_PACK);
  const [tried, setTried] = useState(false);
  const [link, setLink] = useState<{ organisation: string; value: string } | null>(null);
  const linkRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (link) linkRef.current?.focus();
  }, [link]);
  const refresh = () => utils.upCouncil.partners.list.invalidate();
  const onError = (e: { message: string }) => toast.error(e.message);
  const save = trpc.upCouncil.partners.save.useMutation({
    onSuccess: () => {
      toast.success(draft.id ? "Saved." : "Partner page made. Open it when you're ready to send the link.");
      setDraft(BLANK_PACK);
      setTried(false);
      refresh();
    },
    onError,
  });
  const open = trpc.upCouncil.partners.open.useMutation({ onSuccess: refresh, onError });
  const close = trpc.upCouncil.partners.close.useMutation({ onSuccess: refresh, onError });

  const filled = draft.lines.filter((l) => l.label.trim() || l.amount.trim() || l.note.trim());
  const badLine = filled.some((l) => !l.label.trim() || wholeAmount(l.amount) === null);
  const total = partnerTotal(filled.map((l) => ({ amount: wholeAmount(l.amount) ?? 0 })));
  const setLine = (i: number, patch: Partial<LineDraft>) => setDraft((d) => ({ ...d, lines: d.lines.map((l, n) => (n === i ? { ...l, ...patch } : l)) }));
  const edit = (next: PackDraft) => {
    setDraft(next);
    window.setTimeout(() => document.getElementById("up-cp-org")?.focus(), 0);
  };

  return (
    <div className="up-stack up-tools">
      {link && (
        <div className="up-card up-link-once" ref={linkRef} tabIndex={-1} aria-label={`The private link for ${link.organisation}`}>
          <CopyField id="up-cp-link" label={`${link.organisation}'s private link`} value={link.value} />
          <p className="up-small up-muted">Copy it now and send it yourself: it isn't shown again. It works for {UP_PRIVATE_LINK_DAYS} days, for whoever holds it.</p>
        </div>
      )}
      <form
        className="up-card"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          setTried(true);
          if (!draft.organisation.trim() || badLine) return;
          save.mutate({
            id: draft.id,
            questSlug: draft.questSlug,
            organisation: draft.organisation.trim(),
            intro: draft.intro.trim() || null,
            currency: draft.currency,
            lines: filled.map((l) => ({ label: l.label.trim(), amount: wholeAmount(l.amount)!, note: l.note.trim() || null })),
          });
        }}
      >
        <h2 className="up-h2">{draft.id ? "Change this Partner page" : "A page for a possible Quest Partner"}</h2>
        <p className="up-p up-muted">
          One organisation sees one Quest, what a year of support goes into, and a letter of intent. Only someone with the private link can open
          it. No money moves here, and the letter commits nobody.
        </p>
        <div className="up-grid up-grid-2">
          <div className="up-field">
            <label className="up-label" htmlFor="up-cp-org">The organisation</label>
            <input id="up-cp-org" className="up-input" maxLength={200} value={draft.organisation} aria-invalid={(tried && !draft.organisation.trim()) || undefined} onChange={(e) => setDraft((d) => ({ ...d, organisation: e.target.value }))} />
          </div>
          <QuestSelect id="up-cp-quest" label="The Quest" value={draft.questSlug} onChange={(questSlug) => setDraft((d) => ({ ...d, questSlug }))} />
        </div>
        <div className="up-field">
          <label className="up-label" htmlFor="up-cp-intro">A few words to them</label>
          <textarea id="up-cp-intro" className="up-textarea" maxLength={2000} value={draft.intro} onChange={(e) => setDraft((d) => ({ ...d, intro: e.target.value }))} />
        </div>
        <fieldset className="up-field up-fieldset">
          <legend className="up-label">What a year goes into</legend>
          <div className="up-field up-currency">
            <label className="up-label" htmlFor="up-cp-cur">Currency</label>
            <select id="up-cp-cur" className="up-select" value={draft.currency} onChange={(e) => setDraft((d) => ({ ...d, currency: e.target.value as PackDraft["currency"] }))}>
              {UP_PARTNER_CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          {draft.lines.map((l, i) => (
            <div key={i} className="up-budget-edit">
              <div className="up-field">
                <label className="up-label" htmlFor={`up-cp-l${i}`}>Line {i + 1}</label>
                <input id={`up-cp-l${i}`} className="up-input" maxLength={200} value={l.label} aria-invalid={(tried && Boolean(l.amount || l.note) && !l.label.trim()) || undefined} onChange={(e) => setLine(i, { label: e.target.value })} />
              </div>
              <div className="up-field">
                <label className="up-label" htmlFor={`up-cp-a${i}`}>Amount</label>
                <input id={`up-cp-a${i}`} className="up-input" inputMode="numeric" value={l.amount} aria-invalid={(tried && Boolean(l.label || l.note) && wholeAmount(l.amount) === null) || undefined} onChange={(e) => setLine(i, { amount: e.target.value })} />
              </div>
              <div className="up-field">
                <label className="up-label" htmlFor={`up-cp-n${i}`}>What it covers</label>
                <input id={`up-cp-n${i}`} className="up-input" maxLength={400} value={l.note} onChange={(e) => setLine(i, { note: e.target.value })} />
              </div>
            </div>
          ))}
          <div className="up-row up-row-between">
            <button type="button" className="up-btn up-btn-small up-btn-ghost" disabled={draft.lines.length >= 20} onClick={() => setDraft((d) => ({ ...d, lines: [...d.lines, BLANK_LINE] }))}>Add a line</button>
            <span className="up-budget-sum">The year: <strong>{formatPartnerAmount(total, draft.currency)}</strong></span>
          </div>
        </fieldset>
        {tried && (!draft.organisation.trim() || badLine) && (
          <p className="up-error" role="alert">{!draft.organisation.trim() ? "Add the organisation's name." : "Each line needs a name and a whole amount."}</p>
        )}
        <div className="up-row">
          <button type="submit" className="up-btn" disabled={save.isPending}>{draft.id ? "Save" : "Make the page"}</button>
          {draft.id && <button type="button" className="up-btn up-btn-ghost" onClick={() => { setDraft(BLANK_PACK); document.getElementById("up-cp-org")?.focus(); }}>Start a new one</button>}
        </div>
      </form>

      <div className="up-card">
        <h2 className="up-h2">Partner pages</h2>
        {list.isLoading ? (
          <p className="up-muted">Loading.</p>
        ) : didNotLoad(list) ? (
          <DidNotLoad query={list}>The Partner pages didn't load.</DidNotLoad>
        ) : !list.data?.length ? (
          <p className="up-muted">None yet.</p>
        ) : (
          <ul className="up-list">
            {list.data.map((p) => (
              <li key={p.id}>
                <div className="up-row up-row-between">
                  <span><strong>{p.organisation}</strong> <span className="up-muted">{getUpQuest(p.questSlug)?.name}, {formatPartnerAmount(partnerTotal(p.lines), p.currency)}</span></span>
                  <span className="up-chip">{{ draft: "Not open yet", open: "Open", closed: "Closed" }[p.status]}</span>
                </div>
                <div className="up-row up-pack-acts">
                  <button type="button" className="up-btn up-btn-small" disabled={open.isPending} aria-label={`${p.status === "open" ? "New link" : "Open and get the link"} for ${p.organisation}`} onClick={() => open.mutate({ id: p.id }, { onSuccess: (r) => setLink({ organisation: p.organisation, value: url(r.path) }) })}>
                    {p.status === "open" ? "New link" : "Open and get the link"}
                  </button>
                  <button type="button" className="up-btn up-btn-small up-btn-ghost" aria-label={`Change ${p.organisation}'s page`} onClick={() => edit(draftOf(p, false))}>Change</button>
                  <button type="button" className="up-btn up-btn-small up-btn-ghost" aria-label={`Copy ${p.organisation}'s page for someone else`} onClick={() => edit(draftOf(p, true))}>Copy for someone else</button>
                  {p.status === "open" && <TwoStep label="Close" sure="Press again to close it" name={p.organisation} pending={close.isPending} onDo={() => close.mutate({ id: p.id })} />}
                </div>
                {p.letters.map((l) => (
                  <div key={l.id} className="up-callout up-letter">
                    <p className="up-p"><strong>{l.signerName}</strong>{l.signerRole ? `, ${l.signerRole}` : ""} <a className="up-break" href={`mailto:${l.signerEmail}`}>{l.signerEmail}</a></p>
                    {l.interests.length > 0 && <p className="up-p up-small">{l.interests.map((k) => UP_PARTNER_INTERESTS.find((i) => i.key === k)?.label ?? k).join(", ")}</p>}
                    {l.message && <p className="up-p up-pre">{l.message}</p>}
                  </div>
                ))}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

export function GamesPanel() {
  const utils = trpc.useUtils();
  const games = trpc.upCouncil.games.list.useQuery();
  const [title, setTitle] = useState("");
  const [place, setPlace] = useState("");
  const [startsOn, setStartsOn] = useState("");
  const [tried, setTried] = useState(false);
  const refresh = () => utils.upCouncil.games.list.invalidate();
  const onError = (e: { message: string }) => toast.error(e.message);
  const add = trpc.upCouncil.games.add.useMutation({
    onSuccess: () => {
      setTitle("");
      setPlace("");
      setStartsOn("");
      setTried(false);
      refresh();
      document.getElementById("up-cg-title")?.focus();
    },
    onError,
  });
  const remove = trpc.upCouncil.games.remove.useMutation({ onSuccess: refresh, onError });
  const ready = title.trim() && place.trim() && startsOn;
  return (
    <div className="up-stack up-tools">
      <form
        className="up-card up-council-form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          setTried(true);
          if (ready) add.mutate({ title: title.trim(), place: place.trim(), startsOn });
        }}
      >
        <h2 className="up-h2">Past UP Games</h2>
        <p className="up-p up-muted">People choose from this list on their passport, and archive transcripts link to it. 43 games have been played; {games.data?.length ?? 0} are here.</p>
        <div className="up-grid up-grid-2">
          <div className="up-field">
            <label className="up-label" htmlFor="up-cg-title">The game</label>
            <input id="up-cg-title" className="up-input" maxLength={160} value={title} aria-invalid={(tried && !title.trim()) || undefined} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div className="up-field">
            <label className="up-label" htmlFor="up-cg-place">Where</label>
            <input id="up-cg-place" className="up-input" maxLength={160} value={place} aria-invalid={(tried && !place.trim()) || undefined} onChange={(e) => setPlace(e.target.value)} />
          </div>
          <div className="up-field">
            <label className="up-label" htmlFor="up-cg-date">The day it started</label>
            <input id="up-cg-date" className="up-input" type="date" min="2020-01-01" value={startsOn} aria-invalid={(tried && !startsOn) || undefined} onChange={(e) => setStartsOn(e.target.value)} />
          </div>
        </div>
        {tried && !ready && <p className="up-error" role="alert">Add the game, where it was, and the day it started.</p>}
        <button type="submit" className="up-btn" disabled={add.isPending}>Add the game</button>
      </form>
      <div className="up-card">
        <ul className="up-list">
          {(games.data ?? []).map((g) => (
            <li key={g.id}>
              <div className="up-row up-row-between">
                <span><strong>{g.title}</strong> <span className="up-muted">{g.place}, {g.startsOn.slice(0, 4)}</span></span>
                <TwoStep label="Remove" sure="Press again to remove" name={g.title} pending={remove.isPending} onDo={() => remove.mutate({ id: g.id })} />
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

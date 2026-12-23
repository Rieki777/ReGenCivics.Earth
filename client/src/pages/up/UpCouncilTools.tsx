/**
 * Gathering a Quest's Council: for its Steward and United Planet's curators.
 * Shown on the Council's own page and in the curator tools.
 */
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { UP_COUNCIL_ROLES } from "@shared/upGame";
import { UP_COUNCIL_KIND_LABEL, UP_PRIVATE_LINK_DAYS, type UpCouncilKind } from "@shared/upCouncil";
import { CopyField, useUpUrl } from "./upUi";
import { UpBioregionField } from "./UpBioregionField";

type Seed = { name: string; line: string; standingId: number | null; recommendationId: number | null };
const NOBODY: Seed = { name: "", line: "", standingId: null, recommendationId: null };

const PERSPECTIVE_WORDS: Record<string, string> = {
  wisdom_keeper: "a wisdom keeper",
  under_30: "someone under 30",
  frontline: "someone who does this work on the front line",
};

/** "a wisdom keeper and someone under 30" */
function listWords(items: string[]): string {
  return items.length < 2 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

export default function UpCouncilTools({ questSlug }: { questSlug: string }) {
  const utils = trpc.useUtils();
  const url = useUpUrl();
  const { isAuthenticated } = useAuth();
  const query = trpc.upCouncil.manage.overview.useQuery({ questSlug }, { enabled: isAuthenticated });
  const [seed, setSeed] = useState<Seed>(NOBODY);
  const [formKey, setFormKey] = useState(0);
  const [link, setLink] = useState<{ name: string; value: string } | null>(null);
  const linkRef = useRef<HTMLDivElement>(null);
  const refresh = () => {
    utils.upCouncil.manage.overview.invalidate({ questSlug });
    utils.upCouncil.manage.summary.invalidate();
    utils.upCouncil.council.invalidate({ questSlug });
  };
  const onError = (e: { message: string }) => toast.error(e.message);
  const showLink = (name: string, path: string) => setLink({ name, value: url(path) });
  useEffect(() => {
    if (link) linkRef.current?.focus();
  }, [link]);

  const review = trpc.upCouncil.manage.reviewStanding.useMutation({ onSuccess: refresh, onError });
  const aside = trpc.upCouncil.manage.setRecommendationAside.useMutation({ onSuccess: refresh, onError });
  const withdraw = trpc.upCouncil.manage.withdrawInvitation.useMutation({ onSuccess: refresh, onError });
  const renew = trpc.upCouncil.manage.renewInvitation.useMutation({ onSuccess: refresh, onError });
  const endPlace = trpc.upCouncil.manage.endPlace.useMutation({ onSuccess: refresh, onError });

  if (query.isLoading) return <p className="up-muted">Opening the tools.</p>;
  if (!query.data) return <p className="up-p">These tools didn't open. <button type="button" className="up-btn up-btn-small up-btn-ghost" onClick={() => query.refetch()}>Try again</button></p>;
  const data = query.data;
  const startInvite = (next: Seed) => {
    setSeed(next);
    setFormKey((k) => k + 1);
    window.setTimeout(() => document.getElementById("up-ct-name")?.focus(), 0);
  };

  return (
    <div className="up-stack up-tools">
      {link && (
        <div className="up-card up-link-once" ref={linkRef} tabIndex={-1} aria-label={`The private link for ${link.name}`}>
          <CopyField id="up-ct-link" label={`${link.name}'s private link`} value={link.value} />
          <p className="up-small up-muted">
            Copy it now and send it yourself: it isn't shown again. It works for {UP_PRIVATE_LINK_DAYS} days, for whoever holds it.
          </p>
        </div>
      )}

      {data.councils.length === 0 && <p className="up-p">Nobody has been invited yet.</p>}
      {data.councils.map((c) => (
        <div key={c.id} className="up-card">
          <h3 className="up-h3">{c.bioregionName ? `The ${c.bioregionName} Council` : "The Quest's Council"}</h3>
          <p className="up-p up-muted">
            {c.places.taken} of 12 have said yes{c.places.held ? `, ${c.places.held} still to answer` : ""}, {c.places.open} {c.places.open === 1 ? "place" : "places"} open.
          </p>
          {c.members.length > 0 && c.missing.length > 0 && (
            <p className="up-p up-small up-muted">
              Still looking for {listWords(c.missing.map((k) => PERSPECTIVE_WORDS[k] ?? k))}. People say this about themselves when they accept.
              It's a draft of what a Council needs, until the charter settles it.
            </p>
          )}
          {(c.members.length > 0 || c.invitations.length > 0) && (
            <ul className="up-list">
              {c.members.map((m) => (
                <li key={m.id}>
                  <div className="up-row up-row-between">
                    <span><strong>{m.name}</strong> <span className="up-muted">{UP_COUNCIL_KIND_LABEL[m.kind]}</span></span>
                    {data.access === "curator" && (
                      <TwoStep label="End their place" sure="Press again to end it" name={m.name} pending={endPlace.isPending} onDo={() => endPlace.mutate({ memberId: m.id })} />
                    )}
                  </div>
                </li>
              ))}
              {c.invitations.map((m) => (
                <li key={m.id}>
                  <div className="up-row up-row-between">
                    <span>
                      <strong>{m.name}</strong>{" "}
                      <span className="up-muted">{m.declined ? "said no" : m.ended ? "didn't answer in time" : `invited as ${UP_COUNCIL_KIND_LABEL[m.kind]}`}</span>
                    </span>
                    {/* A Steward's invitation is the curators' to renew or withdraw. */}
                    {(m.kind !== "steward" || data.access === "curator") && <span className="up-row">
                      {!m.declined && (
                        <button
                          type="button"
                          className="up-btn up-btn-small up-btn-ghost"
                          disabled={renew.isPending}
                          aria-label={`New link for ${m.name}`}
                          onClick={() => renew.mutate({ memberId: m.id }, { onSuccess: (r) => showLink(m.name, r.path) })}
                        >
                          New link
                        </button>
                      )}
                      <button type="button" className="up-btn up-btn-small up-btn-ghost" disabled={withdraw.isPending} aria-label={`${m.declined || m.ended ? "Clear" : "Withdraw"} ${m.name}`} onClick={() => withdraw.mutate({ memberId: m.id })}>
                        {m.declined || m.ended ? "Clear" : "Withdraw"}
                      </button>
                    </span>}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      ))}

      <InviteForm
        key={formKey}
        questSlug={questSlug}
        seed={seed}
        canNameSteward={data.access === "curator"}
        councils={data.councils}
        onInvited={(name, path) => {
          setSeed(NOBODY);
          setFormKey((k) => k + 1);
          showLink(name, path);
          refresh();
        }}
      />

      <div className="up-card">
        <h3 className="up-h3">Standing for this Council</h3>
        {data.standing.length === 0 ? (
          <p className="up-p up-muted">Nobody yet.</p>
        ) : (
          <ul className="up-list">
            {data.standing.map((s) => (
              <li key={s.id}>
                <p className="up-p"><strong>{s.name}</strong> <span className="up-chip">{{ waiting: "To read", listed: "Showing", invited: "Invited", set_aside: "Set aside" }[s.status]}</span></p>
                <p className="up-p up-muted">{s.line}</p>
                <div className="up-row">
                  <span className="up-small up-muted">{s.behind} behind them</span>
                  {s.status !== "listed" && s.status !== "invited" && (
                    <button type="button" className="up-btn up-btn-small" disabled={review.isPending} aria-label={`Show ${s.name} on the page`} onClick={() => review.mutate({ standingId: s.id, status: "listed", read: { name: s.name, line: s.line } })}>Show on the page</button>
                  )}
                  {s.status !== "set_aside" && s.status !== "invited" && (
                    <button type="button" className="up-btn up-btn-small up-btn-ghost" disabled={review.isPending} aria-label={`Set ${s.name} aside`} onClick={() => review.mutate({ standingId: s.id, status: "set_aside", read: { name: s.name, line: s.line } })}>Set aside</button>
                  )}
                  {s.status !== "invited" && (
                    <button type="button" className="up-btn up-btn-small up-btn-ghost" aria-label={`Invite ${s.name}`} onClick={() => startInvite({ name: s.name, line: s.line.slice(0, 240), standingId: s.id, recommendationId: null })}>Invite</button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="up-card">
        <h3 className="up-h3">Recommended by Gaians</h3>
        {data.recommendations.length === 0 ? (
          <p className="up-p up-muted">Nobody waiting to be read.</p>
        ) : (
          <ul className="up-list">
            {data.recommendations.map((r) => (
              <li key={r.id}>
                <p className="up-p"><strong>{r.name}</strong> <span className="up-small up-muted">from {r.byName}</span></p>
                <p className="up-p up-muted">{r.why}</p>
                {r.contact && <p className="up-p up-small up-break">How to reach them: {r.contact}</p>}
                <div className="up-row">
                  <button type="button" className="up-btn up-btn-small" aria-label={`Invite ${r.name}`} onClick={() => startInvite({ name: r.name, line: "", standingId: null, recommendationId: r.id })}>Invite</button>
                  <button type="button" className="up-btn up-btn-small up-btn-ghost" disabled={aside.isPending} aria-label={`Set ${r.name} aside`} onClick={() => aside.mutate({ recommendationId: r.id })}>Set aside</button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <BioregionalForm questSlug={questSlug} onOpened={refresh} />
    </div>
  );
}

/** A button that asks twice. Moving away puts it back. */
export function TwoStep({ label, sure, name, pending, onDo }: { label: string; sure: string; name: string; pending: boolean; onDo: () => void }) {
  const [armed, setArmed] = useState(false);
  return (
    <button
      type="button"
      className={`up-btn up-btn-small ${armed ? "up-btn-danger" : "up-btn-ghost"}`}
      disabled={pending}
      aria-label={`${armed ? sure : label}: ${name}`}
      onBlur={() => setArmed(false)}
      onClick={() => {
        if (armed) onDo();
        setArmed(!armed);
      }}
    >
      {armed ? sure : label}
    </button>
  );
}

function InviteForm({
  questSlug,
  seed,
  canNameSteward,
  councils,
  onInvited,
}: {
  questSlug: string;
  seed: Seed;
  canNameSteward: boolean;
  councils: { id: number; bioregionId: number | null; bioregionName: string | null }[];
  onInvited: (name: string, path: string) => void;
}) {
  const [name, setName] = useState(seed.name);
  const [kind, setKind] = useState<UpCouncilKind>("member");
  const [scope, setScope] = useState("");
  const [councilRole, setCouncilRole] = useState("");
  const [line, setLine] = useState(seed.line);
  const [organisation, setOrganisation] = useState("");
  const [note, setNote] = useState("");
  const [tried, setTried] = useState(false);
  const invite = trpc.upCouncil.manage.invite.useMutation({
    onSuccess: (r) => onInvited(name.trim(), r.path),
    onError: (e) => toast.error(e.message),
  });
  const needsOrganisation = kind === "partner" && !organisation.trim();
  const bioregional = councils.filter((c) => c.bioregionId !== null);
  return (
    <form
      className="up-card up-council-form"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        setTried(true);
        if (!name.trim() || needsOrganisation) return;
        invite.mutate({
          questSlug,
          bioregionId: scope ? Number(scope) : null,
          name: name.trim(),
          kind,
          councilRole: councilRole || null,
          line: line.trim() || null,
          organisation: organisation.trim() || null,
          personalNote: note.trim() || null,
          standingId: seed.standingId,
          recommendationId: seed.recommendationId,
        });
      }}
    >
      <h3 className="up-h3">Invite someone</h3>
      <p className="up-p up-muted">You get a private link to send yourself. Their name shows once they say yes.</p>
      <div className="up-grid up-grid-2">
        <div className="up-field">
          <label className="up-label" htmlFor="up-ct-name">Their name</label>
          <input id="up-ct-name" className="up-input" maxLength={200} value={name} aria-invalid={(tried && !name.trim()) || undefined} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="up-field">
          <label className="up-label" htmlFor="up-ct-kind">As</label>
          <select id="up-ct-kind" className="up-select" value={kind} onChange={(e) => setKind(e.target.value as UpCouncilKind)}>
            <option value="member">Council Member</option>
            {canNameSteward && <option value="steward">Quest Steward</option>}
            <option value="partner">Quest Partner's person</option>
          </select>
        </div>
        <div className="up-field">
          <label className="up-label" htmlFor="up-ct-role">Role on the Council</label>
          <select id="up-ct-role" className="up-select" value={councilRole} onChange={(e) => setCouncilRole(e.target.value)}>
            <option value="">None yet</option>
            {UP_COUNCIL_ROLES.map((r) => <option key={r.key} value={r.key}>{r.name}</option>)}
          </select>
        </div>
        <div className="up-field">
          <label className="up-label" htmlFor="up-ct-org">Their organisation</label>
          <input id="up-ct-org" className="up-input" maxLength={200} value={organisation} aria-invalid={(tried && needsOrganisation) || undefined} onChange={(e) => setOrganisation(e.target.value)} />
        </div>
        {bioregional.length > 0 && (
          <div className="up-field">
            <label className="up-label" htmlFor="up-ct-scope">Which Council</label>
            <select id="up-ct-scope" className="up-select" value={scope} onChange={(e) => setScope(e.target.value)}>
              <option value="">The Quest's Council</option>
              {bioregional.map((c) => <option key={c.id} value={c.bioregionId!}>The {c.bioregionName} Council</option>)}
            </select>
          </div>
        )}
      </div>
      <div className="up-field">
        <label className="up-label" htmlFor="up-ct-line">One line about them</label>
        <span className="up-hint" id="up-ct-line-hint">A start for them to change. It's public only once they accept.</span>
        <input id="up-ct-line" className="up-input" maxLength={240} value={line} aria-describedby="up-ct-line-hint" onChange={(e) => setLine(e.target.value)} />
      </div>
      <div className="up-field">
        <label className="up-label" htmlFor="up-ct-note">A personal note</label>
        <textarea id="up-ct-note" className="up-textarea" maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Why this Council needs them" />
      </div>
      {tried && (!name.trim() || needsOrganisation) && (
        <p className="up-error" role="alert">{!name.trim() ? "Add their name." : "A Quest Partner is an organisation: add its name."}</p>
      )}
      <button type="submit" className="up-btn" disabled={invite.isPending}>{invite.isPending ? "Making the link" : "Make their private link"}</button>
    </form>
  );
}

function BioregionalForm({ questSlug, onOpened }: { questSlug: string; onOpened: () => void }) {
  const [bioregionId, setBioregionId] = useState<number | null>(null);
  const open = trpc.upCouncil.manage.openBioregional.useMutation({
    onSuccess: (r) => {
      toast.success(`The ${r.name} Council is open to gather.`);
      setBioregionId(null);
      onOpened();
    },
    onError: (e) => toast.error(e.message),
  });
  return (
    <div className="up-card up-council-form">
      <h3 className="up-h3">A Council for one bioregion</h3>
      <UpBioregionField id="up-ct-bio" label="Bioregion" hint="It shows on the Quest's Council page as being gathered." none="Choose one" value={bioregionId} onChange={setBioregionId} />
      <button type="button" className="up-btn up-btn-ghost" disabled={open.isPending || !bioregionId} onClick={() => bioregionId && open.mutate({ questSlug, bioregionId })}>
        Open this Council
      </button>
    </div>
  );
}

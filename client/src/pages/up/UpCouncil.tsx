/**
 * One Quest's Council: the page United Planet opens in a founding session.
 * Who has said yes, who is standing, where the Quest's people live, and how
 * anyone can recommend, stand, or stand behind someone.
 *
 * Words (Rye, 2026-12-22): Council Members and Mission Players. The rules are
 * in shared/upCouncil.ts and server/routes/upCouncil.ts.
 */
import { lazy, Suspense, useEffect, useState } from "react";
import { Link } from "wouter";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { afterThe, getUpLeague, getUpQuest, UP_COUNCIL_ROLES } from "@shared/upGame";
import { councilCountLine, UP_COUNCIL_KIND_LABEL, type UpCouncilKind } from "@shared/upCouncil";
import { ElementLabel } from "./upMarks";
import { useUpSignIn } from "./upUi";
import { CouncilCircle } from "./UpCouncilArt";
import { DidNotLoad, didNotLoad } from "./UpDidNotLoad";
import UpNotFound from "./UpNotFound";

// Only the people who gather a Council ever load these.
const CouncilTools = lazy(() => import("./UpCouncilTools"));

type Member = { id: number; name: string; kind: UpCouncilKind; councilRole: string | null; line: string | null; organisation: string | null; isFounding: boolean };

const roleName = (key: string | null) => UP_COUNCIL_ROLES.find((r) => r.key === key)?.name ?? null;

function MemberCard({ member }: { member: Member }) {
  const role = roleName(member.councilRole);
  const what = member.kind === "member" ? (role ?? "Council Member") : UP_COUNCIL_KIND_LABEL[member.kind];
  return (
    <li className={`up-card up-member${member.kind === "member" ? "" : " up-member-lead"}`}>
      <p className="up-member-what">{what}{member.kind !== "member" && role ? `, ${role}` : ""}</p>
      <h3 className="up-h3">{member.organisation && member.kind === "partner" ? member.organisation : member.name}</h3>
      {member.organisation && (
        <p className="up-small up-muted up-member-org">{member.kind === "partner" ? `with ${member.name}` : member.organisation}</p>
      )}
      {member.line && <p className="up-p up-member-line">{member.line}</p>}
    </li>
  );
}

export default function UpCouncil({ slug }: { slug: string }) {
  const quest = getUpQuest(slug);
  const { isAuthenticated } = useAuth();
  const page = trpc.upCouncil.council.useQuery({ questSlug: slug }, { enabled: Boolean(quest), staleTime: 15_000 });
  if (!quest) return <UpNotFound />;
  const league = getUpLeague(quest.league)!;
  const data = page.data;
  const members: Member[] = data?.members ?? [];

  return (
    <>
      <section className="up-hero">
        <div className="up-wrap up-split">
          <div>
            <p className="up-eyebrow">
              <Link href={`/quests/${quest.slug}`} className="up-heading-link">
                <ElementLabel league={league.key}>{quest.name}</ElementLabel>
              </Link>
            </p>
            <h1 className="up-h1" id="up-c-title">The {afterThe(quest.name)} Council</h1>
            <p className="up-lead">
              This Quest belongs to everyone. Up to twelve people look after it, with Gaia as the thirteenth member: she speaks for the living
              planet and never votes.
            </p>
            {didNotLoad(page) ? (
              <DidNotLoad query={page} focusId="up-c-title">This Council didn't load.</DidNotLoad>
            ) : (
              <p className="up-council-count" aria-live="polite">{data ? councilCountLine(members.length) : "Opening the Council."}</p>
            )}
          </div>
          <CouncilCircle names={members.map((m) => m.name)} />
        </div>
      </section>

      <section className="up-section" aria-labelledby="up-c-members">
        <div className="up-wrap">
          <h2 className="up-h2" id="up-c-members">Council Members</h2>
          {members.length > 0 ? (
            <ul className="up-member-list">
              {members.map((m) => <MemberCard key={m.id} member={m} />)}
            </ul>
          ) : (
            <p className="up-p up-muted">Each name appears here once that person has said yes.</p>
          )}
        </div>
      </section>

      <section className="up-section" aria-labelledby="up-c-how">
        <div className="up-wrap">
          <h2 className="up-h2" id="up-c-how">How someone joins</h2>
          <ul className="up-grid up-grid-4 up-plain-list">
            <li className="up-card">
              <h3 className="up-h3">Invited</h3>
              <p className="up-p">The Quest's Steward or United Planet invites people for what they know and what they've already done.</p>
            </li>
            <li className="up-card">
              <h3 className="up-h3">Recommended</h3>
              <p className="up-p">Any Gaian can suggest someone. Only the people who invite read it.</p>
            </li>
            <li className="up-card">
              <h3 className="up-h3">Standing</h3>
              <p className="up-p">Put yourself forward, and let others stand behind you. It shows the people who invite who is trusted.</p>
            </li>
            <li className="up-card">
              <h3 className="up-h3">Money buys no voice</h3>
              <p className="up-p">A Quest Partner holds one of the twelve places. Backing the Quest with more adds no place and no extra say.</p>
            </li>
          </ul>
          <p className="up-p up-council-open">
            Playing needs none of this. Anyone with a passport can <Link href={`/quests/${quest.slug}`}>join this Quest's missions</Link>.
          </p>
        </div>
      </section>

      {data && (
        <Standing questSlug={quest.slug} questName={quest.name} people={data.standing} viewer={data.viewer} isAuthenticated={isAuthenticated} />
      )}

      {data && (data.places.length > 0 || data.bioregional.length > 0) && (
        <section className="up-section" aria-labelledby="up-c-places">
          <div className="up-wrap">
            <h2 className="up-h2" id="up-c-places">Where this Quest lives</h2>
            {data.places.length > 0 && (
              <>
                <p className="up-p up-muted">Bioregions where at least three of this Quest's Mission Players live.</p>
                <ul className="up-places">
                  {data.places.map((p) => (
                    <li key={p.id} className="up-chip">{p.name}</li>
                  ))}
                </ul>
              </>
            )}
            {data.bioregional.length > 0 && (
              <div className="up-grid up-grid-2">
                {data.bioregional.map((c) => (
                  <div key={c.id} className="up-card">
                    <h3 className="up-h3">The {c.name} Council</h3>
                    <p className="up-p up-muted">{councilCountLine(c.members.length)}</p>
                    {c.members.length > 0 && (
                      <ul className="up-list">
                        {c.members.map((m) => (
                          <li key={m.id}>
                            <strong>{m.name}</strong> <span className="up-muted">{m.line ?? UP_COUNCIL_KIND_LABEL[m.kind]}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {data?.viewer?.access && (
        <section className="up-section" aria-labelledby="up-c-tools">
          <div className="up-wrap">
            <h2 className="up-h2" id="up-c-tools">Gather this Council</h2>
            <p className="up-p up-muted">
              Only you see this part, as {data.viewer.access === "steward" ? "this Quest's Steward" : "a United Planet curator"}.
            </p>
            <Link href="/contributions" className="up-more-link">Contributions waiting to be confirmed</Link>
            <Suspense fallback={<p className="up-muted">Opening the tools.</p>}>
              <CouncilTools questSlug={quest.slug} />
            </Suspense>
          </div>
        </section>
      )}
    </>
  );
}

type StandingPerson = { id: number; name: string; line: string; behind: number };
type Viewer = {
  access: "curator" | "steward" | null;
  standing: { name: string; line: string; status: "waiting" | "listed" | "invited" | "set_aside" } | null;
  backingId: number | null;
  memberId: number | null;
} | null;

const STANDING_NOTE: Record<"waiting" | "listed" | "invited" | "set_aside", string> = {
  waiting: "Your name is with the people who gather this Council. It shows here once they've read it.",
  listed: "You're standing for this Council.",
  invited: "You've been invited onto this Council. Look for the private link from the person who invited you.",
  set_aside: "Your name isn't showing at the moment. You can change what you wrote and send it again.",
};

function behindLine(n: number): string {
  return n === 0 ? "Nobody behind them yet" : n === 1 ? "1 person stands behind them" : `${n} people stand behind them`;
}

function Standing({
  questSlug,
  questName,
  people,
  viewer,
  isAuthenticated,
}: {
  questSlug: string;
  questName: string;
  people: StandingPerson[];
  viewer: Viewer;
  isAuthenticated: boolean;
}) {
  const utils = trpc.useUtils();
  const signIn = useUpSignIn();
  const [form, setForm] = useState<"stand" | "recommend" | null>(null);
  const refresh = () => utils.upCouncil.council.invalidate({ questSlug });
  const standBehind = trpc.upCouncil.standBehind.useMutation({ onSuccess: refresh, onError: (e) => toast.error(e.message) });
  const standBack = trpc.upCouncil.standBack.useMutation({
    onSuccess: () => {
      toast.success("Your name is off the list.");
      refresh();
    },
    onError: (e) => toast.error(e.message),
  });
  const open = (which: "stand" | "recommend") => {
    if (!isAuthenticated) {
      signIn.open(which === "stand" ? "Sign in to put yourself forward." : "Sign in to recommend someone.", `/quests/${questSlug}/council`);
      return;
    }
    setForm(which);
  };

  return (
    <section className="up-section" aria-labelledby="up-c-standing">
      <div className="up-wrap">
        <h2 className="up-h2" id="up-c-standing">Standing for this Council</h2>
        <p className="up-p up-muted">
          Stand behind one person for each Quest, and move whenever you like. Everyone sees how many stand behind a name, and nobody sees who.
        </p>
        {people.length > 0 ? (
          <ul className="up-grid up-grid-2 up-plain-list">
            {people.map((p) => {
              const mine = viewer?.backingId === p.id;
              return (
                <li key={p.id} className="up-card up-standing">
                  <h3 className="up-h3">{p.name}</h3>
                  <p className="up-p">{p.line}</p>
                  <div className="up-upgrade-foot">
                    <span className="up-small up-muted">{behindLine(p.behind)}</span>
                    <button
                      type="button"
                      className={`up-btn up-btn-small${mine ? " up-signal-on" : ""}`}
                      aria-pressed={mine}
                      disabled={standBehind.isPending}
                      onClick={() => {
                        if (!isAuthenticated) {
                          signIn.open(`Sign in to stand behind ${p.name}.`, `/quests/${questSlug}/council`);
                          return;
                        }
                        standBehind.mutate({ questSlug, standingId: mine ? null : p.id });
                      }}
                    >
                      {mine ? "You stand behind them" : `Stand behind ${p.name.split(/\s+/)[0]}`}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="up-p">Nobody is standing yet.{viewer?.memberId || viewer?.standing ? "" : " You could be the first."}</p>
        )}

        {viewer?.standing && (
          <div className="up-callout up-standing-mine">
            <p className="up-p">{STANDING_NOTE[viewer.standing.status]}</p>
            {viewer.standing.status !== "invited" && (
              <button type="button" className="up-btn up-btn-small up-btn-ghost" disabled={standBack.isPending} onClick={() => standBack.mutate({ questSlug })}>
                Take my name back
              </button>
            )}
          </div>
        )}

        <div className="up-row up-council-acts">
          {!viewer?.memberId && viewer?.standing?.status !== "invited" && (
            <button type="button" className="up-btn" aria-expanded={form === "stand"} onClick={() => (form === "stand" ? setForm(null) : open("stand"))}>
              {viewer?.standing ? "Change what I wrote" : "Put myself forward"}
            </button>
          )}
          <button type="button" className="up-btn up-btn-ghost" aria-expanded={form === "recommend"} onClick={() => (form === "recommend" ? setForm(null) : open("recommend"))}>
            Recommend someone
          </button>
        </div>
        {form === "stand" && <StandForm questSlug={questSlug} questName={questName} current={viewer?.standing ?? null} onDone={() => { setForm(null); refresh(); }} />}
        {form === "recommend" && <RecommendForm questSlug={questSlug} onDone={() => setForm(null)} />}
      </div>
    </section>
  );
}

function StandForm({ questSlug, questName, current, onDone }: { questSlug: string; questName: string; current: { name: string; line: string } | null; onDone: () => void }) {
  const { user } = useAuth();
  const [name, setName] = useState(current?.name ?? user?.name ?? "");
  const [line, setLine] = useState(current?.line ?? "");
  const [tried, setTried] = useState(false);
  useEffect(() => {
    document.getElementById("up-st-name")?.focus();
  }, []);
  const send = trpc.upCouncil.standForward.useMutation({
    onSuccess: (res) => {
      toast.success(res.status === "listed" ? "Saved." : "Sent. Your name shows here once it's been read.");
      onDone();
    },
    onError: (e) => toast.error(e.message),
  });
  const short = line.trim().length < 10;
  return (
    <form
      className="up-card up-council-form"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        setTried(true);
        if (!name.trim() || short) return;
        send.mutate({ questSlug, name: name.trim(), line: line.trim() });
      }}
    >
      <h3 className="up-h3">Put yourself forward for {questName}</h3>
      <div className="up-field">
        <label className="up-label" htmlFor="up-st-name">Your name, as it should show</label>
        <input id="up-st-name" className="up-input" maxLength={200} autoComplete="name" value={name} aria-invalid={(tried && !name.trim()) || undefined} onChange={(e) => setName(e.target.value)} />
      </div>
      <div className="up-field">
        <label className="up-label" htmlFor="up-st-line">What you'd bring</label>
        <span className="up-hint" id="up-st-line-hint">What you've done in this field, in a sentence or two. This is public once it's listed.</span>
        <textarea id="up-st-line" className="up-textarea" maxLength={400} value={line} aria-describedby="up-st-line-hint" aria-invalid={(tried && short) || undefined} onChange={(e) => setLine(e.target.value)} />
      </div>
      {tried && (!name.trim() || short) && <p className="up-error" role="alert">Add your name and a sentence about what you'd bring.</p>}
      <div className="up-row">
        <button type="submit" className="up-btn" disabled={send.isPending}>{send.isPending ? "Sending" : "Send it"}</button>
      </div>
    </form>
  );
}

function RecommendForm({ questSlug, onDone }: { questSlug: string; onDone: () => void }) {
  const [name, setName] = useState("");
  const [why, setWhy] = useState("");
  const [contact, setContact] = useState("");
  const [tried, setTried] = useState(false);
  useEffect(() => {
    document.getElementById("up-re-name")?.focus();
  }, []);
  const send = trpc.upCouncil.recommend.useMutation({
    onSuccess: () => {
      toast.success("Thank you. The people who gather this Council will read it.");
      onDone();
    },
    onError: (e) => toast.error(e.message),
  });
  const short = why.trim().length < 10;
  return (
    <form
      className="up-card up-council-form"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        setTried(true);
        if (!name.trim() || short) return;
        send.mutate({ questSlug, name: name.trim(), why: why.trim(), contact: contact.trim() || null });
      }}
    >
      <h3 className="up-h3">Recommend someone</h3>
      <p className="up-p up-muted">Only the Steward and United Planet's curators read this. We don't write to them; a person will.</p>
      <div className="up-field">
        <label className="up-label" htmlFor="up-re-name">Their name</label>
        <input id="up-re-name" className="up-input" maxLength={200} value={name} aria-invalid={(tried && !name.trim()) || undefined} onChange={(e) => setName(e.target.value)} />
      </div>
      <div className="up-field">
        <label className="up-label" htmlFor="up-re-why">Why them</label>
        <span className="up-hint" id="up-re-why-hint">What they've done, and what they'd bring to this Council.</span>
        <textarea id="up-re-why" className="up-textarea" maxLength={1000} value={why} aria-describedby="up-re-why-hint" aria-invalid={(tried && short) || undefined} onChange={(e) => setWhy(e.target.value)} />
      </div>
      <div className="up-field">
        <label className="up-label" htmlFor="up-re-contact">How to reach them</label>
        <span className="up-hint" id="up-re-contact-hint">Optional. A website, or "I can introduce you". Share an email address only if they'd be glad you did.</span>
        <input id="up-re-contact" className="up-input" maxLength={320} value={contact} aria-describedby="up-re-contact-hint" onChange={(e) => setContact(e.target.value)} />
      </div>
      {tried && (!name.trim() || short) && <p className="up-error" role="alert">Add their name and a sentence about why.</p>}
      <div className="up-row">
        <button type="submit" className="up-btn" disabled={send.isPending}>{send.isPending ? "Sending" : "Send it"}</button>
      </div>
    </form>
  );
}

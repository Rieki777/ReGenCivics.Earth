/**
 * A Quest Partner's private page: the Quest, what a year of support goes
 * into, and a letter of intent. The budget is whatever a curator typed in for
 * this organisation. Nothing here takes money or binds anyone; how the support
 * is held in law is settled with United Planet before anything is signed.
 */
import { useEffect, useRef, useState } from "react";
import { Link } from "wouter";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { forgetUpPrivateLink, readUpPrivateLink } from "@/lib/upPrivateLink";
import { afterThe, getUpGame, getUpQuest } from "@shared/upGame";
import { formatPartnerAmount, partnerTotal, UP_PARTNER_INTERESTS } from "@shared/upCouncil";
import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "../../../../server/routers";
import { questInWords } from "@shared/upWords";
import { formatDateRange } from "./upMarks";
import { useUpWords } from "./UpWords";
import { PrivateLinkClosed } from "./UpCouncilInvitation";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function UpPartner() {
  const words = useUpWords();
  const [token] = useState(() => readUpPrivateLink("partner"));
  const asked = useRef(false);
  const [pack, setPack] = useState<inferRouterOutputs<AppRouter>["upCouncil"]["partners"]["view"] | null>(null);
  const view = trpc.upCouncil.partners.view.useMutation({
    onSuccess: setPack,
    onError: (e) => {
      if (e.data?.code === "NOT_FOUND") forgetUpPrivateLink("partner");
    },
  });
  useEffect(() => {
    if (!token || asked.current) return;
    asked.current = true;
    view.mutate({ token });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  if (view.error && view.error.data?.code !== "NOT_FOUND") {
    return (
      <section className="up-hero">
        <div className="up-wrap">
          <h1 className="up-h1">That didn't open</h1>
          <p className="up-lead">{view.error.message}</p>
          <button type="button" className="up-btn" onClick={() => token && view.mutate({ token })}>Try again</button>
        </div>
      </section>
    );
  }
  if (!token || view.error) {
    return (
      <PrivateLinkClosed title="This page isn't open">
        The link may have been replaced, or part of it may be missing. Ask the person who sent it for a new one.
      </PrivateLinkClosed>
    );
  }
  const quest = getUpQuest(pack?.questSlug);
  if (!pack || !quest) {
    return <section className="up-hero"><div className="up-wrap"><p className="up-muted">Opening your page.</p></div></section>;
  }
  const game = quest.gameSlug ? getUpGame(quest.gameSlug) : undefined;
  const total = partnerTotal(pack.lines);

  return (
    <>
      <section className="up-hero">
        <div className="up-wrap up-narrow">
          <p className="up-eyebrow">For {pack.organisation}</p>
          <h1 className="up-h1">Partner the {afterThe(quest.name)} Quest</h1>
          <p className="up-lead">{questInWords(quest, words).line}</p>
          {pack.intro && <p className="up-p up-pre">{pack.intro}</p>}
        </div>
      </section>

      <section className="up-section" aria-labelledby="up-pp-what">
        <div className="up-wrap up-narrow">
          <h2 className="up-h2" id="up-pp-what">What a Quest Partner does</h2>
          <ul className="up-list">
            <li>Anchors <Link href={`/quests/${quest.slug}`}>the {afterThe(quest.name)} Quest</Link> for a year.</li>
            <li>Holds one of the twelve places on <Link href={`/quests/${quest.slug}/council`}>its Council</Link>.</li>
            <li>
              Co-hosts its UP Game, if you'd like to
              {game ? `: ${game.place}, ${formatDateRange(game.start, game.end)}` : ""}.
            </li>
            <li>Invites its own people and partners in. The Quest stays in the commons, open to everyone.</li>
          </ul>
        </div>
      </section>

      {pack.lines.length > 0 && (
        <section className="up-section" aria-labelledby="up-pp-budget">
          <div className="up-wrap up-narrow">
            <h2 className="up-h2" id="up-pp-budget">What a year goes into</h2>
            <table className="up-budget">
              <tbody>
                {pack.lines.map((l, i) => (
                  <tr key={i}>
                    <th scope="row">
                      {l.label}
                      {l.note && <span className="up-small up-muted up-budget-note">{l.note}</span>}
                    </th>
                    <td>{formatPartnerAmount(l.amount, pack.currency)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row">The year</th>
                  <td>{formatPartnerAmount(total, pack.currency)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </section>
      )}

      <section className="up-section" aria-labelledby="up-pp-letter">
        <div className="up-wrap up-narrow">
          <Letter token={token} version={pack.version} organisation={pack.organisation} questName={quest.name} onChanged={() => view.mutate({ token })} />
        </div>
      </section>
    </>
  );
}

function Letter({ token, version, organisation, questName, onChanged }: { token: string; version: string; organisation: string; questName: string; onChanged: () => void }) {
  const [name, setName] = useState("");
  const [role, setRole] = useState("");
  const [email, setEmail] = useState("");
  const [interests, setInterests] = useState<string[]>([]);
  const [message, setMessage] = useState("");
  const [tried, setTried] = useState(false);
  const [sent, setSent] = useState(false);
  const sentRef = useRef<HTMLHeadingElement>(null);
  const send = trpc.upCouncil.partners.sendLetter.useMutation({
    onSuccess: () => setSent(true),
    onError: (e) => {
      toast.error(e.message);
      // The budget changed while they were writing: show it, and keep what they typed.
      if (e.data?.code === "PRECONDITION_FAILED") onChanged();
    },
  });
  useEffect(() => {
    if (sent) sentRef.current?.focus();
  }, [sent]);
  const emailOk = EMAIL_RE.test(email.trim());
  const ready = Boolean(name.trim()) && emailOk;

  if (sent) {
    return (
      <div className="up-card">
        <h2 className="up-h2" id="up-pp-letter" ref={sentRef} tabIndex={-1}>Your letter is with United Planet</h2>
        <p className="up-p">Thank you. Someone will write to {email.trim()} to talk it through. Nothing is owed on either side.</p>
      </div>
    );
  }
  return (
    <form
      className="up-card up-council-form"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        setTried(true);
        if (!ready) return;
        send.mutate({ token, version, signerName: name.trim(), signerRole: role.trim() || null, signerEmail: email.trim(), interests, message: message.trim() || null });
      }}
    >
      <h2 className="up-h2" id="up-pp-letter">A letter of intent</h2>
      <p className="up-p">
        This says that {organisation} would like to explore partnering the {afterThe(questName)} Quest. It commits nobody to anything, no money moves
        through this site, and the form your support takes is agreed with United Planet before anyone signs.
      </p>
      <fieldset className="up-field up-fieldset">
        <legend className="up-label">What draws you in?</legend>
        <span className="up-hint">Choose any.</span>
        <div className="up-choices">
          {UP_PARTNER_INTERESTS.map((i) => {
            const on = interests.includes(i.key);
            return (
              <button key={i.key} type="button" className="up-choice" aria-pressed={on} onClick={() => setInterests((l) => (on ? l.filter((k) => k !== i.key) : [...l, i.key]))}>
                {i.label}
              </button>
            );
          })}
        </div>
      </fieldset>
      <div className="up-grid up-grid-2">
        <div className="up-field">
          <label className="up-label" htmlFor="up-pl-name">Your name</label>
          <input id="up-pl-name" className="up-input" maxLength={200} autoComplete="name" value={name} aria-invalid={(tried && !name.trim()) || undefined} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="up-field">
          <label className="up-label" htmlFor="up-pl-role">Your role</label>
          <input id="up-pl-role" className="up-input" maxLength={200} autoComplete="organization-title" value={role} onChange={(e) => setRole(e.target.value)} />
        </div>
      </div>
      <div className="up-field">
        <label className="up-label" htmlFor="up-pl-email">Your email</label>
        <input id="up-pl-email" className="up-input" type="email" maxLength={320} autoComplete="email" value={email} aria-invalid={(tried && !emailOk) || undefined} onChange={(e) => setEmail(e.target.value)} />
      </div>
      <div className="up-field">
        <label className="up-label" htmlFor="up-pl-message">Anything you'd like us to know</label>
        <textarea id="up-pl-message" className="up-textarea" maxLength={2000} value={message} onChange={(e) => setMessage(e.target.value)} />
      </div>
      {tried && !ready && <p className="up-error" role="alert">{!name.trim() ? "Add your name." : "That email doesn't look complete."}</p>}
      <button type="submit" className="up-btn" disabled={send.isPending}>{send.isPending ? "Sending" : "Send the letter"}</button>
    </form>
  );
}

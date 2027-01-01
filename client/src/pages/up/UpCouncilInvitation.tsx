/**
 * What a Council invitation's private link opens. The token was taken out of
 * the address by App.tsx (lib/upPrivateLink.ts) and is only ever sent by POST.
 */
import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "wouter";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { carryUpPrivateLink, forgetUpPrivateLink, readUpPrivateLink } from "@/lib/upPrivateLink";
import { afterThe, getUpQuest, UP_COUNCIL_ROLES } from "@shared/upGame";
import { roleInWords } from "@shared/upWords";
import { useUpWords } from "./UpWords";
import { UP_COUNCIL_KIND_LABEL, UP_COUNCIL_PERSPECTIVES } from "@shared/upCouncil";
import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "../../../../server/routers";
import { useUpSignIn } from "./upUi";

export function PrivateLinkClosed({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="up-hero">
      <div className="up-wrap">
        <h1 className="up-h1">{title}</h1>
        <p className="up-lead">{children}</p>
        <Link href="/quests" className="up-btn">See the Quests</Link>
      </div>
    </section>
  );
}

export default function UpCouncilInvitation() {
  const words = useUpWords();
  const [token] = useState(() => readUpPrivateLink("council"));
  const { isAuthenticated, loading } = useAuth();
  const signIn = useUpSignIn();
  const [, navigate] = useLocation();
  const utils = trpc.useUtils();
  const asked = useRef(false);
  const [inv, setInv] = useState<inferRouterOutputs<AppRouter>["upCouncil"]["viewInvitation"] | null>(null);
  const view = trpc.upCouncil.viewInvitation.useMutation({
    onSuccess: (found) => {
      setInv(found);
      setName(found.name);
      setLine(found.line ?? "");
    },
    onError: (e) => {
      if (e.data?.code === "NOT_FOUND") forgetUpPrivateLink("council");
    },
  });
  const [name, setName] = useState("");
  const [line, setLine] = useState("");
  const [perspectives, setPerspectives] = useState<string[]>([]);
  const [declining, setDeclining] = useState(false);
  const [declined, setDeclined] = useState(false);

  useEffect(() => {
    if (!token || asked.current) return;
    asked.current = true;
    view.mutate({ token });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const accept = trpc.upCouncil.acceptInvitation.useMutation({
    onSuccess: (res) => {
      forgetUpPrivateLink("council");
      toast.success("Welcome to the Council.");
      utils.upGame.me.invalidate();
      utils.upCouncil.council.invalidate();
      navigate(`/quests/${res.questSlug}/council`);
    },
    onError: (e) => toast.error(e.message),
  });
  const decline = trpc.upCouncil.declineInvitation.useMutation({
    onSuccess: () => {
      forgetUpPrivateLink("council");
      setDeclined(true);
    },
    onError: (e) => toast.error(e.message),
  });

  if (declined) {
    return <PrivateLinkClosed title="Thank you for answering">Your name was never shown, and this link is closed. You're welcome in any Quest whenever you like.</PrivateLinkClosed>;
  }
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
      <PrivateLinkClosed title="This invitation isn't open">
        It may have been answered or replaced already, or part of the link may be missing. Ask the person who sent it for a new one.
      </PrivateLinkClosed>
    );
  }
  const quest = getUpQuest(inv?.questSlug);
  if (!inv || !quest) {
    return <section className="up-hero"><div className="up-wrap"><p className="up-muted">Opening your invitation.</p></div></section>;
  }

  const role = UP_COUNCIL_ROLES.find((r) => r.key === inv.councilRole);
  const council = inv.bioregionName ? `the ${afterThe(quest.name)} Council in the ${inv.bioregionName} bioregion` : `the ${afterThe(quest.name)} Council`;
  const as = inv.kind === "member" ? "a founding Council Member" : `its ${UP_COUNCIL_KIND_LABEL[inv.kind]}`;

  return (
    <section className="up-hero">
      <div className="up-wrap up-narrow">
        <p className="up-eyebrow">An invitation from {inv.fromName}</p>
        <h1 className="up-h1">Welcome, {inv.name}</h1>
        <p className="up-lead">
          You're invited to join {council} as {as}
          {inv.organisation ? `, for ${inv.organisation}` : ""}.
        </p>
        <div className="up-stack up-invite-stack">
          {inv.personalNote && <blockquote className="up-card up-invite-note">{inv.personalNote}</blockquote>}
          <div className="up-card up-council-form">
            <h2 className="up-h2">What it means</h2>
            <ul className="up-list">
              <li>Up to twelve people look after this Quest, with Gaia as the thirteenth member. She speaks and never votes.</li>
              <li>The Council curates the Quest's Upgrades and invites teams to take them on.</li>
              {role && <li><strong>Your role, {role.name}.</strong> {roleInWords(role, words).line}</li>}
              <li>You can step down whenever you like, and your name comes off the page at once.</li>
            </ul>
            <Link href={`/quests/${quest.slug}`} className="up-more-link">Read about the {afterThe(quest.name)} Quest</Link>
          </div>

          {loading ? null : isAuthenticated ? (
            <form
              className="up-card up-council-form"
              onSubmit={(e) => {
                e.preventDefault();
                if (name.trim()) accept.mutate({ token, name: name.trim(), line: line.trim() || null, perspectives });
              }}
            >
              <h2 className="up-h2">Say yes</h2>
              <div className="up-field">
                <label className="up-label" htmlFor="up-ci-name">Your name, as it should show</label>
                <input id="up-ci-name" className="up-input" required maxLength={200} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
              </div>
              <div className="up-field">
                <label className="up-label" htmlFor="up-ci-line">One line about you</label>
                <span className="up-hint" id="up-ci-line-hint">What you bring. It shows under your name.</span>
                <input id="up-ci-line" className="up-input" maxLength={240} value={line} aria-describedby="up-ci-line-hint" onChange={(e) => setLine(e.target.value)} />
              </div>
              <fieldset className="up-field up-fieldset">
                <legend className="up-label">Is any of this true of you?</legend>
                <span className="up-hint">Optional. It helps gather a Council with every kind of voice. Only the Steward and the curators see it.</span>
                {UP_COUNCIL_PERSPECTIVES.map((p) => (
                  <label key={p.key} className="up-switch">
                    <input
                      type="checkbox"
                      checked={perspectives.includes(p.key)}
                      onChange={(e) => setPerspectives((list) => (e.target.checked ? [...list, p.key] : list.filter((k) => k !== p.key)))}
                    />
                    <span>{p.label}</span>
                  </label>
                ))}
              </fieldset>
              <p className="up-p up-small up-muted">When you accept, your name, role and line show on the {afterThe(quest.name)} Council's page.</p>
              <div className="up-row">
                <button type="submit" className="up-btn" disabled={accept.isPending}>{accept.isPending ? "Joining" : "Join the Council"}</button>
                <DeclineButton declining={declining} setDeclining={setDeclining} pending={decline.isPending} onDecline={() => decline.mutate({ token })} />
              </div>
            </form>
          ) : (
            <div className="up-row">
              <button type="button" className="up-btn" onClick={() => {
                carryUpPrivateLink("council");
                signIn.open("Sign in on this device to answer your invitation. If you open the emailed link on another one, open your invitation there again.", "/council-invitation");
              }}>
                Sign in to say yes
              </button>
              <DeclineButton declining={declining} setDeclining={setDeclining} pending={decline.isPending} onDecline={() => decline.mutate({ token })} />
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

/** Two presses, because declining closes the link for good. */
function DeclineButton({ declining, setDeclining, pending, onDecline }: { declining: boolean; setDeclining: (on: boolean) => void; pending: boolean; onDecline: () => void }) {
  return (
    <button type="button" className="up-btn up-btn-ghost" disabled={pending} onBlur={() => setDeclining(false)} onClick={() => (declining ? onDecline() : setDeclining(true))}>
      {declining ? "Press again to decline" : "Decline"}
    </button>
  );
}

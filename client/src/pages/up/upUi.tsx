/**
 * Shared pieces of the United Planet app (ADR-81): where the app is mounted,
 * brand images, element marks, badges, sign-in and the Upgrade card.
 */
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Link, useLocation } from "wouter";
import { toast } from "sonner";
import { useAuth } from "@/_core/hooks/useAuth";
import { getGoogleLoginUrl } from "@/const";
import { trpc } from "@/lib/trpc";
import { emailLinkRefusal } from "@shared/signInProblem";
import { UP_PATH_BASE, upBrandImg } from "@shared/upRoutes";
import { afterThe, getUpQuest, type UpUpgradeStatus } from "@shared/upGame";
import { newTicket, rememberPending, UP_TICKET_PARAM, type UpPending } from "./upPending";

export { ElementLabel, ElementMark, formatDateRange } from "./upMarks";

/** Where the app is mounted: "" on up.regencivics.earth, "/up" anywhere else. */
export const UpBaseContext = createContext<string>("");
export function useUpBase(): string {
  return useContext(UpBaseContext);
}

/** A full link to a page of the app, for sharing. */
export function useUpUrl(): (path: string) => string {
  const base = useUpBase();
  return (path: string) =>
    `${typeof window === "undefined" ? "" : window.location.origin}${base}${path}`;
}

/** A brand image from R2, at the width it shows, through /img (ADR-95; shared with the server's first paint). */
export const upImg = upBrandImg;

const STATUS_LABEL: Record<UpUpgradeStatus, string> = {
  sample: "Sample",
  proposed: "Proposed",
  curated: "Curated",
  retired: "Retired",
};

export function StatusBadge({ status }: { status: UpUpgradeStatus }) {
  return (
    <span className={`up-badge up-badge-${status}`}>
      {STATUS_LABEL[status]}
    </span>
  );
}

/** A meeting time in the reader's own time zone, with the zone named. */
export function formatLocalMeeting(at: Date | string | null): string {
  if (!at) return "Your team picks a time together";
  const d = new Date(at);
  return d.toLocaleString(undefined, {
    weekday: "long",
    day: "numeric",
    month: "long",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  });
}

// ── Sign in ──────────────────────────────────────────────────────────────

type SignInState = {
  /** `pending`: what to do once they are signed in (upPending.ts). */
  open: (reason?: string, returnPath?: string, pending?: UpPending) => void;
};
const SignInContext = createContext<SignInState>({ open: () => {} });
export function useUpSignIn(): SignInState {
  return useContext(SignInContext);
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * United Planet's own sign-in dialog. Same doors as the hub (Google and the
 * email link). The return path always carries /up, because sign-in calls back
 * to regencivics.earth and the server forwards /up paths to the UP host when it
 * knows it (server/_core/upRedirect.ts).
 *
 * A native <dialog> opened with showModal(): the browser makes the page behind
 * it inert, keeps focus inside, and closes it on Escape, without the scroll
 * lock a portal dialog adds. That lock took the scrollbar away and laid out the
 * whole page again, so pressing "I want to work on this" took 112ms on a long
 * League page in the live perf run (budget 100ms, STEERING.md section 13).
 * The body stays rendered (a closed <dialog> is display:none, so it costs no
 * layout) and showModal() runs inside the click: a profile of the Quest page
 * put half the remaining 112ms in mounting the body on open.
 */
export function UpSignInProvider({ children }: { children: ReactNode }) {
  const [isOpen, setOpen] = useState(false);
  const [reason, setReason] = useState<string | undefined>();
  const [returnPath, setReturnPath] = useState<string | undefined>();
  const [pending, setPending] = useState<UpPending | undefined>();
  const [ticket, setTicket] = useState<string | undefined>();
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [location] = useLocation();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  // An invitation's address holds its token, so the menu's sign-in on that page
  // goes to the passport too: a return path is written down on the way.
  const path = returnPath ?? (location.startsWith("/invite/") ? "/passport" : location);
  const returnTo = `${UP_PATH_BASE}${path === "/" ? "" : path}${ticket ? `?${UP_TICKET_PARAM}=${ticket}` : ""}`;

  const value = useMemo<SignInState>(
    () => ({
      open: (why?: string, back?: string, what?: UpPending) => {
        openerRef.current =
          document.activeElement instanceof HTMLElement
            ? document.activeElement
            : null;
        setReason(why);
        setReturnPath(back);
        setPending(what);
        setTicket(what ? newTicket() : undefined);
        const d = dialogRef.current;
        if (d && !d.open) {
          try {
            d.showModal();
          } catch {
            d.setAttribute("open", "");
          }
        }
        setOpen(true);
      },
    }),
    []
  );

  useEffect(() => {
    const d = dialogRef.current;
    if (!d) return;
    if (isOpen && !d.open) {
      try {
        d.showModal();
      } catch {
        d.setAttribute("open", "");
      }
    }
    // Closing is the browser's (onClose): closing here too shut a dialog that a
    // page had opened as it arrived, before this had caught up.
  }, [isOpen]);

  /** Fired by the browser for Escape, the close button and a click on the backdrop. */
  const onClose = () => {
    setOpen(false);
    setSent(false);
    setError("");
    const opener = openerRef.current;
    if (opener && document.contains(opener))
      requestAnimationFrame(() => opener.focus());
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!EMAIL_RE.test(email.trim())) {
      setError("Enter the email address you'd like to sign in with.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/auth/email/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), returnTo }),
      });
      if (res.ok) {
        rememberPending(pending, ticket);
        setSent(true);
      } else {
        const data = await res.json().catch(() => ({}));
        const said = emailLinkRefusal(
          {
            status: res.status,
            retryAfter: res.headers.get("Retry-After"),
            error: data.error,
          },
          true
        );
        setError(said ?? "That didn't send. Try again in a moment.");
      }
    } catch {
      setError("No connection. Try again in a moment.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <SignInContext.Provider value={value}>
      {children}
      <dialog
        ref={dialogRef}
        className="up-dialog up-native-dialog"
        aria-labelledby="up-signin-title"
        aria-describedby="up-signin-desc"
        onClose={onClose}
        onClick={e => {
          // A click on the backdrop lands on the dialog element itself.
          if (e.target === e.currentTarget) dialogRef.current?.close();
        }}
      >
        <div className="up-dialog-body">
          <h2
            id="up-signin-title"
            className="up-h3"
            style={{ margin: 0, paddingRight: 40 }}
          >
            Sign in to United Planet
          </h2>
          <p
            id="up-signin-desc"
            className="up-muted up-small"
            style={{ margin: 0 }}
          >
            {reason ??
              "Your passport, your Upgrades and your Stars live behind your sign-in."}
          </p>
          {sent ? (
            <p className="up-ok" role="status">
              A sign-in link is on its way to {email.trim()}. It works for 15
              minutes.
            </p>
          ) : (
            <div className="up-stack">
              <a
                className="up-btn"
                href={getGoogleLoginUrl(returnTo)}
                onClick={() => rememberPending(pending, ticket)}
              >
                Continue with Google
              </a>
              <form onSubmit={submit} className="up-stack" noValidate>
                <label className="up-label" htmlFor="up-signin-email">
                  Or get a sign-in link by email
                </label>
                <input
                  id="up-signin-email"
                  className="up-input"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  aria-describedby={error ? "up-signin-error" : undefined}
                  aria-invalid={error ? true : undefined}
                  placeholder="you@example.org"
                />
                {error && (
                  <p id="up-signin-error" className="up-error" role="alert">
                    {error}
                  </p>
                )}
                <button
                  type="submit"
                  className="up-btn up-btn-ghost"
                  disabled={busy}
                >
                  {busy ? "Sending" : "Email me a link"}
                </button>
              </form>
              <p className="up-muted up-small" style={{ margin: 0 }}>
                United Planet's site runs on ReGen Civics while it's young, so
                this is a ReGen Civics sign-in.
              </p>
            </div>
          )}
          <button
            type="button"
            className="up-dialog-close no-touch-extend"
            aria-label="Close"
            onClick={() => dialogRef.current?.close()}
          >
            <span aria-hidden="true">✕</span>
          </button>
        </div>
      </dialog>
    </SignInContext.Provider>
  );
}

// ── My signals ───────────────────────────────────────────────────────────

/** The signed-in person's signals by Upgrade slug, or an empty map when signed out. */
export function useMySignals(): {
  signedIn: boolean;
  bySlug: Map<string, { teamId: number | null }>;
} {
  const { isAuthenticated } = useAuth();
  const me = trpc.upGame.me.useQuery(undefined, {
    enabled: isAuthenticated,
    staleTime: 30_000,
  });
  const bySlug = useMemo(() => {
    const map = new Map<string, { teamId: number | null }>();
    for (const s of me.data?.signals ?? [])
      map.set(s.slug, { teamId: s.teamId });
    return map;
  }, [me.data]);
  return { signedIn: isAuthenticated, bySlug };
}

// ── The Upgrade card ─────────────────────────────────────────────────────

export type UpgradeCardData = {
  slug: string;
  title: string;
  story: string;
  questSlugs: string[];
  status: UpUpgradeStatus;
  signals: number;
  waiting: number;
  teams: number;
};

/** What joining a mission says back, and the Quest it joined with it, if any. */
export function missionJoinedWords(joinedQuest?: string): string {
  const name = getUpQuest(joinedQuest)?.name;
  return `You're a Mission Player now${name ? `, and in the ${afterThe(name)} Quest` : ""}. A curator forms teams from each mission's players.`;
}

export function SignalButton({
  slug,
  title,
  signalled,
  teamed,
  idleLabel = "I want to work on this",
  onLabel = "Signalled",
  quest,
}: {
  slug: string;
  title: string;
  signalled: boolean;
  teamed: boolean;
  /** The words on the button before signalling: the home page's missions say "Join this mission". */
  idleLabel?: string;
  /** And after it: a mission says "Joined". */
  onLabel?: string;
  /** The Quest whose page this button is on: pressing it joins that Quest too. */
  quest?: string;
}) {
  const { isAuthenticated } = useAuth();
  const signIn = useUpSignIn();
  const utils = trpc.useUtils();
  const refresh = () => {
    utils.upGame.overview.invalidate();
    utils.upGame.me.invalidate();
    utils.upGame.upgrade.invalidate();
  };
  const signal = trpc.upGame.signal.useMutation({
    onSuccess: r => {
      toast.success(missionJoinedWords(r.joinedQuest ? quest : undefined));
      refresh();
    },
    onError: e => toast.error(e.message),
  });
  const unsignal = trpc.upGame.unsignal.useMutation({
    onSuccess: refresh,
    onError: e => toast.error(e.message),
  });

  if (teamed) {
    return (
      <Link href="/passport#teams" className="up-btn up-btn-small up-btn-ghost">
        You're in a team
      </Link>
    );
  }
  if (signalled) {
    return (
      <button
        type="button"
        className="up-btn up-btn-small up-signal-on"
        aria-pressed="true"
        aria-label={`${onLabel}: ${title}. Press to take your signal back.`}
        disabled={unsignal.isPending}
        onClick={() => unsignal.mutate({ upgradeSlug: slug })}
      >
        {onLabel}
      </button>
    );
  }
  return (
    <button
      type="button"
      className="up-btn up-btn-small"
      aria-pressed="false"
      aria-label={`${idleLabel}: ${title}`}
      disabled={signal.isPending}
      onClick={() => {
        if (!isAuthenticated) {
          signIn.open(
            quest
              ? `Sign in to join "${title}". You're in the mission and the ${afterThe(getUpQuest(quest)?.name ?? "")} Quest as soon as you've signed in.`
              : `Sign in to work on "${title}". Your signal is added as soon as you're in.`,
            quest ? `/quests/${quest}` : `/upgrades/${slug}`,
            { kind: "mission", slug, ...(quest ? { quest } : {}) }
          );
          return;
        }
        signal.mutate({
          upgradeSlug: slug,
          ...(quest ? { questSlug: quest } : {}),
        });
      }}
    >
      {idleLabel}
    </button>
  );
}

export function UpgradeCard({
  upgrade,
  mine,
}: {
  upgrade: UpgradeCardData;
  mine?: { teamId: number | null };
}) {
  return (
    <article className="up-card up-upgrade">
      <div className="up-row">
        <StatusBadge status={upgrade.status} />
        {upgrade.questSlugs.map(slug => {
          const q = getUpQuest(slug);
          return q ? (
            <Link
              key={slug}
              href={`/quests/${slug}`}
              className="up-chip up-chip-link"
            >
              {q.name}
            </Link>
          ) : null;
        })}
      </div>
      <h3 className="up-upgrade-title">
        <Link href={`/upgrades/${upgrade.slug}`}>{upgrade.title}</Link>
      </h3>
      <p className="up-upgrade-story">{upgrade.story}</p>
      <div className="up-upgrade-foot">
        <span className="up-muted up-small">
          {upgrade.signals === 0
            ? "Be the first to signal this"
            : upgrade.signals === 1
              ? "1 Mission Player"
              : `${upgrade.signals} Mission Players`}
          {upgrade.teams > 0
            ? `, ${upgrade.teams} ${upgrade.teams === 1 ? "team" : "teams"}`
            : ""}
        </span>
        <SignalButton
          slug={upgrade.slug}
          title={upgrade.title}
          signalled={Boolean(mine)}
          teamed={Boolean(mine?.teamId)}
        />
      </div>
    </article>
  );
}

/** Copy a value with a visible confirmation, for invitation links. */
export function CopyField({
  label,
  value,
  id,
}: {
  label: string;
  value: string;
  id: string;
}) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | null>(null);
  useEffect(
    () => () => {
      if (timer.current) window.clearTimeout(timer.current);
    },
    []
  );
  return (
    <div className="up-field">
      <label className="up-label" htmlFor={id}>
        {label}
      </label>
      <div className="up-copy">
        <input
          id={id}
          className="up-input"
          readOnly
          value={value}
          onFocus={e => e.currentTarget.select()}
        />
        <button
          type="button"
          className="up-btn up-btn-ghost"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(value);
              setCopied(true);
              timer.current = window.setTimeout(() => setCopied(false), 2500);
            } catch {
              toast.error(
                "Copy didn't work here. Select the link and copy it by hand."
              );
            }
          }}
        >
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
    </div>
  );
}

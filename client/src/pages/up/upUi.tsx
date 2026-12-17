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
import { UP_PATH_BASE } from "@shared/upRoutes";
import {
  getUpQuest,
  type UpLeagueKey,
  type UpUpgradeStatus,
} from "@shared/upGame";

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

const ASSETS = "https://assets.regencivics.earth/up/brand/";

/** A brand image from R2, resized and cached through /api/img. */
export function upImg(file: string, width: number): string {
  return `/api/img?url=${encodeURIComponent(ASSETS + file)}&w=${width}`;
}

/** The four elements as their alchemical marks: a plain static SVG each. */
export function ElementMark({
  league,
  title,
}: {
  league: UpLeagueKey;
  title?: string;
}) {
  const up = league === "fire" || league === "air";
  const bar = league === "air" || league === "earth";
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden={title ? undefined : true}
      role={title ? "img" : undefined}
      fill="none"
      stroke="currentColor"
      strokeWidth={2.2}
      strokeLinejoin="round"
    >
      {title && <title>{title}</title>}
      {up ? (
        <path d="M12 3 L21.5 20 H2.5 Z" />
      ) : (
        <path d="M12 21 L21.5 4 H2.5 Z" />
      )}
      {bar &&
        (up ? <path d="M6.2 13.5 H17.8" /> : <path d="M6.2 10.5 H17.8" />)}
    </svg>
  );
}

const LEAGUE_LABEL: Record<UpLeagueKey, string> = {
  water: "Water",
  fire: "Fire",
  air: "Air",
  earth: "Earth",
};

export function ElementLabel({
  league,
  children,
}: {
  league: UpLeagueKey;
  children?: ReactNode;
}) {
  return (
    <span className={`up-element up-element-${league}`}>
      <ElementMark league={league} />
      {children ?? LEAGUE_LABEL[league]}
    </span>
  );
}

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

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** "17 to 23 January 2027", or "29 August to 4 September 2027". */
export function formatDateRange(start: string, end: string): string {
  const [sy, sm, sd] = start.split("-").map(Number);
  const [ey, em, ed] = end.split("-").map(Number);
  if (sy === ey && sm === em) return `${sd} to ${ed} ${MONTHS[sm - 1]} ${sy}`;
  if (sy === ey)
    return `${sd} ${MONTHS[sm - 1]} to ${ed} ${MONTHS[em - 1]} ${sy}`;
  return `${sd} ${MONTHS[sm - 1]} ${sy} to ${ed} ${MONTHS[em - 1]} ${ey}`;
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

type SignInState = { open: (reason?: string, returnPath?: string) => void };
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
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [location] = useLocation();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const path = returnPath ?? location;
  const returnTo = `${UP_PATH_BASE}${path === "/" ? "" : path}`;

  const value = useMemo<SignInState>(
    () => ({
      open: (why?: string, back?: string) => {
        openerRef.current =
          document.activeElement instanceof HTMLElement
            ? document.activeElement
            : null;
        setReason(why);
        setReturnPath(back);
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
    } else if (!isOpen && d.open) {
      d.close();
    }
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
      if (res.ok) setSent(true);
      else {
        const data = await res.json().catch(() => ({}));
        setError(data.error || "That didn't send. Try again in a moment.");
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
              <a className="up-btn" href={getGoogleLoginUrl(returnTo)}>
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

export function SignalButton({
  slug,
  title,
  signalled,
  teamed,
  idleLabel = "I want to work on this",
}: {
  slug: string;
  title: string;
  signalled: boolean;
  teamed: boolean;
  /** The words on the button before signalling: the home page's seats say "Take a seat". */
  idleLabel?: string;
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
    onSuccess: () => {
      toast.success(
        "Signalled. A curator forms teams from everyone who signals."
      );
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
        aria-label={`Signalled: ${title}. Press to take your signal back.`}
        disabled={unsignal.isPending}
        onClick={() => unsignal.mutate({ upgradeSlug: slug })}
      >
        Signalled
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
            "Sign in to signal the Upgrades you want to work on. It takes a moment."
          );
          return;
        }
        signal.mutate({ upgradeSlug: slug });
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
              ? "1 Gaian wants to work on this"
              : `${upgrade.signals} Gaians want to work on this`}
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

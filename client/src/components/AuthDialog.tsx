/**
 * AuthDialog  -  Unified auth modal.
 * Shows Google and Email magic-link login options.
 */
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { Button } from "@/components/ui/button";
import { XIcon } from "lucide-react";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { getGoogleLoginUrl } from "@/const";
import { normalizeReturnTo } from "@shared/oauthReturnTo";
import { emailLinkRefusal, SIGN_IN_LASTS_MINUTES } from "@shared/signInProblem";

/**
 * Google blocks OAuth inside embedded in-app browsers (Instagram, Facebook,
 * Telegram, TikTok, the iOS WKWebView, etc.) with error 403
 * disallowed_useragent ("Use secure browsers" policy). We detect those
 * webviews so we can steer the user to Safari/Chrome or to the email magic
 * link, which works fine inside a webview.
 */
function isInAppBrowser(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  const appTokens = [
    "FBAN", "FBAV", "FB_IAB", "Instagram", "Line/", "Twitter", "WhatsApp",
    "MicroMessenger", "Snapchat", "musical_ly", "Bytedance", "TikTok",
    "Telegram", "Pinterest", "LinkedInApp", "GSA/",
  ];
  if (appTokens.some((t) => ua.includes(t))) return true;
  // iOS WKWebView lacks the "Safari" token that real mobile Safari, Chrome
  // (CriOS), and Firefox (FxiOS) all carry.
  if (/iPhone|iPad|iPod/.test(ua) && !/Safari/.test(ua)) return true;
  // Android in-app webview carries the "; wv)" token.
  if (/Android/.test(ua) && /; wv\)/.test(ua)) return true;
  return false;
}

interface AuthDialogProps {
  title?: string;
  logo?: string;
  open?: boolean;
  onLogin: () => void;
  onOpenChange?: (open: boolean) => void;
  onClose?: () => void;
  /** Seeds the email-link field, for example with the email an offer used. */
  defaultEmail?: string;
  /**
   * The same-site path to open after sign-in, for Google and for the email
   * link. Defaults to the page the dialog is open on. The server keeps only a
   * value that passes normalizeReturnTo; anything else opens /profile.
   */
  returnTo?: string;
  /** The quiet line under the title. "Sign in to continue" without one. */
  description?: string;
  /**
   * What stopped the last try, in one plain sentence (shared/signInProblem.ts).
   * Focus starts on it, so a screen reader reads it before the choices.
   */
  notice?: string;
  /** Under the choices: a way back for someone who would rather not sign in. */
  footer?: ReactNode;
  /** A sign-in link has gone to this address, so the page underneath can say so too, even if the dialog closed first. */
  onEmailSent?: (email: string) => void;
}

/**
 * The page the dialog is open on, hash included so a section link survives.
 * Run through normalizeReturnTo here too, so a secret in the URL (an
 * unsubscribe or preview token) never goes out with the request.
 */
function currentPath(): string | undefined {
  if (typeof window === "undefined") return undefined;
  return (
    normalizeReturnTo(window.location.pathname + window.location.search + window.location.hash) ??
    undefined
  );
}

export function AuthDialog({
  title,
  logo,
  open = false,
  onOpenChange,
  onClose,
  defaultEmail,
  returnTo,
  description,
  notice,
  footer,
  onEmailSent,
}: AuthDialogProps) {
  const noticeRef = useRef<HTMLParagraphElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const noticeId = useId();
  const descriptionId = useId();
  const emailErrorId = useId();
  const [internalOpen, setInternalOpen] = useState(open);
  const [email, setEmail] = useState(defaultEmail ?? "");
  /** The address a link has gone to. The field can change after that; this doesn't. */
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [emailLoading, setEmailLoading] = useState(false);
  const [emailError, setEmailError] = useState("");
  /** Counts up with each send, and when the dialog closes, so a late answer finds it has moved on. */
  const latestSend = useRef(0);
  const [inAppBrowser, setInAppBrowser] = useState(false);

  // Detect embedded in-app browsers on mount (client only) so we can warn
  // that Google sign-in will be blocked and point to the email link.
  useEffect(() => {
    setInAppBrowser(isInAppBrowser());
  }, []);

  useEffect(() => {
    if (!onOpenChange) setInternalOpen(open);
  }, [open, onOpenChange]);

  // Each time the dialog opens, start from the email we were handed (the
  // person can still change it).
  useEffect(() => {
    if (open && defaultEmail && !sentTo) setEmail(defaultEmail);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, defaultEmail]);

  const handleOpenChange = (nextOpen: boolean) => {
    if (onOpenChange) {
      onOpenChange(nextOpen);
    } else {
      setInternalOpen(nextOpen);
    }
    if (!nextOpen) {
      onClose?.();
      // Reset email state when closing, and let go of a send still out: its
      // answer belongs to the page now, never to the dialog opened next.
      latestSend.current += 1;
      setEmail("");
      setSentTo(null);
      setEmailLoading(false);
      setEmailError("");
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    // RFC-light email regex. Catches "a@b" / missing TLD / whitespace, which
    // `email.includes("@")` accepted. Same shape used by the rest of the
    // signup flow.
    const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    const address = email.trim();
    if (!EMAIL_RE.test(address)) {
      setEmailError("Please enter a valid email address.");
      return;
    }
    const send = ++latestSend.current;
    const stillOurs = () => send === latestSend.current;
    setEmailLoading(true);
    setEmailError("");
    try {
      const res = await fetch("/api/auth/email/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // The server stores returnTo with the token, so the link in the email
        // opens this page (or the one the caller named) in the new tab.
        body: JSON.stringify({ email: address, returnTo: returnTo ?? currentPath() }),
      });
      if (res.ok) {
        if (stillOurs()) setSentTo(address);
        // Told even after the dialog has closed: the page is what they're looking at.
        onEmailSent?.(address);
      } else {
        const data = await res.json().catch(() => ({}));
        const said = emailLinkRefusal(
          { status: res.status, retryAfter: res.headers?.get("Retry-After") ?? null, error: data.error },
          !inAppBrowser,
        );
        if (stillOurs()) setEmailError(said ?? "Something went wrong. Please try again.");
      }
    } catch {
      if (stillOurs()) setEmailError("Network error. Please try again.");
    } finally {
      if (stillOurs()) setEmailLoading(false);
    }
  };

  // Back to the form with what they typed, selected: a mistyped address is the
  // usual reason a link never arrives. Focused in the same press, so a phone
  // opens its keyboard.
  const tryAnotherEmail = () => {
    flushSync(() => setSentTo(null));
    emailRef.current?.focus();
    emailRef.current?.select();
  };

  const isOpen = onOpenChange ? open : internalOpen;
  const showNotice = Boolean(notice) && !sentTo;

  return (
    <Dialog open={isOpen} onOpenChange={handleOpenChange}>
      <DialogContent
        showCloseButton={false}
        // What happened first, then the rest: a screen reader reads them in this order.
        aria-describedby={showNotice ? `${noticeId} ${descriptionId}` : descriptionId}
        onOpenAutoFocus={(e) => {
          if (!noticeRef.current) return;
          e.preventDefault();
          noticeRef.current.focus();
        }}
        className="py-5 bg-[#0d2818] rounded-[20px] md:max-w-[400px] shadow-[0px_4px_24px_0px_rgba(0,0,0,0.4)] border border-[#7dd87d]/20 p-0 gap-0 text-center"
      >
        <div className="flex flex-col items-center gap-2 p-6 pt-10">
          {logo ? (
            <div className="w-14 h-14 bg-[#1a472a] rounded-xl border border-[#7dd87d]/20 flex items-center justify-center mb-1">
              <img src={logo} alt="Dialog graphic" className="w-9 h-9 rounded-md" width={36} height={36} loading="lazy" />
            </div>
          ) : (
            <div className="w-12 h-12 bg-[#1a472a] rounded-full border border-[#7dd87d]/30 flex items-center justify-center mb-1">
              <svg viewBox="0 0 24 24" className="w-6 h-6 text-[#7dd87d]" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                <circle cx="12" cy="7" r="4" />
              </svg>
            </div>
          )}

          {title && (
            <DialogTitle className="text-xl font-semibold text-white leading-snug">
              {title}
            </DialogTitle>
          )}
          {/* Focused when the dialog opens, never by Tab, so it draws no ring.
              role="alert" would be spoken over by the dialog's own opening. */}
          {showNotice && (
            <p ref={noticeRef} id={noticeId} tabIndex={-1} className="text-[15px] leading-relaxed text-white text-balance outline-none! shadow-none!">
              {notice}
            </p>
          )}
          <DialogDescription id={descriptionId} className={notice && !description ? "sr-only" : "text-sm text-white/70 text-balance"}>
            {description ?? "Sign in to continue"}
          </DialogDescription>
        </div>

        <div className="px-6 pb-6 flex flex-col gap-3">
          {sentTo ? (
            <>
              <div role="status" className="rounded-xl bg-[#1a472a]/60 border border-[#7dd87d]/30 p-4 text-center">
                <p className="text-[#7dd87d] font-semibold mb-1">Check your email!</p>
                <p className="text-white/80 text-sm text-balance">
                  A link to sign in is on its way to <strong className="text-white wrap-anywhere">{sentTo}</strong>. It works once, within {SIGN_IN_LASTS_MINUTES} minutes. If it isn't in your inbox, look in your spam folder.
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                onClick={tryAnotherEmail}
                className="w-full h-11 rounded-xl border-[#7dd87d]/60 bg-transparent text-sm text-white hover:bg-white/10 hover:text-white"
              >
                Use another email
              </Button>
            </>
          ) : (
            <>
              {/* In-app browsers (Instagram, Telegram, the iOS WKWebView, etc.)
                  get a 403 disallowed_useragent from Google. Warn and point to
                  the email link, which works inside a webview. */}
              {inAppBrowser && (
                <div className="rounded-xl bg-amber-500/10 border border-amber-400/40 p-3 text-left">
                  <p className="text-amber-200 text-xs leading-snug">
                    This in-app browser blocks Google sign-in. Open regencivics.earth in Safari or Chrome to use Google, or sign in with the email link below. The email link works here.
                  </p>
                </div>
              )}

              {/* Google. Pass the current pathname+search as returnTo so the
                  OAuth callback bounces the user back to wherever they
                  clicked Sign In (not the homepage). The server-side state
                  param carries this across the OAuth hop and survives iOS
                  Safari Intelligent Tracking Prevention, which can wipe
                  sessionStorage during the redirect. */}
              <a
                href={getGoogleLoginUrl(returnTo ?? currentPath())}
                className="flex items-center justify-center gap-3 w-full h-11 rounded-xl bg-white text-[#1a1a19] font-medium text-sm hover:bg-white/90 transition-colors"
              >
                <svg viewBox="0 0 24 24" className="w-5 h-5" xmlns="http://www.w3.org/2000/svg">
                  <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285f4"/>
                  <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34a853"/>
                  <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#fbbc05"/>
                  <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#ea4335"/>
                </svg>
                Continue with Google
              </a>

              {/* Divider */}
              <div className="flex items-center gap-3 my-1">
                <div className="flex-1 h-px bg-white/10" />
                <span className="text-white/70 text-xs">or</span>
                <div className="flex-1 h-px bg-white/10" />
              </div>

              {/* Email */}
              <form onSubmit={handleEmailSubmit} className="flex flex-col gap-2">
                <input
                  ref={emailRef}
                  type="email"
                  value={email}
                  aria-label="Email address"
                  aria-describedby={emailError ? emailErrorId : undefined}
                  onChange={(e) => setEmail(e.target.value)}
                  onFocus={(e) => {
                    // After the keyboard opens and the sheet lifts, pull the
                    // field fully into view so the cursor is never below the
                    // visible area.
                    const el = e.currentTarget;
                    setTimeout(() => el.scrollIntoView({ block: "center", behavior: "smooth" }), 320);
                  }}
                  placeholder="you@example.com"
                  required
                  autoComplete="email"
                  enterKeyHint="go"
                  className="w-full h-11 rounded-xl bg-[#1a472a]/40 border border-[#7dd87d]/60 text-white placeholder-white/70 px-4 text-base md:text-sm focus:outline-none focus:border-[#7dd87d]/50"
                />
                {emailError && (
                  <p id={emailErrorId} role="alert" className="text-red-300 text-sm text-left">{emailError}</p>
                )}
                <Button
                  type="submit"
                  disabled={emailLoading}
                  className="w-full h-11 bg-[#7dd87d] hover:bg-[#9de89d] text-[#1a472a] font-semibold rounded-xl text-sm"
                >
                  {emailLoading ? "Sending..." : "Send login link"}
                </Button>
              </form>
            </>
          )}
          {footer}
        </div>
        {/* no-touch-extend: the hub's touch rule makes buttons position:
            relative on phones, which drops the shared dialog's own Close out
            of its corner. */}
        <DialogClose className="no-touch-extend absolute top-2 right-2 inline-flex size-9 items-center justify-center rounded-md text-white/80 hover:text-white pointer-coarse:size-11">
          <XIcon className="size-4" aria-hidden="true" />
          <span className="sr-only">Close</span>
        </DialogClose>
      </DialogContent>
    </Dialog>
  );
}

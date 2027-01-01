/**
 * /sign-in: a page that is only the sign-in dialog. The contribution emails
 * link here ("Make your account") with ?returnTo=<project path>, and so can
 * anything else that wants a plain sign-in link.
 *
 * After sign-in it goes to returnTo when that is a same-site path (starts
 * with "/" and not "//"), else to /profile. The email address is never
 * carried in the URL.
 *
 * The dialog is handed the destination as its returnTo, so Google and the
 * email link (which opens in a new tab) both land there directly; the server
 * stores the email link's destination next to its token. If the person comes
 * back to this tab instead, it checks the session again and moves on too.
 *
 * A sign-in that didn't finish comes back here as well (backToSignIn in
 * server/_core/oauth.ts) with ?problem=<code>. The page says what happened, in
 * the words of shared/signInProblem.ts, and keeps the place. The code is read
 * once and taken out of the address, so a reload or a bookmark starts fresh.
 * Once a new link is on its way that trouble is over, and the page says to look
 * for the link instead.
 *
 * With no place in the address the dialog is handed "/sign-in", the page they
 * are on. The server opens /profile after that, the same as here, and a sign-in
 * that stops comes back without a place, so nobody is told we kept one.
 */
import { useEffect, useId, useRef, useState } from "react";
import { Link, useLocation } from "wouter";
import { AuthDialog } from "@/components/AuthDialog";
import { Button } from "@/components/ui/button";
import { SEO } from "@/components/SEO";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { placeAfterSignIn, readSignInProblem, SIGN_IN_LASTS_MINUTES, SIGN_IN_PROBLEM_PARAM } from "@shared/signInProblem";
import { CHURCH_ORIGIN, CHURCH_PATH_BASE, normalizeReturnTo } from "@shared/oauthReturnTo";
import { isUpBasePath } from "@shared/upRoutes";

const queryString = () => (typeof window !== "undefined" ? window.location.search : "");

/** The page they were going to, or null when the address names none we can use. */
const placeKept = (search: string) => placeAfterSignIn(new URLSearchParams(search).get("returnTo"));

/** Where to go after signing in, from the page's query string. */
export function signInDestination(search: string): string {
  return placeKept(search) ?? "/profile";
}

/** United Planet's app mounts when a page loads (App.tsx), so its pages open as whole pages. */
const isUnitedPlanet = (path: string) => isUpBasePath(path.split(/[?#]/)[0] ?? "");

/** The same page on the church's own host, or null for a place that isn't the church's. The hub has no pages under /church. */
function churchPage(path: string): string | null {
  const pathOnly = path.split(/[?#]/)[0] ?? "";
  if (pathOnly !== CHURCH_PATH_BASE && !pathOnly.startsWith(CHURCH_PATH_BASE + "/")) return null;
  const rest = path.slice(CHURCH_PATH_BASE.length);
  return CHURCH_ORIGIN + (normalizeReturnTo(rest.startsWith("/") ? rest : "/" + rest) ?? "/");
}

export default function SignIn() {
  const [, navigate] = useLocation();
  const { isAuthenticated, loading } = useAuth();
  const utils = trpc.useUtils();
  const [open, setOpen] = useState(true);
  // How they arrived, and the address a link has gone to since.
  const [arrival] = useState(() => readSignInProblem(queryString()));
  const [sentTo, setSentTo] = useState<string | null>(null);
  const problem = sentTo ? null : arrival;
  const place = placeKept(queryString());
  const destination = place ?? "/profile";
  const signInButton = useRef<HTMLButtonElement>(null);
  const wordsId = useId();

  useEffect(() => {
    if (!arrival) return;
    const url = new URL(window.location.href);
    url.searchParams.delete(SIGN_IN_PROBLEM_PARAM);
    window.history.replaceState(window.history.state, "", url);
  }, [arrival]);

  // Once only: after navigate the address is the next page's, and a last render
  // here would read no returnTo in it and go on to /profile.
  const left = useRef(false);
  useEffect(() => {
    if (loading || !isAuthenticated || left.current) return;
    left.current = true;
    const church = churchPage(destination);
    if (church) window.location.replace(church);
    else if (isUnitedPlanet(destination)) window.location.replace(destination);
    else navigate(destination, { replace: true });
  }, [loading, isAuthenticated, destination, navigate]);

  // Someone who signs in through the email link does it in another tab.
  // When they come back here, check the session again.
  useEffect(() => {
    if (isAuthenticated) return;
    const recheck = () => { void utils.auth.me.invalidate(); };
    const onVisible = () => { if (document.visibilityState === "visible") recheck(); };
    window.addEventListener("focus", recheck);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("focus", recheck);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [isAuthenticated, utils]);

  // Opening a used link while already signed in is common: wait for the
  // session before saying anything went wrong, because then nothing did.
  const waiting = problem !== null && loading;
  const dialogOpen = open && !isAuthenticated && !waiting;
  const dialogClosed = !open && !isAuthenticated;

  // Closing the dialog leaves this button as the way on, so focus goes to it.
  useEffect(() => {
    if (dialogClosed) signInButton.current?.focus();
  }, [dialogClosed]);

  const toUnitedPlanet = place !== null && isUnitedPlanet(place);
  const wayBackClass =
    "inline-flex min-h-6 pointer-coarse:min-h-11 items-center justify-center rounded text-sm text-[#7dd87d] underline underline-offset-4 hover:text-white";
  const wayBack = !place ? null : toUnitedPlanet ? (
    <a href={place} className={wayBackClass}>Back to United Planet</a>
  ) : churchPage(place) ? (
    // Its home page: a page that needs a sign-in would send them straight back to Google.
    <a href={CHURCH_ORIGIN + "/"} className={wayBackClass}>Back to the church's site</a>
  ) : arrival ? (
    <Link href={place} className={wayBackClass}>Carry on without signing in</Link>
  ) : null;

  // The quiet line under the title: a cancel's own words, then where they'll go.
  const goingTo = toUnitedPlanet
    ? "United Planet signs you in through ReGen Civics. You'll go back there once you're in."
    : place && arrival && !arrival.calm
      ? "We've kept your place. You'll go back to it once you're in."
      : "";
  const description = [problem?.calm ? problem.text : "", goingTo].filter(Boolean).join(" ") || undefined;

  return (
    <div className="min-h-[70vh] px-4 py-16 flex items-start justify-center">
      <SEO title="Sign in" description="Sign in to ReGen Civics or make a free account." url="/sign-in" noIndex />
      <div className="max-w-md w-full text-center">
        <h1 className="text-2xl font-bold text-foreground mb-2">
          {sentTo && dialogClosed ? "Check your email" : "Sign in to ReGen Civics"}
        </h1>
        <p id={wordsId} className="text-foreground/80 mb-6">
          {sentTo && dialogClosed ? (
            <>
              A link to sign in is on its way to <strong className="text-foreground wrap-anywhere">{sentTo}</strong>. It works once, within {SIGN_IN_LASTS_MINUTES} minutes. If it isn't in your inbox, look in your spam folder.
            </>
          ) : problem && dialogClosed ? (
            problem.text
          ) : (
            "New here? Signing in makes your free account. If you've made an offer, use the same email and it links to your account."
          )}
        </p>
        {dialogClosed && (
          <div className="flex flex-col items-center gap-3">
            {/* Focus lands here when the dialog closes, so it carries the words above. */}
            <Button ref={signInButton} aria-describedby={wordsId} onClick={() => setOpen(true)} className="bg-[#4a7c59] hover:bg-[#1a472a] text-white">
              {sentTo ? "Use another email" : "Sign in"}
            </Button>
            {wayBack}
          </div>
        )}
      </div>
      <AuthDialog
        title={problem && !problem.calm ? "You're not signed in yet" : "Sign in or make your account"}
        notice={problem && !problem.calm ? problem.text : undefined}
        description={description}
        footer={wayBack}
        open={dialogOpen}
        onOpenChange={setOpen}
        onLogin={() => setOpen(false)}
        returnTo={place ?? "/sign-in"}
        onEmailSent={setSentTo}
      />
    </div>
  );
}

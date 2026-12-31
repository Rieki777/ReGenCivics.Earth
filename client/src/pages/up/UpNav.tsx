import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, useLocation } from "wouter";
import { useAuth } from "@/_core/hooks/useAuth";
import { clearEarlyPress, hasEarlyPress, menuLeftOpen, UP_EARLY_SIGN_IN } from "@shared/upEarlyPress";
import { upNextGameChip } from "@shared/upGame";
import { UP_NAV } from "@shared/upRoutes";
import { upImg, useUpSignIn } from "./upUi";

// The server draws a copy of this nav, signed out and closed, in the first
// paint of the home and Quest pages (server/_core/up-first-paint.tsx). Change
// one, change both: client/src/pages/up/upFirstPaint.test.tsx checks they match.
// That copy opens its menu and keeps a press on "Sign in" by itself
// (shared/upEarlyPress.ts), and this one goes on from there.

export default function UpNav() {
  const [open, setOpen] = useState(menuLeftOpen);
  const [location] = useLocation();
  const { isAuthenticated, loading } = useAuth();
  const signIn = useUpSignIn();
  const isCurrent = (href: string) => location === href || location.startsWith(href + "/");
  const toggleRef = useRef<HTMLButtonElement>(null);
  const chip = upNextGameChip();
  const [early, setEarly] = useState(() => hasEarlyPress(UP_EARLY_SIGN_IN));

  // As the drawing goes: what was pressed in it since the lines above ran, and
  // the keyboard, which would leave with the button it was on.
  useLayoutEffect(() => {
    const drawing = document.getElementById("up-first-paint");
    if (!drawing) return;
    setOpen(menuLeftOpen());
    if (hasEarlyPress(UP_EARLY_SIGN_IN)) setEarly(true);
    if (drawing.querySelector(".up-nav-toggle") === document.activeElement) toggleRef.current?.focus({ preventScroll: true });
  }, []);

  // "Sign in", pressed on the drawing. Someone who turns out to have a session has nothing to sign in to.
  useEffect(() => {
    if (!early || loading) return;
    clearEarlyPress();
    setEarly(false);
    if (isAuthenticated) return;
    setOpen(false);
    signIn.open();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [early, loading]);

  // Escape closes the phone menu and hands focus back to its button. Found in
  // the live run: the menu stayed open over the page after Escape.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      toggleRef.current?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <header className="up-nav">
      <div className="up-wrap">
        <Link href="/" className="up-brand" onClick={() => setOpen(false)} aria-label="UP.Game home">
          <img className="up-brand-icon" src={upImg("up-icon-reverse.png", 96)} alt="" width={34} height={34} />
          <img src={upImg("upgame-wordmark-white.png", 320)} alt="UP.Game" width={128} height={22} />
        </Link>
        <nav id="up-nav-links" className={`up-nav-links${open ? " up-open" : ""}`} aria-label="United Planet">
          {UP_NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              aria-current={isCurrent(item.href) ? "page" : undefined}
              onClick={() => setOpen(false)}
            >
              {item.label}
            </Link>
          ))}
          {isAuthenticated ? (
            <Link href="/passport" aria-current={isCurrent("/passport") ? "page" : undefined} onClick={() => setOpen(false)}>
              Your passport
            </Link>
          ) : (
            <button
              type="button"
              className="up-nav-signin"
              data-up-early={UP_EARLY_SIGN_IN}
              aria-busy={early || undefined}
              onClick={() => {
                setOpen(false);
                signIn.open();
              }}
            >
              Sign in
            </button>
          )}
        </nav>
        {chip && (
          <Link href="/games" className="up-nav-chip" aria-label={chip.ariaLabel}>
            <span className="up-nav-chip-dot" aria-hidden="true" />
            {chip.label}
          </Link>
        )}
        <button
          ref={toggleRef}
          type="button"
          className="up-nav-toggle"
          aria-expanded={open}
          aria-controls="up-nav-links"
          onClick={() => setOpen((v) => !v)}
        >
          {open ? "Close" : "Menu"}
        </button>
      </div>
    </header>
  );
}

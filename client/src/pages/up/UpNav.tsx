import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "wouter";
import { useAuth } from "@/_core/hooks/useAuth";
import { upImg, useUpSignIn } from "./upUi";
import { nextUpGame } from "./upOrbit";

const NAV = [
  { href: "/quests", label: "Quests" },
  { href: "/games", label: "Games" },
  { href: "/how-it-works", label: "How it works" },
  { href: "/embassies", label: "Embassies" },
];

export default function UpNav() {
  const [open, setOpen] = useState(false);
  const [location] = useLocation();
  const { isAuthenticated } = useAuth();
  const signIn = useUpSignIn();
  const isCurrent = (href: string) => location === href || location.startsWith(href + "/");
  const toggleRef = useRef<HTMLButtonElement>(null);
  const next = nextUpGame();
  const nextPlace = next?.game.place.split(",")[0];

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
          {NAV.map((item) => (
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
              onClick={() => {
                setOpen(false);
                signIn.open();
              }}
            >
              Sign in
            </button>
          )}
        </nav>
        {next && (
          <Link href="/games" className="up-nav-chip" aria-label={next.playing ? `Playing now in ${nextPlace}. See the 2027 games.` : `${nextPlace} in ${next.days} ${next.days === 1 ? "day" : "days"}. See the 2027 games.`}>
            <span className="up-nav-chip-dot" aria-hidden="true" />
            {next.playing ? `Live in ${nextPlace}` : `${nextPlace} in ${next.days} ${next.days === 1 ? "day" : "days"}`}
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

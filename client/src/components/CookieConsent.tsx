/**
 * CookieConsent Banner Component
 * GDPR-compliant cookie consent banner with Accept/Decline options.
 * Stores preference in localStorage. Shows on first visit only.
 * Supports "Manage Cookies" re-trigger via custom event.
 * Styled to match the enchanted forest theme.
 *
 * It waits its turn: while any dialog is open, and on /sign-in until the person
 * leaves that page (unless they open it there with "Manage Cookies"). Waiting
 * is no answer. Only the two buttons and Escape store one, and AnalyticsLoader
 * loads nothing until "accepted" is stored.
 */

import { useState, useEffect, useCallback, useSyncExternalStore } from "react";
import { useRoute } from "wouter";
import { Cookie } from "lucide-react";
import { isModalOpen } from "@/hooks/useModalOpen";
import { Button } from "@/components/ui/button";
import { Link } from "wouter";
import { COOKIE_CHOICE_KEY as CONSENT_KEY, readCookieChoice, type CookieChoice } from "@/lib/cookieChoice";

const MANAGE_COOKIES_EVENT = "regen-manage-cookies";

function storeConsent(status: "accepted" | "declined") {
  try {
    localStorage.setItem(CONSENT_KEY, `${Date.now()}:${status}`);
  } catch {
    // localStorage unavailable, silently fail
  }
}

/**
 * Call this to re-show the cookie consent banner (e.g. from a "Manage Cookies" link).
 * Clears stored consent and dispatches an event to re-open the banner.
 */
export function resetCookieConsent() {
  try {
    localStorage.removeItem(CONSENT_KEY);
  } catch {
    // ignore
  }
  // useCookieConsent hears this, so nothing is reported until they choose again.
  window.dispatchEvent(new StorageEvent("storage", { key: CONSENT_KEY }));
  window.dispatchEvent(new CustomEvent(MANAGE_COOKIES_EVENT));
}

/**
 * True while any dialog is open.
 *
 * For Radix dialogs isModalOpen reads the lock they put on the page:
 * data-scroll-locked on <body>, there from opening until the last of the
 * closing animation. It is the surest sign because it stands for the thing that
 * matters here. A locked page takes no presses outside the dialog, so this box
 * can be seen and not answered. The dialog's own data-state turns "closed"
 * while it is still fading out.
 *
 * The site's hand-built windows (the More menu, the welcome, "before you go")
 * don't set that lock. They say aria-modal="true", and are in the page only
 * while they are open; a new one has to do the same to be seen here. This box
 * is neither, so it never counts itself.
 */
export function isAnyDialogOpen(): boolean {
  return isModalOpen() || document.querySelector('[aria-modal="true"]') !== null;
}

/**
 * Calls back when a dialog may have opened or closed. The whole page is
 * watched, because the hand-built windows mount wherever their button is, so
 * this runs only while the box has something to ask.
 */
function watchDialogs(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.body, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ["data-scroll-locked", "data-state"],
  });
  return () => observer.disconnect();
}
const watchNothing = () => () => {};

export default function CookieConsent() {
  // `visible` says there is something to ask, `showing` that now is the time.
  const [visible, setVisible] = useState(false);
  const [animating, setAnimating] = useState(false);
  const [openedByHand, setOpenedByHand] = useState(false);
  const [onSignIn] = useRoute("/sign-in");
  const dialogOpen = useSyncExternalStore(visible ? watchDialogs : watchNothing, isAnyDialogOpen);
  const showing = visible && !dialogOpen && (!onSignIn || openedByHand);

  const showBanner = useCallback(() => {
    setVisible(true);
  }, []);

  useEffect(() => {
    // Check if user has already made a choice
    const consent = readCookieChoice();
    if (consent === null) {
      // Small delay so it doesn't flash on page load
      const timer = setTimeout(showBanner, 1500);
      return () => clearTimeout(timer);
    }
  }, [showBanner]);

  // Listen for "Manage Cookies" event
  useEffect(() => {
    const handleManageCookies = () => {
      setOpenedByHand(true);
      showBanner();
    };
    window.addEventListener(MANAGE_COOKIES_EVENT, handleManageCookies);
    return () => window.removeEventListener(MANAGE_COOKIES_EVENT, handleManageCookies);
  }, [showBanner]);

  // Opened by hand counts for the page it was opened on.
  useEffect(() => setOpenedByHand(false), [onSignIn]);

  // Each time it comes up it slides in, a frame after it mounts. Someone who
  // answered in another tab while it waited here isn't asked again.
  useEffect(() => {
    if (!showing) return;
    if (readCookieChoice() !== null) {
      setVisible(false);
      return;
    }
    const frame = requestAnimationFrame(() => setAnimating(true));
    return () => {
      cancelAnimationFrame(frame);
      setAnimating(false);
    };
  }, [showing]);

  // ESC key dismisses the banner (accepts essential only). It listens from the
  // frame it slides in, so the Escape that closes a dialog answers nothing here.
  useEffect(() => {
    if (!showing || !animating) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      // A key held down since the dialog closed keeps repeating.
      if (e.key === 'Escape' && !e.repeat) handleDecline();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showing, animating]);

  const handleAccept = () => {
    storeConsent("accepted");
    dismiss();
    // Dispatch storage event so useCookieConsent updates in other components
    window.dispatchEvent(new StorageEvent("storage", { key: CONSENT_KEY }));
  };

  const handleDecline = () => {
    storeConsent("declined");
    dismiss();
    window.dispatchEvent(new StorageEvent("storage", { key: CONSENT_KEY }));
  };

  const dismiss = () => {
    setAnimating(false);
    setTimeout(() => {
      setVisible(false);
      setOpenedByHand(false);
    }, 300);
  };

  if (!showing) return null;

  // A slim strip above the tab bar: one line of words with the privacy link in
  // it, and the two answers side by side with equal weight. As a card it
  // covered a third of a phone's first screen (2026-12-23). The strip takes
  // every press on it, so nothing under it is pressed by accident, and it
  // takes no focus. "Accept All" keeps its full name for screen readers.
  const ANSWER =
    "h-11 sm:h-9 flex-1 sm:flex-none rounded-lg px-4 bg-[#7dd87d] hover:bg-[#9de89d] text-[#1a472a] font-semibold text-sm";
  return (
    <div
      className={`fixed left-0 right-0 bottom-[calc(4.5rem+env(safe-area-inset-bottom,0px))] md:bottom-20 z-[9999] px-3 transition-all duration-300 ease-out motion-reduce:transition-none ${
        animating
          ? "translate-y-0 opacity-100"
          : "translate-y-4 opacity-0 pointer-events-none"
      }`}
      role="dialog"
      aria-label="Cookie consent"
      aria-live="polite"
    >
      <div className="mx-auto flex max-w-2xl flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-[#7dd87d]/30 bg-[#1a472a]/95 px-3 py-2 shadow-lg shadow-black/30 backdrop-blur-md">
        <p className="min-w-0 flex-1 basis-full sm:basis-auto text-sm leading-snug text-white/90">
          <Cookie className="mr-1.5 inline h-4 w-4 -translate-y-px text-[#7dd87d]" aria-hidden="true" />
          Analytics cookies only if you accept.{" "}
          <Link href="/privacy-policy" className="whitespace-nowrap text-[#7dd87d] underline hover:text-[#9de89d]">
            Privacy policy
          </Link>
        </p>
        <div className="flex w-full gap-2 sm:w-auto">
          <Button size="sm" onClick={handleDecline} className={ANSWER}>
            Essential Only
          </Button>
          <Button size="sm" onClick={handleAccept} aria-label="Accept All Cookies" className={ANSWER}>
            Accept All
          </Button>
        </div>
      </div>
    </div>
  );
}

/**
 * Helper hook to check if analytics cookies are accepted.
 * Use this to conditionally load analytics scripts.
 */
export function useCookieConsent() {
  const [consent, setConsent] = useState<CookieChoice>(() => readCookieChoice());

  useEffect(() => {
    // Listen for storage changes (same tab via custom dispatch, other tabs via native)
    const handleStorage = (e: StorageEvent) => {
      if (e.key === CONSENT_KEY || e.key === null) {
        setConsent(readCookieChoice());
      }
    };
    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, []);

  return {
    hasConsented: consent === "accepted",
    hasDeclined: consent === "declined",
    isPending: consent === null,
  };
}

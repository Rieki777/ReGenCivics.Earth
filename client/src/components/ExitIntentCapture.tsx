/**
 * ExitIntentCapture - Subtle modal triggered on exit intent.
 * Desktop: mouse moves toward browser close button.
 * Any screen: after 90 seconds of inactivity.
 * Messaging adapts to the current page context.
 *
 * Never while someone writes, or while the page holds words they haven't sent:
 * until 2026-12-24 typing didn't count as activity, and it opened over
 * half-written answers on /connect.
 */
import { useState, useEffect, useCallback, useRef } from "react";
import { useBodyScrollLock } from "@/hooks/useBodyScrollLock";
import { useFocusTrap } from "@/hooks/useFocusTrap";
import { X, Mail, FileText, Shield, Leaf, Handshake, Map } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SeedOfLifeIcon } from "@/components/SeedOfLifeIcon";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";
import { useLocation } from "wouter";
import { isAnyDialogOpen } from "@/components/CookieConsent";
import { isNewsletterSubscribed, markNewsletterSubscribed } from "@/utils/newsletter";
import { analytics } from "@/lib/analytics";
import { dictationListening, hasUnsentWords, writingFieldFocused } from "@/lib/unsentWords";
import { waitOr } from "@/lib/requestErrors";
import { useAuth } from "@/_core/hooks/useAuth";
import { COOP } from "@shared/fund";

type PageContext = "investor" | "land" | "alliance" | "game" | "community" | "default";

/**
 * Pages where the popup never shows: the cooperative interest form (/loi),
 * which is where the cooperative popup's button leads, and /investor, which
 * redirects there. And /sign-in (in any letter case, as the router reads it):
 * people leave that page to fetch the link we emailed them.
 */
function isSuppressedPage(pathname: string): boolean {
  return pathname === "/investor" || pathname === "/loi" || /^\/sign-in\/?$/i.test(pathname);
}

function getPageContext(pathname: string): PageContext {
  if (
    pathname === "/opportunity" ||
    pathname === "/fund" ||
    pathname === "/investor" ||
    pathname === "/loi" ||
    pathname === "/risk-disclosure"
  ) return "investor";
  if (pathname === "/land" || pathname === "/apply") return "land";
  if (pathname === "/ally") return "alliance";
  if (pathname === "/play" || pathname === "/game" || pathname === "/quest" || pathname.startsWith("/quest")) return "game";
  if (pathname.startsWith("/community") || pathname.startsWith("/blog")) return "community";
  return "default";
}

const contextConfig: Record<PageContext, {
  icon: React.ReactNode;
  headline: string;
  subline: string;
  body: string;
  cta: string;
  successMessage: string;
}> = {
  investor: {
    icon: <FileText className="w-5 h-5 text-[#7dd87d]" />,
    headline: "Before you go",
    subline: `${COOP.name}: ${COOP.statusLabel}`,
    body: `${COOP.statementShort} ${COOP.loiPromise}`,
    cta: "Sign a letter of intent",
    successMessage: "",
  },
  land: {
    icon: <Leaf className="w-5 h-5 text-[#7dd87d]" />,
    headline: "Steward the Land",
    subline: "Stay connected with the land project community",
    body: "Get updates on the next season's land project applications, community calls, and regenerative practice resources.",
    cta: "Keep Me Updated",
    successMessage: "You're in! We'll keep you informed about land project opportunities and community events.",
  },
  alliance: {
    icon: <Handshake className="w-5 h-5 text-[#7dd87d]" />,
    headline: "Join the Alliance",
    subline: "Connect with regenerative organizations",
    body: "Stay updated on alliance partner opportunities, governance events, and how your organization can contribute to the ReGenerative Renaissance.",
    cta: "Stay Connected",
    successMessage: "Welcome to the alliance network! We'll reach out about partnership opportunities.",
  },
  game: {
    icon: <Map className="w-5 h-5 text-[#7dd87d]" />,
    headline: "Play the Infinite Game",
    subline: "Get quest updates and community news",
    body: "Be the first to know about new quests, community challenges, and ways to earn rewards while regenerating your local ecosystem.",
    cta: "Join the Game",
    successMessage: "You're in the game! Expect quest updates and community highlights in your inbox.",
  },
  community: {
    icon: <Mail className="w-5 h-5 text-[#7dd87d]" />,
    headline: "Stay in the Loop",
    subline: "Join the regenerative community newsletter",
    body: "Get monthly updates on community discussions, featured projects, and the latest from the ReGenerative Renaissance.",
    cta: "Join the Newsletter",
    successMessage: "Welcome! Monthly updates are on their way to your inbox.",
  },
  default: {
    icon: <Mail className="w-5 h-5 text-[#7dd87d]" />,
    headline: "Before You Go",
    subline: "Join the ReGenerative Renaissance",
    body: "Stay connected with updates on the Infinite Game, land projects, the cooperative design, and community events.",
    cta: "Stay Updated",
    successMessage: "Thanks for joining! We'll keep you in the loop on all things ReGen Civics.",
  },
};

export function ExitIntentCapture() {
  const [location, setLocation] = useLocation();
  const [show, setShow] = useState(false);
  const [visible, setVisible] = useState(false);
  const [email, setEmail] = useState("");
  const [submitted, setSubmitted] = useState(false);
  useBodyScrollLock(show);
  const trapRef = useFocusTrap(show);
  const [dismissed, setDismissed] = useState(false);

  const { user } = useAuth();

  const context = getPageContext(location);
  const config = contextConfig[context];

  // Engagement gates so the popup only appears after real reading, never on a
  // stray early mouse-to-the-tabs. It may fire once the visitor has spent
  // MIN_DWELL_MS on the page AND scrolled at least MIN_SCROLL_FRACTION through it.
  const MIN_DWELL_MS = 45_000; // 45s on the page before eligible
  const MIN_SCROLL_FRACTION = 0.4; // scrolled at least 40% through
  const mountTimeRef = useRef(Date.now());
  const maxScrollFractionRef = useRef(0);

  // Reset the engagement gates on every route change so each page earns the popup
  // on its own (dwell + scroll), rather than inheriting a prior page's progress.
  useEffect(() => {
    mountTimeRef.current = Date.now();
    maxScrollFractionRef.current = 0;
  }, [location]);

  // How far through the page someone has scrolled. Measured at most once per
  // frame, inside requestAnimationFrame where the browser lays out the page
  // anyway: reading scrollHeight in the scroll event itself forced an extra
  // layout every time.
  useEffect(() => {
    let frame = 0;
    const measure = () => {
      frame = 0;
      const doc = document.documentElement;
      const scrollable = doc.scrollHeight - window.innerHeight;
      const frac = scrollable > 0 ? window.scrollY / scrollable : 1;
      if (frac > maxScrollFractionRef.current) maxScrollFractionRef.current = frac;
    };
    const trackDepth = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    // A page with nothing to scroll counts as read. Asked once it has settled:
    // in the frame this mounts, the answer cost a phone a layout of its own.
    const settled = window.setTimeout(trackDepth, 2_000);
    window.addEventListener("scroll", trackDepth, { passive: true });
    return () => {
      window.clearTimeout(settled);
      window.removeEventListener("scroll", trackDepth);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [location]);

  // Server-side check: has the user already subscribed to the newsletter?
  const { data: subscribedData } = trpc.newsletter.hasSubscribed.useQuery(undefined, {
    enabled: !!user,
  });

  // If server says subscribed, resync localStorage and suppress newsletter popup
  useEffect(() => {
    if (subscribedData?.subscribed) {
      markNewsletterSubscribed();
    }
  }, [subscribedData?.subscribed]);

  // Left open on the way to a page where it never shows, it closes, so the
  // scroll lock and the focus trap go with it.
  useEffect(() => {
    if (isSuppressedPage(location)) setShow(false);
  }, [location]);

  // Two-step show: mount first, then trigger CSS transition
  useEffect(() => {
    if (show) {
      requestAnimationFrame(() => setVisible(true));
    } else {
      setVisible(false);
    }
  }, [show]);

  useEffect(() => {
    const wasDismissed = sessionStorage.getItem("exitIntentDismissed");
    if (wasDismissed) setDismissed(true);
  }, []);

  const triggerModal = useCallback(() => {
    if (dismissed || show || submitted) return;
    if (isSuppressedPage(location)) return;
    // One window at a time: whatever they have open comes first.
    if (isAnyDialogOpen()) return;
    // Their own words come first too.
    if (writingFieldFocused() || dictationListening() || hasUnsentWords()) return;
    // Engagement gates: enough time on the page and enough of it read.
    if (Date.now() - mountTimeRef.current < MIN_DWELL_MS) return;
    if (maxScrollFractionRef.current < MIN_SCROLL_FRACTION) return;
    const hasFormSubmitted = sessionStorage.getItem("formSubmitted");
    if (hasFormSubmitted) return;
    // Don't show newsletter modal if already subscribed (server or local)
    const alreadySubscribed = subscribedData?.subscribed || isNewsletterSubscribed();
    if (alreadySubscribed && context !== 'investor') return;
    // Don't show on investor pages if the visitor already gave their email
    const investorVerified =
      localStorage.getItem('investor_verified') === 'true' ||
      sessionStorage.getItem('investor_verified') === 'true';
    if (investorVerified && context === 'investor') return;
    setShow(true);
  }, [dismissed, show, submitted, context, location, subscribedData?.subscribed]);

  // Desktop: detect mouse leaving viewport toward top
  useEffect(() => {
    if (dismissed) return;
    const handleMouseLeave = (e: MouseEvent) => {
      if (e.clientY <= 5 && e.relatedTarget === null) {
        triggerModal();
      }
    };
    document.addEventListener("mouseleave", handleMouseLeave);
    return () => document.removeEventListener("mouseleave", handleMouseLeave);
  }, [triggerModal, dismissed]);

  // Trigger after 90 seconds without a touch, a scroll or a key
  useEffect(() => {
    if (dismissed) return;
    let timeout: ReturnType<typeof setTimeout>;
    let lastActivity = Date.now();

    const resetTimer = () => {
      lastActivity = Date.now();
      clearTimeout(timeout);
      timeout = setTimeout(() => {
        if (Date.now() - lastActivity >= 90000) {
          triggerModal();
        }
      }, 90000);
    };

    resetTimer();
    window.addEventListener("touchstart", resetTimer, { passive: true });
    window.addEventListener("scroll", resetTimer, { passive: true });
    window.addEventListener("keydown", resetTimer, { passive: true });

    return () => {
      clearTimeout(timeout);
      window.removeEventListener("touchstart", resetTimer);
      window.removeEventListener("scroll", resetTimer);
      window.removeEventListener("keydown", resetTimer);
    };
  }, [triggerModal, dismissed]);

  const handleDismiss = () => {
    setVisible(false);
    setTimeout(() => setShow(false), 300);
    setDismissed(true);
    sessionStorage.setItem("exitIntentDismissed", "true");
  };

  const newsletterMutation = trpc.newsletter.subscribe.useMutation({
    onSuccess: () => {
      markNewsletterSubscribed();
      analytics.newsletterSignup();
      setSubmitted(true);
      toast.success(config.successMessage);
    },
    onError: (error) => {
      toast.error(waitOr(error, "Something went wrong. Please try again."));
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!email) return;
    newsletterMutation.mutate({ email, source: "exit_intent" });
  };

  // After every hook on purpose: an early return above the hooks changed the
  // hook count whenever the route crossed into or out of a suppressed page.
  if (isSuppressedPage(location)) return null;
  if (!show && !dismissed) return null;
  if (!show) return null;

  return (
    <div
      className={`fixed inset-0 z-[200] flex items-center justify-center p-4 transition-opacity duration-300 ${
        visible ? "opacity-100" : "opacity-0 pointer-events-none"
      }`}
      role="presentation"
      onClick={handleDismiss}
    >
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" aria-hidden="true" />

      <div
        ref={trapRef}
        // tap-audit-ok: parent overlay gates pointer-events-none while hidden
        className={`relative bg-gradient-to-b from-[#1a472a] to-[#2d5a3d] rounded-2xl border border-[#7dd87d]/30 p-6 md:p-8 max-w-md w-full shadow-2xl transition-all duration-300 ${
          visible ? "opacity-100 scale-100 translate-y-0" : "opacity-0 scale-95 translate-y-5"
        }`}
        role="dialog"
        aria-modal="true"
        aria-label="Stay connected with ReGen Civics"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          onClick={handleDismiss}
          className="absolute top-3 right-3 text-white/60 hover:text-white/70 transition-colors"
          aria-label="Close"
        >
          <X className="w-5 h-5" />
        </button>

        {submitted ? (
          <div className="text-center py-4">
            <SeedOfLifeIcon className="w-12 h-12 text-[#7dd87d] mx-auto mb-4" size={48} />
            <h3
              className="text-white text-lg font-bold mb-2"
              style={{ fontFamily: "var(--font-display)" }}
            >
              Check Your Inbox
            </h3>
            <p className="text-white/60 text-sm">{config.successMessage}</p>
          </div>
        ) : (
          <>
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-full bg-[#7dd87d]/20 flex items-center justify-center">
                {config.icon}
              </div>
              <div>
                <h3
                  className="text-white text-lg font-bold"
                  style={{ fontFamily: "var(--font-display)" }}
                >
                  {config.headline}
                </h3>
                <p className="text-white/70 text-xs">{config.subline}</p>
              </div>
            </div>

            <p className="text-white/70 text-sm mb-5 leading-relaxed">{config.body}</p>

            {context === 'investor' ? (
              <div className="flex flex-col gap-3 mt-2">
                <button
                  onClick={() => { window.location.href = '/loi'; setShow(false); }}
                  className="w-full py-3 px-6 rounded-full bg-[#7dd87d] text-[#1a472a] font-semibold text-sm hover:bg-[#9de89d] transition-colors"
                >
                  {config.cta}
                </button>
                <button
                  onClick={() => { setShow(false); sessionStorage.setItem('exitIntentDismissed', '1'); setDismissed(true); }}
                  className="w-full py-2 text-xs text-white/60 hover:text-white/60 transition-colors"
                >
                  Not right now
                </button>
              </div>
            ) : (
              <>
                <form onSubmit={handleSubmit} className="space-y-3">
                  <div className="relative">
                    <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/70" />
                    <Input
                      type="email"
                      placeholder="your@email.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="pl-10 bg-white/10 border-white/45 text-white placeholder:text-white/70 focus:border-[#7dd87d]/50"
                      required
                    />
                  </div>
                  <Button
                    type="submit"
                    disabled={newsletterMutation.isPending}
                    className="w-full bg-[#7dd87d] text-[#1a472a] hover:bg-[#9de89d] font-bold"
                  >
                    {newsletterMutation.isPending ? "Sending..." : config.cta}
                  </Button>
                </form>

                <div className="flex items-center gap-1.5 mt-3 text-white/70 text-[10px]">
                  <Shield className="w-3 h-3" />
                  <span>Your email is encrypted and never shared.</span>
                </div>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}

export default ExitIntentCapture;

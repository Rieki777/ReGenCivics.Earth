/**
 * SiteFooter - Shared footer component for all pages.
 * Includes: copyright, social links, legal links, Manage Cookies, and email preferences.
 * Mobile-first layout matching the enchanted forest theme.
 *
 * Section headings are h2, not h3. The footer mounts on every page, including
 * ones whose body has no h2 at all (the /custom-games/apply chat view is one),
 * and an h3 there jumped straight from the page h1 to level 3. h2 is the level
 * these actually are: top-level footer sections. Sizes come from the utility
 * classes, so the tag level carries no visual weight either way.
 */

import { Link } from "wouter";
import { SocialLinks } from "@/components/SocialLinks";
import { resetCookieConsent } from "@/components/CookieConsent";
import { Cookie, Lightbulb, Mail, Heart, Info } from "lucide-react";
import { useEffect, useState } from "react";
import { SendGratitudeModal } from "@/components/SendGratitudeModal";
import { FooterSearch } from "@/components/FooterSearch";
import { PWAInstallButton } from "@/components/PWAInstallButton";
import { NewsletterSignupInline } from "@/components/NewsletterSignup";
import { HoverPreview } from "@/components/HoverPreview";
import { useAuth } from "@/_core/hooks/useAuth";
import { pictureSet } from "@/lib/utils";

export default function SiteFooter() {
  const [gratitudeOpen, setGratitudeOpen] = useState(false);
  const { user, answerUnknown } = useAuth();

  // Global open hook: the mobile FAB (WizardRadialMenu) and anything else
  // can open the send-gratitude flow from any page by dispatching
  // `open-send-gratitude`. The footer is mounted site-wide, so its modal
  // doubles as the app-level gratitude composer.
  useEffect(() => {
    const openIt = () => setGratitudeOpen(true);
    window.addEventListener("open-send-gratitude", openIt);
    return () => window.removeEventListener("open-send-gratitude", openIt);
  }, []);

  return (
    <footer className="relative py-8 md:py-10 border-t border-white/10" role="contentinfo" aria-label="Site footer">
      <div className="container">
        {/* Top row: Logo + Tagline */}
        <div className="flex flex-col items-center text-center mb-6">
          <div className="flex items-center gap-2 mb-2">
            <img
              {...pictureSet("/images/logos/regencivics-logo-dark-transparent-rounded.webp", { phone: "56px", computer: "56px" }, [128, 240])}
              alt="ReGen Civics"
              width="56"
              height="56"
              className="h-14 w-14 object-contain"
            />
          </div>
          <p className="text-white/70 text-xs max-w-sm leading-relaxed">
            An Infinite Game for the ReGenerative Renaissance.
            Healthier lands, healthier people, stronger communities.
          </p>
        </div>

        {/* Primary actions nav for sitelink signals */}
        <nav aria-label="Primary actions" className="flex flex-wrap items-center justify-center gap-4 mb-8">
          {/* While nobody knows who this is, nobody is told to sign in: /profile asks again. */}
          <Link href={user || answerUnknown ? "/profile" : "/sign-in"} className="text-[#7dd87d] hover:text-white text-sm font-medium transition-colors py-1.5 px-3">
            {user || answerUnknown ? "Your Profile" : "Sign In"}
          </Link>
          <Link href="/apply" className="text-[#7dd87d] hover:text-white text-sm font-medium transition-colors py-1.5 px-3">
            Apply
          </Link>
          <HoverPreview href="/quest">
            <Link href="/quest" className="text-[#7dd87d] hover:text-white text-sm font-medium transition-colors py-1.5 px-3">
              Quests
            </Link>
          </HoverPreview>
          <Link href="/bounties" className="text-[#7dd87d] hover:text-white text-sm font-medium transition-colors py-1.5 px-3">
            Bounties
          </Link>
          <Link href="/campaigns" className="text-[#7dd87d] hover:text-white text-sm font-medium transition-colors py-1.5 px-3">
            Crowd Pooling
          </Link>
          <HoverPreview href="/fund">
            <Link href="/fund" className="text-[#7dd87d] hover:text-white text-sm font-medium transition-colors py-1.5 px-3">
              The Cooperative
            </Link>
          </HoverPreview>
          <HoverPreview href="/community">
            <Link href="/community" className="text-[#7dd87d] hover:text-white text-sm font-medium transition-colors py-1.5 px-3">
              Community
            </Link>
          </HoverPreview>
          <Link href="/glossary" className="text-[#7dd87d] hover:text-white text-sm font-medium transition-colors py-1.5 px-3">
            Glossary
          </Link>
        </nav>

        {/* Footer CTA grid: Suggest + Gratitude */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-8">
          <div className="px-4 py-5 rounded-2xl bg-gradient-to-br from-[#7dd87d]/15 to-[#4a7c59]/10 border border-[#7dd87d]/30 text-center">
            <h2 className="text-[#7dd87d] text-lg font-semibold mb-1">Help shape this platform</h2>
            <p className="text-white/70 text-sm mb-3">
              Propose features, report bugs, vote on what ships next.
            </p>
            <Link href="/features" className="inline-block">
              <span className="inline-flex items-center gap-2 bg-[#7dd87d] text-[#0d2818] hover:bg-[#9de89d] font-semibold px-6 py-3 rounded-xl shadow-md min-h-[44px] transition-colors cursor-pointer">
                <Lightbulb className="w-4 h-4" />
                Suggest or Report
              </span>
            </Link>
          </div>
          <div className="px-4 py-5 rounded-2xl bg-gradient-to-br from-[#d4a574]/15 to-[#4a7c59]/10 border border-[#d4a574]/30 text-center">
            <div className="flex items-center justify-center gap-1.5 mb-1">
              <h2 className="text-[#e0be9b] text-lg font-semibold">Send gratitude</h2>
              <span className="group relative inline-flex">
                <Info className="w-4 h-4 text-[#d4a574]/70 cursor-help" tabIndex={0} aria-label="What gratitude is" />
                <span
                  role="tooltip"
                  className="pointer-events-none hidden group-hover:block group-focus-within:block absolute bottom-full right-0 mb-2 w-64 max-w-[calc(100vw-2rem)] rounded-lg bg-[#0f2a1a] border border-[#d4a574]/30 px-3 py-2 text-[11px] leading-snug text-[#f3e6cf] text-left z-50 shadow-xl"
                >
                  Gratitude is a new way of distributing resources in this economy. We thank each other for the contributions we bring. When you see someone bring a contribution, come here and send them gratitude.
                </span>
              </span>
            </div>
            <p className="text-white/70 text-sm mb-3">
              Acknowledge someone who made a difference in your work.
            </p>
            <button
              onClick={() => setGratitudeOpen(true)}
              className="inline-flex items-center gap-2 bg-[#d4a574] text-[#0d2818] hover:bg-[#e8c088] font-semibold px-6 py-3 rounded-xl shadow-md min-h-[44px] transition-colors cursor-pointer"
            >
              <Heart className="w-4 h-4" />
              Send gratitude
            </button>
          </div>
        </div>
        <SendGratitudeModal open={gratitudeOpen} onOpenChange={setGratitudeOpen} />

        {/* Middle row: Navigation columns */}
        <div className="grid grid-cols-2 md:grid-cols-6 gap-6 mb-8 text-sm [&>*]:min-w-0">
          {/* Explore */}
          <div>
            <h2
              className="text-[#7dd87d] font-bold text-xs uppercase tracking-wider mb-3"
              style={{ fontFamily: "var(--font-accent)" }}
            >
              Explore
            </h2>
            <ul className="space-y-2">
              <li>
                <Link href="/fund" className="text-white/60 hover:text-white transition-colors text-xs py-2.5 inline-block min-h-[44px] flex items-center">
                  Cooperative
                </Link>
              </li>
              <li>
                <Link href="/land" className="text-white/60 hover:text-white transition-colors text-xs py-2.5 inline-block min-h-[44px] flex items-center">
                  Land Projects
                </Link>
              </li>
              <li>
                <Link href="/ally" className="text-white/60 hover:text-white transition-colors text-xs py-2.5 inline-block min-h-[44px] flex items-center">
                  Alliance Partners
                </Link>
              </li>
              <li>
                <Link href="/play" className="text-white/60 hover:text-white transition-colors text-xs py-2.5 inline-block min-h-[44px] flex items-center">
                  Players
                </Link>
              </li>
            </ul>
          </div>

          {/* Participate */}
          <div>
            <h2
              className="text-[#7dd87d] font-bold text-xs uppercase tracking-wider mb-3"
              style={{ fontFamily: "var(--font-accent)" }}
            >
              Participate
            </h2>
            <ul className="space-y-2">
              <li>
                <Link href="/seasons" className="text-white/60 hover:text-white transition-colors text-xs py-2.5 inline-block min-h-[44px] flex items-center">
                  Seasons
                </Link>
              </li>
              <li>
                <Link href="/schedule" className="text-white/60 hover:text-white transition-colors text-xs py-2.5 inline-block min-h-[44px] flex items-center">
                  Open Sessions
                </Link>
              </li>
              <li>
                <Link href="/apply" className="text-white/60 hover:text-white transition-colors text-xs py-2.5 inline-block min-h-[44px] flex items-center">
                  Apply
                </Link>
              </li>
              <li>
                <Link href="/team" className="text-white/60 hover:text-white transition-colors text-xs py-2.5 inline-block min-h-[44px] flex items-center">
                  Team
                </Link>
              </li>
            </ul>
          </div>

          {/* Game */}
          <div>
            <h2
              className="text-[#7dd87d] font-bold text-xs uppercase tracking-wider mb-3"
              style={{ fontFamily: "var(--font-accent)" }}
            >
              Game
            </h2>
            <ul className="space-y-2">
              <li>
                <Link href="/game" className="text-white/60 hover:text-white transition-colors text-xs py-2.5 inline-block min-h-[44px] flex items-center">
                  Game Overview
                </Link>
              </li>
              <li>
                <Link href="/quest" className="text-white/60 hover:text-white transition-colors text-xs py-2.5 inline-block min-h-[44px] flex items-center">
                  Start Questing
                </Link>
              </li>
              <li>
                <Link href="/campaigns" className="text-white/60 hover:text-white transition-colors text-xs py-2.5 inline-block min-h-[44px] flex items-center">
                  Crowd Pooling
                </Link>
              </li>
              <li>
                <Link href="/tokenomics" className="text-white/60 hover:text-white transition-colors text-xs py-2.5 inline-block min-h-[44px] flex items-center">
                  Tokenomics
                </Link>
              </li>
              <li>
                <Link href="/bionomics" className="text-white/60 hover:text-white transition-colors text-xs py-2.5 inline-block min-h-[44px] flex items-center">
                  Bionomics
                </Link>
              </li>
              <li>
                <Link href="/village-os" className="text-white/60 hover:text-white transition-colors text-xs py-2.5 inline-block min-h-[44px] flex items-center">
                  Village OS
                </Link>
              </li>
            </ul>
          </div>

          {/* Learn */}
          <div>
            <h2
              className="text-[#7dd87d] font-bold text-xs uppercase tracking-wider mb-3"
              style={{ fontFamily: "var(--font-accent)" }}
            >
              Learn
            </h2>
            <ul className="space-y-2">
              <li><Link href="/blog" className="text-white/60 hover:text-white transition-colors text-xs py-2.5 inline-block min-h-[44px] flex items-center">Blog</Link></li>
              <li><Link href="/glossary" className="text-white/60 hover:text-white transition-colors text-xs py-2.5 inline-block min-h-[44px] flex items-center">Glossary</Link></li>
              <li><Link href="/community" className="text-white/60 hover:text-white transition-colors text-xs py-2.5 inline-block min-h-[44px] flex items-center">Community Forum</Link></li>
              <li><Link href="/map" className="text-white/60 hover:text-white transition-colors text-xs py-2.5 inline-block min-h-[44px] flex items-center">World Map</Link></li>
              <li><Link href="/connect" className="text-white/60 hover:text-white transition-colors text-xs py-2.5 inline-block min-h-[44px] flex items-center">Connect</Link></li>
            </ul>
          </div>

          {/* Legal */}
          <div>
            <h2
              className="text-[#7dd87d] font-bold text-xs uppercase tracking-wider mb-3"
              style={{ fontFamily: "var(--font-accent)" }}
            >
              Legal
            </h2>
            <ul className="space-y-2">
              <li>
                <Link href="/privacy-policy" className="text-white/60 hover:text-white transition-colors text-xs py-2.5 inline-block min-h-[44px] flex items-center">
                  Privacy Policy
                </Link>
              </li>
              <li>
                <Link href="/terms-of-use" className="text-white/60 hover:text-white transition-colors text-xs py-2.5 inline-block min-h-[44px] flex items-center">
                  Terms of Use
                </Link>
              </li>
              <li>
                <Link href="/disclaimers" className="text-white/60 hover:text-white transition-colors text-xs py-2.5 inline-block min-h-[44px] flex items-center">
                  Disclaimers
                </Link>
              </li>
            </ul>
          </div>

          {/* Subscribe + Preferences */}
          <div className="col-span-2 md:col-span-1">
            <h2
              className="text-[#7dd87d] font-bold text-xs uppercase tracking-wider mb-3"
              style={{ fontFamily: "var(--font-accent)" }}
            >
              Stay in the Loop
            </h2>
            <NewsletterSignupInline className="mb-4" />
            <ul className="space-y-2">
              <li>
                <button
                  onClick={resetCookieConsent}
                  className="text-white/75 hover:text-white transition-colors text-xs inline-flex min-h-6 pointer-coarse:min-h-11 items-center gap-1.5 cursor-pointer"
                >
                  <Cookie className="w-3 h-3" />
                  Manage Cookies
                </button>
              </li>
              <li>
                <Link href="/unsubscribe" className="text-white/75 hover:text-white transition-colors text-xs inline-flex min-h-6 pointer-coarse:min-h-11 items-center gap-1.5">
                  <Mail className="w-3 h-3" />
                  Email Preferences
                </Link>
              </li>
              <li>
                <PWAInstallButton />
              </li>
            </ul>
          </div>
        </div>

        {/* Search bar */}
        <div className="mb-6">
          <FooterSearch />
        </div>

        {/* Social links */}
        <div className="flex justify-center mb-6">
          <SocialLinks size="md" gap="lg" />
        </div>

        {/* Bottom row: Copyright */}
        <div className="border-t border-white/10 pt-4 text-center">
          <p className="text-white/65 text-xs">
            &copy; {new Date().getFullYear()}{" "}
            <a
              href="https://creativecommons.org/licenses/by-sa/4.0/"
              target="_blank"
              rel="noopener noreferrer"
              className="underline hover:text-white/70"
            >
              Creative Commons Attribution Sharealike 4.0
            </a>{" "}
            ReGen Civics Alliance. Growing the ReGenerative Renaissance.
          </p>
          <p className="text-white/60 text-[11px] mt-1">
            Nothing on this site is financial advice. Please read our{" "}
            <Link href="/disclaimers" className="underline hover:text-white/70">
              disclaimers
            </Link>
            .
          </p>
        </div>
      </div>
    </footer>
  );
}

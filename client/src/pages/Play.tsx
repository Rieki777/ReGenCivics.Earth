/**
 * ReGen Players Path - Biofi-style continuous background
 * Cards mention ReGen Game tokens + 1 RGVoice per action
 * Each card links to relevant section with big button
 * Finishes with massive CTA to /game and /quest
 */

import { Link, useLocation as useWouterLocation } from "wouter";
import { useState, useRef, useEffect } from "react";
import { Button } from "@/components/ui/button";
import {
  ArrowRight,
  Users,
  Sparkles,
  Coins,
  ShoppingBag,
  ScrollText,
  Handshake,
  Sprout,
  Crown,
  Heart,
  Zap,
  Globe,
  ExternalLink,
  Compass,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import PageBackground from "@/components/PageBackground";
import { HeroPageLoader } from "@/components/HeroPageLoader";
import { AnimatedSection } from "@/components/AnimatedSection";
import { SeedOfLifeIcon } from "@/components/SeedOfLifeIcon";
import { SocialLinks } from "@/components/SocialLinks";
import { SEO } from "@/components/SEO";
import AutoplayVideo from "@/components/AutoplayVideo";
import { StickyThumbCta } from "@/components/StickyThumbCta";
import { ReadableScrim } from "@/components/ReadableScrim";
import { SessionsButton, useSessionsAhead } from "@/components/SessionsButton";
import { cdnImg } from "@/lib/utils";
import { COOP } from "@shared/fund";

// Action card component with token info and linked button(s)
function ActionCard({
  icon: Icon,
  title,
  description,
  tokenInfo,
  linkTo,
  linkLabel,
  isExternal = false,
  links,
  accentColor = "text-[#7dd87d]",
  bgAccent = "bg-[#7dd87d]/15",
  borderAccent = "border-[#7dd87d]/20",
}: {
  icon: React.ElementType;
  title: string;
  description: string;
  tokenInfo: string;
  linkTo: string;
  linkLabel: string;
  isExternal?: boolean;
  links?: { label: string; href: string; isExternal?: boolean; variant?: "primary" | "outline" }[];
  accentColor?: string;
  bgAccent?: string;
  borderAccent?: string;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [, setLocation] = useWouterLocation();

  // Build the links array: if `links` prop provided, use it; otherwise build from single linkTo/linkLabel
  const allLinks = links || [{ label: linkLabel, href: linkTo, isExternal, variant: "primary" as const }];
  
  return (
    <div className={`glass-panel p-6 md:p-8 ${borderAccent}`}>
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="w-full text-left"
      >
        <div className="flex items-start gap-4">
          <div className={`w-12 h-12 rounded-lg ${bgAccent} flex items-center justify-center flex-shrink-0`}>
            <Icon className={`w-6 h-6 ${accentColor}`} />
          </div>
          <div className="flex-1">
            <h3
              className={`text-xl md:text-2xl font-bold text-white`}
              style={{ fontFamily: "var(--font-display)" }}
            >
              {title}
            </h3>
          </div>
          <div className="flex-shrink-0 mt-1">
            {isOpen ? (
              <ChevronUp className={`w-6 h-6 ${accentColor}`} />
            ) : (
              <ChevronDown className={`w-6 h-6 ${accentColor}`} />
            )}
          </div>
        </div>
      </button>

      {isOpen && (
        <div className="mt-4 ml-16">
          <p className="text-white/70 text-base leading-relaxed mb-3">{description}</p>

          {/* Token earnings info */}
          <div className={`flex items-center gap-2 px-4 py-2 rounded-lg ${bgAccent} mb-4`}>
            <Coins className={`w-4 h-4 ${accentColor} flex-shrink-0`} />
            <p className={`text-sm font-medium ${accentColor}`}>{tokenInfo}</p>
          </div>

          {/* Button(s) */}
          <div className="flex flex-col gap-2">
            {allLinks.map((link, i) => {
              const isPrimary = link.variant !== "outline";
              if (link.isExternal) {
                return (
                  <a key={i} href={link.href} target="_blank" rel="noopener noreferrer" className="block">
                    <Button
                      className={isPrimary
                        ? `w-full bg-[#7dd87d] text-[#1a472a] hover:bg-[#9de89d] font-bold py-3 text-base h-auto`
                        : `w-full font-bold py-3 text-base h-auto border-[#7dd87d]/40 text-[#7dd87d] hover:bg-[#7dd87d]/10`
                      }
                      variant={isPrimary ? "default" : "outline"}
                      style={{ fontFamily: "var(--font-accent)" }}
                    >
                      {link.label}
                      <ExternalLink className="w-4 h-4 ml-2" />
                    </Button>
                  </a>
                );
              }
              // Programmatic nav guarantees the click works on mobile even
              // if the Button intercepts the event before the parent Link
              // anchor sees it.
              return (
                <Button
                  key={i}
                  type="button"
                  onClick={() => setLocation(link.href)}
                  className={isPrimary
                    ? `w-full bg-[#7dd87d] text-[#1a472a] hover:bg-[#9de89d] font-bold py-3 text-base h-auto`
                    : `w-full font-bold py-3 text-base h-auto border-[#7dd87d]/40 text-[#7dd87d] hover:bg-[#7dd87d]/10`
                  }
                  variant={isPrimary ? "default" : "outline"}
                  style={{ fontFamily: "var(--font-accent)" }}
                >
                  {link.label}
                  <ArrowRight className="w-4 h-4 ml-2" />
                </Button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

function TokenSystemCollapsible() {
  const [isOpen, setIsOpen] = useState(false);
  
  return (
    <div className="glass-panel p-6 md:p-8 border-amber-400/20">
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="w-full text-left"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-amber-400/20 flex items-center justify-center">
              <Coins className="w-5 h-5 text-amber-400" />
            </div>
            <h3
              className="text-xl font-bold text-white"
              style={{ fontFamily: "var(--font-display)" }}
            >
              Explore Token Details
            </h3>
          </div>
          {isOpen ? (
            <ChevronUp className="w-6 h-6 text-amber-400" />
          ) : (
            <ChevronDown className="w-6 h-6 text-amber-400" />
          )}
        </div>
      </button>

      {isOpen && (
        <div className="mt-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
            <div className="p-5 rounded-xl bg-amber-400/5 border border-amber-400/15">
              <div className="flex items-center gap-3 mb-3">
                <div className="w-10 h-10 rounded-full bg-amber-400/20 flex items-center justify-center">
                  <Coins className="w-5 h-5 text-amber-400" />
                </div>
                <h3
                  className="text-xl font-bold text-amber-400"
                  style={{ fontFamily: "var(--font-display)" }}
                >
                  ReGen Game Tokens
                </h3>
              </div>
              <p className="text-white/70 text-base leading-relaxed">
                The Game's own token, earned through every action you take. Spend them in the bioregional marketplace or use them to open premium game features.
              </p>
              <Link href="/tokenomics" className="inline-block mt-3 text-[#7dd87d] hover:text-white underline text-sm">Explore tokenomics →</Link>
            </div>

            <div className="p-5 rounded-xl bg-[#7dd87d]/5 border border-[#7dd87d]/15">
              <div className="flex items-center gap-3 mb-3">
                <div className="w-10 h-10 rounded-full bg-[#7dd87d]/20 flex items-center justify-center">
                  <Globe className="w-5 h-5 text-[#7dd87d]" />
                </div>
                <h3
                  className="text-xl font-bold text-[#7dd87d]"
                  style={{ fontFamily: "var(--font-display)" }}
                >
                  RGVoice Tokens
                </h3>
              </div>
              <p className="text-white/70 text-base leading-relaxed">
                1 RGVoice token for each action. These represent your governance voice in the ReGen Civics ecosystem. They give you voting power on project selection, alliance governance, and the evolution of the Game itself.
              </p>
              <Link href="/governance" className="inline-block mt-3 text-[#7dd87d] hover:text-white underline text-sm">Explore governance →</Link>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {[
              {
                icon: ScrollText,
                label: "Earn Both",
                desc: "Every action earns ReGen Game tokens + 1 RGVoice",
              },
              {
                icon: Globe,
                label: "Govern",
                desc: "RGVoice = voting power on Game and alliance decisions",
              },
              {
                icon: Heart,
                label: "Grow",
                desc: "Your tokens and voice build up as you take part",
              },
            ].map((item, i) => (
              <div
                key={i}
                className="p-4 rounded-lg bg-white/5 border border-white/10 text-center"
              >
                <item.icon className="w-6 h-6 text-amber-400 mx-auto mb-2" />
                <p
                  className="text-amber-400 text-sm font-bold mb-1"
                  style={{ fontFamily: "var(--font-display)" }}
                >
                  {item.label}
                </p>
                <p className="text-white/70 text-sm">{item.desc}</p>
              </div>
            ))}
          </div>

          <div className="mt-4 text-center text-sm text-white/60">
            <Link href="/tokenomics" className="text-[#7dd87d] hover:text-white underline mr-4">Tokenomics</Link>
            <Link href="/governance" className="text-[#7dd87d] hover:text-white underline">Governance</Link>
          </div>
        </div>
      )}
    </div>
  );
}

function QuestAnimationVideo() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [videoError, setVideoError] = useState(false);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            video.play().catch(() => {
              // Autoplay blocked, video stays paused, controls are available
            });
          } else {
            video.pause();
          }
        });
      },
      { threshold: 0.3 }
    );

    observer.observe(video);
    return () => observer.disconnect();
  }, []);

  return (
    <section className="py-8 md:py-12 px-4">
      <div className="max-w-4xl mx-auto">
        <AnimatedSection animation="fade-in">
          <div className="rounded-2xl overflow-hidden shadow-2xl border border-[#7dd87d]/20">
            {videoError ? (
              <div className="w-full aspect-video bg-[#1a472a]/40 flex items-center justify-center">
                <p className="text-white/70 text-sm">Video unavailable</p>
              </div>
            ) : (
              <video
                ref={videoRef}
                src={"https://assets.regencivics.earth/WZgPeSZvhJLTVpCn.mp4"}
                loop
                muted
                playsInline
                preload="metadata"
                className="w-full h-auto"
                onError={() => setVideoError(true)}
              />
            )}
          </div>
        </AnimatedSection>
      </div>
    </section>
  );
}

export default function Play() {
  const { openCall } = useSessionsAhead();
  const heroImages = [cdnImg("https://assets.regencivics.earth/MjNNpKCrJVSfNhoW.webp"), cdnImg("https://assets.regencivics.earth/ZokDJKuGchcGPgoK.webp")];

  return (
    <HeroPageLoader images={heroImages}>
    <PageBackground
      backgroundImage={cdnImg("https://assets.regencivics.earth/MjNNpKCrJVSfNhoW.webp")}
      mobileBackgroundImage={cdnImg("https://assets.regencivics.earth/ZokDJKuGchcGPgoK.webp")}
      blurPlaceholder={cdnImg("https://assets.regencivics.earth/YnxggxEPecMtDtdd.webp")}
      mobileBlurPlaceholder={cdnImg("https://assets.regencivics.earth/WkKtePagbKLEHDCB.webp")}
      overlayOpacity={0.6}
      theme="magic"
      blendColor="20, 30, 45"
      scrollWithPage={true}
      sectionOverlays={[
        { id: "hero", opacity: 0.50 },             // Hero - boosted for mobile text readability
        { id: "why-games", opacity: 0.50 },         // Why games - let colorful art show
        { id: "seasons", opacity: 0.55 },            // Seasons overview
        { id: "how-to-play", opacity: 0.50 },        // How to play - engaging, lighter
        { id: "cta", opacity: 0.55 },                // Call to action
      ]}
    >
      <SEO
        title="Play - Join the Infinite Game"
        description="Everyone can play. Trade, quest, claim, join, or catalyze. Choose your level of dedication and help regenerate civilization through the Infinite Game."
        url="/play"
      />

      {/* Hero */}
      <section className="min-h-[70vh] flex flex-col items-center justify-center px-4 py-16 md:py-24">
        <div className="max-w-4xl mx-auto text-center">
          {/* Title scrim: keeps the heading + description readable against
              the busy "Anyone / ReGen Players" hero illustration on mobile.
              Text shadows alone weren't cutting it once the video card sat
              right under the headline. */}
          <div className="relative inline-block w-full max-w-3xl mx-auto px-4 sm:px-6 py-6 sm:py-8 rounded-2xl bg-black/45 backdrop-blur-md border border-white/10 mb-6">
            <AnimatedSection animation="fade-in">
              <div
                className="inline-flex items-center gap-2 px-4 py-2 mb-4 rounded-full glass-panel-light text-amber-400 text-base"
                style={{ fontFamily: "var(--font-accent)" }}
              >
                <Sparkles className="w-5 h-5" />
                <span>Player Path</span>
              </div>
            </AnimatedSection>

            <AnimatedSection animation="slide-up" delay={200}>
              <h1
                className="text-4xl md:text-6xl lg:text-7xl font-bold mb-4 text-white leading-tight"
                style={{ fontFamily: "var(--font-display)", textShadow: "0 2px 16px rgba(0,0,0,0.85), 0 1px 4px rgba(0,0,0,0.9)" }}
              >
                Anyone / <span className="text-amber-400">ReGen Players</span>
              </h1>
            </AnimatedSection>

            <AnimatedSection animation="slide-up" delay={400}>
              <p
                className="text-lg md:text-xl lg:text-2xl text-white/95 mb-4 leading-relaxed max-w-3xl mx-auto safe-prose"
                style={{ fontFamily: "var(--font-body)", textShadow: "0 2px 16px rgba(0,0,0,0.85), 0 1px 4px rgba(0,0,0,0.9)" }}
              >
                Everyone can play. Whether you have five minutes or five years, there is a way to
                participate in regenerating civilization. Choose your level and jump in.
              </p>
              <p
                className="text-xl md:text-2xl text-amber-400 font-semibold"
                style={{ fontFamily: "var(--font-display)", textShadow: "0 2px 16px rgba(0,0,0,0.85), 0 1px 4px rgba(0,0,0,0.9)" }}
              >
                At what level do we want to play the Infinite Game?
              </p>
            </AnimatedSection>
          </div>

          {/* The film, which waits for a press */}
          <AnimatedSection animation="scale-in" delay={600}>
            <div className="max-w-2xl mx-auto mb-8 mt-6">
              <AutoplayVideo
                videoId="C9U0JTsqKv8"
                title="How to Play the Infinite Game"
                thumbnailUrl={cdnImg("https://assets.regencivics.earth/NnpPOudclSlFoAuh.png")}
                thumbnailAlt="Playing the Game - Participating in the ReGenerative Renaissance"
                length="1:42"
                playLabel="How to Play the Infinite Game"
              />
            </div>
          </AnimatedSection>
        </div>
      </section>

      {/* Easy Mode - Cards with token info and links */}
      <section className="py-12 md:py-20 px-4">
        <div className="max-w-4xl mx-auto">
          <AnimatedSection animation="slide-up">
            <ReadableScrim block className="max-w-2xl mx-auto mb-8">
              <div className="flex items-center justify-center gap-3 mb-3">
                <div className="h-px flex-1 bg-gradient-to-r from-transparent to-[#7dd87d]/30" />
                <h2
                  className="text-3xl md:text-5xl font-bold text-white text-center text-shadow-strong"
                  style={{ fontFamily: "var(--font-display)" }}
                >
                  Easy <span className="text-[#7dd87d]">Mode</span>
                </h2>
                <div className="h-px flex-1 bg-gradient-to-l from-transparent to-[#7dd87d]/30" />
              </div>
              <p
                className="text-white/85 text-center text-lg"
                style={{ fontFamily: "var(--font-body)" }}
              >
                Low dedication, high impact. Start here and go deeper whenever you are ready.
              </p>
            </ReadableScrim>
          </AnimatedSection>

          <div className="space-y-4">
            <AnimatedSection animation="slide-up" delay={100}>
              <ActionCard
                icon={ScrollText}
                title="QUEST! Complete Games and Tasks"
                description="Brew potions from your microbiome, save seeds for your bioregion, forage wild mushrooms and herbs, dream your ideal homestead, host a healing circle, or learn to talk with trees. Each quest deepens your connection to the living world and earns you tokens."
                tokenInfo="Earn ReGen Game tokens + 1 RGVoice token for each quest completed"
                linkTo="/quest"
                linkLabel="Start Questing"
              />
            </AnimatedSection>

            <AnimatedSection animation="slide-up" delay={200}>
              <ActionCard
                icon={ShoppingBag}
                title="TRADE! As a Bioregional Merchant"
                description="Set up your fee-free shop at LocalScale.org and become a bioregional merchant. Sell your products, services, or crafts to the regenerative community. No platform fees, no middlemen, just direct connection."
                tokenInfo="Earn ReGen Game tokens + 1 RGVoice token for setting up your shop!"
                linkTo="https://localscale.org"
                linkLabel="Trade on LocalScale"
                isExternal={true}
                links={[
                  { label: "Trade on LocalScale", href: "https://localscale.org", isExternal: true, variant: "primary" },
                  { label: "Watch How to Use LocalScale", href: "https://youtu.be/BiaPoJDqYI0?si=mAp3p2VGXMdSyjlG", isExternal: true, variant: "outline" },
                ]}
              />
            </AnimatedSection>

            <AnimatedSection animation="slide-up" delay={300}>
              <ActionCard
                icon={Crown}
                title="CLAIM! Your Contributions"
                description="Already doing regenerative work? Claim your historical and current contributions to the ReGenerative Renaissance. Whether you have planted trees, built community, taught permaculture, or supported land projects, your contributions deserve recognition."
                tokenInfo="Earn ReGen Game tokens + 1 RGVoice token for each verified claim"
                linkTo="/calculator"
                linkLabel="Claim Contributions"
              />
            </AnimatedSection>
          </div>
        </div>
      </section>

      {/* High Dedication */}
      <section className="py-12 md:py-20 px-4">
        <div className="max-w-4xl mx-auto">
          <AnimatedSection animation="slide-up">
            <ReadableScrim block className="max-w-2xl mx-auto mb-8">
              <div className="flex items-center justify-center gap-3 mb-3">
                <div className="h-px flex-1 bg-gradient-to-r from-transparent to-amber-400/30" />
                <h2
                  className="text-3xl md:text-5xl font-bold text-white text-center text-shadow-strong"
                  style={{ fontFamily: "var(--font-display)" }}
                >
                  High <span className="text-amber-400">Dedication</span>
                </h2>
                <div className="h-px flex-1 bg-gradient-to-l from-transparent to-amber-400/30" />
              </div>
              <p
                className="text-white/85 text-center text-lg"
                style={{ fontFamily: "var(--font-body)" }}
              >
                These paths require more time and offer more impact. Good for people who want to build, lead, or root in.
              </p>
            </ReadableScrim>
          </AnimatedSection>

          <div className="space-y-4">
            <AnimatedSection animation="slide-up" delay={100}>
              <ActionCard
                icon={Handshake}
                title="JOIN! An Existing Organization or Village"
                description="Join an existing organization in the alliance or a land project that is already underway. Bring your skills, energy, and vision to a community that is already building. Whether you are a designer, farmer, developer, teacher, healer, or builder, there is a place for you."
                tokenInfo="Earn unique tokens with the projects directly for your contributions!"
                linkTo="/map"
                linkLabel="Find Your Community"
                accentColor="text-amber-400"
                bgAccent="bg-amber-400/15"
                borderAccent="border-amber-400/20"
              />
            </AnimatedSection>

            <AnimatedSection animation="slide-up" delay={200}>
              <ActionCard
                icon={Sprout}
                title="CATALYZE! A New Organization or Village"
                description="Have a vision for a new organization or village? We have a Crowd Pooling tool that helps projects crowd pool all the resources they need to get started or grow to the next stage of their maturity! Catalyze it into existence through the ReGen Civics network."
                tokenInfo="Co-create unique tokens by copying or creating a new Game for a new project."
                linkTo="/campaigns"
                linkLabel="Crowd Pool Campaigns"
                accentColor="text-amber-400"
                bgAccent="bg-amber-400/15"
                borderAccent="border-amber-400/20"
                links={[
                  { label: "Crowd Pool Campaigns", href: "/campaigns", variant: "primary" },
                  { label: "Watch Crowd Pooling Explainer", href: "https://youtu.be/jxKR-WneJp0", isExternal: true, variant: "outline" },
                ]}
              />
            </AnimatedSection>
          </div>
        </div>
      </section>

      {/* Quest Animation */}
      <QuestAnimationVideo />

      {/* Token System */}
      <section className="py-12 md:py-20 px-4">
        <div className="max-w-4xl mx-auto">
          <AnimatedSection animation="slide-up">
            {/* Use the shared ReadableScrim so this header reads the same as
                every other text-over-image block site-wide. */}
            <ReadableScrim block className="mb-6 text-center max-w-3xl mx-auto">
              <h2
                className="text-3xl md:text-5xl font-bold text-white mb-3"
                style={{ fontFamily: "var(--font-display)" }}
              >
                <span className="text-amber-400">ReGen Game Tokens</span> + <span className="text-[#7dd87d]">RGVoice</span>
              </h2>
              <p
                className="text-white/85 text-lg"
                style={{ fontFamily: "var(--font-body)" }}
              >
                Two tokens working together: ReGen Game tokens as our in-game currency, and RGVoice tokens for governance.
              </p>
            </ReadableScrim>
            <ReadableScrim block className="max-w-lg mx-auto mb-4 text-center border border-amber-400/40">
              <p className="text-amber-300 font-bold text-base" style={{ fontFamily: "var(--font-display)" }}>
                NOTE: These are the Game's tokens, separate from $RCivics and RCVoice.
              </p>
              <p className="text-white/80 text-sm mt-2">{COOP.tokensNote}</p>
            </ReadableScrim>
          </AnimatedSection>

          <TokenSystemCollapsible />
        </div>
      </section>

      {/* MASSIVE CTA Section */}
      <section className="py-16 md:py-28 px-4">
        <div className="max-w-4xl mx-auto">
          {/* Primary CTA - Learn More at /game */}
          <AnimatedSection animation="scale-in">
            <div className="glass-panel p-8 md:p-14 text-center border-amber-400/30 mb-6">
              <Globe className="w-16 h-16 text-amber-400 mx-auto mb-6" />
              <h2
                className="text-3xl md:text-5xl lg:text-6xl font-bold text-white mb-4 text-shadow-strong"
                style={{ fontFamily: "var(--font-display)" }}
              >
                Want to Learn <span className="text-amber-400">More?</span>
              </h2>
              <p className="text-white/70 text-lg md:text-xl mb-8 max-w-2xl mx-auto safe-prose">
                Dive deep into the game mechanics, token economics, seasonal cycles, and how the Infinite Game creates real-world regenerative impact.
              </p>
              <Link href="/game">
                <Button
                  className="bg-amber-400 text-[#1a472a] hover:bg-amber-300 font-bold px-12 py-6 text-xl md:text-2xl h-auto shadow-lg shadow-amber-400/20"
                  style={{ fontFamily: "var(--font-accent)" }}
                >
                  <Globe className="w-7 h-7 mr-3" />
                  Explore the Game
                  <ArrowRight className="w-7 h-7 ml-3" />
                </Button>
              </Link>
            </div>
          </AnimatedSection>

          {/* Secondary CTA - Get Started at /quest */}
          <AnimatedSection animation="scale-in" delay={200}>
            <div className="glass-panel p-8 md:p-14 text-center border-[#7dd87d]/30">
              <Compass className="w-16 h-16 text-[#7dd87d] mx-auto mb-6" />
              <h2
                className="text-3xl md:text-5xl lg:text-6xl font-bold text-white mb-4 text-shadow-strong"
                style={{ fontFamily: "var(--font-display)" }}
              >
                Ready to <span className="text-[#7dd87d]">Start?</span>
              </h2>
              <p className="text-white/70 text-lg md:text-xl mb-8 max-w-2xl mx-auto safe-prose">
                Browse quests freely. Sign in to earn $ReGen and submit deliverables on Hypha.
              </p>
              <Link href="/quest">
                <Button
                  className="bg-[#7dd87d] text-[#1a472a] hover:bg-[#9de89d] font-bold px-12 py-6 text-xl md:text-2xl h-auto shadow-lg shadow-[#7dd87d]/20"
                  style={{ fontFamily: "var(--font-accent)" }}
                >
                  <Compass className="w-7 h-7 mr-3" />
                  Start Your Quest
                  <ArrowRight className="w-7 h-7 ml-3" />
                </Button>
              </Link>
            </div>
          </AnimatedSection>

          {/* Join Open Session */}
          <AnimatedSection animation="slide-up" delay={400}>
            <div className="text-center mt-8">
              <ReadableScrim className="mb-3 py-1 md:py-1">
                <p className="text-white/90 text-base">Not sure where to start?</p>
              </ReadableScrim>
              <div>
                <SessionsButton
                  ahead={openCall}
                  label="Join an Open Session First"
                  className="border-white/30 text-white hover:bg-white/10"
                />
              </div>
            </div>
          </AnimatedSection>
        </div>
      </section>
      <StickyThumbCta
        href="/quest"
        label="Start a Quest"
        where="play_sticky_cta"
        page="/play"
      />
    </PageBackground>
    </HeroPageLoader>
  );
}

/**
 * Progressive Onboarding Component
 * New visitors: see full landing page
 * Return visitors: see "Choose Your Path" cards with quick navigation
 * Uses localStorage to track visit count
 */
import { useState, useEffect } from 'react';
import { Link } from 'wouter';
import { ArrowRight, Users, Sprout, Handshake, Globe, ChevronDown, Scroll, MessageSquare, Zap } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { AnimatedSection } from '@/components/AnimatedSection';
import { PathCardImage } from '@/components/PathCardImage';
import { trpc } from '@/lib/trpc';
import { useAuth } from '@/_core/hooks/useAuth';
import { cdnImg, pictureSet } from "@/lib/utils";
import { COOP } from "@shared/fund";
import { SITE_TAGLINE } from "@shared/siteCopy";
import { earlyTaps, useFirstPaint, useServerFirstPaint } from "@/lib/firstPaint";
import { WordShade, SHADE_TO_EDGES } from "@/components/WordShade";
import { HOME_BLEND_RGB } from "@/lib/homeBlend";

const VISIT_KEY = 'regen_civics_visit_count';
const ONBOARDING_DISMISSED_KEY = 'regen_civics_onboarding_dismissed';

const pathCards = [
  {
    // The id stays "fund": it keys the card art and the /fund route.
    id: "fund",
    title: "The Cooperative",
    tagline: COOP.statusLabel,
    shortDesc: "Pool resources with land projects and co-own each other's projects",
    // The one disclaimer renders here, where this view describes the cooperative.
    details: `${COOP.statement} ${COOP.notAnOffer}`,
    href: "/fund",
    icon: Users,
    borderColor: "border-amber-400/40",
    glowColor: "shadow-amber-400/20",
    iconColor: "text-amber-300",
    accentColor: "#d4a574",
    image: cdnImg("https://assets.regencivics.earth/lbnKFdCSSCxSsgLa.png", 480),
    activatedImage: cdnImg("https://assets.regencivics.earth/ryfVYMtjiLnLKYwN.png", 480),
  },
  {
    id: "land",
    title: "Land Projects",
    tagline: "Evolve Your Project",
    shortDesc: "Access expertise, resources, and a global network",
    details:
      "If you steward land or run a regenerative project, ReGen Civics is your accelerator. Each season we take in a small cohort of land projects. We provide mentorship, on-the-ground community labor, and a global network of alliance partners, and we help you crowdpool what your project needs. Apply to join the next season.",
    href: "/land",
    icon: Sprout,
    borderColor: "border-[#7dd87d]/40",
    glowColor: "shadow-[#7dd87d]/20",
    iconColor: "text-[#7dd87d]",
    accentColor: "#7dd87d",
    image: cdnImg("https://assets.regencivics.earth/yqqImtZyZVyKlZyO.png", 480),
    activatedImage: cdnImg("https://assets.regencivics.earth/mgXrrAJIIHwfFWah.png", 480),
  },
  {
    id: "ally",
    title: "Alliance Partners",
    tagline: "Join the Alliance",
    shortDesc: "Support regenerative projects with your org.",
    details:
      "Service organizations, technology partners, and consultancies bring expertise to land projects in the cohort. If your work supports the regenerative movement, this is your seat at the table.",
    href: "/ally",
    icon: Handshake,
    borderColor: "border-blue-400/40",
    glowColor: "shadow-blue-400/20",
    iconColor: "text-blue-300",
    accentColor: "#7dd87d",
    image: cdnImg("https://assets.regencivics.earth/xlNRfxzajiAdMyaP.png", 480),
    activatedImage: cdnImg("https://assets.regencivics.earth/HQpqacLKyIAkXOdS.png", 480),
  },
  {
    id: "play",
    title: "ReGen Players",
    tagline: "Play the Game",
    shortDesc: "Earn tokens, complete quests, join the movement",
    details:
      "Anyone can play. The Infinite Game is a quest system that rewards real-world acts of regeneration: healing yourself, growing food, building community. Earn $ReGen tokens for completing quests, gain RGVoice to vote on how the game evolves, and connect with land projects and alliance partners doing the work in your bioregion.",
    href: "/play",
    icon: Globe,
    borderColor: "border-purple-400/40",
    glowColor: "shadow-purple-400/20",
    iconColor: "text-purple-300",
    accentColor: "#7dd87d",
    image: cdnImg("https://assets.regencivics.earth/LAizfmKwiZguwYMz.png", 480),
    activatedImage: cdnImg("https://assets.regencivics.earth/qDmGFHBsFPyCECbM.png", 480),
  },
];

/** Return visitor = visited at least once before AND hasn't dismissed onboarding. */
function readReturnVisitor(): boolean {
  try {
    const visitCount = parseInt(localStorage.getItem(VISIT_KEY) || '0', 10);
    return visitCount >= 1 && localStorage.getItem(ONBOARDING_DISMISSED_KEY) !== 'true';
  } catch {
    return false;
  }
}

export function useIsReturnVisitor(): boolean {
  // On a page the server drew (ADR-89) the greeting is already on screen, as
  // its inline script chose it (data-fp-return on <html>, same test), so read
  // it now rather than switch "Welcome" to "Welcome Back" a frame later.
  const firstPaint = useFirstPaint();
  const [isReturn, setIsReturn] = useState(() => firstPaint && readReturnVisitor());
  
  useEffect(() => {
    try {
      const visitCount = parseInt(localStorage.getItem(VISIT_KEY) || '0', 10);
      const dismissed = localStorage.getItem(ONBOARDING_DISMISSED_KEY) === 'true';
      
      // Increment visit count
      localStorage.setItem(VISIT_KEY, String(visitCount + 1));
      
      // Return visitor = visited at least once before AND hasn't dismissed onboarding
      if (visitCount >= 1 && !dismissed) {
        setIsReturn(true);
      }
    } catch {
      // localStorage not available
    }
  }, []);
  
  return isReturn;
}

function PersonalizedCards() {
  const { user } = useAuth();
  const { data: profile } = trpc.userProfiles.getMe.useQuery(undefined, {
    enabled: !!user,
    staleTime: 300_000,
  });
  const { data: investorInquiry } = trpc.investorInquiries.mine.useQuery(undefined, {
    enabled: !!user,
    staleTime: 300_000,
  });

  const hasVisitedForum =
    typeof window !== 'undefined' &&
    localStorage.getItem('regen_visited_forum') === 'true';

  // Track thumbnails that fail to load so a broken/slow image renders an
  // intentional icon placeholder instead of an empty dark rectangle that
  // reads as broken.
  const [imgError, setImgError] = useState<Record<string, boolean>>({});

  if (!user || !profile) return null;

  type PersonalCard = {
    id: string;
    title: string;
    subtitle: string;
    href: string;
    image: string;
    accentColor: string;
    icon: React.ElementType;
  };

  const cards: PersonalCard[] = [];

  const completedQuests: number[] = (() => {
    try { return JSON.parse((profile as any).questsCompleted ?? '[]') ?? []; }
    catch { return []; }
  })();

  const isInvestor = profile.path === 'investor' || !!investorInquiry;

  if (profile.path) {
    cards.push({ id: 'journey-quests', title: 'Quest Path', subtitle: 'Welcome to the quests', href: '/profile#quests', image: '/images/return-cards/journey-quests.webp', accentColor: '#7dd87d', icon: Scroll });
  }
  if (completedQuests.length > 0 && completedQuests.length < 12) {
    cards.push({ id: 'next-quest', title: 'Continue Your Quest', subtitle: `Quest ${completedQuests.length + 1} of 12 awaits`, href: '/quest', image: '/images/return-cards/next-quest.webp', accentColor: '#d4a574', icon: Scroll });
  }
  if (hasVisitedForum) {
    cards.push({ id: 'community', title: 'Back to the Forum', subtitle: 'Continue the conversation', href: '/community', image: '/images/return-cards/community.webp', accentColor: '#7dd87d', icon: MessageSquare });
  }
  if (profile.path === 'investor' && (profile as any).investorFormSubmitted) {
    // Not opportunity.webp: that art shows a fund dashboard with rising value charts.
    cards.push({ id: 'cooperative', title: 'The Cooperative', subtitle: 'Follow the cooperative design', href: '/fund', image: '/images/return-cards/schedule.webp', accentColor: '#a78bfa', icon: Users });
  }
  if (profile.path === 'land_project') {
    cards.push({ id: 'accelerator', title: 'Seasonal Accelerator', subtitle: 'Grow your project', href: '/apply', image: '/images/return-cards/accelerator.webp', accentColor: '#34d399', icon: Zap });
  }
  // (Removed the "Join a community call" card: it was reported as a dead
  // tap target on the returning-visitor home. Surface community sessions
  // through the menu / Seasons instead.)

  if (cards.length === 0) return null;

  return (
    <div className="w-full max-w-4xl mb-6">
      <p className="text-white/70 text-xs font-semibold uppercase tracking-widest mb-3 text-center">
        Pick up where you left off
      </p>
      <div className="flex flex-wrap justify-center gap-3">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <AnimatedSection key={card.id} animation="fade-in">
              <Link href={card.href}>
                <div
                  className="glass-panel p-3 w-40 md:w-48 group hover:scale-105 transition-all duration-300 cursor-pointer overflow-hidden"
                  style={{ borderColor: `${card.accentColor}33` }}
                >
                  <div
                    className="h-20 mb-2 overflow-hidden rounded-md flex items-center justify-center"
                    style={{ background: `linear-gradient(135deg, ${card.accentColor}33, ${card.accentColor}11)` }}
                  >
                    {imgError[card.id] ? (
                      <Icon className="w-7 h-7" style={{ color: card.accentColor }} />
                    ) : (
                      <img
                        {...pictureSet(card.image, { phone: "160px", computer: "192px" }, [320, 480])}
                        alt={card.title}
                        className="w-full h-full object-cover"
                        width="340"
                        height="80"
                        loading="eager"
                        decoding="async"
                        onError={() => setImgError((e) => ({ ...e, [card.id]: true }))}
                      />
                    )}
                  </div>
                  <div className="flex items-center gap-1 mb-0.5">
                    <Icon className="w-3 h-3 flex-shrink-0" style={{ color: card.accentColor }} />
                    <span className="text-white text-xs font-bold truncate" style={{ fontFamily: 'var(--font-display)' }}>
                      {card.title}
                    </span>
                  </div>
                  <p className="text-white/60 text-[10px] leading-tight">{card.subtitle}</p>
                </div>
              </Link>
            </AnimatedSection>
          );
        })}
      </div>
    </div>
  );
}

export function ProgressiveOnboarding({ onShowFullPage }: { onShowFullPage: () => void }) {
  const { user } = useAuth();
  const isReturnVisitor = useIsReturnVisitor();
  // A brand-new, logged-out visitor. They should get a real "what is this"
  // greeting, not "Welcome back" (the card selector shows to everyone, but the
  // copy must fit a first-timer).
  const isNewcomer = !user && !isReturnVisitor;
  const { data: profile } = trpc.userProfiles.getMe.useQuery(undefined, { enabled: !!user, staleTime: 300_000 });
  const { data: investorInquiry } = trpc.investorInquiries.mine.useQuery(undefined, { enabled: !!user, staleTime: 300_000 });
  const { data: myClaims } = trpc.orgClaims.mine.useQuery(undefined, { enabled: !!user, staleTime: 300_000 });
  const { data: myApplications } = trpc.applications.myApplications.useQuery(undefined, { enabled: !!user, staleTime: 300_000 });
  const { data: myCompletions } = trpc.quest.myCompletions.useQuery(undefined, { enabled: !!user, staleTime: 300_000 });

  // Track which card has its "more" panel expanded. Only one expanded at a
  // time; tapping a second card collapses the first. Expanding also flips
  // the card's image to its activated variant via PathCardImage.forceActivated.
  // A card's More tapped on the server's copy before the app loaded opens here.
  const [expandedCard, setExpandedCard] = useState<string | null>(
    () => earlyTaps('more:').at(-1) ?? null,
  );
  // The server can't see localStorage, so its copy carries both greetings and
  // its inline script shows one (ADR-89).
  const serverDraw = useServerFirstPaint();

  const userPaths = {
    fund: profile?.path === 'investor' || !!investorInquiry,
    land: profile?.path === 'land_project'
      || !!(myClaims?.some((c: any) => c.entityType === 'land_project' && c.status === 'approved'))
      || !!(myApplications?.some((a: any) => a.status === 'approved' || a.status === 'active')),
    ally: !!(myClaims?.some((c: any) => c.entityType === 'organisation' && c.status === 'approved')),
    play: !!(myCompletions && myCompletions.length > 0),
  };

  return (
    <div className="min-h-[85vh] flex flex-col items-center justify-center py-8 px-4">
      <AnimatedSection animation="fade-in">
        <div className="relative isolate text-center mb-8">
          <WordShade rgb={HOME_BLEND_RGB} className={SHADE_TO_EDGES} />
          <h1
            className="text-3xl md:text-4xl lg:text-5xl font-bold text-white mb-3 text-shadow-strong"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            {serverDraw ? (
              <>
                <span className="fp-newcomer">Welcome to <span className="text-[#7dd87d]">ReGen</span> Civics</span>
                <span className="fp-return">Welcome Back to <span className="text-[#7dd87d]">ReGen</span> Civics</span>
              </>
            ) : isNewcomer ? (
              <>Welcome to <span className="text-[#7dd87d]">ReGen</span> Civics</>
            ) : (
              <>Welcome Back to <span className="text-[#7dd87d]">ReGen</span> Civics</>
            )}
          </h1>
          <p className="text-white/80 text-base md:text-lg max-w-xl mx-auto text-shadow-subtle">
            {serverDraw ? (
              <>
                <span className="fp-newcomer">{`${SITE_TAGLINE} Pick a path to start.`}</span>
                <span className="fp-return">Where would you like to go?</span>
              </>
            ) : isNewcomer
              ? `${SITE_TAGLINE} Pick a path to start.`
              : "Where would you like to go?"}
          </p>
        </div>
      </AnimatedSection>

      {/* Personalized shortcut cards  -  shown above path cards for return visitors */}
      <PersonalizedCards />

      {/* 4 Path Cards - Mobile optimized 2x2 grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-5 max-w-4xl w-full mb-8">
        {pathCards.map((card, index) => {
          const Icon = card.icon;
          const isExpanded = expandedCard === card.id;
          return (
            <AnimatedSection key={card.id} animation="slide-up" delay={index * 80}>
              <div
                className={`relative glass-panel p-4 md:p-5 h-full transition-all duration-300 ${card.borderColor} ${card.glowColor} ${card.id === 'ally' ? 'overflow-visible' : 'overflow-hidden'}`}
              >
                {/* YOUR PATH badge */}
                {userPaths[card.id as keyof typeof userPaths] && (
                  <span className="absolute top-2 right-2 bg-[#7dd87d] text-[#0d2818] text-[9px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wide z-10">
                    Your Path
                  </span>
                )}

                {/* Tap target: image + headline + tagline navigate to the path. */}
                <Link
                  href={card.href}
                  className="block group hover:scale-[1.02] transition-transform duration-300"
                >
                  <div className="mb-4">
                    <PathCardImage
                      cardId={card.id as "fund" | "land" | "ally" | "play"}
                      image={card.image}
                      activatedImage={card.activatedImage}
                      title={card.title}
                      accentColor={card.accentColor}
                      forceActivated={isExpanded}
                    />
                  </div>

                  {/* h2, not h3: this card grid is the only content between the
                      page h1 above and the footer, so an h3 here skipped a level. */}
                  <h2
                    className="text-base md:text-lg font-bold text-white mb-1"
                    style={{ fontFamily: 'var(--font-display)', textShadow: '0 2px 8px rgba(0,0,0,1), 0 1px 3px rgba(0,0,0,0.9)' }}
                  >
                    {card.title}
                  </h2>
                  <p className="text-white/70 text-[10px] md:text-xs font-semibold uppercase tracking-wider mb-2" style={{ textShadow: '0 2px 8px rgba(0,0,0,1), 0 1px 3px rgba(0,0,0,0.9)' }}>
                    {card.tagline}
                  </p>
                  <p className="text-white/80 text-xs md:text-sm leading-relaxed hidden md:block" style={{ textShadow: '0 2px 6px rgba(0,0,0,0.9)' }}>
                    {card.shortDesc}
                  </p>
                  <div className="flex items-center text-xs md:text-sm font-semibold mt-2 md:mt-3 group-hover:gap-1 transition-all" style={{ textShadow: '0 2px 8px rgba(0,0,0,1), 0 1px 3px rgba(0,0,0,0.9)' }}>
                    <span style={{ color: card.accentColor }}>Go</span>
                    <ArrowRight className="w-3 h-3 md:w-4 md:h-4 ml-1" style={{ color: card.accentColor }} />
                  </div>
                </Link>

                {/* "More" expander reveals long-form description without
                    leaving the page. Toggling also flips the image to its
                    activated state via forceActivated above. */}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setExpandedCard(isExpanded ? null : card.id);
                  }}
                  data-fp-tap={`more:${card.id}`}
                  aria-expanded={isExpanded}
                  className="mt-3 inline-flex items-center gap-1 min-h-6 text-[10px] md:text-xs font-semibold uppercase tracking-wider text-white/80 hover:text-white transition-colors"
                  style={{ textShadow: '0 2px 6px rgba(0,0,0,0.9)' }}
                >
                  <ChevronDown
                    className={`w-3 h-3 transition-transform ${isExpanded ? "rotate-180" : ""}`}
                    style={{ color: card.accentColor }}
                  />
                  {isExpanded ? "Less" : "More"}
                </button>

                {isExpanded && (
                  <div className="mt-3 pt-3 border-t border-white/15">
                    <p className="text-white/85 text-xs md:text-sm leading-relaxed" style={{ textShadow: '0 1px 4px rgba(0,0,0,0.7)' }}>
                      {card.details}
                    </p>
                  </div>
                )}
              </div>
            </AnimatedSection>
          );
        })}
      </div>

      {/* Go to Landing Page button */}
      <AnimatedSection animation="fade-in" delay={400}>
        <Button
          variant="ghost"
          onClick={onShowFullPage}
          data-fp-tap="full-page"
          className="bg-[#0d2818]/75 border border-white/20 text-white hover:bg-[#0d2818]/90 text-sm font-medium group"
        >
          <ChevronDown className="w-4 h-4 mr-1 group-hover:translate-y-0.5 transition-transform" />
          View Full Landing Page
        </Button>
      </AnimatedSection>
    </div>
  );
}

export default ProgressiveOnboarding;

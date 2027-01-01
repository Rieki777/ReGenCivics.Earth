/**
 * Navigation Header Component
 * Restructured menu:
 * - "4 Paths" dropdown: Cooperative (/fund), Land (Projects), Ally (Alliance), Play (Players)
 * - "Play the Game" dropdown: Game Overview, Start Questing, Crowd Pool Campaigns
 *   + Map your gifts (/crowd-pooling) and Claim your contributions (/calculator)
 *   + Player Profile
 * - "Seasons + Schedule" dropdown: Seasons, Schedule
 * - Map, Team, Participate CTA
 * - "Explore + Connect" dropdown: Learn + Blog, Community Forum, social links
 */

import { lazy, Suspense, useEffect, useState, type ReactNode } from "react";
import { Link, useLocation } from "wouter";
import { ChevronDown, Menu, Users, Calendar, Layers, BookOpen, Calculator, UsersRound, User, LogIn, LogOut, RotateCw, Settings, Sparkles, Globe, Coins, Sprout, Handshake, Heart, MessageCircle, Search, Lightbulb, Wrench, TrendingUp, SlidersHorizontal, Vote, Video } from "lucide-react";
import { afterPageIdle } from "@/lib/pageIdle";
import { QuietBoundary } from "@/components/AfterPageIdle";
import { earlyTaps, tappedEarly } from "@/lib/firstPaint";
import { useEarlySearch } from "@/hooks/useEarlySearch";

import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { SeedOfLifeIcon } from "@/components/SeedOfLifeIcon";
import { FlowerOfLifeIcon } from "@/components/FlowerOfLifeIcon";
import { TreeOfLifeIcon } from "@/components/icons/TreeOfLifeIcon";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SOCIAL_LINKS } from "@/components/SocialLinks";
import { cdnImg } from "@/lib/utils";
import SmartBottomNav from "@/components/SmartBottomNav";
import MobileTabBar from "@/components/mobile/MobileTabBar";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";

// Prefetch a route chunk on hover  -  import() is cached by the module system
const prefetch = (path: string) => {
  const routes: Record<string, () => Promise<unknown>> = {
    "/fund": () => import("@/pages/Fund"),
    "/land": () => import("@/pages/Land"),
    "/ally": () => import("@/pages/Ally"),
    "/play": () => import("@/pages/Play"),
    "/opportunity": () => import("@/pages/Opportunity"),
    "/game": () => import("@/pages/Game"),
    "/quest": () => import("@/pages/Quest"),
    "/seasons": () => import("@/pages/Seasons"),
    "/schedule": () => import("@/pages/Schedule"),
    "/recordings": () => import("@/pages/Recordings"),
    "/team": () => import("@/pages/Team"),
    "/map": () => import("@/pages/Map"),
    "/blog": () => import("@/pages/Blog"),
    "/community": () => import("@/pages/Community"),
    "/apply": () => import("@/pages/Apply"),
    "/governance": () => import("@/pages/Governance"),
    "/bionomics": () => import("@/pages/Bionomics"),
    "/tokenomics": () => import("@/pages/Tokenomics"),
    "/tools": () => import("@/pages/ToolsLibrary"),
  };
  routes[path]?.();
};

// Pieces of the header nobody sees until they act: the phone menu, the
// sign-in dialog, and the notification list (signed-in only, and the one
// user of date-fns on first load). Each is its own chunk, warmed once the
// page is idle so the first tap opens at once (2026-12-17).
const loadNavDrawer = () => import("@/components/NavDrawer");
const NavDrawer = lazy(loadNavDrawer);
const loadAuthDialog = () => import("@/components/AuthDialog");
const AuthDialog = lazy(() => loadAuthDialog().then((m) => ({ default: m.AuthDialog })));
/** As wide as a member's picture and arrow, in the same place. */
const ACCOUNT_PLACE = "flex h-9 shrink-0 items-center gap-2 rounded-full px-3 text-white hover:bg-[#7dd87d]/20 transition-colors";
const accountMark = () => (
  <>
    <span className="flex w-8 h-8 items-center justify-center rounded-full bg-white/10"><User className="w-5 h-5" /></span>
    <RotateCw className="w-4 h-4" />
  </>
);
/**
 * In the account's place while the button that asks again loads, and for good
 * when it can't come, as with no signal: a link to their page, which asks too.
 */
function AccountPlace({ className, children }: { className: string; children: (words: string, short: string) => ReactNode }) {
  return <a href="/profile" className={className} aria-label="Your account">{children("", "")}</a>;
}
// Only for somebody whose answer didn't come, so it is no part of every page's first download.
const AskWhoAgain = lazy(() =>
  import("@/components/AskWhoAgain").then((m) => ({ default: m.AskWhoAgain }), () => ({ default: AccountPlace as typeof import("@/components/AskWhoAgain").AskWhoAgain })));
const NotificationBell = lazy(() => import("@/components/NotificationBell").then((m) => ({ default: m.NotificationBell })));

/** Holds the bell's place (p-2 around a 22px icon, 44px on touch) while its chunk loads. */
function BellSlot() {
  return <span aria-hidden="true" className="inline-block w-[38px] h-[38px] pointer-coarse:w-11 pointer-coarse:h-11" />;
}

/**
 * `firstPaint`: the server's copy of the header (ADR-89,
 * server/_core/hub-first-paint.tsx). It leaves out the bottom bars: the phone
 * tab bar renders through a portal, which a server cannot, and both are fixed
 * to the screen's foot, so they arrive with the app without moving anything.
 */
export default function Navigation({ firstPaint = false }: { firstPaint?: boolean } = {}) {
  const [location] = useLocation();
  // A menu tapped on the server's copy before the app loaded opens now.
  const [menuTapped] = useState(() => tappedEarly("menu"));
  const [headerMenuTapped] = useState(() => earlyTaps("nav:").at(-1));
  const [mobileMenuOpen, setMobileMenuOpen] = useState(menuTapped);
  // The drawer mounts the first time someone opens it. vaul adds a scroll
  // listener per mounted drawer that reads window.scrollY, which made the
  // browser finish its layout work inside every scroll event, on every page,
  // for a menu most visits never open (STEERING.md section 13).
  const [drawerMounted, setDrawerMounted] = useState(menuTapped);
  const { user, isAuthenticated, loading, answerUnknown, question, logout } = useAuth();
  // Once nobody knew who this is, the header keeps the room a member's bell,
  // messages and picture take, so nothing in it moves when the answer comes,
  // whichever it is.
  const [keepRoom, setKeepRoom] = useState(false);
  if (answerUnknown && !keepRoom) setKeepRoom(true);
  const [authDialogOpen, setAuthDialogOpen] = useState(false);
  // Mounted on first open and kept, so closing still animates.
  const [authDialogMounted, setAuthDialogMounted] = useState(false);

  const handleSignIn = () => {
    setAuthDialogMounted(true);
    setAuthDialogOpen(true);
  };

  useEarlySearch();

  useEffect(() => {
    afterPageIdle().then(() => {
      // The hamburger shows below lg only.
      if (window.matchMedia?.("(max-width: 1023px)").matches) loadNavDrawer().catch(() => {});
      loadAuthDialog().catch(() => {});
    });
  }, []);

  const { data: _msgUnreadData } = trpc.messages.unreadCount.useQuery(
    undefined,
    { enabled: !!user && isAuthenticated, refetchInterval: 120_000 }
  );
  const messagesUnreadCount = _msgUnreadData?.count ?? 0;

  const { data: userProfile } = trpc.userProfiles.getMe.useQuery(undefined, {
    enabled: !!user && isAuthenticated,
    staleTime: 300_000,
  });
  const avatarUrl = userProfile?.avatarUrl;

  // Convert SOCIAL_LINKS to array format for dropdown
  const socialLinks = Object.entries(SOCIAL_LINKS).map(([key, value]) => ({
    name: value.name,
    icon: value.icon,
    href: value.url,
    color: key === 'socials' ? 'text-green-400' : key === 'youtube' ? 'text-red-500' : 'text-green-500',
  }));

  // Check if current location is in 4 Paths section
  const is4PathsActive = location === '/fund' || location === '/land' || location === '/ally' || location === '/play';
  
  // Check if current location is in Play the Game section.
  // /crowd-pooling-projects 301s to /campaigns, so /campaigns is the path a
  // visitor actually lands on; the old path stays in the check harmlessly.
  const isPlayGameActive = location === '/game' || location === '/play' || location === '/calculator' || location === '/profile' || location === '/quest' || location.startsWith('/bounties') || location === '/campaigns' || location === '/crowd-pooling-projects' || location === '/crowd-pooling' || location === '/create-campaign' || location.startsWith('/campaign/') || location.startsWith('/project/') || location === '/local-food-economy' || location === '/tools' || location.startsWith('/tools/');
  
  // Check if current location is in Seasons + Schedule section
  const isSeasonsActive = location === '/seasons' || location === '/schedule' || location === '/recordings';

  // Check if current location is in Explore + Connect
  const isSocialsBlogActive = location === '/blog' || location.startsWith('/blog/') || location === '/socials' || location.startsWith('/community') || location === '/economy' || location === '/bionomics' || location === '/tokenomics' || location === '/game-mechanics';

  return (
    <>
    {/* The only one: App.tsx had another in the same place, so the second Tab
        of a visit seemed to do nothing. This one is in the server's drawn page too. */}
    <a
      href="#main-content"
      className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[10000] focus:px-4 focus:py-2 focus:bg-[#7dd87d] focus:text-[#1a472a] focus:rounded-lg focus:font-bold focus:text-sm focus:shadow-lg"
    >
      Skip to main content
    </a>
    {/* In the flow, and it goes away as the page scrolls, as people have
        always known it: while body was a scroll box its `sticky` never
        held, and the phone's sections bar is built on a header that goes
        away (MobileTableOfContents). Whether it should stay pinned is Rye's
        call. */}
    <header className="relative z-50 bg-[#1a472a]/95 backdrop-blur-sm border-b border-[#7dd87d]/20 [padding-top:env(safe-area-inset-top)]" role="banner">
      <div className="container">
        <nav className="flex items-center justify-between h-16" aria-label="Main navigation">
          {/* Logo / Brand */}
          <Link 
            href="/"
            className="flex shrink-0 items-center gap-2 text-[#7dd87d] hover:text-[#9de89d] transition-colors"
          >
            <img
              src="/icon-192.webp"
              alt="ReGen Civics"
              width="40"
              height="40"
              className="w-10 h-10 object-contain lg:hidden"
              loading="eager"
              onError={(e) => { e.currentTarget.style.display = 'none'; const span = e.currentTarget.nextElementSibling as HTMLElement; if (span) span.classList.remove('hidden', 'md:block'); }}
            />
            <span className="hidden lg:block text-lg font-bold bg-gradient-to-r from-[#d4a574] to-[#ffd700] bg-clip-text text-transparent whitespace-nowrap">
              ReGen Civics
            </span>
          </Link>

          {/* Mobile Participate Button - centered with gold glow */}
          <Button
            asChild
            className="lg:hidden shrink-0 touch-press bg-gradient-to-r from-[#d4a574] to-[#ffd700] text-[#1a472a] hover:from-[#e0b88a] hover:to-[#ffe44d] rounded-full px-3 min-[400px]:px-5 text-sm font-bold shadow-[0_0_15px_rgba(255,215,0,0.4),0_0_30px_rgba(212,165,116,0.2)] hover:shadow-[0_0_20px_rgba(255,215,0,0.6),0_0_40px_rgba(212,165,116,0.3)] transition-all"
            style={{ fontFamily: 'var(--font-accent)' }}
          >
            <Link href="/connect">
              <Sparkles className="w-5 h-5 mr-1" />
              Participate
            </Link>
          </Button>

          {/* Desktop Navigation. Full labels return at 1440. Padding stays tight
              until 1680 so the row, including Search, stays inside the
              1280px header at 1440 and 1536. */}
          <div className="hidden lg:flex items-center gap-0.5 min-[1680px]:gap-1">

            {/* The nav menus are not modal: a modal menu disables pointer events on
                <body> and marks the rest of the page aria-hidden, so opening one
                restyled every element on the page first (STEERING.md section 13). */}
            {/* 4 Paths Dropdown - NEW */}
            <DropdownMenu modal={false} defaultOpen={headerMenuTapped === "paths"}>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  data-fp-tap="nav:paths"
                  className={`flex shrink-0 items-center gap-1.5 rounded-full px-2 min-[1680px]:px-4 ${
                    is4PathsActive
                      ? 'bg-[#7dd87d] text-[#1a472a] hover:bg-[#7dd87d] hover:text-[#1a472a]'
                      : 'text-white hover:bg-[#ffd700]/20 hover:text-[#ffd700]'
                  }`}
                  style={{ fontFamily: 'var(--font-accent)' }}
                  onMouseEnter={() => { prefetch("/fund"); prefetch("/land"); prefetch("/ally"); prefetch("/play"); }}
                >
                  <SeedOfLifeIcon className="w-[22px] h-[22px]" />
                  4 Paths
                  <ChevronDown className="w-3.5 h-3.5 opacity-60" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent 
                align="center" 
                className="bg-[#1a472a] border-[#7dd87d]/30 min-w-[220px]"
              >
                <DropdownMenuItem 
                  className="text-white hover:bg-[#ffd700]/20 focus:bg-[#ffd700]/20 cursor-pointer"
                  onClick={() => window.location.href = '/fund'}
                >
                  <Users className="w-5 h-5 mr-3 text-[#ffd700]" />
                  <span style={{ fontFamily: 'var(--font-accent)' }}>Cooperative</span>
                </DropdownMenuItem>
                <DropdownMenuItem 
                  className="text-white hover:bg-[#7dd87d]/20 focus:bg-[#7dd87d]/20 cursor-pointer"
                  onClick={() => window.location.href = '/land'}
                >
                  <Sprout className="w-5 h-5 mr-3 text-[#7dd87d]" />
                  <span style={{ fontFamily: 'var(--font-accent)' }}>Land Projects</span>
                </DropdownMenuItem>
                <DropdownMenuItem 
                  className="text-white hover:bg-cyan-400/20 focus:bg-cyan-400/20 cursor-pointer"
                  onClick={() => window.location.href = '/ally'}
                >
                  <Handshake className="w-5 h-5 mr-3 text-cyan-400" />
                  <span style={{ fontFamily: 'var(--font-accent)' }}>Alliance Network</span>
                </DropdownMenuItem>
                <DropdownMenuItem 
                  className="text-white hover:bg-pink-400/20 focus:bg-pink-400/20 cursor-pointer"
                  onClick={() => window.location.href = '/play'}
                >
                  <Heart className="w-5 h-5 mr-3 text-pink-400" />
                  <span style={{ fontFamily: 'var(--font-accent)' }}>ReGen Players</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            {/* Play the Game Dropdown - ghost variant of the gold Participate CTA */}
            <DropdownMenu modal={false} defaultOpen={headerMenuTapped === "play"}>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  data-fp-tap="nav:play"
                  className={`flex shrink-0 items-center gap-1.5 rounded-full px-2 min-[1680px]:px-4 border-2 transition-all ${
                    isPlayGameActive
                      ? 'bg-[#7dd87d] text-[#1a472a] border-[#7dd87d] hover:bg-[#7dd87d] hover:text-[#1a472a]'
                      : 'text-[#ffd700] border-[#ffd700]/60 hover:bg-[#ffd700]/10 hover:text-[#ffd700] hover:border-[#ffd700] shadow-[0_0_8px_rgba(255,215,0,0.15)]'
                  }`}
                  style={{ fontFamily: 'var(--font-accent)' }}
                  onMouseEnter={() => { prefetch("/game"); prefetch("/quest"); prefetch("/play"); prefetch("/bounties"); }}
                >
                  <FlowerOfLifeIcon className="w-[22px] h-[22px]" size={22} />
                  <span className="min-[1440px]:hidden">Play</span>
                  <span className="hidden min-[1440px]:inline">Play the Game</span>
                  <ChevronDown className="w-3.5 h-3.5 opacity-60" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent 
                align="center" 
                className="bg-[#1a472a] border-[#7dd87d]/30 min-w-[220px]"
              >
                <DropdownMenuItem 
                  className="text-white hover:bg-[#7dd87d]/20 focus:bg-[#7dd87d]/20 cursor-pointer"
                  onClick={() => window.location.href = '/game'}
                >
                  <FlowerOfLifeIcon className="w-5 h-5 mr-3 text-[#7dd87d]" size={20} />
                  <span style={{ fontFamily: 'var(--font-accent)' }}>Game Overview</span>
                </DropdownMenuItem>
                <DropdownMenuItem
                  className="text-white hover:bg-[#7dd87d]/20 focus:bg-[#7dd87d]/20 cursor-pointer"
                  onClick={() => window.location.href = '/play'}
                >
                  <Heart className="w-5 h-5 mr-3 text-purple-400" />
                  <span style={{ fontFamily: 'var(--font-accent)' }}>Play</span>
                </DropdownMenuItem>
                <DropdownMenuItem
                  className="text-white hover:bg-[#7dd87d]/20 focus:bg-[#7dd87d]/20 cursor-pointer"
                  onClick={() => window.location.href = '/plays'}
                >
                  <Layers className="w-5 h-5 mr-3 text-amber-400" />
                  <span style={{ fontFamily: 'var(--font-accent)' }}>Plays</span>
                  <span className="ml-auto text-[9px] bg-[#7dd87d]/30 text-[#7dd87d] px-1.5 py-0.5 rounded-full">New</span>
                </DropdownMenuItem>
                <DropdownMenuItem
                  className="text-[#7dd87d] bg-[#7dd87d]/10 border border-[#7dd87d]/30 rounded-lg hover:bg-[#7dd87d]/20 focus:bg-[#7dd87d]/20 cursor-pointer my-1 mx-1 font-semibold"
                  onClick={() => window.location.href = '/quest'}
                >
                  <TreeOfLifeIcon size={20} className="mr-3 text-[#7dd87d]" />
                  <span style={{ fontFamily: 'var(--font-accent)' }}>Explore Quests</span>
                </DropdownMenuItem>
                <DropdownMenuItem
                  className="text-white hover:bg-[#7dd87d]/20 focus:bg-[#7dd87d]/20 cursor-pointer"
                  onClick={() => window.location.href = '/bounties'}
                >
                  <Sparkles className="w-5 h-5 mr-3 text-[#7dd87d]" />
                  <span style={{ fontFamily: 'var(--font-accent)' }}>Bounties</span>
                </DropdownMenuItem>
                <DropdownMenuItem
                  className="text-white hover:bg-[#7dd87d]/20 focus:bg-[#7dd87d]/20 cursor-pointer"
                  onClick={() => window.location.href = '/campaigns'}
                >
                  <UsersRound className="w-5 h-5 mr-3 text-blue-400" />
                  <span style={{ fontFamily: 'var(--font-accent)' }}>Crowd Pool Campaigns</span>
                </DropdownMenuItem>
                <DropdownMenuItem
                  className="text-white hover:bg-[#7dd87d]/20 focus:bg-[#7dd87d]/20 cursor-pointer"
                  onClick={() => window.location.href = '/tools'}
                >
                  <Wrench className="w-5 h-5 mr-3 text-amber-400" />
                  <span style={{ fontFamily: 'var(--font-accent)' }}>Tools Library</span>
                  <span className="ml-auto text-[9px] bg-[#7dd87d]/30 text-[#7dd87d] px-1.5 py-0.5 rounded-full">New</span>
                </DropdownMenuItem>
                <DropdownMenuItem
                  className="text-white hover:bg-[#7dd87d]/20 focus:bg-[#7dd87d]/20 cursor-pointer"
                  onClick={() => window.location.href = '/bionomics#local-food-economies'}
                >
                  <Sprout className="w-5 h-5 mr-3 text-green-400" />
                  <span style={{ fontFamily: 'var(--font-accent)' }}>Local Food Economy</span>
                </DropdownMenuItem>
                <DropdownMenuSeparator className="bg-[#7dd87d]/20" />
                <DropdownMenuItem
                  className="text-white hover:bg-[#7dd87d]/20 focus:bg-[#7dd87d]/20 cursor-pointer"
                  onClick={() => window.location.href = '/crowd-pooling'}
                >
                  <Calculator className="w-5 h-5 mr-3 text-green-400" />
                  <span style={{ fontFamily: 'var(--font-accent)' }}>Map your gifts</span>
                </DropdownMenuItem>
                <DropdownMenuItem 
                  className="text-white hover:bg-[#7dd87d]/20 focus:bg-[#7dd87d]/20 cursor-pointer"
                  onClick={() => window.location.href = '/calculator'}
                >
                  <Calculator className="w-5 h-5 mr-3 text-amber-400" />
                  <span style={{ fontFamily: 'var(--font-accent)' }}>Claim your contributions</span>
                </DropdownMenuItem>
                <DropdownMenuSeparator className="bg-[#7dd87d]/20" />
                <DropdownMenuItem
                  className="text-white hover:bg-[#7dd87d]/20 focus:bg-[#7dd87d]/20 cursor-pointer"
                  onClick={() => window.location.href = '/regen-games'}
                >
                  <span className="text-lg mr-3">🏅</span>
                  <span style={{ fontFamily: 'var(--font-accent)' }}>The ReGen Games</span>
                  <span className="ml-auto text-[9px] bg-[#d4a574]/30 text-[#d4a574] px-1.5 py-0.5 rounded-full">Soon</span>
                </DropdownMenuItem>
                <DropdownMenuItem
                  className="text-white hover:bg-[#7dd87d]/20 focus:bg-[#7dd87d]/20 cursor-pointer"
                  onClick={() => window.location.href = '/custom-games'}
                >
                  <span className="text-lg mr-3">🗺️</span>
                  <span style={{ fontFamily: 'var(--font-accent)' }}>Custom Land Games</span>
                </DropdownMenuItem>
                <DropdownMenuItem
                  className="text-white hover:bg-[#7dd87d]/20 focus:bg-[#7dd87d]/20 cursor-pointer"
                  onClick={() => window.location.href = '/village-os'}
                >
                  <span className="text-lg mr-3">🏡</span>
                  <span style={{ fontFamily: 'var(--font-accent)' }}>Village OS, the open code</span>
                </DropdownMenuItem>
                <DropdownMenuSeparator className="bg-[#7dd87d]/20" />
                <DropdownMenuItem
                  className="text-white hover:bg-[#7dd87d]/20 focus:bg-[#7dd87d]/20 cursor-pointer"
                  onClick={() => window.location.href = '/profile'}
                >
                  <User className="w-5 h-5 mr-3 text-purple-400" />
                  <span style={{ fontFamily: 'var(--font-accent)' }}>Player Profile</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            {/* Seasons + Schedule. Folded into Explore below 1440 so the bar fits. */}
            <div className="hidden min-[1440px]:block">
            <DropdownMenu modal={false} defaultOpen={headerMenuTapped === "seasons"}>
              <DropdownMenuTrigger asChild>
                <Button 
                  variant="ghost" 
                  data-fp-tap="nav:seasons"
                  className={`flex shrink-0 items-center gap-1.5 rounded-full px-2 min-[1680px]:px-4 ${
                    isSeasonsActive
                      ? 'bg-[#7dd87d] text-[#1a472a] hover:bg-[#7dd87d] hover:text-[#1a472a]' 
                      : 'text-white hover:bg-[#ffd700]/20 hover:text-[#ffd700]'
                  }`}
                  style={{ fontFamily: 'var(--font-accent)' }}
                >
                  <Layers className="w-[22px] h-[22px]" />
                  Seasons + Schedule
                  <ChevronDown className="w-3.5 h-3.5 opacity-60" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent 
                align="center" 
                className="bg-[#1a472a] border-[#7dd87d]/30 min-w-[200px]"
              >
                <DropdownMenuItem 
                  className="text-white hover:bg-[#7dd87d]/20 focus:bg-[#7dd87d]/20 cursor-pointer"
                  onClick={() => window.location.href = '/seasons'}
                >
                  <Layers className="w-5 h-5 mr-3 text-[#7dd87d]" />
                  <span style={{ fontFamily: 'var(--font-accent)' }}>Seasons</span>
                </DropdownMenuItem>
                <DropdownMenuItem 
                  className="text-white hover:bg-[#7dd87d]/20 focus:bg-[#7dd87d]/20 cursor-pointer"
                  onClick={() => window.location.href = '/schedule'}
                >
                  <Calendar className="w-5 h-5 mr-3 text-amber-400" />
                  <span style={{ fontFamily: 'var(--font-accent)' }}>Schedule</span>
                </DropdownMenuItem>
                <DropdownMenuItem
                  className="text-white hover:bg-[#7dd87d]/20 focus:bg-[#7dd87d]/20 cursor-pointer"
                  onClick={() => window.location.href = '/recordings'}
                >
                  <Video className="w-5 h-5 mr-3 text-[#7dd87d]" />
                  <span style={{ fontFamily: 'var(--font-accent)' }}>Recordings</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            </div>

            {/* Global Map Link. In the Explore menu below 1440. */}
            <Link 
              href="/map"
              className={`hidden min-[1440px]:flex shrink-0 items-center gap-2 px-2 min-[1680px]:px-4 py-2 rounded-full transition-all ${
                location === '/map' 
                  ? 'bg-[#7dd87d] text-[#1a472a]' 
                  : 'text-white hover:bg-[#ffd700]/20 hover:text-[#ffd700]'
              }`}
              style={{ fontFamily: 'var(--font-accent)' }}
            >
              <Globe className="w-[22px] h-[22px]" />
              Map
            </Link>

            {/* Team Link */}
            <Link
              href="/team"
              className={`hidden min-[1440px]:flex shrink-0 items-center gap-2 px-2 min-[1680px]:px-4 py-2 rounded-full transition-all ${
                location === '/team'
                  ? 'bg-[#7dd87d] text-[#1a472a]'
                  : 'text-white hover:bg-[#ffd700]/20 hover:text-[#ffd700]'
              }`}
              style={{ fontFamily: 'var(--font-accent)' }}
            >
              <Users className="w-[22px] h-[22px]" />
              Team
            </Link>

            {/* Desktop Participate CTA with gold glow */}
            <Button
              asChild
              className="touch-press shrink-0 bg-gradient-to-r from-[#d4a574] to-[#ffd700] text-[#1a472a] hover:from-[#e0b88a] hover:to-[#ffe44d] rounded-full px-3 min-[1680px]:px-5 font-bold shadow-[0_0_15px_rgba(255,215,0,0.4),0_0_30px_rgba(212,165,116,0.2)] hover:shadow-[0_0_20px_rgba(255,215,0,0.6),0_0_40px_rgba(212,165,116,0.3)] transition-all"
              style={{ fontFamily: 'var(--font-accent)' }}
            >
              <Link href="/connect">
                <Sparkles className="w-5 h-5 mr-1" />
                Participate
              </Link>
            </Button>

            {/* Explore + Connect Dropdown */}
            <DropdownMenu modal={false} defaultOpen={headerMenuTapped === "explore"}>
              <DropdownMenuTrigger asChild>
                <Button 
                  variant="ghost" 
                  data-fp-tap="nav:explore"
                  className={`flex shrink-0 items-center gap-1.5 rounded-full px-2 min-[1680px]:px-4 ${
                    isSocialsBlogActive
                      ? 'bg-[#7dd87d] text-[#1a472a] hover:bg-[#7dd87d] hover:text-[#1a472a]' 
                      : 'text-white hover:bg-[#ffd700]/20 hover:text-[#ffd700]'
                  }`}
                  style={{ fontFamily: 'var(--font-accent)' }}
                >
                  <Users className="w-[22px] h-[22px]" />
                  <span className="min-[1440px]:hidden">Explore</span>
                  <span className="hidden min-[1440px]:inline">Explore + Connect</span>
                  <ChevronDown className="w-3.5 h-3.5 opacity-60" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent 
                align="end" 
                className="bg-[#1a472a] border-[#7dd87d]/30 min-w-[200px]"
              >
                <div className="min-[1440px]:hidden">
                  <DropdownMenuItem
                    className="text-white hover:bg-[#7dd87d]/20 focus:bg-[#7dd87d]/20 cursor-pointer"
                    onClick={() => window.location.href = '/seasons'}
                  >
                    <Layers className="w-5 h-5 mr-3 text-[#7dd87d]" />
                    <span style={{ fontFamily: 'var(--font-accent)' }}>Seasons</span>
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    className="text-white hover:bg-[#7dd87d]/20 focus:bg-[#7dd87d]/20 cursor-pointer"
                    onClick={() => window.location.href = '/schedule'}
                  >
                    <Calendar className="w-5 h-5 mr-3 text-amber-400" />
                    <span style={{ fontFamily: 'var(--font-accent)' }}>Schedule</span>
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    className="text-white hover:bg-[#7dd87d]/20 focus:bg-[#7dd87d]/20 cursor-pointer"
                    onClick={() => window.location.href = '/recordings'}
                  >
                    <Video className="w-5 h-5 mr-3 text-[#7dd87d]" />
                    <span style={{ fontFamily: 'var(--font-accent)' }}>Recordings</span>
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    className="text-white hover:bg-[#7dd87d]/20 focus:bg-[#7dd87d]/20 cursor-pointer"
                    onClick={() => window.location.href = '/map'}
                  >
                    <Globe className="w-5 h-5 mr-3 text-[#7dd87d]" />
                    <span style={{ fontFamily: 'var(--font-accent)' }}>Map</span>
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    className="text-white hover:bg-[#7dd87d]/20 focus:bg-[#7dd87d]/20 cursor-pointer"
                    onClick={() => window.location.href = '/team'}
                  >
                    <Users className="w-5 h-5 mr-3 text-white" />
                    <span style={{ fontFamily: 'var(--font-accent)' }}>Team</span>
                  </DropdownMenuItem>
                  <DropdownMenuSeparator className="bg-[#7dd87d]/20" />
                </div>
                <DropdownMenuItem 
                  className="text-white hover:bg-[#7dd87d]/20 focus:bg-[#7dd87d]/20 cursor-pointer"
                  onClick={() => window.location.href = '/blog'}
                >
                  <BookOpen className="w-5 h-5 mr-3 text-amber-400" />
                  <span style={{ fontFamily: 'var(--font-accent)' }}>Learn + Blog</span>
                </DropdownMenuItem>
                <DropdownMenuItem
                  className="text-white hover:bg-[#7dd87d]/20 focus:bg-[#7dd87d]/20 cursor-pointer"
                  onClick={() => window.location.href = '/community'}
                >
                  <MessageCircle className="w-5 h-5 mr-3 text-[#7dd87d]" />
                  <span style={{ fontFamily: 'var(--font-accent)' }}>Community Forum</span>
                </DropdownMenuItem>
                <DropdownMenuSeparator className="bg-[#7dd87d]/20" />
                <div className="px-2 pt-2 pb-1 flex items-center gap-2">
                  <svg viewBox="0 0 24 24" className="w-4 h-4 flex-shrink-0">
                    <circle cx="12" cy="12" r="11" fill="#0d2818" stroke="#7dd87d" strokeWidth="0.6" />
                    <path d="M12 1 a11 11 0 0 1 0 22 a5.5 5.5 0 0 1 0 -11 a5.5 5.5 0 0 0 0 -11 z" fill="#d4a574" />
                    <circle cx="12" cy="6.5" r="1.4" fill="#0d2818" />
                    <circle cx="12" cy="17.5" r="1.4" fill="#7dd87d" />
                  </svg>
                  <span className="text-[10px] uppercase tracking-wider text-white/70" style={{ fontFamily: 'var(--font-accent)' }}>
                    The Two Sides of the Bridge
                  </span>
                </div>
                <DropdownMenuItem
                  className="text-white hover:bg-[#7dd87d]/20 focus:bg-[#7dd87d]/20 cursor-pointer"
                  onClick={() => window.location.href = '/tokenomics'}
                >
                  <Coins className="w-5 h-5 mr-3 text-[#d4a574]" />
                  <span style={{ fontFamily: 'var(--font-accent)' }}>Tokenomics</span>
                </DropdownMenuItem>
                <DropdownMenuItem
                  className="text-white hover:bg-[#7dd87d]/20 focus:bg-[#7dd87d]/20 cursor-pointer"
                  onClick={() => window.location.href = '/bionomics'}
                >
                  <TrendingUp className="w-5 h-5 mr-3 text-[#7dd87d]" />
                  <span style={{ fontFamily: 'var(--font-accent)' }}>Bionomics <span className="text-white/65 text-xs ml-1">(the Game)</span></span>
                </DropdownMenuItem>
                <DropdownMenuSeparator className="bg-[#7dd87d]/20" />
                <DropdownMenuItem
                  className="text-white hover:bg-[#7dd87d]/20 focus:bg-[#7dd87d]/20 cursor-pointer"
                  onClick={() => window.location.href = '/game-mechanics'}
                >
                  <SlidersHorizontal className="w-5 h-5 mr-3 text-[#7dd87d]" />
                  <span style={{ fontFamily: 'var(--font-accent)' }}>Game Mechanics</span>
                </DropdownMenuItem>
                <DropdownMenuItem
                  className="text-white hover:bg-[#7dd87d]/20 focus:bg-[#7dd87d]/20 cursor-pointer"
                  onClick={() => window.location.href = '/governance'}
                >
                  <Globe className="w-5 h-5 mr-3 text-[#4a9f9f]" />
                  <span style={{ fontFamily: 'var(--font-accent)' }}>Governance</span>
                </DropdownMenuItem>
                <DropdownMenuItem
                  className="text-white hover:bg-[#7dd87d]/20 focus:bg-[#7dd87d]/20 cursor-pointer"
                  onClick={() => window.location.href = '/assembly'}
                >
                  <Vote className="w-5 h-5 mr-3 text-[#7dd87d]" />
                  <span style={{ fontFamily: 'var(--font-accent)' }}>Assembly</span>
                </DropdownMenuItem>
                <DropdownMenuItem
                  className="text-white hover:bg-[#7dd87d]/20 focus:bg-[#7dd87d]/20 cursor-pointer"
                  onClick={() => window.location.href = '/glossary'}
                >
                  <BookOpen className="w-5 h-5 mr-3 text-[#7dd87d]" />
                  <span style={{ fontFamily: 'var(--font-accent)' }}>Glossary</span>
                </DropdownMenuItem>
                <DropdownMenuItem
                  className="text-white hover:bg-[#7dd87d]/20 focus:bg-[#7dd87d]/20 cursor-pointer"
                  onClick={() => window.location.href = '/features'}
                >
                  <Lightbulb className="w-5 h-5 mr-3 text-amber-400" />
                  <span style={{ fontFamily: 'var(--font-accent)' }}>Suggest or Report</span>
                </DropdownMenuItem>
                <DropdownMenuSeparator className="bg-[#7dd87d]/20" />
                {socialLinks.map((social) => (
                  <DropdownMenuItem
                    key={social.name}
                    className="text-white hover:bg-[#7dd87d]/20 focus:bg-[#7dd87d]/20 cursor-pointer"
                    onClick={() => window.open(social.href, '_blank')}
                  >
                    <social.icon className={`w-5 h-5 mr-3 ${social.color}`} />
                    <span style={{ fontFamily: 'var(--font-accent)' }}>{social.name}</span>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>



            {/* Language Switcher */}
            <LanguageSwitcher compact />

            {/* Who this is. The box has no shape of its own unless it keeps room. */}
            <div className={keepRoom ? "flex items-center justify-end gap-0.5 min-[1680px]:gap-1 min-w-[158px] min-[1680px]:min-w-[162px] pointer-coarse:min-w-[172px] min-[1680px]:pointer-coarse:min-w-[176px]" : "contents"}>
            {/* Notification Bell */}
            {isAuthenticated && user && <QuietBoundary><Suspense fallback={<BellSlot />}><NotificationBell /></Suspense></QuietBoundary>}

            {/* Messages icon */}
            {isAuthenticated && user && (
              <Link
                href="/messages"
                className="p-2 rounded-lg hover:bg-white/10 transition-colors relative inline-flex items-center justify-center"
                aria-label={messagesUnreadCount > 0 ? `Messages, ${messagesUnreadCount} unread` : 'Messages'}
              >
                <MessageCircle className="w-5 h-5 text-white" />
                {messagesUnreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 bg-[#7dd87d] text-[#1a472a] text-xs w-4 h-4 rounded-full flex items-center justify-center font-bold">
                    {messagesUnreadCount > 9 ? '9+' : messagesUnreadCount}
                  </span>
                )}
              </Link>
            )}

            {/* Sign In / User Dropdown */}
            {loading ? (
              <div className="w-8 h-8 rounded-full bg-[#7dd87d]/20 animate-pulse" />
            ) : isAuthenticated && user ? (
              <DropdownMenu modal={false}>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    className="flex items-center gap-2 text-white hover:bg-[#7dd87d]/20 hover:text-white rounded-full px-3"
                    aria-label="Your profile"
                  >
                    {avatarUrl ? (
                      <img
                        src={cdnImg(avatarUrl, 64)}
                        alt={user.name || 'Profile'}
                        className="w-8 h-8 rounded-full object-cover"
                        onError={(e) => {
                          const el = e.currentTarget;
                          el.style.display = 'none';
                          el.nextElementSibling?.classList.remove('hidden');
                        }}
                      />
                    ) : null}
                    <div className={`w-8 h-8 rounded-full bg-[#7dd87d] flex items-center justify-center text-[#1a472a] font-bold text-sm ${avatarUrl ? 'hidden' : ''}`}>
                      {user.name?.charAt(0).toUpperCase() || 'U'}
                    </div>
                    <ChevronDown className="w-3.5 h-3.5 opacity-60" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent 
                  align="end" 
                  className="bg-[#1a472a] border-[#7dd87d]/30 min-w-[200px]"
                >
                  <div className="px-3 py-2 border-b border-[#7dd87d]/20">
                    <p className="text-white font-medium text-sm">{user.name}</p>
                    <p className="text-white/60 text-xs truncate">{user.openId}</p>
                  </div>
                  <DropdownMenuItem 
                    className="text-white hover:bg-[#7dd87d]/20 focus:bg-[#7dd87d]/20 cursor-pointer"
                    onClick={() => window.location.href = '/profile'}
                  >
                    <User className="w-5 h-5 mr-3 text-[#7dd87d]" />
                    <span style={{ fontFamily: 'var(--font-accent)' }}>My Profile</span>
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    className="text-white hover:bg-[#7dd87d]/20 focus:bg-[#7dd87d]/20 cursor-pointer"
                    onClick={() => window.location.href = '/profile?tab=quests'}
                  >
                    <BookOpen className="w-5 h-5 mr-3 text-[#7dd87d]" />
                    <span style={{ fontFamily: 'var(--font-accent)' }}>Personal Quests</span>
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    className="text-white hover:bg-[#7dd87d]/20 focus:bg-[#7dd87d]/20 cursor-pointer"
                    onClick={() => window.location.href = '/profile?tab=contributions'}
                  >
                    <Calculator className="w-5 h-5 mr-3 text-amber-400" />
                    <span style={{ fontFamily: 'var(--font-accent)' }}>My Contributions</span>
                  </DropdownMenuItem>
                  {(user.role === 'admin' || user.role === 'superadmin') && (
                    <DropdownMenuItem 
                      className="text-white hover:bg-[#7dd87d]/20 focus:bg-[#7dd87d]/20 cursor-pointer"
                      onClick={() => window.location.href = '/admin'}
                    >
                      <Settings className="w-5 h-5 mr-3 text-purple-400" />
                      <span style={{ fontFamily: 'var(--font-accent)' }}>Admin Panel</span>
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem 
                    className="text-red-400 hover:bg-red-500/20 focus:bg-red-500/20 cursor-pointer"
                    onClick={() => logout()}
                  >
                    <LogOut className="w-5 h-5 mr-3" />
                    <span style={{ fontFamily: 'var(--font-accent)' }}>Sign Out</span>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            ) : answerUnknown ? (
              <Suspense fallback={<AccountPlace className={ACCOUNT_PLACE}>{accountMark}</AccountPlace>}>
                <AskWhoAgain question={question} className={ACCOUNT_PLACE}>{accountMark}</AskWhoAgain>
              </Suspense>
            ) : (
              <Button 
                variant="ghost" 
                className="flex shrink-0 items-center gap-2 bg-[#7dd87d] text-[#1a472a] hover:bg-[#9de89d] hover:text-[#1a472a] rounded-full px-3 min-[1680px]:px-4"
                style={{ fontFamily: 'var(--font-accent)' }}
                onClick={handleSignIn}
              >
                <LogIn className="w-[22px] h-[22px]" />
                Sign In
              </Button>
            )}
            </div>
          </div>

          {/* Cmd+K Search  -  mobile & desktop */}
          <button
            onClick={() => {
              window.dispatchEvent(new CustomEvent("open-command-palette"));
            }}
            data-fp-tap="search"
            className="shrink-0 p-2 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full text-white/60 hover:text-white hover:bg-white/10 transition-colors"
            aria-label="Search (Ctrl+K)"
          >
            <Search className="w-[22px] h-[22px]" />
          </button>

          {/* Mobile-only quick actions: Messages + Notifications.
              Both gated on auth so signed-out users don't see chrome that
              implies an account exists. The Messages icon links to
              /messages and shows an unread badge from the existing
              messagesUnreadCount query. NotificationBell is the same
              component used desktop-side. */}
          {isAuthenticated && (
            <>
              <Link
                href="/messages"
                className="lg:hidden relative p-2 min-h-[44px] min-w-[44px] flex items-center justify-center text-white/80 hover:text-white"
                aria-label={messagesUnreadCount > 0 ? `Messages, ${messagesUnreadCount} unread` : "Messages"}
              >
                <MessageCircle className="w-5 h-5" />
                {messagesUnreadCount > 0 && (
                  <span
                    className="absolute top-1.5 right-1 min-w-[16px] h-4 px-1 rounded-full bg-[#7dd87d] text-[#0d2818] text-[10px] font-bold flex items-center justify-center"
                    aria-hidden="true"
                  >
                    {messagesUnreadCount > 9 ? "9+" : messagesUnreadCount}
                  </span>
                )}
              </Link>
              <div className="lg:hidden">
                <QuietBoundary><Suspense fallback={<BellSlot />}><NotificationBell /></Suspense></QuietBoundary>
              </div>
            </>
          )}

          {/* Their places on a phone, while nobody knows and after: 44px each,
              and the first thing to give way when the words of the header run
              wider, in another font or on a narrow screen. With a fixed width
              they pushed the page 7px past the screen (2027-01-01). */}
          {keepRoom && !isAuthenticated && (
            <>
              <span aria-hidden="true" className="lg:hidden min-w-0 shrink basis-11" />
              <span aria-hidden="true" className="lg:hidden min-w-0 shrink basis-11" />
            </>
          )}

          {/* Mobile Menu Button */}
          <button
            className="lg:hidden shrink-0 text-white p-2 min-h-[44px] min-w-[44px] flex items-center justify-center"
            onClick={() => { setDrawerMounted(true); setMobileMenuOpen(true); }}
            data-fp-tap="menu"
            aria-label={mobileMenuOpen ? "Close menu" : "Open menu"}
            aria-expanded={mobileMenuOpen}
            aria-controls="mobile-nav-drawer"
          >
            <Menu className="w-6 h-6" />
          </button>
        </nav>
      </div>

      {/* Mobile Drawer  -  slides in from right */}
      {drawerMounted && (
        <QuietBoundary>
        <Suspense fallback={null}>
          <NavDrawer
            open={mobileMenuOpen}
            onOpenChange={setMobileMenuOpen}
            onSignIn={handleSignIn}
            is4PathsActive={is4PathsActive}
            isPlayGameActive={isPlayGameActive}
            isSeasonsActive={isSeasonsActive}
            isSocialsBlogActive={isSocialsBlogActive}
          />
        </Suspense>
        </QuietBoundary>
      )}

      {authDialogMounted && (
        <QuietBoundary>
          <Suspense fallback={null}>
            <AuthDialog
              open={authDialogOpen}
              onOpenChange={setAuthDialogOpen}
              onLogin={() => setAuthDialogOpen(false)}
            />
          </Suspense>
        </QuietBoundary>
      )}
    </header>

      {/* Mobile bottom nav: 5-slot tab bar (Home, Quests, Community, Profile, More) */}
      {!firstPaint && <MobileTabBar />}
      {/* Desktop keeps the legacy adaptive bottom nav with music + tool panel */}
      {!firstPaint && (
        <div className="hidden md:block">
          <SmartBottomNav />
        </div>
      )}
    </>
  );
}
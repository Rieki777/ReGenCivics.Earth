/**
 * The phone menu that slides in from the right (Navigation's hamburger).
 * Its own chunk: most visits never open it, and with vaul it was about a
 * sixth of the JavaScript every page loaded before it could paint. Navigation
 * mounts it the first time someone opens the menu and keeps it mounted, so
 * the section toggles below keep their state between openings.
 */
import { useState } from "react";
import { Link, useLocation } from "wouter";
import { BookOpen, Calculator, Calendar, ChevronDown, ChevronUp, Coins, Globe, Handshake, Heart, Layers, LogIn, LogOut, MessageCircle, Settings, SlidersHorizontal, Sparkles, Sprout, TrendingUp, User, Users, UsersRound, Video, Vote, Wrench, X } from "lucide-react";
import { Drawer } from "vaul";
import { useAuth } from "@/_core/hooks/useAuth";
import { AskWhoAgain } from "@/components/AskWhoAgain";
import { trpc } from "@/lib/trpc";
import { SeedOfLifeIcon } from "@/components/SeedOfLifeIcon";
import { FlowerOfLifeIcon } from "@/components/FlowerOfLifeIcon";
import { TreeOfLifeIcon } from "@/components/icons/TreeOfLifeIcon";
import { SOCIAL_LINKS } from "@/components/SocialLinks";
import { cdnImg } from "@/lib/utils";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { useGiveFocusBack } from "@/hooks/useGiveFocusBack";

export type NavDrawerProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSignIn: () => void;
  is4PathsActive: boolean;
  isPlayGameActive: boolean;
  isSeasonsActive: boolean;
  isSocialsBlogActive: boolean;
};

export default function NavDrawer({
  open: mobileMenuOpen,
  onOpenChange: setMobileMenuOpen,
  onSignIn: handleSignIn,
  is4PathsActive,
  isPlayGameActive,
  isSeasonsActive,
  isSocialsBlogActive,
}: NavDrawerProps) {
  const [location] = useLocation();
  const [mobile4PathsOpen, setMobile4PathsOpen] = useState(false);
  const [mobilePlayGameOpen, setMobilePlayGameOpen] = useState(false);
  const [mobileSeasonsOpen, setMobileSeasonsOpen] = useState(false);
  const [mobileSocialsOpen, setMobileSocialsOpen] = useState(false);
  const { user, isAuthenticated, loading, answerUnknown, question, logout } = useAuth();
  const focus = useGiveFocusBack();
  // Same query and options as Navigation, so this reads its cached answer.
  const { data: userProfile } = trpc.userProfiles.getMe.useQuery(undefined, {
    enabled: !!user && isAuthenticated,
    staleTime: 300_000,
  });
  const avatarUrl = userProfile?.avatarUrl;
  const socialLinks = Object.entries(SOCIAL_LINKS).map(([key, value]) => ({
    name: value.name,
    icon: value.icon,
    href: value.url,
    color: key === 'socials' ? 'text-green-400' : key === 'youtube' ? 'text-red-500' : 'text-green-500',
  }));

  return (
    <Drawer.Root open={mobileMenuOpen} onOpenChange={setMobileMenuOpen} direction="right">
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 bg-black/50 z-[60] lg:hidden" />
        <Drawer.Content
          id="mobile-nav-drawer"
          className="fixed inset-y-0 right-0 z-[70] w-[min(85vw,320px)] bg-[#0d2818] border-l border-[#7dd87d]/20 flex flex-col overflow-x-hidden overflow-y-hidden lg:hidden focus:outline-none"
          style={{ touchAction: "pan-y", overscrollBehavior: "contain" }}
          aria-label="Mobile navigation"
          aria-modal="true"
          // vaul leaves focus on the hamburger, outside the menu, so Tab went on
          // through the page behind it.
          onOpenAutoFocus={(e) => {
            focus.remember();
            (e.target as HTMLElement).querySelector("button")?.focus({ preventScroll: true });
          }}
          onCloseAutoFocus={focus.giveBack}
        >
          {/* Drawer header */}
          <div className="flex items-center justify-between px-4 py-4 border-b border-[#7dd87d]/20 bg-[#1a472a]">
            <span className="text-[#7dd87d] font-bold text-sm" style={{ fontFamily: 'var(--font-display)' }}>
              ReGen Civics
            </span>
            <button
              onClick={() => setMobileMenuOpen(false)}
              className="text-white/60 hover:text-white p-2.5 -mr-1 transition-colors min-w-[44px] min-h-[44px] flex items-center justify-center"
              aria-label="Close menu"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Scrollable content */}
          <div
            className="flex-1 overflow-y-auto overflow-x-hidden"
            style={{ touchAction: "pan-y", overscrollBehavior: "contain" }}
          >
          <div className="flex flex-col gap-1 p-3">


            {/* 4 Paths Dropdown - Mobile */}
            <div className="flex flex-col">
              <button
                onClick={() => setMobile4PathsOpen(!mobile4PathsOpen)}
                className={`flex items-center justify-between px-4 py-3 rounded-xl transition-all ${
                  is4PathsActive
                    ? 'bg-[#7dd87d] text-[#1a472a]' 
                    : 'text-white hover:bg-[#7dd87d]/20'
                }`}
                style={{ fontFamily: 'var(--font-accent)' }}
              >
                <div className="flex items-center gap-2">
                  <SeedOfLifeIcon className="w-5 h-5" />
                  4 Paths
                </div>
                {mobile4PathsOpen ? <ChevronUp className="w-5 h-5" /> : <ChevronDown className="w-5 h-5" />}
              </button>
              
              {mobile4PathsOpen && (
                <div className="flex flex-col gap-1 mt-1">
                  <Link 
                    href="/fund"
                    className={`flex items-center gap-2 px-4 py-3 pl-10 rounded-xl transition-all ${
                      location === '/fund' 
                        ? 'bg-[#ffd700] text-[#1a472a]' 
                        : 'text-white/70 hover:bg-[#ffd700]/20 hover:text-white'
                    }`}
                    style={{ fontFamily: 'var(--font-accent)' }}
                    onClick={() => setMobileMenuOpen(false)}
                  >
                    <Users className="w-4 h-4 text-[#ffd700]" />
                    Cooperative
                  </Link>
                  <Link 
                    href="/land"
                    className={`flex items-center gap-2 px-4 py-3 pl-10 rounded-xl transition-all ${
                      location === '/land' 
                        ? 'bg-[#7dd87d] text-[#1a472a]' 
                        : 'text-white/70 hover:bg-[#7dd87d]/20 hover:text-white'
                    }`}
                    style={{ fontFamily: 'var(--font-accent)' }}
                    onClick={() => setMobileMenuOpen(false)}
                  >
                    <Sprout className="w-4 h-4 text-[#7dd87d]" />
                    Land Projects
                  </Link>
                  <Link 
                    href="/ally"
                    className={`flex items-center gap-2 px-4 py-3 pl-10 rounded-xl transition-all ${
                      location === '/ally' 
                        ? 'bg-cyan-400 text-[#1a472a]' 
                        : 'text-white/70 hover:bg-cyan-400/20 hover:text-white'
                    }`}
                    style={{ fontFamily: 'var(--font-accent)' }}
                    onClick={() => setMobileMenuOpen(false)}
                  >
                    <Handshake className="w-4 h-4 text-cyan-400" />
                    Alliance Network
                  </Link>
                  <Link 
                    href="/play"
                    className={`flex items-center gap-2 px-4 py-3 pl-10 rounded-xl transition-all ${
                      location === '/play' 
                        ? 'bg-pink-400 text-[#1a472a]' 
                        : 'text-white/70 hover:bg-pink-400/20 hover:text-white'
                    }`}
                    style={{ fontFamily: 'var(--font-accent)' }}
                    onClick={() => setMobileMenuOpen(false)}
                  >
                    <Heart className="w-4 h-4 text-pink-400" />
                    ReGen Players
                  </Link>
                </div>
              )}
            </div>

            {/* Play the Game Dropdown - Mobile */}
            <div className="flex flex-col">
              <button
                onClick={() => setMobilePlayGameOpen(!mobilePlayGameOpen)}
                className={`flex items-center justify-between px-4 py-3 rounded-xl transition-all ${
                  isPlayGameActive
                    ? 'bg-[#7dd87d] text-[#1a472a]' 
                    : 'text-white hover:bg-[#7dd87d]/20'
                }`}
                style={{ fontFamily: 'var(--font-accent)' }}
              >
                <div className="flex items-center gap-2">
                  <FlowerOfLifeIcon className="w-5 h-5" size={20} />
                  Play the Game
                </div>
                {mobilePlayGameOpen ? <ChevronUp className="w-5 h-5" /> : <ChevronDown className="w-5 h-5" />}
              </button>
              
              {mobilePlayGameOpen && (
                <div className="flex flex-col gap-1 mt-1">
                  <Link 
                    href="/game"
                    className={`flex items-center gap-2 px-4 py-3 pl-10 rounded-xl transition-all ${
                      location === '/game' 
                        ? 'bg-[#7dd87d] text-[#1a472a]' 
                        : 'text-white/70 hover:bg-[#7dd87d]/20 hover:text-white'
                    }`}
                    style={{ fontFamily: 'var(--font-accent)' }}
                    onClick={() => setMobileMenuOpen(false)}
                  >
                    <FlowerOfLifeIcon className="w-[22px] h-[22px]" size={22} />
                    Game Overview
                  </Link>
                  <Link 
                    href="/play"
                    className={`flex items-center gap-2 px-4 py-3 pl-10 rounded-xl transition-all ${
                      location === '/play' 
                        ? 'bg-[#7dd87d] text-[#1a472a]' 
                        : 'text-white/70 hover:bg-[#7dd87d]/20 hover:text-white'
                    }`}
                    style={{ fontFamily: 'var(--font-accent)' }}
                    onClick={() => setMobileMenuOpen(false)}
                  >
                    <Heart className="w-[22px] h-[22px]" />
                    Play
                  </Link>
                  <Link
                    href="/plays"
                    className={`flex items-center gap-2 px-4 py-3 pl-10 rounded-xl transition-all ${
                      location === '/plays' || location.startsWith('/plays/')
                        ? 'bg-[#7dd87d] text-[#1a472a]'
                        : 'text-white/70 hover:bg-[#7dd87d]/20 hover:text-white'
                    }`}
                    style={{ fontFamily: 'var(--font-accent)' }}
                    onClick={() => setMobileMenuOpen(false)}
                  >
                    <Layers className="w-[22px] h-[22px]" />
                    Plays
                    <span className="ml-auto text-[9px] bg-[#7dd87d]/30 text-[#7dd87d] px-1.5 py-0.5 rounded-full">New</span>
                  </Link>
                  <Link
                    href="/quest"
                    className={`flex items-center gap-2 px-4 py-3 pl-10 rounded-xl transition-all ${
                      location === '/quest'
                        ? 'bg-[#7dd87d] text-[#1a472a]'
                        : 'text-white/70 hover:bg-[#7dd87d]/20 hover:text-white'
                    }`}
                    style={{ fontFamily: 'var(--font-accent)' }}
                    onClick={() => setMobileMenuOpen(false)}
                  >
                    <TreeOfLifeIcon size={18} />
                    Explore Quests
                  </Link>
                  <Link
                    href="/bounties"
                    className={`flex items-center gap-2 px-4 py-3 pl-10 rounded-xl transition-all ${
                      location.startsWith('/bounties')
                        ? 'bg-[#7dd87d] text-[#1a472a]'
                        : 'text-white/70 hover:bg-[#7dd87d]/20 hover:text-white'
                    }`}
                    style={{ fontFamily: 'var(--font-accent)' }}
                    onClick={() => setMobileMenuOpen(false)}
                  >
                    <Sparkles size={18} />
                    Bounties
                  </Link>
                  <Link
                    href="/campaigns"
                    className={`flex items-center gap-2 px-4 py-3 pl-10 rounded-xl transition-all ${
                      location === '/campaigns' || location === '/crowd-pooling-projects'
                        ? 'bg-[#7dd87d] text-[#1a472a]'
                        : 'text-white/70 hover:bg-[#7dd87d]/20 hover:text-white'
                    }`}
                    style={{ fontFamily: 'var(--font-accent)' }}
                    onClick={() => setMobileMenuOpen(false)}
                  >
                    <UsersRound className="w-[22px] h-[22px]" />
                    Crowd Pool Campaigns
                  </Link>
                  <Link
                    href="/tools"
                    className={`flex items-center gap-2 px-4 py-3 pl-10 rounded-xl transition-all ${
                      location === '/tools' || location.startsWith('/tools/')
                        ? 'bg-[#7dd87d] text-[#1a472a]'
                        : 'text-white/70 hover:bg-[#7dd87d]/20 hover:text-white'
                    }`}
                    style={{ fontFamily: 'var(--font-accent)' }}
                    onClick={() => setMobileMenuOpen(false)}
                  >
                    <Wrench className="w-[22px] h-[22px]" />
                    Tools Library
                  </Link>
                  <div className="mx-10 my-1 border-t border-[#7dd87d]/20" />
                  <Link 
                    href="/crowd-pooling"
                    className={`flex items-center gap-2 px-4 py-3 pl-10 rounded-xl transition-all ${
                      location === '/crowd-pooling' 
                        ? 'bg-[#7dd87d] text-[#1a472a]' 
                        : 'text-white/70 hover:bg-[#7dd87d]/20 hover:text-white'
                    }`}
                    style={{ fontFamily: 'var(--font-accent)' }}
                    onClick={() => setMobileMenuOpen(false)}
                  >
                    <Calculator className="w-[22px] h-[22px]" />
                    Map your gifts
                  </Link>
                  <Link 
                    href="/calculator"
                    className={`flex items-center gap-2 px-4 py-3 pl-10 rounded-xl transition-all ${
                      location === '/calculator' 
                        ? 'bg-[#7dd87d] text-[#1a472a]' 
                        : 'text-white/70 hover:bg-[#7dd87d]/20 hover:text-white'
                    }`}
                    style={{ fontFamily: 'var(--font-accent)' }}
                    onClick={() => setMobileMenuOpen(false)}
                  >
                    <Calculator className="w-[22px] h-[22px]" />
                    Claim your contributions
                  </Link>
                  <div className="mx-10 my-1 border-t border-[#7dd87d]/20" />
                  <Link
                    href="/regen-games"
                    className={`flex items-center gap-2 px-4 py-3 pl-10 rounded-xl transition-all ${
                      location === '/regen-games'
                        ? 'bg-[#7dd87d] text-[#1a472a]'
                        : 'text-white/70 hover:bg-[#7dd87d]/20 hover:text-white'
                    }`}
                    style={{ fontFamily: 'var(--font-accent)' }}
                    onClick={() => setMobileMenuOpen(false)}
                  >
                    <span className="text-lg">🏅</span>
                    The ReGen Games
                    <span className="ml-auto text-[9px] bg-[#d4a574]/30 text-[#d4a574] px-1.5 py-0.5 rounded-full">Soon</span>
                  </Link>
                  <Link
                    href="/custom-games"
                    className={`flex items-center gap-2 px-4 py-3 pl-10 rounded-xl transition-all ${
                      location === '/custom-games'
                        ? 'bg-[#7dd87d] text-[#1a472a]'
                        : 'text-white/70 hover:bg-[#7dd87d]/20 hover:text-white'
                    }`}
                    style={{ fontFamily: 'var(--font-accent)' }}
                    onClick={() => setMobileMenuOpen(false)}
                  >
                    <span className="text-lg">🗺️</span>
                    Custom Land Games
                  </Link>
                  <Link
                    href="/village-os"
                    className={`flex items-center gap-2 px-4 py-3 pl-10 rounded-xl transition-all ${
                      location === '/village-os'
                        ? 'bg-[#7dd87d] text-[#1a472a]'
                        : 'text-white/70 hover:bg-[#7dd87d]/20 hover:text-white'
                    }`}
                    style={{ fontFamily: 'var(--font-accent)' }}
                    onClick={() => setMobileMenuOpen(false)}
                  >
                    <span className="text-lg">🏡</span>
                    Village OS, the open code
                  </Link>
                  <div className="mx-10 my-1 border-t border-[#7dd87d]/20" />
                  <Link
                    href="/profile"
                    className={`flex items-center gap-2 px-4 py-3 pl-10 rounded-xl transition-all ${
                      location === '/profile'
                        ? 'bg-[#7dd87d] text-[#1a472a]'
                        : 'text-white/70 hover:bg-[#7dd87d]/20 hover:text-white'
                    }`}
                    style={{ fontFamily: 'var(--font-accent)' }}
                    onClick={() => setMobileMenuOpen(false)}
                  >
                    <User className="w-[22px] h-[22px]" />
                    Player Profile
                  </Link>
                  <Link
                    href="/profile?tab=quests"
                    className="flex items-center gap-2 px-4 py-3 pl-10 rounded-xl transition-all text-white/70 hover:bg-[#7dd87d]/20 hover:text-white"
                    style={{ fontFamily: 'var(--font-accent)' }}
                    onClick={() => setMobileMenuOpen(false)}
                  >
                    <BookOpen className="w-4 h-4 text-[#7dd87d]" />
                    Personal Quests
                  </Link>
                </div>
              )}
            </div>

            {/* Seasons + Schedule Dropdown - Mobile */}
            <div className="flex flex-col">
              <button
                onClick={() => setMobileSeasonsOpen(!mobileSeasonsOpen)}
                className={`flex items-center justify-between px-4 py-3 rounded-xl transition-all ${
                  isSeasonsActive
                    ? 'bg-[#7dd87d] text-[#1a472a]' 
                    : 'text-white hover:bg-[#7dd87d]/20'
                }`}
                style={{ fontFamily: 'var(--font-accent)' }}
              >
                <div className="flex items-center gap-2">
                  <Layers className="w-5 h-5" />
                  Seasons + Schedule
                </div>
                {mobileSeasonsOpen ? <ChevronUp className="w-5 h-5" /> : <ChevronDown className="w-5 h-5" />}
              </button>
              
              {mobileSeasonsOpen && (
                <div className="flex flex-col gap-1 mt-1">
                  <Link 
                    href="/seasons"
                    className={`flex items-center gap-2 px-4 py-3 pl-10 rounded-xl transition-all ${
                      location === '/seasons' 
                        ? 'bg-[#7dd87d] text-[#1a472a]' 
                        : 'text-white/70 hover:bg-[#7dd87d]/20 hover:text-white'
                    }`}
                    style={{ fontFamily: 'var(--font-accent)' }}
                    onClick={() => setMobileMenuOpen(false)}
                  >
                    <Layers className="w-[22px] h-[22px]" />
                    Seasons
                  </Link>
                  <Link 
                    href="/schedule"
                    className={`flex items-center gap-2 px-4 py-3 pl-10 rounded-xl transition-all ${
                      location === '/schedule' 
                        ? 'bg-[#7dd87d] text-[#1a472a]' 
                        : 'text-white/70 hover:bg-[#7dd87d]/20 hover:text-white'
                    }`}
                    style={{ fontFamily: 'var(--font-accent)' }}
                    onClick={() => setMobileMenuOpen(false)}
                  >
                    <Calendar className="w-[22px] h-[22px]" />
                    Schedule
                  </Link>
                  <Link
                    href="/recordings"
                    className={`flex items-center gap-2 px-4 py-3 pl-10 rounded-xl transition-all ${
                      location === '/recordings'
                        ? 'bg-[#7dd87d] text-[#1a472a]'
                        : 'text-white/70 hover:bg-[#7dd87d]/20 hover:text-white'
                    }`}
                    style={{ fontFamily: 'var(--font-accent)' }}
                    onClick={() => setMobileMenuOpen(false)}
                  >
                    <Video className="w-[22px] h-[22px]" />
                    Recordings
                  </Link>
                </div>
              )}
            </div>

            <Link 
              href="/map"
              className={`flex items-center gap-2 px-4 py-3 rounded-xl transition-all ${
                location === '/map' 
                  ? 'bg-[#7dd87d] text-[#1a472a]' 
                  : 'text-white hover:bg-[#7dd87d]/20'
              }`}
              style={{ fontFamily: 'var(--font-accent)' }}
              onClick={() => setMobileMenuOpen(false)}
            >
              <Globe className="w-5 h-5" />
              Map
            </Link>

            <Link 
              href="/team"
              className={`flex items-center gap-2 px-4 py-3 rounded-xl transition-all ${
                location === '/team' 
                  ? 'bg-[#7dd87d] text-[#1a472a]' 
                  : 'text-white hover:bg-[#7dd87d]/20'
              }`}
              style={{ fontFamily: 'var(--font-accent)' }}
              onClick={() => setMobileMenuOpen(false)}
            >
              <Users className="w-5 h-5" />
              Team
            </Link>
            
            {/* Explore + Connect Collapsible - Mobile */}
            <div className="flex flex-col">
              <button
                onClick={() => setMobileSocialsOpen(!mobileSocialsOpen)}
                className={`flex items-center justify-between px-4 py-3 rounded-xl transition-all ${
                  isSocialsBlogActive
                    ? 'bg-[#7dd87d] text-[#1a472a]' 
                    : 'text-white hover:bg-[#7dd87d]/20'
                }`}
                style={{ fontFamily: 'var(--font-accent)' }}
              >
                <div className="flex items-center gap-2">
                  <Users className="w-5 h-5" />
                  Explore + Connect
                </div>
                {mobileSocialsOpen ? <ChevronUp className="w-5 h-5" /> : <ChevronDown className="w-5 h-5" />}
              </button>
              
              {mobileSocialsOpen && (
                <div className="flex flex-col gap-1 mt-1">
                  <Link 
                    href="/blog"
                    className={`flex items-center gap-2 px-4 py-3 pl-10 rounded-xl transition-all ${
                      location === '/blog' || location.startsWith('/blog/')
                        ? 'bg-[#7dd87d] text-[#1a472a]' 
                        : 'text-white/70 hover:bg-[#7dd87d]/20 hover:text-white'
                    }`}
                    style={{ fontFamily: 'var(--font-accent)' }}
                    onClick={() => setMobileMenuOpen(false)}
                  >
                    <BookOpen className="w-4 h-4 text-amber-400" />
                    Learn + Blog
                  </Link>
                  <Link
                    href="/community"
                    className={`flex items-center gap-2 px-4 py-3 pl-10 rounded-xl transition-all ${
                      location.startsWith('/community')
                        ? 'bg-[#7dd87d] text-[#1a472a]'
                        : 'text-white/70 hover:bg-[#7dd87d]/20 hover:text-white'
                    }`}
                    style={{ fontFamily: 'var(--font-accent)' }}
                    onClick={() => setMobileMenuOpen(false)}
                  >
                    <MessageCircle className="w-4 h-4 text-[#7dd87d]" />
                    Community Forum
                  </Link>
                  <Link
                    href="/governance"
                    className={`flex items-center gap-2 px-4 py-3 pl-10 rounded-xl transition-all ${
                      location === '/governance'
                        ? 'bg-[#7dd87d] text-[#1a472a]'
                        : 'text-white/70 hover:bg-[#7dd87d]/20 hover:text-white'
                    }`}
                    style={{ fontFamily: 'var(--font-accent)' }}
                    onClick={() => setMobileMenuOpen(false)}
                  >
                    <Vote className="w-4 h-4 text-[#7dd87d]" />
                    Governance
                  </Link>
                  <Link
                    href="/assembly"
                    className={`flex items-center gap-2 px-4 py-3 pl-10 rounded-xl transition-all ${
                      location.startsWith('/assembly')
                        ? 'bg-[#7dd87d] text-[#1a472a]'
                        : 'text-white/70 hover:bg-[#7dd87d]/20 hover:text-white'
                    }`}
                    style={{ fontFamily: 'var(--font-accent)' }}
                    onClick={() => setMobileMenuOpen(false)}
                  >
                    <Vote className="w-4 h-4 text-[#7dd87d]" />
                    Assembly
                  </Link>
                  <Link
                    href="/game-mechanics"
                    className={`flex items-center gap-2 px-4 py-3 pl-10 rounded-xl transition-all ${
                      location === '/game-mechanics'
                        ? 'bg-[#7dd87d] text-[#1a472a]'
                        : 'text-white/70 hover:bg-[#7dd87d]/20 hover:text-white'
                    }`}
                    style={{ fontFamily: 'var(--font-accent)' }}
                    onClick={() => setMobileMenuOpen(false)}
                  >
                    <SlidersHorizontal className="w-4 h-4 text-[#7dd87d]" />
                    Game Mechanics
                  </Link>
                  <div className="px-4 pl-10 pt-3 pb-1 flex items-center gap-2">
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
                  <Link
                    href="/tokenomics"
                    className={`flex items-center gap-2 px-4 py-3 pl-10 rounded-xl transition-all ${
                      location === '/tokenomics'
                        ? 'bg-[#7dd87d] text-[#1a472a]'
                        : 'text-white/70 hover:bg-[#7dd87d]/20 hover:text-white'
                    }`}
                    style={{ fontFamily: 'var(--font-accent)' }}
                    onClick={() => setMobileMenuOpen(false)}
                  >
                    <Coins className="w-4 h-4 text-[#d4a574]" />
                    Tokenomics
                  </Link>
                  <Link
                    href="/bionomics"
                    className={`flex items-center gap-2 px-4 py-3 pl-10 rounded-xl transition-all ${
                      location === '/bionomics'
                        ? 'bg-[#7dd87d] text-[#1a472a]'
                        : 'text-white/70 hover:bg-[#7dd87d]/20 hover:text-white'
                    }`}
                    style={{ fontFamily: 'var(--font-accent)' }}
                    onClick={() => setMobileMenuOpen(false)}
                  >
                    <TrendingUp className="w-4 h-4 text-[#7dd87d]" />
                    Bionomics <span className="text-white/65 text-xs">(the Game)</span>
                  </Link>
                  <div className="mx-10 my-1 border-t border-[#7dd87d]/20" />
                  {socialLinks.map((social) => (
                    <a
                      key={social.name}
                      href={social.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-3 px-4 py-3 pl-10 text-white/70 hover:bg-[#7dd87d]/20 hover:text-white rounded-xl transition-all"
                      onClick={() => setMobileMenuOpen(false)}
                    >
                      <social.icon className={`w-5 h-5 ${social.color}`} />
                      <span style={{ fontFamily: 'var(--font-accent)' }}>{social.name}</span>
                    </a>
                  ))}
                </div>
              )}
            </div>

            {/* Mobile Language Switcher */}
            <div className="mt-4 pt-4 border-t border-[#7dd87d]/20 px-4">
              <LanguageSwitcher />
            </div>

            {/* Mobile Sign In / User Section */}
            <div className="mt-4 pt-4 border-t border-[#7dd87d]/20">
              {loading ? (
                <div className="px-4 py-3">
                  <div className="w-full h-10 rounded-xl bg-[#7dd87d]/20 animate-pulse" />
                </div>
              ) : isAuthenticated && user ? (
                <>
                  <div className="px-4 py-3 flex items-center gap-3">
                    {avatarUrl ? (
                      <img
                        src={cdnImg(avatarUrl, 64)}
                        alt={user.name || 'Profile'}
                        className="w-10 h-10 rounded-full object-cover"
                        onError={(e) => {
                          const el = e.currentTarget;
                          el.style.display = 'none';
                          el.nextElementSibling?.classList.remove('hidden');
                        }}
                      />
                    ) : null}
                    <div className={`w-10 h-10 rounded-full bg-[#7dd87d] flex items-center justify-center text-[#1a472a] font-bold ${avatarUrl ? 'hidden' : ''}`}>
                      {user.name?.charAt(0).toUpperCase() || 'U'}
                    </div>
                    <div>
                      <p className="text-white font-medium text-sm">{user.name}</p>
                      <p className="text-white/60 text-xs">Signed in</p>
                    </div>
                  </div>
                  <Link 
                    href="/profile"
                    className="flex items-center gap-2 px-4 py-3 text-white hover:bg-[#7dd87d]/20 rounded-xl transition-all"
                    style={{ fontFamily: 'var(--font-accent)' }}
                    onClick={() => setMobileMenuOpen(false)}
                  >
                    <User className="w-5 h-5 text-[#7dd87d]" />
                    My Profile
                  </Link>
                  {(user.role === 'admin' || user.role === 'superadmin') && (
                    <Link 
                      href="/admin"
                      className="flex items-center gap-2 px-4 py-3 text-white hover:bg-[#7dd87d]/20 rounded-xl transition-all"
                      style={{ fontFamily: 'var(--font-accent)' }}
                      onClick={() => setMobileMenuOpen(false)}
                    >
                      <Settings className="w-5 h-5 text-purple-400" />
                      Admin Panel
                    </Link>
                  )}
                  <button
                    className="flex items-center gap-2 px-4 py-3 w-full text-red-400 hover:bg-red-500/20 rounded-xl transition-all"
                    style={{ fontFamily: 'var(--font-accent)' }}
                    onClick={() => {
                      logout();
                      setMobileMenuOpen(false);
                    }}
                  >
                    <LogOut className="w-5 h-5" />
                    Sign Out
                  </button>
                </>
              ) : answerUnknown ? (
                <AskWhoAgain
                  question={question}
                  className="flex items-center justify-center gap-2 mx-4 px-4 py-3 w-[calc(100%-2rem)] bg-white/10 text-white hover:bg-white/20 rounded-xl transition-all font-medium"
                  style={{ fontFamily: 'var(--font-accent)' }}
                >
                  {(words) => <><User className="w-5 h-5 shrink-0" /><span>Your account didn't load. {words}</span></>}
                </AskWhoAgain>
              ) : (
                <button
                  className="flex items-center justify-center gap-2 mx-4 py-3 w-[calc(100%-2rem)] bg-[#7dd87d] text-[#1a472a] hover:bg-[#9de89d] rounded-xl transition-all font-medium"
                  style={{ fontFamily: 'var(--font-accent)' }}
                  onClick={() => {
                    handleSignIn();
                    setMobileMenuOpen(false);
                  }}
                >
                  <LogIn className="w-5 h-5" />
                  Sign In
                </button>
              )}

            </div>
          </div>
          </div>{/* end scrollable */}
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}

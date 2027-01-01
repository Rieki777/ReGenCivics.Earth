/**
 * MobileMoreMenu: full-screen overlay launched from the bottom nav "More" button.
 *
 * Layout (top to bottom):
 *   1. Header band with the wizards hero icon
 *   2. Search input (jumps to anything via the existing CommandPalette)
 *   3. Next-quest card (context-aware)
 *   4. Play section (cards)
 *   5. Learn section (collapsed)
 *   6. Invest & Apply section (collapsed)
 *   7. Footer strip
 *
 * Body scroll is locked while open.
 */
import { useEffect, useState } from "react";
import { X, ChevronDown, Search, SkipBack, SkipForward, Play, Pause, Music, ListMusic, Plus, Sparkles, LogIn, User } from "lucide-react";
import { MOBILE_MENU_SECTIONS, MOBILE_MENU_FOOTER } from "@/config/mobileMenu";
import { MenuCard } from "./MenuCard";
import { NextQuestCard } from "./NextQuestCard";
import { CopyLinkButton } from "@/components/audio/CopyLinkButton";
import { useSeasonTint } from "@/hooks/useSeasonTint";
import { Link } from "wouter";
import { useAudio } from "@/contexts/AudioContext";
import { useReGenGuide } from "@/contexts/ReGenGuideContext";
import { useAuth } from "@/_core/hooks/useAuth";
import { AskWhoAgain } from "@/components/AskWhoAgain";
import { trpc } from "@/lib/trpc";
import { cdnImg } from "@/lib/utils";
import { AuthDialog } from "@/components/AuthDialog";

type Props = { open?: boolean; onClose?: () => void };

/**
 * Self-contained version: also listens for the global "open-mobile-more"
 * custom event so it can be triggered from anywhere without prop drilling.
 */
export function MobileMoreMenu({ open: openProp, onClose: onCloseProp }: Props = {}) {
  const tint = useSeasonTint();
  const audio = useAudio();
  const guide = useReGenGuide();
  const { user, isAuthenticated, loading: authLoading, answerUnknown, question } = useAuth();
  const { data: userProfile } = trpc.userProfiles.getMe.useQuery(undefined, {
    enabled: !!user && isAuthenticated,
    staleTime: 300_000,
  });
  const avatarUrl = userProfile?.avatarUrl;
  const [internalOpen, setInternalOpen] = useState(false);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [authDialogOpen, setAuthDialogOpen] = useState(false);

  const open = openProp ?? internalOpen;
  const onClose = onCloseProp ?? (() => setInternalOpen(false));

  // Deep link target for the compact music strip. Opens the current song's
  // HymnPlayer when one is loaded, or the /hymn-book index otherwise.
  const musicHref = audio.currentSong?.slug
    ? `/hymn-book/${audio.currentSong.slug}`
    : "/hymn-book";

  useEffect(() => {
    const handler = () => setInternalOpen(true);
    window.addEventListener("open-mobile-more", handler);
    return () => window.removeEventListener("open-mobile-more", handler);
  }, []);

  // Initialize collapsed defaults from config on mount
  useEffect(() => {
    const init: Record<string, boolean> = {};
    for (const section of MOBILE_MENU_SECTIONS) {
      init[section.id] = !section.collapsed;
    }
    setExpanded(init);
  }, []);

  // Body scroll lock
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, [open]);

  // Open the existing command palette for site-wide search
  const openSearch = () => {
    window.dispatchEvent(new CustomEvent("open-command-palette"));
    onClose();
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[60] bg-[#0d2818] overflow-y-auto overflow-x-hidden"
      style={{ touchAction: "pan-y", overscrollBehavior: "contain" }}
      role="dialog"
      aria-modal="true"
      aria-label="More menu"
    >
      {/* Header band: a regenerative village painted in the current season.
          The season gradient is the base layer and the automatic fallback if
          the image is missing; a scrim keeps the crest and text legible. */}
      <div className={`relative overflow-hidden bg-gradient-to-br ${tint.bgGradient} px-4 pt-5 pb-7`}>
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-cover bg-center"
          style={{ backgroundImage: `url(${tint.bgImage})` }}
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-b from-[#0d2818]/35 via-[#0d2818]/20 to-[#0d2818]/85"
        />
        <button
          onClick={onClose}
          className="absolute top-4 left-4 z-10 w-10 h-10 rounded-full bg-black/30 backdrop-blur flex items-center justify-center text-white hover:bg-black/50 transition-colors"
          aria-label="Close menu"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Auth control: avatar (signed in), Sign In button (signed out), or a way to ask again */}
        <div className="absolute top-4 right-4 z-10">
          {authLoading ? (
            <div className="w-10 h-10 rounded-full bg-[#7dd87d]/20 animate-pulse" />
          ) : isAuthenticated && user ? (
            <Link href="/profile" onClick={onClose} aria-label="Your profile" className="flex h-11 w-11 items-center justify-center">
              {avatarUrl ? (
                <img
                  src={cdnImg(avatarUrl, 64)}
                  alt={user.name ?? "Profile"}
                  className="w-10 h-10 rounded-full object-cover ring-2 ring-[#7dd87d]/60 shadow-lg"
                  onError={(e) => {
                    const img = e.currentTarget;
                    img.style.display = "none";
                    const fallback = img.nextElementSibling as HTMLElement | null;
                    if (fallback) fallback.style.display = "flex";
                  }}
                />
              ) : null}
              <div
                className="w-10 h-10 rounded-full bg-[#7dd87d] text-[#1a472a] font-bold flex items-center justify-center text-base shadow-lg"
                style={{ display: avatarUrl ? "none" : "flex" }}
              >
                {user.name?.charAt(0).toUpperCase() ?? "U"}
              </div>
            </Link>
          ) : answerUnknown ? (
            <AskWhoAgain
              question={question}
              className="flex items-center gap-1.5 bg-[#0d2818]/90 text-white hover:bg-[#0d2818] font-bold rounded-full px-4 py-2 text-sm shadow-lg transition-colors"
              style={{ fontFamily: "var(--font-accent)" }}
            >
              {(_words, short) => <><User className="w-4 h-4" />{short}</>}
            </AskWhoAgain>
          ) : (
            <button
              onClick={() => setAuthDialogOpen(true)}
              className="flex items-center gap-1.5 bg-[#7dd87d] text-[#1a472a] hover:bg-[#9de89d] font-bold rounded-full px-4 py-2 text-sm shadow-lg transition-colors"
              style={{ fontFamily: "var(--font-accent)" }}
            >
              <LogIn className="w-4 h-4" />
              Sign In
            </button>
          )}
        </div>
        {/* No z-index: it would lie over the cross and Sign In, which looked
            right and did nothing. */}
        <div className="relative flex flex-col items-center text-center">
          {/* Phoenix + circle-of-life crest used across the Connect page.
              Rye asked for this specific crest here too so the More tab
              feels like part of the same brand world as the rest of the
              mobile experience. */}
          <img
            src={cdnImg("https://assets.regencivics.earth/qtPtaaJfgElzmVAI.png", 240)}
            alt="ReGen Civics"
            width={96}
            height={96}
            className="w-24 h-24 object-contain drop-shadow-lg"
            loading="eager"
            decoding="async"
          />
          <h2 className="text-white text-xl font-bold mt-2" style={{ fontFamily: "var(--font-display)" }}>
            ReGen Civics
          </h2>
          <p className="text-white text-xs capitalize drop-shadow">{tint.season} season</p>
        </div>
      </div>

      <div className="px-4 pb-12 -mt-4 space-y-5">
        {/* Search input (opens command palette) */}
        <button
          onClick={openSearch}
          className="w-full flex items-center gap-3 bg-white/10 backdrop-blur border border-white/15 rounded-2xl px-4 py-3 text-left text-white/60 hover:bg-white/15 transition-colors"
        >
          <Search className="w-4 h-4 text-[#7dd87d]" />
          <span className="text-sm">Jump to anything</span>
        </button>

        {/* Compact music strip (tap to open the full player).
            Playlist / Add song / Share keep users inside the More drawer for
            quick actions; the full playlist + progress + volume live on the
            dedicated /hymn-book route. */}
        <div className="space-y-2">
          <div className="flex items-center gap-2 bg-white/10 backdrop-blur border border-white/15 rounded-2xl px-2 py-2">
            <Link
              href={musicHref}
              onClick={onClose}
              className="flex-1 min-w-0 min-h-11 flex items-center gap-3 px-2 py-1 rounded-xl hover:bg-white/5 transition-colors"
              aria-label="Open full music player"
            >
              <Music className="w-4 h-4 text-[#7dd87d] flex-shrink-0" />
              <span className="flex-1 min-w-0 text-white/80 text-sm truncate">
                {audio.currentSong?.title ?? "Hymns for the ReGeneration"}
              </span>
            </Link>
            <div className="flex items-center gap-1">
              <button onClick={audio.prevSong} className="p-1.5 pointer-coarse:min-h-11 pointer-coarse:min-w-11 inline-flex items-center justify-center text-white/60 hover:text-white" aria-label="Previous track">
                <SkipBack className="w-4 h-4" />
              </button>
              <button onClick={audio.togglePlay} className="p-2 text-[#7dd87d] hover:text-[#9de89d]" aria-label={audio.isPlaying ? "Pause" : "Play"}>
                {audio.isPlaying ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5" />}
              </button>
              <button onClick={audio.nextSong} className="p-1.5 pointer-coarse:min-h-11 pointer-coarse:min-w-11 inline-flex items-center justify-center text-white/60 hover:text-white" aria-label="Next track">
                <SkipForward className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Three action buttons. Playlist opens the full music page, not an inline dupe. */}
          <div className="grid grid-cols-3 gap-2">
            <Link
              href="/hymn-book"
              onClick={onClose}
              className="flex items-center justify-center gap-2 bg-white/10 hover:bg-white/15 border border-white/15 rounded-2xl py-2.5 text-white text-xs font-semibold transition-colors"
            >
              <ListMusic className="w-4 h-4 text-[#7dd87d]" />
              Playlist
            </Link>
            <Link
              href="/hymn-book#add-your-voice"
              onClick={onClose}
              className="flex items-center justify-center gap-2 bg-[#7dd87d] hover:bg-[#9de89d] text-[#0d2818] rounded-2xl py-2.5 text-xs font-bold transition-colors"
            >
              <Plus className="w-4 h-4" />
              Add song
            </Link>
            <CopyLinkButton song={audio.currentSong} variant="mobile" />
          </div>
        </div>

        {/* Next quest card */}
        <NextQuestCard onSelect={onClose} />

        {/* Sections */}
        {MOBILE_MENU_SECTIONS.map((section) => {
          const isOpen = expanded[section.id];
          return (
            <section key={section.id}>
              <button
                onClick={() => setExpanded((s) => ({ ...s, [section.id]: !s[section.id] }))}
                className="w-full min-h-6 flex items-center justify-between mb-2 pointer-coarse:min-h-11 pointer-coarse:mb-0"
              >
                <h3 className="text-[#7dd87d] text-[10px] uppercase tracking-widest font-bold">
                  {section.heading}
                </h3>
                <ChevronDown className={`w-4 h-4 text-white/65 transition-transform ${isOpen ? "rotate-180" : ""}`} />
              </button>
              {isOpen && (
                <div className="grid grid-cols-1 gap-2">
                  {section.cards.map((card) => (
                    <MenuCard key={card.href} {...card} onSelect={onClose} />
                  ))}
                </div>
              )}
            </section>
          );
        })}

        {/* ReGen Guide trigger. Lives outside the section list because it
            opens a global drawer via context rather than navigating to a
            route. Adding a route would require mounting / unmounting the
            guide drawer per page; the context approach keeps it global. */}
        <button
          type="button"
          onClick={() => { guide.open(); onClose(); }}
          className="w-full flex items-center gap-3 p-3 rounded-2xl border border-[#7dd87d]/30 bg-[#7dd87d]/5 hover:bg-[#7dd87d]/10 text-left transition-colors"
        >
          <Sparkles className="w-6 h-6 text-[#7dd87d] flex-shrink-0" />
          <div className="flex-1 min-w-0">
            <div className="font-bold text-sm text-white">ReGen Guide</div>
            <div className="text-[11px] text-white/70">Ask the assistant anything</div>
          </div>
        </button>

        {/* Footer strip */}
        <div className="pt-4 border-t border-white/10 flex flex-wrap items-center gap-x-4 gap-y-2">
          {MOBILE_MENU_FOOTER.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              onClick={onClose}
              className="inline-flex min-h-6 items-center text-white/70 hover:text-[#7dd87d] text-xs pointer-coarse:min-h-11 pointer-coarse:min-w-11"
            >
              {item.label}
            </Link>
          ))}
        </div>
      </div>

      <AuthDialog
        open={authDialogOpen}
        onOpenChange={setAuthDialogOpen}
        onLogin={() => {}}
        title="Welcome to ReGen Civics"
      />
    </div>
  );
}

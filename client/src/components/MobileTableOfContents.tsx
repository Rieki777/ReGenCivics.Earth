import { PanelLayer } from "@/components/PanelLayer";
import { usePanel } from "@/hooks/usePanel";
import { tappedEarly } from "@/lib/firstPaint";
import { useState, useCallback, useEffect, useRef } from 'react';
import { ArrowUpRight, ChevronUp, Compass, X } from 'lucide-react';
import { useThrottledScroll } from '@/hooks/useThrottledScroll';

export interface TocSection {
  id: string;
  title: string;
}

export interface TocAction {
  label: string;
  /** The first action's word on the bar ("Sign"); its full label stays its name for screen readers. */
  shortLabel?: string;
  href: string;
  icon: React.ElementType;
  external?: boolean;
  /**
   * A later action that also sits on the bar, as a round icon after the first
   * one, its label its name for screen readers. It leaves the menu. Fits at
   * 320 wide beside the section menu and a short first action.
   */
  onBar?: boolean;
}

interface MobileTableOfContentsProps {
  /**
   * The sections to list, in page order. Required: every page passes its own.
   * Until 2026-09-27 this fell back to a hardcoded list of the old fund page's
   * sections, so a page that forgot it silently showed another page's contents.
   */
  sections: TocSection[];
  fallbackTitle?: string;
  actions?: TocAction[];
}

export function MobileTableOfContents({ sections, fallbackTitle = 'Sections', actions }: MobileTableOfContentsProps) {
  // Tapped on the server's copy of the page before the app loaded (ADR-89).
  const [isOpen, setIsOpen] = useState(() => tappedEarly("sections"));
  const [currentSection, setCurrentSection] = useState<string>('');
  const panelRef = usePanel(isOpen, () => setIsOpen(false));
  // The first action sits on the bar beside the section menu, and so does any
  // later one marked onBar, as an icon; the rest are the menu's last entries.
  const [primary, ...rest] = actions ?? [];
  const iconsOnBar = rest.filter((a) => a.onBar);
  const more = rest.filter((a) => !a.onBar);

  // The bar stands in the page under the site's header, which scrolls away.
  // Once its place has left the top of the screen it is pinned there, and it
  // goes back when its place returns. Pinned 56px down at all times, it was
  // cut by the 65px header at rest, and once the header had gone the page's
  // words slid past above it (2026-12-24). One observer on a marker at the
  // top of its place says which, so no scroll handler runs for it (STEERING.md
  // section 13), and React draws only when the answer changes.
  const placeRef = useRef<HTMLDivElement>(null);
  const [pinned, setPinned] = useState(false);
  useEffect(() => {
    const place = placeRef.current;
    if (!place || typeof IntersectionObserver === "undefined") return;
    // The newest answer decides: on a busy phone several arrive in one
    // delivery, oldest first, and a quick flick would leave the bar pinned
    // at the top of the page, or loose further down.
    const io = new IntersectionObserver((entries) => {
      const now = entries[entries.length - 1]!;
      setPinned(!now.isIntersecting && now.boundingClientRect.top < 0);
    });
    io.observe(place);
    return () => io.disconnect();
  }, []);

  // A jump to a section passes the bar's place, so the bar is pinned at the
  // top of the screen by then, alone (the header has scrolled away): room for
  // it is enough (--toc-bar in index.css is its height on a phone, 0 above).
  useEffect(() => {
    const els = sections.map((s) => document.getElementById(s.id)).filter((el): el is HTMLElement => !!el);
    for (const el of els) el.style.scrollMarginTop = "calc(env(safe-area-inset-top, 0px) + var(--toc-bar, 0px) + 0.75rem)";
    return () => { for (const el of els) el.style.scrollMarginTop = ""; };
  }, [sections]);

  // Detect current section as user scrolls
  const handleScroll = useCallback(() => {
    let activeSection = '';

    for (const section of sections) {
      const element = document.getElementById(section.id);
      if (element) {
        const rect = element.getBoundingClientRect();
        if (rect.top < window.innerHeight / 2) {
          activeSection = section.id;
        }
      }
    }

    setCurrentSection(activeSection);
  }, [sections]);

  useThrottledScroll(handleScroll);

  const handleSectionClick = (sectionId: string) => {
    const element = document.getElementById(sectionId);
    if (element) {
      element.scrollIntoView({ behavior: 'smooth' });
      setIsOpen(false);
    }
  };

  const currentSectionTitle = sections.find(s => s.id === currentSection)?.title || fallbackTitle;

  return (
    <>
      {/* The section menu and the first action, in one row on a phone. Three
          full-width bars (the menu, "Sign a letter of intent", "Book a call")
          took 156 of 844 pixels under the header, over the headings people
          were looking for (/fund, 2026-12-23); the rest of the actions are the
          menu's last entries, and the full buttons are in the page anyway. */}
      {/* Its place in the page, as tall as the bar, so nothing moves when it
          is pinned; the marker at its top is what the observer watches. */}
      <div className="relative md:hidden" style={{ height: "var(--toc-bar, 3.375rem)" }}>
      <div ref={placeRef} aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-px" />
      <div
        className={`${pinned ? "fixed" : "absolute"} inset-x-0 top-0 z-40 bg-[#0d2818]/95 backdrop-blur-sm border-b border-[#7dd87d]/20`}
        style={pinned ? { paddingTop: "env(safe-area-inset-top, 0px)" } : undefined}
      >
        <div className="flex items-center gap-2 px-3 py-1">
          <button
            onClick={() => setIsOpen(true)}
            data-fp-tap="sections"
            className="min-w-0 flex-1 bg-[#7dd87d]/90 hover:bg-[#7dd87d] backdrop-blur-sm text-[#1a472a] px-4 rounded-full text-sm font-semibold transition-colors flex items-center justify-center gap-2 min-h-[44px]"
          >
            <Compass className="w-4 h-4 shrink-0" />
            <span className="truncate">{currentSectionTitle}</span>
            <ChevronUp className="w-4 h-4 shrink-0" />
          </button>
          {primary && (() => {
            const PrimaryIcon = primary.icon;
            return (
              <a
                href={primary.href}
                target={primary.external ? "_blank" : undefined}
                rel={primary.external ? "noopener noreferrer" : undefined}
                aria-label={primary.label}
                className="shrink-0 bg-amber-400 hover:bg-amber-300 text-[#1a472a] px-4 rounded-full text-sm font-bold transition-colors flex items-center justify-center gap-1.5 min-h-[44px]"
              >
                <PrimaryIcon className="w-4 h-4" aria-hidden="true" />
                <span>{primary.shortLabel ?? primary.label}</span>
              </a>
            );
          })()}
          {iconsOnBar.map((action) => {
            const Icon = action.icon;
            return (
              <a
                key={action.href}
                href={action.href}
                target={action.external ? "_blank" : undefined}
                rel={action.external ? "noopener noreferrer" : undefined}
                aria-label={action.external ? `${action.label} (opens in a new tab)` : action.label}
                title={action.label}
                className="shrink-0 w-11 h-11 rounded-full border border-[#7dd87d]/50 bg-[#0d2818] text-[#9de89d] hover:bg-[#15331f] transition-colors flex items-center justify-center"
              >
                <Icon className="w-5 h-5" aria-hidden="true" />
              </a>
            );
          })}
        </div>
      </div>
      </div>

      {/* Navigation Drawer - Mobile Only */}
      {isOpen && (
        <PanelLayer ref={panelRef} role="dialog" aria-modal="true" aria-label="Jump to section" className="md:hidden">
          {/* Backdrop */}
          <div
            // touch-ok: the dim backdrop: a tap outside closes; the Close button or Escape does the same for keyboards
            className="absolute inset-0 bg-black/50 backdrop-blur-sm"
            onClick={() => setIsOpen(false)}
          />

          {/* Drawer */}
          <div className="absolute bottom-0 left-0 right-0 bg-[#1a472a] rounded-t-3xl shadow-2xl max-h-[80vh] overflow-y-auto">
            {/* Header */}
            <div className="sticky top-0 bg-[#1a472a] border-b border-[#7dd87d]/20 px-4 py-4 flex items-center justify-between">
              {/* h2 to match TableOfContents: this drawer renders ahead of the
                  page h1, so an h3 read as a level skip. */}
              <h2 className="text-lg font-bold text-white">Jump to Section</h2>
              <button
                onClick={() => setIsOpen(false)}
                aria-label="Close"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center hover:bg-white/10 rounded-lg transition-colors"
              >
                <X className="w-5 h-5 text-white" aria-hidden="true" />
              </button>
            </div>

            {/* Section List */}
            <div className="px-4 py-3 space-y-2 pb-8">
              {sections.map((section) => (
                <button
                  key={section.id}
                  onClick={() => handleSectionClick(section.id)}
                  className={`w-full text-left px-4 py-3 rounded-lg transition-all ${
                    currentSection === section.id
                      ? 'bg-[#7dd87d] text-[#1a472a] font-semibold'
                      : 'bg-white/5 text-white hover:bg-white/10'
                  }`}
                >
                  {section.title}
                </button>
              ))}
              {more.map((action) => {
                const Icon = action.icon;
                return (
                  <a
                    key={action.href}
                    href={action.href}
                    target={action.external ? '_blank' : undefined}
                    rel={action.external ? 'noopener noreferrer' : undefined}
                    onClick={() => setIsOpen(false)}
                    className="w-full px-4 py-3 rounded-lg flex items-center gap-2 bg-amber-400/15 text-amber-200 font-semibold border border-amber-400/30 hover:bg-amber-400/25 transition-colors"
                  >
                    <Icon className="w-4 h-4" aria-hidden="true" />
                    {action.label}
                    {action.external && (
                      <>
                        <ArrowUpRight className="ml-auto w-4 h-4" aria-hidden="true" />
                        <span className="sr-only">(opens in a new tab)</span>
                      </>
                    )}
                  </a>
                );
              })}
            </div>
          </div>
        </PanelLayer>
      )}
    </>
  );
}

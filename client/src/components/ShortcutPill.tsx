/**
 * ShortcutPill, subtle ⌘K prompt that appears briefly for first-time visitors,
 * then stays as a small hint in the corner. Clicking it opens the CommandPalette.
 *
 * Desktop only, above the 65px bottom navigation: at bottom-6 it sat behind
 * that bar, so nobody saw it, and on phones, where ⌘K means nothing, the
 * hub's touch rule dropped it into the page flow (live audit, 2026-12-22).
 */
import { useEffect, useState } from "react";
import { Search } from "lucide-react";

interface ShortcutPillProps {
  onOpen: () => void;
}

export function ShortcutPill({ onOpen }: ShortcutPillProps) {
  const [visible, setVisible] = useState(false);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    // Only show if not seen recently
    const lastSeen = localStorage.getItem('shortcutPillSeen');
    const dayAgo = Date.now() - 24 * 60 * 60 * 1000;
    if (!lastSeen || parseInt(lastSeen) < dayAgo) {
      setVisible(true);
      setExpanded(true);
      localStorage.setItem('shortcutPillSeen', String(Date.now()));
      // Collapse after 4 seconds
      setTimeout(() => setExpanded(false), 4000);
    } else {
      setVisible(true);
    }
  }, []);

  if (!visible) return null;

  return (
    <button
      onClick={onOpen}
      className={`no-touch-extend hidden md:flex fixed bottom-[84px] right-6 z-40 items-center gap-2 bg-[#1a472a]/90 backdrop-blur-sm text-[#7dd87d] border border-[#7dd87d]/30 rounded-full shadow-lg hover:bg-[#1a472a] transition-[padding,background-color] duration-500 ${expanded ? 'px-4 py-2' : 'p-2'}`}
      aria-label="Open search (⌘K)"
      title="Search (⌘K)"
    >
      <Search className="w-4 h-4 shrink-0" />
      {expanded && (
        <span className="text-xs font-medium whitespace-nowrap">
          Search <kbd className="ml-1 text-xs text-[#f4fff6] bg-[#0e2a18] px-1.5 py-0.5 rounded font-mono">⌘K</kbd>
        </span>
      )}
    </button>
  );
}

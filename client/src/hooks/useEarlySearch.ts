/**
 * Opens the search for someone who tapped it on the server's copy of the page,
 * before the app had loaded (ADR-89).
 *
 * AfterPageIdle in App.tsx keeps the event until the palette is there. It
 * comes after the header in the page, so while the header's own effects run it
 * is not listening yet; a moment later it is.
 */
import { useEffect } from "react";
import { tappedEarly } from "@/lib/firstPaint";

export function useEarlySearch(): void {
  useEffect(() => {
    if (!tappedEarly("search")) return;
    const soon = setTimeout(() => window.dispatchEvent(new CustomEvent("open-command-palette")), 0);
    return () => clearTimeout(soon);
  }, []);
}

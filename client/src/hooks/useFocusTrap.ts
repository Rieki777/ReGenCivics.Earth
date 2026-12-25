/**
 * useFocusTrap. Traps keyboard focus within a container element while it is active.
 *
 * Usage:
 *   const trapRef = useFocusTrap(isOpen);
 *   <div ref={trapRef} role="dialog" aria-modal="true">...</div>
 *
 * Behaviour:
 *   - On open: moves focus to the first focusable child (or the container itself),
 *     unless a field inside asked for it with autoFocus.
 *   - On Tab / Shift+Tab: cycles focus within the container. From the container
 *     itself, or from nowhere (the button someone was on has gone), both ways
 *     lead back in.
 *   - On close: restores focus to the element that was active before the trap opened.
 */
import { useEffect, useRef } from "react";

const FOCUSABLE_SELECTORS = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "[tabindex]:not([tabindex='-1'])",
].join(", ");

export function useFocusTrap(active: boolean) {
  const containerRef = useRef<HTMLElement | null>(null);
  // Who had focus before it opened, read while it renders. A field inside with
  // autoFocus has taken it by the time the effect runs, and focus then went
  // back to that field, which had left the page with the panel.
  const previousFocusRef = useRef<Element | null>(null);
  const wasActiveRef = useRef(false);
  if (active !== wasActiveRef.current) {
    wasActiveRef.current = active;
    // No document while the server draws a panel that is open (ADR-89).
    if (active && typeof document !== "undefined") previousFocusRef.current = document.activeElement;
  }

  useEffect(() => {
    if (!active) return;

    // Focus the first focusable element inside the container
    const container = containerRef.current;
    if (!container) return;
    const focusables = Array.from(
      container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTORS)
    );
    // preventScroll so activating a trapped overlay never yanks the page's scroll
    // position to bring the focused element into view (the element is already
    // visible inside the fixed/positioned overlay). Without this, opening a modal
    // or drawer while the page is scrolled mid-way jumps the whole page.
    if (container.contains(document.activeElement)) {
      // autoFocus put it where the panel wants it.
    } else if (focusables.length > 0) {
      focusables[0].focus({ preventScroll: true });
    } else {
      container.focus({ preventScroll: true });
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Tab") return;
      const focusable = Array.from(
        container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTORS)
      );
      if (focusable.length === 0) return;

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const at = document.activeElement;
      const nowhere = !at || at === document.body;

      if (e.shiftKey) {
        if (at === first || at === container || nowhere) {
          e.preventDefault();
          last.focus({ preventScroll: true });
        }
      } else {
        if (at === last || nowhere) {
          e.preventDefault();
          first.focus({ preventScroll: true });
        }
      }
    };

    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      // Restore focus to the previously active element, without scrolling the
      // page back to wherever that element sits.
      // The quest map's circles are SVG, and take focus like any button.
      if (previousFocusRef.current instanceof HTMLElement || previousFocusRef.current instanceof SVGElement) {
        previousFocusRef.current.focus({ preventScroll: true });
      }
    };
  }, [active]);

  return containerRef as React.RefObject<HTMLDivElement>;
}

/**
 * Gives the keyboard to a frame that has just been put on the page.
 *
 * Focused before its page has arrived, a frame only looks focused: keys go
 * nowhere and Tab walks past it (seen in Chrome with YouTube's player, 24 Dec
 * 2026). So it holds the place now and is focused again once it has loaded,
 * unless the person has moved on by then.
 */
export function focusFrame(frame: HTMLIFrameElement): void {
  frame.focus({ preventScroll: true });
  frame.addEventListener(
    "load",
    () => {
      if (document.activeElement !== frame) return;
      frame.blur(); // focusing what already has the focus does nothing
      frame.focus({ preventScroll: true });
    },
    { once: true },
  );
}

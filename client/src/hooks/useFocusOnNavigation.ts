import { useEffect, useRef } from 'react'
import { useLocation } from 'wouter'
import { HUB_FIRST_PAINT_ID } from '@/lib/firstPaint'

/**
 * Moves the keyboard's place to the page that has just opened, which a link
 * inside the app doesn't do by itself. Not on the first page of a visit: the
 * browser starts that one at its top, where the first Tab offers "Skip to main
 * content" and then the menu. Taking the place there skipped both, and laid
 * the page out as it was being put in (2026-12-25).
 */
export function useFocusOnNavigation() {
  const [location] = useLocation()
  const opened = useRef(location)
  useEffect(() => {
    if (opened.current === location) return
    opened.current = location
    // The server's copy of the page (ADR-89) has a <main> too, and it comes
    // first and is about to go. Focus already on it is handed over as it goes.
    const drawn = document.getElementById(HUB_FIRST_PAINT_ID)
    if (drawn?.contains(document.activeElement)) return
    const main = [...document.querySelectorAll<HTMLElement>('main')].find((m) => !drawn?.contains(m))
    if (main) {
      main.setAttribute('tabIndex', '-1')
      main.focus({ preventScroll: true })
    }
  }, [location])
}

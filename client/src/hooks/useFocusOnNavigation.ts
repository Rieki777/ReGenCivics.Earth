import { useEffect } from 'react'
import { useLocation } from 'wouter'
import { HUB_FIRST_PAINT_ID } from '@/lib/firstPaint'

export function useFocusOnNavigation() {
  const [location] = useLocation()
  useEffect(() => {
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

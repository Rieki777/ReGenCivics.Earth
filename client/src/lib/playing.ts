/**
 * Whether something plays that a reload would cut off (serviceWorkerReload.ts).
 *
 * The site's own music says so itself, also while the tab is in the background
 * (contexts/AudioContext.tsx). A film counts from the press that started it for
 * as long as it stands on the page: what happens inside another site's player
 * we can't see.
 */
let music = false;

export function musicPlays(plays: boolean): void {
  music = plays;
}

export const somethingPlays = (): boolean => music || document.querySelector("[data-film]") !== null;

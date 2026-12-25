/**
 * Runs the app once the hub's stylesheet is here. It doesn't hold up the
 * page's first sign of life any more (server/_core/first-sign.tsx), so on a
 * line where it came last the app would draw itself without any style. It is
 * usually long there: it weighs half of the app's code and is asked for first.
 */
const LATEST_MS = 5_000;

export function whenStyled(start: () => void): void {
  const sheet = document.querySelector<HTMLLinkElement>("link[data-hub-css]");
  if (!sheet || sheet.sheet || sheet.dataset.failed) {
    // The head's own script turns it on as it loads; this one may be a step
    // ahead of it. One that has failed is asked for once more by being turned on.
    if (sheet) sheet.media = "all";
    start();
    return;
  }
  let started = false;
  const go = () => {
    if (started) return;
    started = true;
    window.clearTimeout(latest);
    sheet.media = "all";
    start();
  };
  // An app without its style is still better than none.
  const latest = window.setTimeout(go, LATEST_MS);
  sheet.addEventListener("load", go, { once: true });
  sheet.addEventListener("error", go, { once: true });
}

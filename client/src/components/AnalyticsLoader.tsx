/**
 * AnalyticsLoader - Umami analytics and Core Web Vitals, only with a yes.
 *
 * The tracker's script is added the first time someone accepts cookies. It
 * cannot be taken out again: once it has run, it listens for page changes for
 * as long as the page is open, whatever happens to its script tag. So a "no",
 * and the time between "Manage Cookies" and a new answer, switch it off with
 * the flag it reads before each report. A later "yes" lifts the flag, and the
 * same tracker carries on.
 */

import { useEffect, useRef } from "react";
import { useCookieConsent } from "./CookieConsent";
import { onCLS, onINP, onLCP, onFCP, onTTFB } from "web-vitals";

const ANALYTICS_SCRIPT_ID = "umami-analytics";
/** Umami's own switch: with any value here it reports nothing. */
const UMAMI_OFF_KEY = "umami.disabled";

function setTrackerOff(off: boolean) {
  try {
    if (off) localStorage.setItem(UMAMI_OFF_KEY, "1");
    else localStorage.removeItem(UMAMI_OFF_KEY);
  } catch {
    // No storage: a "yes" could not have been kept either, so nothing is loaded.
  }
}

export default function AnalyticsLoader() {
  const { hasConsented, hasDeclined } = useCookieConsent();

  useEffect(() => {
    const loaded = document.getElementById(ANALYTICS_SCRIPT_ID) !== null;
    if (!hasConsented) {
      // Someone new who hasn't answered has nothing to switch off.
      if (hasDeclined || loaded) setTrackerOff(true);
      return;
    }
    setTrackerOff(false);

    const endpoint = import.meta.env.VITE_ANALYTICS_ENDPOINT;
    const websiteId = import.meta.env.VITE_ANALYTICS_WEBSITE_ID;
    if (!endpoint || !websiteId || loaded) return;

    const script = document.createElement("script");
    script.id = ANALYTICS_SCRIPT_ID;
    script.defer = true;
    script.src = `${endpoint}/umami`;
    script.dataset.websiteId = websiteId;
    const nonce = (window as any).__NONCE__;
    if (nonce) script.setAttribute("nonce", nonce);
    document.head.appendChild(script);
  }, [hasConsented, hasDeclined]);

  // Core Web Vitals go to Umami too. The library has no way to stop listening,
  // so it is started once, and each report asks for the answer as it is then.
  const mayReport = useRef(false);
  const vitalsStarted = useRef(false);
  useEffect(() => {
    mayReport.current = hasConsented;
    if (hasConsented && !vitalsStarted.current) {
      vitalsStarted.current = true;
      const report = (name: string, value: number) => {
        if (!mayReport.current) return;
        if (typeof (window as any).umami?.track === 'function') {
          (window as any).umami.track('web-vital', { metric: name, value: Math.round(name === 'CLS' ? value * 1000 : value) });
        }
      };
      onCLS(m => report('CLS', m.value));
      onINP(m => report('INP', m.value));
      onLCP(m => report('LCP', m.value));
      onFCP(m => report('FCP', m.value));
      onTTFB(m => report('TTFB', m.value));
    }
    return () => { mayReport.current = false; };
  }, [hasConsented]);

  return null; // This is a side-effect-only component
}

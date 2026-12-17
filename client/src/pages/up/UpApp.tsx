import { Suspense, useEffect, useLayoutEffect, useRef } from "react";
import { Route, Router, Switch, useLocation } from "wouter";
import "./up.css";
import UpNav from "./UpNav";
import UpFooter from "./UpFooter";
import { UpBaseContext, UpSignInProvider, upImg } from "./upUi";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { UP_INVITE_KEY, UP_JOIN_KEY } from "./upJoinKey";
import { upPageMeta } from "@shared/upMeta";

/**
 * The United Planet app (ADR-81). App.tsx mounts this on hosts starting "up."
 * (base "") and under /up on every other host (base "/up"). It has its own nav,
 * footer and look, scoped under .up-root, and shares the hub's sign-in.
 */
// Every page ships inside this one chunk. Lazy pages made a third hop (hub
// bundle, then this chunk, then the page) before anything painted, which put
// the mobile LCP at 6 to 7 seconds in the live Lighthouse run. The pages are
// small; the server also preloads this chunk on UP requests (server/_core/up-crawler.ts).
import Home from "./UpHome";
import Quests from "./UpQuests";
import Quest from "./UpQuest";
import League from "./UpLeague";
import Upgrade from "./UpUpgrade";
import Games from "./UpGames";
import HowItWorks from "./UpHowItWorks";
import Embassies from "./UpEmbassies";
import Passport from "./UpPassport";
import Invite from "./UpInvite";
import Join from "./UpJoin";
import Curate from "./UpCurate";
import NotFound from "./UpNotFound";


/** Each page starts at the top (unless a #section was asked for) and names itself in the tab. */
function UpPageChange() {
  const [location] = useLocation();
  const first = useRef(true);
  useEffect(() => {
    // Not on the first render: the page already starts at the top, and someone
    // may have scrolled the server's first paint before the app arrived.
    if (!first.current && !window.location.hash) window.scrollTo({ top: 0, behavior: "auto" });
    first.current = false;
    document.title = upPageMeta(location).title;
  }, [location]);
  return null;
}

/**
 * The server draws the home page's nav and hero as plain HTML before #root
 * (server/_core/up-first-paint.ts). Remove it in the same frame the app first
 * paints its own copy, so nothing flashes or moves.
 */
function useRemoveFirstPaint() {
  useLayoutEffect(() => {
    document.getElementById("up-first-paint")?.remove();
  }, []);
}

/** The tab says United Planet: its own favicon, theme colour and page background. */
function useUpIdentity() {
  useEffect(() => {
    document.querySelectorAll<HTMLLinkElement>('link[rel="icon"], link[rel="shortcut icon"], link[rel="apple-touch-icon"]').forEach((l) => l.remove());
    const icon = document.createElement("link");
    icon.rel = "icon";
    icon.href = upImg("up-icon-color.png", 96);
    document.head.appendChild(icon);
    let theme = document.head.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (!theme) {
      theme = document.createElement("meta");
      theme.name = "theme-color";
      document.head.appendChild(theme);
    }
    theme.content = "#0b0420";
    document.documentElement.style.backgroundColor = "#0b0420";
    document.body.style.backgroundColor = "#0b0420";
  }, []);
}

/** Someone who arrived on a personal link gets it recorded once they are signed in. */
function useRecordJoinCode() {
  const { isAuthenticated } = useAuth();
  const utils = trpc.useUtils();
  const record = trpc.upGame.recordJoinCode.useMutation({
    onSettled: () => {
      try {
        localStorage.removeItem(UP_JOIN_KEY);
      } catch {
        /* storage blocked */
      }
      utils.upGame.me.invalidate();
    },
  });
  useEffect(() => {
    if (!isAuthenticated || record.isPending || record.isSuccess) return;
    let code: string | null = null;
    try {
      code = localStorage.getItem(UP_JOIN_KEY);
    } catch {
      code = null;
    }
    if (code) record.mutate({ code });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated]);
}

/** An invitation opened before sign-in is accepted once the visitor is signed in. */
function useAcceptPendingInvitation() {
  const { isAuthenticated } = useAuth();
  const utils = trpc.useUtils();
  const accept = trpc.upGame.acceptInvitation.useMutation({
    onSettled: () => {
      try {
        localStorage.removeItem(UP_INVITE_KEY);
      } catch {
        /* storage blocked */
      }
      utils.upGame.me.invalidate();
    },
  });
  useEffect(() => {
    if (!isAuthenticated || accept.isPending || accept.isSuccess) return;
    let token: string | null = null;
    try {
      token = localStorage.getItem(UP_INVITE_KEY);
    } catch {
      token = null;
    }
    if (token && /^[A-Za-z0-9_-]{16,64}$/.test(token)) accept.mutate({ token });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated]);
}

function UpRoutes() {
  useRecordJoinCode();
  useAcceptPendingInvitation();
  return (
    <Switch>
      <Route path="/"><Home /></Route>
      <Route path="/quests"><Quests /></Route>
      <Route path="/quests/:slug">{(p) => <Quest slug={p.slug} />}</Route>
      <Route path="/leagues/:league">{(p) => <League league={p.league} />}</Route>
      <Route path="/upgrades/:slug">{(p) => <Upgrade slug={p.slug} />}</Route>
      <Route path="/games"><Games /></Route>
      <Route path="/how-it-works"><HowItWorks /></Route>
      <Route path="/embassies"><Embassies /></Route>
      <Route path="/passport"><Passport /></Route>
      <Route path="/invite/:token">{(p) => <Invite token={p.token} />}</Route>
      <Route path="/join/:code">{(p) => <Join code={p.code} />}</Route>
      <Route path="/curate"><Curate /></Route>
      <Route><NotFound /></Route>
    </Switch>
  );
}

export default function UpApp({ base = "" }: { base?: string }) {
  useUpIdentity();
  useRemoveFirstPaint();
  return (
    <UpBaseContext.Provider value={base}>
      <Router base={base}>
        <UpSignInProvider>
          <div className="up-root">
            <a href="#up-main" className="up-skip-link">Skip to main content</a>
            <UpPageChange />
            <UpNav />
            <main id="up-main" className="up-main">
              <Suspense fallback={<div style={{ minHeight: "70vh" }} aria-hidden="true" />}>
                <UpRoutes />
              </Suspense>
            </main>
            <UpFooter />
          </div>
        </UpSignInProvider>
      </Router>
    </UpBaseContext.Provider>
  );
}

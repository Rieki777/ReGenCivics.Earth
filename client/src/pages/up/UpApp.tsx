import { lazy, Suspense, useEffect, useLayoutEffect, useRef } from "react";
import { Route, Router, Switch, useLocation } from "wouter";
import "./up.css";
import UpNav from "./UpNav";
import UpFooter from "./UpFooter";
import { UpBaseContext, UpSignInProvider, upImg } from "./upUi";
import { useAuth } from "@/_core/hooks/useAuth";
import { unpressed } from "@/lib/pressFailed";
import { trpc } from "@/lib/trpc";
import { takeJoinCode } from "./upJoinKey";
import { usePendingAfterSignIn } from "./usePendingAfterSignIn";
import { UpWordsFromPage, useUpEditing } from "./UpWordsFromPage";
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
import Council from "./UpCouncil";
import Confirm from "./UpConfirm";
import NotFound from "./UpNotFound";

// Pages and tools a handful of people ever open, so nobody else loads them.
const Curate = lazy(() => import("./UpCurate"));
const EditTools = lazy(() => import("./UpEditTools"));
const CouncilInvitation = lazy(() => import("./UpCouncilInvitation"));
const Partner = lazy(() => import("./UpPartner"));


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
 * The server draws the home, Quest and Council pages as plain HTML before #root
 * (server/_core/up-first-paint.tsx). Remove it in the same frame the app first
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
    // The built site's server has put them there already (up-crawler.ts).
    if (!document.head.querySelector("link[data-up-icon]")) {
      document.querySelectorAll<HTMLLinkElement>('link[rel="icon"], link[rel="shortcut icon"], link[rel="apple-touch-icon"]').forEach((l) => l.remove());
      const icon = document.createElement("link");
      icon.rel = "icon";
      icon.href = upImg("up-icon-color.png", 96);
      document.head.appendChild(icon);
    }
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
    ...unpressed,
    onSettled: () => {
      utils.upGame.me.invalidate();
    },
  });
  useEffect(() => {
    if (!isAuthenticated || record.isPending || record.isSuccess) return;
    const code = takeJoinCode();
    if (code) record.mutate({ code });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated]);
}

function UpRoutes() {
  useRecordJoinCode();
  usePendingAfterSignIn();
  return (
    <Switch>
      <Route path="/"><Home /></Route>
      <Route path="/quests"><Quests /></Route>
      <Route path="/quests/:slug">{(p) => <Quest key={p.slug} slug={p.slug} />}</Route>
      <Route path="/quests/:slug/council">{(p) => <Council key={p.slug} slug={p.slug} />}</Route>
      <Route path="/leagues/:league">{(p) => <League league={p.league} />}</Route>
      <Route path="/upgrades/:slug">{(p) => <Upgrade slug={p.slug} />}</Route>
      <Route path="/games"><Games /></Route>
      <Route path="/how-it-works"><HowItWorks /></Route>
      <Route path="/embassies"><Embassies /></Route>
      <Route path="/passport"><Passport /></Route>
      <Route path="/invite/:token">{(p) => <Invite token={p.token} />}</Route>
      <Route path="/join/:code">{(p) => <Join code={p.code} />}</Route>
      <Route path="/curate"><Curate /></Route>
      <Route path="/contributions"><Confirm /></Route>
      <Route path="/council-invitation"><CouncilInvitation /></Route>
      <Route path="/partner"><Partner /></Route>
      <Route><NotFound /></Route>
    </Switch>
  );
}

/** "Edit this page", for United Planet's editors. Everyone else's app never asks for it. */
function UpEditing() {
  const { canEdit } = useUpEditing();
  return canEdit ? <Suspense fallback={null}><EditTools /></Suspense> : null;
}

export default function UpApp({ base = "" }: { base?: string }) {
  useUpIdentity();
  useRemoveFirstPaint();
  return (
    <UpBaseContext.Provider value={base}>
      <Router base={base}>
        <UpSignInProvider>
          <UpWordsFromPage>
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
              <UpEditing />
            </div>
          </UpWordsFromPage>
        </UpSignInProvider>
      </Router>
    </UpBaseContext.Provider>
  );
}

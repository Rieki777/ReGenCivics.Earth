import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Route, Switch, Redirect, useLocation } from "wouter";
import { lazy, Suspense, ReactNode, type ComponentType } from "react";
import ErrorBoundary from "./components/ErrorBoundary";
import { captureOfferTokenFromLocation } from "./lib/offerStatusToken";
import { captureUpPrivateLink, watchUpPrivateLinks } from "./lib/upPrivateLink";
import { isUpBasePath, isUpHostname, UP_PATH_BASE } from "@shared/upRoutes";

// A private offer status link (/offer#<token>) leaves the address bar before
// anything else runs: this module evaluates before main.tsx registers
// Sentry's deferred init and before React renders, so neither Sentry's
// location and history records nor analytics ever hold the token
// (build spec 2026-09-27, section 10.1).
captureOfferTokenFromLocation();
// United Planet's private links (/council-invitation#..., /partner#...), the same way.
captureUpPrivateLink();
watchUpPrivateLinks();

/**
 * lazyWithRetry — retry a dynamic import once after a short backoff before
 * surfacing the failure. Mitigates the "404 on first load, works on reload"
 * pattern Rye reported for /investor on 2026-04-24, which is almost always
 * a transient chunk-fetch race (CDN cache fill, slow Cloudflare edge,
 * service-worker priming) rather than a permanent failure. After two
 * attempts we still throw so ErrorBoundary kicks in normally.
 */
function lazyWithRetry<T extends ComponentType<any>>(
  factory: () => Promise<{ default: T }>,
): ReturnType<typeof lazy<T>> {
  return lazy(async () => {
    try {
      return await factory();
    } catch (err) {
      await new Promise((r) => setTimeout(r, 350));
      return factory();
    }
  });
}
import { ThemeProvider } from "./contexts/ThemeContext";
import Navigation from "./components/Navigation";
// Decorative shell layers — lazy so they stay out of the initial bundle and
// don't delay first paint. They're purely ambient, so a null fallback is fine.
const MycelialBackground = lazy(() => import("./components/MycelialBackground").then(m => ({ default: m.MycelialBackground })));
const AnimationLayer = lazy(() => import("./components/AnimationLayer").then(m => ({ default: m.AnimationLayer })));
// Chrome that shows nothing until someone reaches for it, plus the footer
// below the page: each its own chunk, mounted once the page is idle
// (AfterPageIdle), so a phone on a slow network spends its first seconds on
// the page itself (2026-12-17).
const WizardRadialMenu = lazy(() => import("./components/mobile/WizardRadialMenu").then(m => ({ default: m.WizardRadialMenu })));
const HarvestCaptureModal = lazy(() => import("./components/HarvestCaptureModal").then(m => ({ default: m.HarvestCaptureModal })));
const MobileMoreMenu = lazy(() => import("./components/mobile/MobileMoreMenu").then(m => ({ default: m.MobileMoreMenu })));
const SiteFooter = lazy(() => import("./components/SiteFooter"));
import { AfterPageIdle } from "./components/AfterPageIdle";
import { PageIsHere } from "./components/PageIsHere";
import { firstScreenFirst } from "./lib/firstScreen";
import { justCameBack, leaveFirstPage, openedAtItsTop } from "./lib/firstPage";
import { HARVEST_CAPTURE_EVENT } from "./components/harvestCaptureEvent";
import { endFirstPaintMode, removeHubFirstPaint } from "./lib/firstPaint";
import { StructuredData } from "./components/StructuredData";
import { TaoSpinner } from "./components/TaoSpinner";
import { AdminAuthGate } from "./components/admin/AdminAuthGate";
import { TaoErrorState } from "./components/TaoErrorState";
const CookieConsent = lazy(() => import("./components/CookieConsent"));
import AnalyticsLoader from "./components/AnalyticsLoader";
const ReGenGuide = lazy(() => import("./components/ReGenGuide"));
import AMABanner from "./components/AMABanner";
import { GameHookBanner } from "./components/GameHookBanner";
import { ScrollToTop } from "./components/ScrollToTop";
const ExitIntentCapture = lazy(() => import("./components/ExitIntentCapture").then(m => ({ default: m.ExitIntentCapture })));
const CommandPalette = lazy(() => import("./components/CommandPalette"));
import { AudioProvider } from "./contexts/AudioContext";
import { ReGenGuideProvider } from "./contexts/ReGenGuideContext";

import { getCurrentSeason } from "@/lib/seasons";
import { useGlobalScrollReveal } from "./hooks/useGlobalScrollReveal";
import { usePageVisitTracker } from "./hooks/usePageVisitTracker";
import { captureReferral } from "./components/SharePrompt";
import { useReferralCapture } from "./hooks/useReferralCapture";
import { useReferralAttribute } from "./hooks/useReferralAttribute";
import { useFocusOnNavigation } from "./hooks/useFocusOnNavigation";
import { useAuth } from "./_core/hooks/useAuth";
import { useUserStream } from "./hooks/useUserStream";
import { useEffect, useLayoutEffect, useState } from "react";
import { useLocation as useWouterLocation } from "wouter";
import { trpc } from "@/lib/trpc";
const OnboardingWizard = lazy(() => import("./components/OnboardingWizard").then(m => ({ default: m.OnboardingWizard })));
// Not lazy: for a first visit the welcome is the first thing on screen (and
// Lighthouse's LCP element on most hub pages), so it paints with the first
// render instead of waiting for a chunk of its own.
import { RegenIntroGate } from "./components/RegenIntroGate";

/** Window events whose overlays load after the page is idle; AfterPageIdle replays early ones. */
const MORE_MENU_EVENTS = ["open-mobile-more"] as const;
const HARVEST_EVENTS = [HARVEST_CAPTURE_EVENT] as const;
const PALETTE_EVENTS = ["open-command-palette"] as const;

/** Pages where the first-visit welcome stays closed: a private offer, and the forms people are sent to fill in. */
export function skipsIntroGate(path: string): boolean {
  return path === "/offer" || path === "/apply" || path.startsWith("/apply/") || path === "/tools/submit" || path === "/sign-in";
}

// Routes that bypass site chrome (nav, footer, background effects)
const ADMIN_ROUTES = ["/admin", "/admin/"];
function isAdminRoute(path: string) {
  return path === "/admin" || path.startsWith("/admin/") || path === "/admin-create";
}

/** A live session board fills the screen: no site navigation, footer, or overlays (ADR-68). */
function isSessionBoardRoute(path: string) {
  return path.startsWith("/season2/week/");
}

function AdminLocked({ children }: { children: ReactNode }) {
  return <AdminAuthGate>{children}</AdminAuthGate>;
}

/**
 * CORE subdomain (core.regencivics.earth) detection. The host is fixed for the
 * lifetime of the page, so App() can branch on this before its hooks without
 * violating the rules of hooks. See ADR: "CORE as a subdomain inside the
 * regen-civics monorepo" in .ai/docs/DECISIONS.md.
 */
function isCoreHost() {
  return typeof window !== "undefined" && window.location.hostname.startsWith("core.");
}
// The whole church app is one lazily-loaded chunk so it never bloats the main bundle.
const CoreApp = lazyWithRetry(() => import("./pages/core/CoreApp"));

/**
 * United Planet's game site (ADR-81): the root of any host starting "up.", and
 * /up on every other host, so regencivics.earth/up works before the up. DNS
 * record exists and is where sign-in returns. Fixed for the page's lifetime,
 * like isCoreHost, so App() can branch before any hook runs.
 */
function upAppBase(): string | null {
  if (typeof window === "undefined") return null;
  if (isUpHostname(window.location.hostname)) return "";
  if (isUpBasePath(window.location.pathname)) return UP_PATH_BASE;
  return null;
}
const UpApp = lazyWithRetry(() => import("./pages/up/UpApp"));
// Lazy load pages for better initial load performance
const Home = lazy(() => import("./pages/Home"));
const Quest = lazy(() => import("./pages/Quest"));
const Multiplayer = lazy(() => import("./pages/Multiplayer"));
const Board = lazy(() => import("./pages/Board"));
const Watch = lazy(() => import("./pages/Watch"));
const Opportunity = lazyWithRetry(() => import("./pages/Opportunity"));
// Form and InvestmentForm removed, both routes redirect to /connect and /investor respectively
const Socials = lazy(() => import("./pages/Socials"));
const Seasons = lazy(() => import("./pages/Seasons"));
const Season2 = lazy(() => import("./pages/Season2"));
const Schedule = lazy(() => import("./pages/Schedule"));
const Recordings = lazy(() => import("./pages/Recordings"));
const InteropSessions = lazy(() => import("./pages/InteropSessions"));
const SeasonSchedule = lazy(() => import("./pages/SeasonSchedule"));
const SessionBoard = lazy(() => import("./pages/SessionBoard"));
const VillageOs = lazy(() => import("./pages/VillageOs"));
const VillageOsHost = lazy(() => import("./pages/VillageOsHost"));
const Team = lazy(() => import("./pages/Team"));
const Game = lazy(() => import("./pages/Game"));
const Bionomics = lazy(() => import("./pages/Bionomics"));
const BionomicsEdit = lazy(() => import("./pages/BionomicsEdit"));
const HealTheLand = lazy(() => import("./pages/HealTheLand"));
const HymnBook = lazy(() => import("./pages/HymnBook"));
const HymnPlayer = lazy(() => import("./pages/HymnPlayer"));
const Assembly = lazy(() => import("./pages/Assembly"));
const GameMechanics = lazy(() => import("./pages/GameMechanics"));
const ToolsLibrary = lazy(() => import("./pages/ToolsLibrary"));
const ToolDetail = lazy(() => import("./pages/ToolDetail"));
const ToolSubmit = lazy(() => import("./pages/ToolSubmit"));
const PlaysLibrary = lazy(() => import("./pages/PlaysLibrary"));
const PlayDetail = lazy(() => import("./pages/PlayDetail"));
const Bounties = lazy(() => import("./pages/Bounties"));
const BountyDetail = lazy(() => import("./pages/BountyDetail"));
const PlaySubmit = lazy(() => import("./pages/PlaySubmit"));
const Calculator = lazy(() => import("./pages/Calculator"));
const NotFound = lazy(() => import("./pages/NotFound"));
const Fund = lazy(() => import("./pages/Fund"));
const Land = lazy(() => import("./pages/Land"));
const Ally = lazy(() => import("./pages/Ally"));
const Play = lazy(() => import("./pages/Play"));
const Blog = lazy(() => import("./pages/Blog"));
const BlogPost = lazy(() => import("./pages/BlogPost"));
const Apply = lazy(() => import("./pages/Apply"));
const ApplySuccess = lazy(() => import("./pages/ApplySuccess"));
const ApplyStatus = lazy(() => import("./pages/ApplyStatus"));
const VillageProfile = lazy(() => import("./pages/VillageProfile"));
const AllianceApply = lazy(() => import("./pages/AllianceApply"));
const AllianceApplyStatus = lazy(() => import("./pages/AllianceApplyStatus"));
const MyApplications = lazy(() => import("./pages/MyApplications"));
const AdminApplications = lazy(() => import("./pages/AdminApplications"));
const AdminApplicationDetail = lazy(() => import("./pages/AdminApplicationDetail"));
const InvestorContact = lazy(() => import("./pages/InvestorContact"));
const ClaimSeeds = lazy(() => import("./pages/ClaimSeeds"));
const Connect = lazy(() => import("./pages/Connect"));
const Admin = lazy(() => import("./pages/Admin"));
const AdminCreate = lazy(() => import("./pages/AdminCreate"));
const AdminVoiceRules = lazy(() => import("./pages/AdminVoiceRules"));
const AdminCalls = lazy(() => import("./pages/AdminCalls"));
const AdminFunding = lazy(() => import("./pages/AdminFunding"));
const AdminGovernanceForks = lazy(() => import("./pages/AdminGovernanceForks"));
const AdminBuildersPool = lazy(() => import("./pages/AdminBuildersPool"));
const Showcase = lazy(() => import("./pages/Showcase"));
const CrowdPooling = lazy(() => import("./pages/CrowdPooling"));
const CrowdPoolingProjects = lazy(() => import("./pages/CrowdPoolingProjects"));
const PlayerProfile = lazy(() => import("./pages/PlayerProfile"));
const PlayerProfileByHandle = lazy(() => import("./pages/PlayerProfileByHandle"));
const BridgeHypha = lazy(() => import("./pages/BridgeHypha"));
const GovCreate = lazy(() => import("./pages/GovCreate"));
const GovTenant = lazy(() => import("./pages/GovTenant"));
const StorytellerStories = lazy(() => import("./pages/StorytellerStories"));
const GovBackField = lazy(() => import("./pages/GovBackField"));
const CreateCampaign = lazy(() => import("./pages/CreateCampaign"));
// /campaign/:id is the project page now: public campaigns 301 on the server
// (server/lib/campaign-redirect.ts); this moves the rest in the browser.
const CampaignRedirect = lazy(() => import("./pages/CampaignRedirect"));
const CampaignManage = lazy(() => import("./pages/CampaignManage"));
const CampaignAnalytics = lazy(() => import("./pages/CampaignAnalytics"));
const ProjectPage = lazy(() => import("./pages/ProjectPage"));
const SignIn = lazy(() => import("./pages/SignIn"));
const CampaignUpdatesUnsubscribe = lazy(() => import("./pages/CampaignUpdatesUnsubscribe"));
// The private status page for one offer, for people who offered without an account.
const OfferStatus = lazy(() => import("./pages/OfferStatus"));
const MapPage = lazy(() => import("./pages/Map"));
const ProjectComparison = lazy(() => import("./pages/ProjectComparison"));
const Governance = lazy(() => import("./pages/Governance"));
const ReGenCoCreatorsGuide = lazy(() => import("./pages/ReGenCoCreatorsGuide"));
const RegenCommunityOnboarding = lazy(() => import("./pages/RegenCommunityOnboarding"));
const LOI = lazy(() => import("./pages/LOI"));
const TermsOfUse = lazy(() => import("./pages/TermsOfUse"));
const PrivacyPolicy = lazy(() => import("./pages/PrivacyPolicy"));
const Disclaimers = lazy(() => import("./pages/Disclaimers"));
const Unsubscribe = lazy(() => import("./pages/Unsubscribe"));
const EmailPreferences = lazy(() => import("./pages/EmailPreferences"));
const Community = lazy(() => import("./pages/Community"));
const Notifications = lazy(() => import("./pages/Notifications"));
const NotificationSettings = lazy(() => import("./pages/NotificationSettings"));
const CommunityCategory = lazy(() => import("./pages/CommunityCategory"));
const CommunityPost = lazy(() => import("./pages/CommunityPost"));
const CommunityNewPost = lazy(() => import("./pages/CommunityNewPost"));
const CommunityTagFilter = lazy(() => import("./pages/CommunityTagFilter"));
const CommunityChains = lazy(() => import("./pages/CommunityChains"));
const CommunitySeekingTeam = lazy(() => import("./pages/CommunitySeekingTeam"));
const QuestSuggestions = lazy(() => import("./pages/QuestSuggestions"));
const UserForumProfile = lazy(() => import("./pages/UserForumProfile"));
const AdminModeration = lazy(() => import("./pages/AdminModeration"));
const Glossary = lazy(() => import("./pages/Glossary"));
const Learn = lazy(() => import("./pages/Learn"));
const LearnArticle = lazy(() => import("./pages/LearnArticle"));
const FeatureSuggestions = lazy(() => import("./pages/FeatureSuggestions"));
const Tokenomics = lazy(() => import("./pages/Tokenomics"));
const Newsletter = lazy(() => import("./pages/Newsletter"));
const EventSeries = lazy(() => import("./pages/EventSeries"));

function NewsletterConfirm() {
  const token = new URLSearchParams(window.location.search).get('token') || '';
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>('loading');
  const confirmMutation = trpc.newsletter.confirm.useMutation({
    onSuccess: () => setStatus('success'),
    onError: () => setStatus('error'),
  });
  useEffect(() => { if (token) confirmMutation.mutate({ token }); else setStatus('error'); }, []);
  return (
    <div className="min-h-screen flex items-center justify-center bg-[#f0ebe3]">
      <div className="text-center p-8 max-w-md">
        {status === 'loading' && <p className="text-[#1a472a]">Confirming your subscription...</p>}
        {status === 'success' && (
          <>
            <h1 className="text-2xl font-bold text-[#1a472a] mb-3">You're confirmed!</h1>
            <p className="text-[#4a5568]">Welcome to the ReGen Civics newsletter. You'll receive updates about the ReGenerative Renaissance.</p>
          </>
        )}
        {status === 'error' && (
          <>
            <h1 className="text-2xl font-bold text-red-700 mb-3">Link expired or invalid</h1>
            <p className="text-[#4a5568]">This confirmation link may have expired (24h). Please subscribe again to receive a new link.</p>
          </>
        )}
      </div>
    </div>
  );
}
const ReGenGames = lazy(() => import("./pages/ReGenGames"));
const CustomGames = lazy(() => import("./pages/CustomGames"));
const CustomGamesApply = lazy(() => import("./pages/CustomGamesApply"));
const Network = lazy(() => import("./pages/Network"));
const BuildersPool = lazy(() => import("./pages/BuildersPool"));
const Marketplace = lazy(() => import("./pages/Marketplace"));
const Messages = lazy(() => import("./pages/Messages"));
const MemberDirectory = lazy(() => import("./pages/MemberDirectory"));
const CommunityGuidelines = lazy(() => import("./pages/CommunityGuidelines"));
const ShapeNextSession = lazy(() => import("./pages/ShapeNextSession"));
const Checkin = lazy(() => import("./pages/Checkin"));
const EventDetail = lazy(() => import("./pages/EventDetail"));
const Accessibility = lazy(() => import("./pages/Accessibility"));
// ReGen Ship (CORE program)
const Ship = lazy(() => import("./pages/ship/Ship"));
const ShipBook = lazy(() => import("./pages/ship/ShipBook"));
const ShipTheme = lazy(() => import("./pages/ship/ShipTheme"));
const ShipMap = lazy(() => import("./pages/ship/ShipMap"));
const Galley = lazy(() => import("./pages/ship/Galley"));
const ShipConcierge = lazy(() => import("./pages/ship/ShipConcierge"));
const ShipQuest = lazy(() => import("./pages/ship/ShipQuest"));
const ShipFleet = lazy(() => import("./pages/ship/ShipFleet"));
const ShipKeeper = lazy(() => import("./pages/ship/ShipKeeper"));
const ShipWinter = lazy(() => import("./pages/ship/ShipWinter"));
const ShipLog = lazy(() => import("./pages/ship/ShipLog"));
const ShipGuide = lazy(() => import("./pages/ship/ShipGuide"));
const CaptainsBook = lazy(() => import("./pages/ship/CaptainsBook"));
const ShipCrewListAction = lazy(() => import("./pages/ship/ShipCrewListAction"));
const ShipHomecoming = lazy(() => import("./pages/ship/ShipHomecoming"));
const ShipAdmin = lazy(() => import("./pages/ship/ShipAdmin"));
const ShipTerms = lazy(() => import("./pages/ship/ShipTerms"));
const ShipManifest = lazy(() => import("./pages/ship/ShipManifest"));
const ShipCrew = lazy(() => import("./pages/ship/ShipCrew"));
const ShipShipwright = lazy(() => import("./pages/ship/ShipShipwright"));

// Loading spinner component using Seed of Life
function PageLoader() {
  return <TaoSpinner size={72} fullPage={true} />;
}
function EB({ children }: { children: ReactNode }) {
  return (
    <ErrorBoundary>
      <Suspense fallback={<PageLoader />}>
        {children}
        <PageIsHere />
      </Suspense>
    </ErrorBoundary>
  );
}

function Router() {
  // make sure to consider if you need authentication for certain routes
  return (
    <Switch>
      <Route path={"/"}><EB><Home /></EB></Route>
      <Route path={"/form"}>{() => { window.location.replace('/connect'); return null; }}</Route>
      {/* United Planet's app mounts at load time (App below). Reaching /up from inside the hub reloads the page so it can. */}
      <Route path={"/up"}>{() => { window.location.assign("/up"); return null; }}</Route>
      {/* CORE lives on its own subdomain; on the main domain, /church sends users there. */}
      <Route path={"/church"}>{() => { window.location.replace('https://core.regencivics.earth'); return null; }}</Route>
      <Route path={"/quest/:slug"}><EB><Quest /></EB></Route>
      <Route path={"/watch/:videoId"}><EB><Watch /></EB></Route>
      <Route path={"/quest"}><EB><Quest /></EB></Route>
      <Route path={"/multiplayer"}><EB><Multiplayer /></EB></Route>
      <Route path={"/board"}><EB><Board /></EB></Route>

      {/* ReGen Ship (CORE program) */}
      <Route path={"/ship"}><EB><Ship /></EB></Route>
      <Route path={"/ship/inventory"}><EB><ShipManifest /></EB></Route>
      <Route path={"/ship/inventory/:slug"}><EB><ShipManifest /></EB></Route>
      <Route path={"/ship/book"}><EB><ShipBook /></EB></Route>
      <Route path={"/ship/theme"}><EB><ShipTheme /></EB></Route>
      <Route path={"/ship/map"}><EB><ShipMap /></EB></Route>
      <Route path={"/ship/galley"}><EB><Galley /></EB></Route>
      <Route path={"/ship/concierge"}><EB><ShipConcierge /></EB></Route>
      {/* The Free Voyage Giveaway and the free-voyage draw were retired on 15 Nov 2026:
          the ship is rented (book a voyage) or bought into. Old addresses go to booking. */}
      <Route path={"/ship/quest/rules"}><Redirect to="/ship/quest" /></Route>
      <Route path={"/ship/quest"}><EB><ShipQuest /></EB></Route>
      <Route path={"/ship/giveaway/rules"}><Redirect to="/ship/book" /></Route>
      <Route path={"/ship/giveaway"}><Redirect to="/ship/book" /></Route>
      {/* Nominations were retired on 15 Nov 2026 (Rye, Q-RG1). */}
      <Route path={"/ship/nominate"}><Redirect to="/ship/quest" /></Route>
      <Route path={"/ship/fleet"}><EB><ShipFleet /></EB></Route>
      <Route path={"/ship/crew"}><EB><ShipCrew /></EB></Route>
      <Route path={"/ship/shipwright"}><EB><ShipShipwright /></EB></Route>
      <Route path={"/ship/keeper"}><EB><ShipKeeper /></EB></Route>
      <Route path={"/ship/winter"}><EB><ShipWinter /></EB></Route>
      <Route path={"/ship/log"}><EB><ShipLog /></EB></Route>
      <Route path={"/ship/log/:slug"}><EB><ShipHomecoming /></EB></Route>
      <Route path={"/ship/guide"}><EB><ShipGuide /></EB></Route>
      <Route path={"/ship/terms"}><EB><ShipTerms /></EB></Route>
      <Route path={"/ship/voyage"}><EB><CaptainsBook /></EB></Route>
      <Route path={"/ship/crew-list/confirm"}><EB><ShipCrewListAction mode="confirm" /></EB></Route>
      <Route path={"/ship/crew-list/unsubscribe"}><EB><ShipCrewListAction mode="unsubscribe" /></EB></Route>
      {/* The Love Voyage article lives in the blog; /ship/honeymoon is the friendly shortcut. */}
      <Route path={"/ship/honeymoon"}>{() => { window.location.replace('/blog/more-than-one-honeymoon'); return null; }}</Route>
      <Route path={"/admin/ship"}><EB><AdminLocked><ShipAdmin /></AdminLocked></EB></Route>
      <Route path={"/fund"}><EB><Fund /></EB></Route>
      <Route path={"/land"}><EB><Land /></EB></Route>
      <Route path={"/ally"}><EB><Ally /></EB></Route>
      <Route path={"/play"}><EB><Play /></EB></Route>
      <Route path={"/opportunity"}><EB><Opportunity /></EB></Route>
      <Route path={"/governance"}><EB><Governance /></EB></Route>
      <Route path={"/co-creators-guide"}><EB><ReGenCoCreatorsGuide /></EB></Route>
      <Route path={"/regen-community-onboarding"}><EB><RegenCommunityOnboarding /></EB></Route>
      <Route path={"/tokenomics"}><EB><Tokenomics /></EB></Route>
      <Route path={"/loi"}><EB><LOI /></EB></Route>
      <Route path={"/404"}><EB><NotFound /></EB></Route>
      <Route path={"/investmentform"}>{() => { window.location.replace('/loi'); return null; }}</Route>
      <Route path={"/investor-form"}>{() => { window.location.replace('/loi'); return null; }}</Route>
      <Route path={"/socials"}><EB><Socials /></EB></Route>
      <Route path={"/seasons"}><EB><Seasons /></EB></Route>
      <Route path={"/season2"}><EB><Season2 /></EB></Route>
      <Route path={"/season2/week/:week"}><EB><SessionBoard /></EB></Route>
      <Route path={"/village-os"}><EB><VillageOs /></EB></Route>
      <Route path={"/village-os/host"}><EB><VillageOsHost /></EB></Route>
      <Route path={"/schedule"}><EB><Schedule /></EB></Route>
      <Route path={"/recordings"}><EB><Recordings /></EB></Route>
      <Route path={"/interop-sessions"}><EB><InteropSessions /></EB></Route>
      <Route path={"/season-schedule"}><EB><SeasonSchedule /></EB></Route>
      <Route path={"/checkin"}><EB><Checkin /></EB></Route>
      <Route path={"/checkin/:token"}><EB><Checkin /></EB></Route>
      <Route path={"/events/:id"}><EB><EventDetail /></EB></Route>
      <Route path={"/series/:season"}><EB><EventSeries /></EB></Route>
      <Route path={"/shape-next-session"}><EB><ShapeNextSession /></EB></Route>
      <Route path={"/team"}><EB><Team /></EB></Route>
      <Route path={"/game"}><EB><Game /></EB></Route>
      <Route path={"/calculator"}><EB><Calculator /></EB></Route>
      <Route path={"/blog"}><EB><Blog /></EB></Route>
      <Route path={"/blog/:slug"}><EB><BlogPost /></EB></Route>
      <Route path={"/apply"}><EB><Apply /></EB></Route>
      <Route path={"/apply/success"}><EB><ApplySuccess /></EB></Route>
      <Route path={"/apply/status"}><EB><ApplyStatus /></EB></Route>
      <Route path={"/apply/village"}><EB><VillageProfile /></EB></Route>
      <Route path={"/apply/alliance"}><EB><AllianceApply /></EB></Route>
      <Route path={"/apply/alliance/status"}><EB><AllianceApplyStatus /></EB></Route>
      <Route path={"/my-applications"}><EB><MyApplications /></EB></Route>
      <Route path={"/admin/applications"}><EB><AdminApplications /></EB></Route>
      <Route path={"/admin/application/:id"}><EB><AdminApplicationDetail /></EB></Route>
      <Route path={"/investor"}><Redirect to="/loi" /></Route>
      <Route path={"/investor/contact"}><EB><InvestorContact /></EB></Route>
      <Route path={"/claim-seeds"}><EB><ClaimSeeds /></EB></Route>
      <Route path={"/connect"}><EB><Connect /></EB></Route>
      <Route path={"/admin"}><EB><AdminLocked><Admin /></AdminLocked></EB></Route>
      <Route path={"/admin-create"}><EB><AdminLocked><AdminCreate /></AdminLocked></EB></Route>
      <Route path={"/admin/voice-rules"}><EB><AdminLocked><AdminVoiceRules /></AdminLocked></EB></Route>
      <Route path={"/admin/calls"}><EB><AdminLocked><AdminCalls /></AdminLocked></EB></Route>
      <Route path={"/admin/funding"}><EB><AdminLocked><AdminFunding /></AdminLocked></EB></Route>
      <Route path={"/admin/governance-forks"}><EB><AdminLocked><AdminGovernanceForks /></AdminLocked></EB></Route>
      <Route path={"/admin/builders-pool"}><EB><AdminLocked><AdminBuildersPool /></AdminLocked></EB></Route>
      <Route path={"/showcase"}><EB><Showcase /></EB></Route>
      <Route path={"/crowd-pooling"}><EB><CrowdPooling /></EB></Route>
      <Route path={"/crowd-pooling-projects"}>{() => <Redirect to="/campaigns" />}</Route>
      <Route path={"/crowdpool"}><Redirect to="/crowd-pooling" /></Route>
      <Route path={"/projects"}><Redirect to="/campaigns" /></Route>
      <Route path={"/investor-contact"}><Redirect to="/investor/contact" /></Route>
      <Route path={"/about"}><Redirect to="/team" /></Route>
      <Route path={"/compare-projects"}><EB><ProjectComparison /></EB></Route>
      <Route path={"/profile"}><EB><PlayerProfile /></EB></Route>
      <Route path={"/profile/:handle"}><EB><PlayerProfileByHandle /></EB></Route>
      <Route path={"/bridge/hypha/:bridgeKey"}><EB><BridgeHypha /></EB></Route>
      <Route path={"/community/decisions"}>{() => <Redirect to="/assembly" />}</Route>
      <Route path={"/community/decisions/stories"}><EB><StorytellerStories /></EB></Route>
      <Route path={"/gov/create"}><EB><GovCreate /></EB></Route>
      <Route path={"/gov/:slug/backfield"}><EB><GovBackField /></EB></Route>
      <Route path={"/gov/:slug"}><EB><GovTenant /></EB></Route>
      <Route path={"/create-campaign"}><EB><CreateCampaign /></EB></Route>
      <Route path={"/campaigns"}><EB><CrowdPoolingProjects /></EB></Route>
      <Route path={"/campaign/:id"}><EB><CampaignRedirect /></EB></Route>
      <Route path={"/campaign/:id/manage"}><EB><CampaignManage /></EB></Route>
      <Route path={"/campaign/:id/analytics"}><EB><CampaignAnalytics /></EB></Route>
      <Route path={"/project/:key"}><EB><ProjectPage /></EB></Route>
      <Route path={"/sign-in"}><EB><SignIn /></EB></Route>
      <Route path={"/campaign-updates/unsubscribe"}><EB><CampaignUpdatesUnsubscribe /></EB></Route>
      <Route path={"/offer"}><EB><OfferStatus /></EB></Route>
      <Route path={"/map"}><EB><MapPage /></EB></Route>
      <Route path={"/risk-disclosure"}><Redirect to="/disclaimers" /></Route>
      <Route path={"/terms-of-use"}><EB><TermsOfUse /></EB></Route>
      <Route path={"/privacy-policy"}><EB><PrivacyPolicy /></EB></Route>
      <Route path={"/disclaimers"}><EB><Disclaimers /></EB></Route>
      <Route path={"/unsubscribe"}><EB><Unsubscribe /></EB></Route>
      <Route path={"/preferences"}><EB><EmailPreferences /></EB></Route>
      <Route path={"/email-preferences"}><EB><EmailPreferences /></EB></Route>
      <Route path={"/notifications"}><EB><Notifications /></EB></Route>
      <Route path={"/settings/notifications"}><EB><NotificationSettings /></EB></Route>
      <Route path={"/community"}><EB><Community /></EB></Route>
      <Route path={"/community/c/:slug"}><EB><CommunityCategory /></EB></Route>
      <Route path={"/community/post/:id"}><EB><CommunityPost /></EB></Route>
      <Route path={"/community/new"}><EB><CommunityNewPost /></EB></Route>
      <Route path={"/community/tag/:tag"}><EB><CommunityTagFilter /></EB></Route>
      <Route path={"/community/chains"}><EB><CommunityChains /></EB></Route>
      <Route path={"/community/seeking-team"}><EB><CommunitySeekingTeam /></EB></Route>
      <Route path={"/community/members"}><EB><MemberDirectory /></EB></Route>
      <Route path={"/community/guidelines"}><EB><CommunityGuidelines /></EB></Route>
      <Route path={"/messages/:conversationId?"}><EB><Messages /></EB></Route>
      <Route path={"/messages"}><EB><Messages /></EB></Route>
      <Route path={"/community/lessons"}>{() => <Redirect to="/community/tag/lesson" />}</Route>
      <Route path={"/community/seeking-support"}>{() => <Redirect to="/community/tag/seeking-support" />}</Route>
      <Route path={"/community/offering-support"}>{() => <Redirect to="/community/tag/offering-support" />}</Route>
      <Route path={"/community/quests"}><EB><QuestSuggestions /></EB></Route>
      <Route path={"/community/user/:id"}><EB><UserForumProfile /></EB></Route>
      <Route path={"/admin/moderation"}><EB><AdminLocked><AdminModeration /></AdminLocked></EB></Route>
      <Route path={"/accessibility"}><EB><Accessibility /></EB></Route>
      <Route path={"/glossary"}><EB><Glossary /></EB></Route>
      <Route path={"/learn/:slug"}><EB><LearnArticle /></EB></Route>
      <Route path={"/learn"}><EB><Learn /></EB></Route>
      <Route path={"/features"}><EB><FeatureSuggestions /></EB></Route>
      <Route path={"/newsletter"}><EB><Newsletter /></EB></Route>
      <Route path={"/newsletter/confirm"}><EB><NewsletterConfirm /></EB></Route>
      <Route path={"/bionomics/edit"}><EB><BionomicsEdit /></EB></Route>
      <Route path={"/bionomics"}><EB><Bionomics /></EB></Route>
      <Route path={"/economy"}><Redirect to="/bionomics" /></Route>
      <Route path={"/local-food-economy"}><Redirect to="/bionomics#local-food-economies" /></Route>
      <Route path={"/heal-the-land"}><EB><HealTheLand /></EB></Route>
      <Route path={"/hymn-book/:slug"}><EB><HymnPlayer /></EB></Route>
      <Route path={"/hymn-book"}><EB><HymnBook /></EB></Route>
      <Route path={"/assembly"}><EB><Assembly /></EB></Route>
      <Route path={"/proposals"}>{() => <Redirect to="/assembly" />}</Route>
      <Route path={"/game-mechanics"}><EB><GameMechanics /></EB></Route>
      <Route path={"/tools"}><EB><ToolsLibrary /></EB></Route>
      <Route path={"/tools/submit"}><EB><ToolSubmit /></EB></Route>
      <Route path={"/tools/:slug"}><EB><ToolDetail /></EB></Route>
      <Route path={"/plays"}><EB><PlaysLibrary /></EB></Route>
      <Route path={"/plays/submit"}><EB><PlaySubmit /></EB></Route>
      <Route path={"/plays/:slug"}><EB><PlayDetail /></EB></Route>
      <Route path={"/bounties"}><EB><Bounties /></EB></Route>
      <Route path={"/bounties/:id"}><EB><BountyDetail /></EB></Route>
      <Route path={"/regen-games"}><EB><ReGenGames /></EB></Route>
      <Route path={"/custom-games"}><EB><CustomGames /></EB></Route>
      <Route path={"/custom-games/apply"}><EB><CustomGamesApply /></EB></Route>
      {/* The return half of the foundation credit: every custom game links back
          to regencivics.earth, and this page links back out to every game. */}
      <Route path={"/network"}><EB><Network /></EB></Route>
      <Route path={"/builders-pool"}><EB><BuildersPool /></EB></Route>
      <Route path={"/federation"}><Redirect to="/network" /></Route>
      <Route path={"/marketplace"}><EB><Marketplace /></EB></Route>
      {/* Final fallback route (also serves /404; the earlier explicit /404 route handles direct hits) */}
      <Route><EB><NotFound /></EB></Route>
    </Switch>
  );
}

// NOTE: About Theme
// - First choose a default theme according to your design style (dark or light bg), than change color palette in index.css
//   to keep consistent foreground/background color across components
// - If you want to make theme switchable, pass `switchable` ThemeProvider and use `useTheme` hook

/** Renders OnboardingWizard for authenticated new users */
function OnboardingController() {
  const { user, isAuthenticated, loading } = useAuth();
  if (loading || !isAuthenticated || !user) return null;
  return <Suspense fallback={null}><OnboardingWizard user={user} /></Suspense>;
}

/** Handles returnTo redirect after login: if sessionStorage has a saved path, redirect there once authed */
function ReturnToHandler() {
  const { isAuthenticated, loading } = useAuth();
  const [, setLocation] = useWouterLocation();

  useEffect(() => {
    if (loading || !isAuthenticated) return;
    const returnTo = sessionStorage.getItem("returnTo");
    if (!returnTo || returnTo === "/" || returnTo.startsWith("/login")) return;
    sessionStorage.removeItem("returnTo");
    setLocation(returnTo);
  }, [isAuthenticated, loading, setLocation]);

  return null;
}

function AppInner() {
  useGlobalScrollReveal();
  useFocusOnNavigation();
  // Open the SSE stream once the user is authed. Replaces the
  // high-frequency polling loop in NotificationBell + activity feeds;
  // see server/_core/sse.ts for the broadcaster.
  const { isAuthenticated } = useAuth();
  useUserStream(isAuthenticated);
  return null;
}

/**
 * Strip transient OAuth error params from the URL on first paint. Without
 * this, a page loaded at /?error=auth_failed has those params captured into
 * the OAuth state on the next Sign In click, which means a SUCCESSFUL sign-in
 * still bounces the user back to /?error=auth_failed (perpetuating the
 * loop). Resolves both error= and auth_failed= because the server's catch
 * blocks emit the former and some legacy paths emit the latter.
 *
 * Intentionally runs before any UI consumer of those params; today no UI
 * reads them (verified via grep on 2026-04-25), so dropping silently is fine.
 */
function StripStaleAuthErrorParams() {
  useEffect(() => {
    if (typeof window === "undefined") return;
    const search = window.location.search;
    if (!search.includes("error=") && !search.includes("auth_failed=")) return;
    const url = new URL(window.location.href);
    url.searchParams.delete("error");
    url.searchParams.delete("auth_failed");
    const newSearch = url.search; // includes leading "?" if non-empty
    const cleanUrl = url.pathname + (newSearch || "") + url.hash;
    window.history.replaceState({}, "", cleanUrl);
  }, []);
  return null;
}

function MainApp() {
  const [location] = useLocation();
  // The server drew the first page (ADR-89); the first move to another page
  // ends that, so later pages fade in as before, and takes the copy away if
  // the drawn page never mounted to do it itself.
  const [firstLocation] = useState(location);
  useEffect(() => {
    if (location === firstLocation) return;
    endFirstPaintMode();
    removeHubFirstPaint();
  }, [location, firstLocation]);
  // In the frame a page is put in, before it is drawn.
  useLayoutEffect(() => {
    if (location !== firstLocation) leaveFirstPage();
    // Firefox puts a reader who comes Back where they were, but no further down
    // than the page it last measured goes, and that is the one they are
    // leaving. Asked for the height, it measures this one (/land from /apply:
    // 1,715px down instead of 5,000).
    if (justCameBack()) void document.documentElement.scrollHeight;
  }, [location, firstLocation]);
  // The far sections wait on the page a visit begins with, and on no other:
  // held back on Back as well, /team put Safari's readers 7,700px from the
  // words they had left (2026-12-25).
  useLayoutEffect(() => { if (openedAtItsTop()) firstScreenFirst(); }, []);
  const adminMode = isAdminRoute(location);
  // Admin pages and live session boards both drop the site chrome.
  const bareMode = adminMode || isSessionBoardRoute(location);
  // Track page visits for progress map milestones
  usePageVisitTracker();
  // Capture referral params on first load (sessionStorage stash + server
  // recordReferral so the landing row exists before signup).
  captureReferral();
  useReferralCapture();
  // Tie a stored referral to the signed-in user as soon as auth completes,
  // so "people you've brought in" lights up on the referrer's profile.
  useReferralAttribute();

  // Maintenance mode, toggle VITE_MAINTENANCE_MODE=true in Railway env vars before risky deploys
  const closed = import.meta.env.VITE_MAINTENANCE_MODE === "true";
  // The server still draws its pages then (ADR-89), over the notice.
  useLayoutEffect(() => {
    if (closed) removeHubFirstPaint();
  }, [closed]);
  if (closed) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#0d2818]">
        <TaoSpinner size={72} showQuote={false} fullPage={false} className="mb-6" />
        <p
          className="text-[#d4a574] text-lg font-light tracking-wide mt-2"
          style={{ fontFamily: "var(--font-body)" }}
        >
          We're tending the garden. Back shortly.
        </p>
        <p className="text-[#7a9e7a]/50 text-sm mt-3">regencivics.earth</p>
      </div>
    );
  }

  return (
    <ErrorBoundary fallback={<TaoErrorState />}>
      <AudioProvider>
      <ReGenGuideProvider>
      <ThemeProvider defaultTheme={adminMode ? "light" : "dark"} switchable={false}>
        <TooltipProvider>
          <Toaster />
          {!bareMode && <StructuredData />}
          {!bareMode && <div className={`seasonal-wash seasonal-wash--${getCurrentSeason()}`} />}
          {!bareMode && (
            <AfterPageIdle>
              <MycelialBackground />
              <AnimationLayer />
            </AfterPageIdle>
          )}
          {!bareMode && <AMABanner />}
          {!bareMode && <Navigation />}
          <main
            id="main-content"
            // The skip link leads here, so the keyboard has to be able to stand here.
            tabIndex={-1}
            className={
              adminMode && location === "/admin"
                ? "h-[100dvh] overflow-hidden p-0"
                : adminMode
                // Standalone admin pages (/admin/ship, /admin/builders-pool, ...)
                // sit on <body>, whose first-paint CSS in index.html is forest
                // green; the light theme then drew dark green text on it. Give
                // them the light surface themselves (found by pnpm ui:audit:live).
                ? "p-0 min-h-[100dvh] bg-background text-foreground"
                : bareMode
                ? "p-0"
                : "pb-[calc(5rem_+_env(safe-area-inset-bottom,0px))]"
            }
          >
            <Router />
          </main>
          {!bareMode && !location.startsWith("/bionomics") && !location.startsWith("/economy") && !location.startsWith("/admin") && (
            location === "/" || location.startsWith("/play") || location.startsWith("/quest") || location.startsWith("/game") || location.startsWith("/local-food")
          ) && (
            <GameHookBanner
              variant={
                location.startsWith("/play") ? "play"
                : location.startsWith("/quest") ? "quest"
                : location.startsWith("/game") ? "game"
                : location.startsWith("/local-food") ? "food"
                : "home"
              }
            />
          )}
          {!bareMode && <AfterPageIdle><SiteFooter /></AfterPageIdle>}
          {!adminMode && <Suspense fallback={null}><CookieConsent /></Suspense>}
          <AnalyticsLoader />
          {!bareMode && <ScrollToTop />}
          {!bareMode && <AfterPageIdle><ReGenGuide /></AfterPageIdle>}
          {!bareMode && <AppInner />}
          <StripStaleAuthErrorParams />
          {!bareMode && <AfterPageIdle><ExitIntentCapture /></AfterPageIdle>}
          {!bareMode && <AfterPageIdle replay={PALETTE_EVENTS}><CommandPalette /></AfterPageIdle>}
          {!bareMode && <AfterPageIdle><WizardRadialMenu /></AfterPageIdle>}
          {!bareMode && <AfterPageIdle replay={HARVEST_EVENTS}><HarvestCaptureModal /></AfterPageIdle>}
          {!bareMode && <AfterPageIdle replay={MORE_MENU_EVENTS}><MobileMoreMenu /></AfterPageIdle>}
          {!bareMode && <OnboardingController />}
          {/* Not on the private offer page: someone opening their offer from an
              email sees it first, not a first-visit welcome over it. Nor on the
              application and tool forms: someone sent straight to a form came to
              fill it in, and the welcome opened over it mid-typing (ADR-73). */}
          {!bareMode && !skipsIntroGate(location) && <RegenIntroGate />}
          <ReturnToHandler />
        </TooltipProvider>
      </ThemeProvider>
      </ReGenGuideProvider>
      </AudioProvider>
    </ErrorBoundary>
  );
}

/**
 * Top-level branch. On the CORE subdomain we mount the church app shell; on the
 * main domain we mount the full regencivics.earth app. This wrapper calls no
 * hooks, so each branch keeps a stable, independent hook order (rules of hooks).
 */
function CoreShell() {
  return (
    <ErrorBoundary fallback={<TaoErrorState />}>
      <TooltipProvider>
        <Toaster />
        <Suspense fallback={<TaoSpinner size={72} fullPage={true} />}>
          <CoreApp />
          <PageIsHere />
        </Suspense>
      </TooltipProvider>
    </ErrorBoundary>
  );
}

/**
 * The server sends the hub's stylesheet to United Planet pages as a print
 * stylesheet, so it never holds UP's first paint (ADR-84). Switch it on once
 * the shell has rendered: the error screen below, the update notice and the
 * translate widget use it, and up.css carries every hub rule that reaches UP,
 * so nothing on the page moves when it applies.
 */
function useUpHubStylesheet() {
  useEffect(() => {
    document.querySelectorAll<HTMLLinkElement>("link[data-up-hub-css]").forEach((link) => {
      link.media = "all";
    });
  }, []);
}

/** United Planet's app, with the same outer shell CORE has. */
function UpShell({ base }: { base: string }) {
  useUpHubStylesheet();
  return (
    <ErrorBoundary fallback={<TaoErrorState />}>
      <TooltipProvider>
        <Toaster />
        <Suspense fallback={<div style={{ minHeight: "100vh", background: "#0b0420" }} aria-hidden="true" />}>
          <UpApp base={base} />
          <PageIsHere />
        </Suspense>
      </TooltipProvider>
    </ErrorBoundary>
  );
}

function App() {
  if (isCoreHost()) return <CoreShell />;
  const upBase = upAppBase();
  if (upBase !== null) return <UpShell base={upBase} />;
  return <MainApp />;
}

export default App;
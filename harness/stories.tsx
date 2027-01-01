/**
 * Harness stories. Each one sets up its canned tRPC data, then renders a real
 * component from client/src. Add a story whenever you touch a screen that is
 * awkward to reach in the running app.
 */
import AnimatedSection from "@/components/AnimatedSection";
import type { ReactNode } from "react";
import { Calendar, PenLine, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { mockData } from "./trpc-stub";
import { joinLandingHtml } from "../server/lib/joinRedirect";
import { learnArticleWords } from "../server/_core/learn-words";
import { pageWords } from "../server/_core/page-words";
import { getLearnArticle } from "@shared/learnContent";
import { PublicationReview, ComposeBox } from "@/components/HarvestCompose";
import { QuestGameIntro } from "@/components/QuestGameIntro";
import { RegenIntroGate } from "@/components/RegenIntroGate";
import { UpdateOffer, UpdateOfferRegion } from "@/components/ServiceWorkerRegister";
import { PieceBoundary } from "@/components/PieceBoundary";
import ErrorBoundary from "@/components/ErrorBoundary";
import { registerUnsentWords } from "@/lib/unsentWords";
import { DraftRestoredLine } from "@/pages/CreateCampaign";
import { AdminAllianceTab } from "@/components/admin/AdminAllianceTab";
import { InquirySection } from "@/components/admin/AdminInquirySection";
import { AdminEventAnalytics } from "@/components/AdminEventAnalytics";
import { AdminAIAssistant } from "@/components/AdminAIAssistant";
import { AdminBroadcastPanel } from "@/components/AdminBroadcastPanel";
import { EmailDraftAgent } from "@/components/admin/EmailDraftAgent";
import { DictationButton } from "@/components/admin/dictation";
import Seasons from "@/pages/Seasons";
import Schedule from "@/pages/Schedule";
import SeasonSchedule from "@/pages/SeasonSchedule";
import {
  BACK_EVENTS, BACK_NOW, BACK_SEASON_STATE, LETTER_SESSIONS, PAUSED_EVENTS, PAUSED_SEASON_STATE, RETURN_STATE, RUNNING_EVENTS, RUNNING_NOW, RUNNING_SEASON_STATE,
  SEASON2_LIBRARY, weekEvent,
} from "./seasonFixtures";
import { circleReturnLetter, seasonReturnLetter, type ReturnLetterPerson } from "@shared/returnLetter";
import MyApplications from "@/pages/MyApplications";
import ProjectComparison from "@/pages/ProjectComparison";
import Blog from "@/pages/Blog";
import Land from "@/pages/Land";
import Play from "@/pages/Play";
import Governance from "@/pages/Governance";
import Tokenomics from "@/pages/Tokenomics";
import Glossary from "@/pages/Glossary";
import Bionomics from "@/pages/Bionomics";
import MapPage from "@/pages/Map";
import GameMechanics from "@/pages/GameMechanics";
import ShapeNextSession from "@/pages/ShapeNextSession";
import InvestorContact from "@/pages/InvestorContact";
import { WizardRadialMenu } from "@/components/mobile/WizardRadialMenu";
import Game from "@/pages/Game";
import Watch from "@/pages/Watch";
import AutoplayVideo from "@/components/AutoplayVideo";
import { FilmLoading, FilmStuck } from "@/components/PlayerFrame";
import ReGenGuide from "@/components/ReGenGuide";
import { ReGenGuideProvider as GuideProvider } from "@/contexts/ReGenGuideContext";
import VideoEmbed from "@/components/VideoEmbed";
import { QuestDetailModal as QuestGuide, questDetailsData as QUEST_GUIDES } from "@/components/QuestDetailModal";
import Ally from "@/pages/Ally";
import ShipCrewListAction from "@/pages/ship/ShipCrewListAction";
import { CrewListJoin } from "@/components/ship/CrewListJoin";
import VillageOs from "@/pages/VillageOs";
import Network from "@/pages/Network";
import { SeasonWheel } from "@/components/SeasonWheel";
import { LivingTreeV2 } from "@/components/LivingTreeV2";
import { LivingTree, type CapitalScores } from "@/components/LivingTree";
import { ProgressMapSVG } from "@/components/ProgressMap/ProgressMapSVG";
import { useProgressMap } from "@/components/ProgressMap/useProgressMap";
import type { MapNode } from "@/components/ProgressMap/mapData";
import ProgressMapOverlay from "@/components/ProgressMap/ProgressMap";
import { SeasonalRhythmSection } from "@/components/SeasonalRhythmSection";
import { CrowdpoolReadiness } from "@/components/CrowdpoolReadiness";
import SessionBoard from "@/pages/SessionBoard";
import AllianceApply from "@/pages/AllianceApply";
import Apply from "@/pages/Apply";
import EmailPreferences from "@/pages/EmailPreferences";
import { NO_ANSWER_MSG } from "@/lib/askServer";
import Season2 from "@/pages/Season2";
import PlayerProfile from "@/pages/PlayerProfile";
import SignIn from "@/pages/SignIn";
import { CommunityFeedTabs } from "@/components/CommunityFeedTabs";
import { AdminCallTaskBoard } from "@/components/admin/AdminCallTaskBoard";
import Bounties from "@/pages/Bounties";
import BountyDetail from "@/pages/BountyDetail";
import Community from "@/pages/Community";
import Messages from "@/pages/Messages";
import { MobileMoreMenu } from "@/components/mobile/MobileMoreMenu";
import Navigation from "@/components/Navigation";
import { AudioProvider } from "@/contexts/AudioContext";
import { ReGenGuideProvider } from "@/contexts/ReGenGuideContext";
import AdminModeration from "@/pages/AdminModeration";
import AdminVoiceRules from "@/pages/AdminVoiceRules";
import AdminBuildersPool from "@/pages/AdminBuildersPool";
import ShipAdmin from "@/pages/ship/ShipAdmin";
import { AdminNeedsYou } from "@/components/admin/AdminNeedsYou";
import ProfileCharacter from "@/components/character/ProfileCharacter";
import { buildOperatorPulseItems, emptyOperatorPulseCounts } from "@shared/operatorPulse";
import { QuestArcMap } from "@/components/QuestArcMap";
import { ConversationReport } from "@/components/ConversationReport";
import { FocusAreaPicker } from "@/components/FocusAreaPicker";
import { ProfileEditForm } from "@/components/ProfileEditForm";
import { QuestDetailModal, questDetailsData } from "@/components/QuestDetailModal";
import AllianceApplyStatus from "@/pages/AllianceApplyStatus";
import ApplySuccess from "@/pages/ApplySuccess";
import { AdminAllianceApplications } from "@/components/admin/AdminAllianceApplications";
import { AdminToolQueue } from "@/components/admin/AdminToolQueue";
import ToolDetail from "@/pages/ToolDetail";
import ToolsLibrary from "@/pages/ToolsLibrary";
import ApplyStatus from "@/pages/ApplyStatus";
import ToolSubmit from "@/pages/ToolSubmit";
import InteropSessions from "@/pages/InteropSessions";
import { AdminInteropCircle } from "@/components/admin/AdminInteropCircle";
import { AdminLivePause } from "@/components/admin/AdminLivePause";
import { AdminSeasonSchedule } from "@/components/admin/AdminSeasonSchedule";
import { AdminOutboundWrite } from "@/components/admin/AdminOutboundWrite";
import { Season2Calendar } from "@/components/Season2Calendar";
import { LivePauseNotice } from "@/components/LivePauseNotice";
import { Router, Route } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import { defaultBoardState } from "@shared/sessionBoard";
import { EXPORT_COPY, weekHeading } from "@shared/boardEntries";
import { needsSummary, projectCardLines, projectView } from "@shared/humanNeeds";
import { InviteCard } from "@/components/profile/InviteCard";
import { SessionSubmissions } from "@/components/profile/SessionSubmissions";
import { SessionBoardExport } from "@/components/admin/SessionBoardExport";
import { Toaster } from "@/components/ui/sonner";
import VillageProfile from "@/pages/VillageProfile";
import VillageOsHost from "@/pages/VillageOsHost";
import { applicationToVillageSeed } from "@shared/villageOsOffer";
import { AdminVillageProfiles } from "@/components/admin/AdminVillageProfiles";
import { buildProfile, type ProfileSources } from "@shared/projectProfile";
import { toVillageFile } from "@shared/villageFile";
import { cardText } from "@shared/boardCards";
import ClaimSeeds from "@/pages/ClaimSeeds";
import { ClaimSeedsCTA, FraudWarningCallout } from "@/components/blog/SeedsContributionBlocks";
import { AdminSeedsClaimsTab } from "@/components/admin/AdminSeedsClaimsTab";
import { BioregionSelect } from "@/components/BioregionSelect";
import { BioregionMultiSelect } from "@/components/BioregionMultiSelect";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import Opportunity from "@/pages/Opportunity";
import LOI from "@/pages/LOI";
import Fund from "@/pages/Fund";
import Team from "@/pages/Team";
import Connect from "@/pages/Connect";
import Home from "@/pages/Home";
import ReGenCoCreatorsGuide from "@/pages/ReGenCoCreatorsGuide";
import Showcase from "@/pages/Showcase";
import HymnBook from "@/pages/HymnBook";
import BlogPost from "@/pages/BlogPost";
import Quest from "@/pages/Quest";
import NotFound from "@/pages/NotFound";
import Socials from "@/pages/Socials";
import CookieConsent from "@/components/CookieConsent";
import { COOKIE_CHOICE_KEY } from "@/lib/cookieChoice";
import ShipCrew from "@/pages/ship/ShipCrew";
import Ship from "@/pages/ship/Ship";
import { StickyThumbCta } from "@/components/StickyThumbCta";
import { ScrollToTop } from "@/components/ScrollToTop";
import { MobileTableOfContents } from "@/components/MobileTableOfContents";
import { OnboardingWizard } from "@/components/OnboardingWizard";
import { QuestStartPopup } from "@/components/QuestStartPopup";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { CommandPalette } from "@/components/CommandPalette";
import { CalculatorWeightsSheet } from "@/components/CalculatorWeightsSheet";
import SuggestUpgradesSheet from "@/components/SuggestUpgradesSheet";
import CommunityPost from "@/pages/CommunityPost";
import { LanguageProvider } from "@/contexts/LanguageContext";
import FormCompanion from "@/components/companion/FormCompanion";
import { SharePanel } from "@/components/SharePanel";
import { Card } from "@/components/ui/card";
import ShipShipwright from "@/pages/ship/ShipShipwright";
import "@/pages/up/up.css";
import UpHome from "@/pages/up/UpHome";
import UpLeague from "@/pages/up/UpLeague";
import UpQuest from "@/pages/up/UpQuest";
import { UpQuestView } from "@/pages/up/UpQuestView";
import UpQuests from "@/pages/up/UpQuests";
import UpUpgrade from "@/pages/up/UpUpgrade";
import UpPassport from "@/pages/up/UpPassport";
import UpCurate from "@/pages/up/UpCurate";
import UpCouncil from "@/pages/up/UpCouncil";
import UpConfirm from "@/pages/up/UpConfirm";
import { MyContributions } from "@/pages/up/UpContributions";
import UpCouncilTools from "@/pages/up/UpCouncilTools";
import UpCouncilInvitation from "@/pages/up/UpCouncilInvitation";
import UpPartner from "@/pages/up/UpPartner";
import { CouncilsPanel, GamesPanel, PartnersPanel } from "@/pages/up/UpCurateMore";
import UpCurateArchive from "@/pages/up/UpCurateArchive";
import UpCurateWords from "@/pages/up/UpCurateWords";
import { UpWordsProvider } from "@/pages/up/UpWords";
import { UP_WORD_FIELDS } from "@shared/upWordFields";
import type { UpWords } from "@shared/upWords";
import UpHowItWorks from "@/pages/up/UpHowItWorks";
import UpGames from "@/pages/up/UpGames";
import UpEmbassies from "@/pages/up/UpEmbassies";
import UpEditTools from "@/pages/up/UpEditTools";
import { UpWordsFromPage } from "@/pages/up/UpWordsFromPage";
import UpInvite from "@/pages/up/UpInvite";
import UpNav from "@/pages/up/UpNav";
import "@/pages/core/core.css";
import CoreDonate from "@/pages/core/Donate";
import UpFooter from "@/pages/up/UpFooter";
import { UpBaseContext, UpSignInProvider, useUpSignIn } from "@/pages/up/upUi";
import { getUpQuest, UP_SAMPLE_UPGRADES } from "@shared/upGame";
import { TOO_MANY_REQUESTS } from "@shared/const";

export type Story = {
  title: string;
  /**
   * The theme the app shows this in: admin pages are light, every other page
   * dark (App.tsx ThemeProvider). Without it a story is light only when its
   * name starts with admin, alliance-admin or alliance-inquiry (main.tsx).
   * Set it on any story of an admin-only component named otherwise.
   */
  theme?: "light" | "dark";
  /** Runs before render. Put mockData writes and localStorage setup here. */
  setup?: () => void;
  render: () => ReactNode;
};

/**
 * One publication with every target state worth looking at: a block-level fact
 * flag (approve must be disabled), a clean pass, a published surface asking for
 * its weekly note, and the site surface which takes no first comment.
 */
const REVIEW_FIXTURE = {
  publication: { id: 1, title: "Why we chose a VC structure", status: "draft" },
  targets: [
    {
      id: 1, publicationId: 1, surface: "linkedin", itemId: 11, status: "draft",
      externalUrl: null,
      verificationStatus: "flagged",
      verificationFlags: [
        {
          claim: "RGVoice holders vote on Fund allocations",
          problem: "Token swap. RGVoice governs the Game; Fund governance is RCVoice.",
          severity: "block",
        },
        {
          claim: "Fund I closed at $4M",
          problem: "No figure like this appears in the source material.",
          severity: "warn",
        },
      ],
      firstComment: "Full write-up: https://regencivics.earth/blog/vc-structure",
      weeklyNote: null,
    },
    {
      // Approved, so the un-approve escape hatch shows.
      id: 2, publicationId: 1, surface: "instagram", itemId: 12, status: "approved",
      externalUrl: null,
      verificationStatus: "passed", verificationFlags: [],
      firstComment: null, weeklyNote: null,
    },
    {
      id: 3, publicationId: 1, surface: "facebook", itemId: 13, status: "published",
      externalUrl: "https://facebook.com/regencivics/posts/1",
      verificationStatus: "passed", verificationFlags: [],
      firstComment: null, weeklyNote: null,
    },
    {
      id: 4, publicationId: 1, surface: "site", itemId: 14, status: "draft",
      externalUrl: null,
      verificationStatus: "unverified", verificationFlags: null,
      firstComment: null, weeklyNote: null,
    },
    {
      id: 5, publicationId: 1, surface: "email", itemId: 15, status: "draft",
      externalUrl: null,
      verificationStatus: "unverified", verificationFlags: null,
      firstComment: null, weeklyNote: null,
    },
  ],
  items: [
    { id: 11, status: "ready", body: "We chose a venture structure because legibility moves more capital than purity. Investors read a cap table faster than they read a manifesto." },
    { id: 12, status: "ready", body: "Soil first. Governance second. Everything else follows from those two." },
    { id: 13, status: "ready", body: "Three land projects joined this month. Here is what each one is actually planting." },
    { id: 14, status: "ready", body: "# Why we chose a VC structure\n\nThe short answer is legibility." },
    { id: 15, status: "edited", body: "A note from the land\n\nThree projects joined this month. Here is what each one is planting." },
  ],
  images: [],
  article: null,
};

/**
 * Stand-in for the app's fixed bottom nav. MobileTabBar and SmartBottomNav both
 * need wouter, season tint and tRPC, which the harness has no business booting
 * just to occupy 4rem of screen. What matters for layout is the geometry, so
 * this reproduces it exactly: fixed, full width, h-16, z-50.
 */
/** A thread of Ana's at /community/post/7, so she can delete it. */
const OWN_THREAD = {
  id: 7, title: "Seed swap at Hill Farm this spring", content: "We are gathering seeds from every bed this autumn. Bring what you saved and take what you need.",
  postType: "discussion", threadStage: null, authorId: 1, authorName: "Ana Ribeiro", authorAvatar: null, authorBadges: [],
  createdAt: "2026-12-01T18:00:00.000Z", replyCount: 2, viewCount: 12, isPinned: false, isLocked: false, chainId: null,
  categorySlug: "general", categoryName: "General", generatedImageUrl: null,
};
/** Two replies: one of Ana's (so Delete shows) and one she can flag, with a "tried this". */
const THREAD_REPLIES = [
  { id: 71, postId: 7, content: "We'll bring squash and bean seeds from the lower beds.", authorId: 2, authorName: "Kai Moana", authorAvatar: null, authorBadges: [], createdAt: "2026-12-02T09:00:00.000Z", parentReplyId: null, triedThis: 2 },
  { id: 72, postId: 7, content: "Lovely. I'll set out the tables by the barn.", authorId: 1, authorName: "Ana Ribeiro", authorAvatar: null, authorBadges: [], createdAt: "2026-12-02T10:00:00.000Z", parentReplyId: 71, triedThis: 0 },
];
function ThreadPage() {
  const { hook } = memoryLocation({ path: "/community/post/7", static: true });
  return (
    <LanguageProvider>
      <Router hook={hook}>
        <Route path="/community/post/:id"><CommunityPost /></Route>
      </Router>
    </LanguageProvider>
  );
}

/** A blog post at its own address: the live audit's busiest post (2026-12-24). */
function BlogPostPage() {
  const { hook } = memoryLocation({ path: "/blog/what-steers-civilization", static: true });
  return (
    <LanguageProvider>
      <Router hook={hook}>
        <Route path="/blog/:slug"><BlogPost /></Route>
      </Router>
    </LanguageProvider>
  );
}

function BottomNavStandIn() {
  return (
    <div
      data-standin-nav
      className="fixed bottom-0 left-0 right-0 z-50 h-16 border-t border-[#7dd87d]/20 bg-[#1a472a] flex items-center justify-center text-[11px] text-white/60"
    >
      bottom nav stand-in (h-16, z-50)
    </div>
  );
}

const ALLIANCE_INQUIRIES = [
  {
    id: 1,
    pathType: "alliance",
    fullName: "Rye",
    email: "rieki@pm.me",
    status: "new",
    createdAt: new Date(Date.now() - 208 * 24 * 3_600_000).toISOString(),
    allianceSupportDescription:
      "We help land projects set up governance councils, shared treasuries, and the legal wrappers they need to hold land together.",
    partnershipDescription: "Longer partnership vision that should stay inside the opened row.",
  },
  {
    id: 2,
    pathType: "alliance",
    fullName: "Anonymous",
    email: "partner@example.org",
    status: "new",
    createdAt: new Date(Date.now() - 12 * 24 * 3_600_000).toISOString(),
    partnershipDescription: "We provide sustainable building materials and on-site training for regenerative villages.",
  },
  {
    id: 3,
    pathType: "alliance",
    fullName: "Maya Chen",
    email: "maya@bioregional.coop",
    status: "contacted",
    createdAt: new Date(Date.now() - 6 * 3_600_000).toISOString(),
    allianceSupportCategories: JSON.stringify(["legal", "land_tenure", "governance_consulting"]),
  },
];

function volumeDaysFrom(startIso: string, count: number): string[] {
  const start = Date.parse(`${startIso}T00:00:00.000Z`);
  return Array.from({ length: count }, (_, i) =>
    new Date(start + i * 86_400_000).toISOString().slice(0, 10),
  );
}

/** Approximate the live 30d curve: quiet early August, a late-August bump, taper into September. */
const CURRENT_VOLUME_FIXTURE = volumeDaysFrom("2026-08-07", 28).flatMap((day, i) => {
  const bump = Math.max(0, Math.round(10 * Math.exp(-((i - 18) ** 2) / 32)));
  if (bump === 0) return [];
  const rows: Array<{ day: string; event: string; count: number }> = [
    { day, event: "apply_started", count: Math.max(1, Math.round(bump * 0.4)) },
  ];
  if (i % 3 === 0) rows.push({ day, event: "apply_form_submitted", count: 1 });
  if (i % 4 === 0) rows.push({ day, event: "newsletter_signup", count: 1 });
  if (i % 5 === 0) rows.push({ day, event: "share_clicked", count: 1 });
  if (i >= 12 && i <= 22 && i % 2 === 0) {
    rows.push({ day, event: "apply_step_2", count: 1 });
  }
  return rows;
});

const RICH_VOLUME_FIXTURE = volumeDaysFrom("2026-08-05", 30).flatMap((day, i) => {
  const views = 4 + ((i * 5) % 9);
  const cta = i % 3 === 0 ? 1 : i % 7 === 0 ? 2 : 0;
  const started = i % 4 === 0 ? 1 : 0;
  const submitted = i % 8 === 0 ? 1 : 0;
  const rows: Array<{ day: string; event: string; count: number }> = [
    { day, event: "page_view", count: views },
  ];
  if (cta) rows.push({ day, event: "cta_click", count: cta });
  if (started) rows.push({ day, event: "apply_started", count: started });
  if (submitted) rows.push({ day, event: "apply_form_submitted", count: submitted });
  if (i === 20) rows.push({ day, event: "loi_submitted", count: 1 });
  if (i % 5 === 0) rows.push({ day, event: "newsletter_signup", count: 1 });
  return rows;
});

function BlockedMicStory() {
  const [value, setValue] = useState("");
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const btn = document.querySelector("[data-testid=dictation-button]") as HTMLButtonElement | null;
    if (!btn) return;
    btn.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    btn.dispatchEvent(new PointerEvent("pointerup", { bubbles: true }));
  }, []);
  return (
    <div className="relative max-w-md p-16">
      <p className="mb-3 text-sm font-medium text-[#1a472a]">Shared admin mic, Blocked permission</p>
      <textarea
        ref={ref}
        value={value}
        onChange={(event) => setValue(event.target.value)}
        className="mb-2 min-h-[80px] w-full rounded-xl border border-[#1a472a]/60 bg-white p-2 text-sm text-[#1a472a]"
      />
      <DictationButton value={value} onChange={setValue} targetRef={ref} />
    </div>
  );
}

/** An Alliance Partner application at each stage (ADR-72). */
const ALLIANCE_APP = {
  id: 7,
  userId: 1,
  contactEmail: "ana@seedcommons.org",
  contactName: "Ana Ribeiro",
  organizationName: "Seed Commons",
  organizationUrl: "https://seedcommons.org",
  roles: JSON.stringify(["Funding", "Coordination", "Legal"]),
  otherSupport: null,
  scope: "local",
  location: "Oaxaca",
  country: "Mexico",
  latitude: null,
  longitude: null,
  supportDescription: "We run a flow fund and legal clinics for land trusts in two bioregions.",
  partnershipDescription: "A shared treasury template the land projects can adopt.",
  toolRepoUrl: "https://github.com/seedcommons/treasury",
  status: "submitted",
  reviewNote: null,
  sourceInquiryId: null,
  organisationId: null,
  submittedAt: new Date("2026-10-12T18:00:00Z"),
  createdAt: new Date("2026-10-11T18:00:00Z"),
  updatedAt: new Date("2026-10-12T18:00:00Z"),
};

const SIGNED_IN = { id: 1, name: "Ana Ribeiro", email: "ana@seedcommons.org", role: "user" };

/** Two people writing to each other, the conversation already open. */
const inConversation = (muted: boolean) => {
  mockData["auth.me"] = SIGNED_IN;
  const said = (id: number, senderId: number, content: string, more = {}) => ({ id, conversationId: 7, senderId, senderName: senderId === 1 ? "Ana Ribeiro" : "Lena Brandt", content, createdAt: new Date(Date.UTC(2026, 11, 21 + Math.floor(id / 3), 16, id)), deletedAt: null, ...more });
  const talk = (id: number, name: string, content: string, senderId: number, unreadCount: number, isMuted = false) => ({ id, otherUser: { id, name, avatarUrl: null, muted: isMuted }, lastMessage: { content, senderId, createdAt: new Date(Date.UTC(2026, 11, 22, 16)) }, unreadCount, updatedAt: new Date(Date.UTC(2026, 11, 22, 16)) });
  mockData["messages.conversations.list"] = [talk(7, "Lena Brandt", "Q&A on Saturday, and love the jars <3", 7, 0, muted), talk(8, "Joao Pereira", "The rye is up on the hill.", 1, 0), talk(9, "Aiko Mori", "Could the school have some of the bean seed?", 9, 3)];
  mockData["messages.messages.list"] = { nextCursor: null, messages: [
    said(5, 7, "Q&A on Saturday, and love the jars <3"),
    said(4, 1, "Saturday works. I'll bring the jars & lids.\nThe big box is with Joao."),
    said(3, 1, "", { deletedAt: new Date(Date.UTC(2026, 11, 22, 16)) }),
    said(2, 7, "Here is how they dry them: https://seeds.example/how-we-dry-and-keep-bean-seed-through-a-wet-autumn?part=2&from=lena"),
    said(1, 7, "I have the sieve for you. Is Saturday morning good?"),
  ] };
  window.history.replaceState({}, "", `${window.location.pathname}${window.location.search}${window.location.search ? "&" : "?"}conversation=7${window.location.hash}`);
};

/** The pause switches on Admin > Events, as the site reads them. */
const setLivePause = (paused: boolean) => { mockData["events.livePause"] = { season2: paused, open_access: paused }; };
const setCirclePause = (paused: boolean) => {
  mockData["interopSessions.schedule"] = { slot: "wed", pinned: false, paused, sessions: [], members: 1 };
};

/**
 * Runs the page's clock from another day, so a state that has passed can still
 * be looked at. Every story is its own page load, so nothing needs putting back.
 */
function setClock(iso: string) {
  const Real = Date;
  const shift = Real.parse(iso) - Real.now();
  class Shifted extends Real {
    constructor(...args: any[]) {
      // @ts-expect-error Date's overloads, passed through as they came.
      super(...(args.length ? args : [Real.now() + shift]));
    }
    static now() { return Real.now() + shift; }
  }
  globalThis.Date = Shifted as unknown as DateConstructor;
}

/** Season 2 on 23 December 2026: six weeks ran, then the pause. As production served it. */
function setSeasonPaused() {
  setClock("2026-12-23T18:00:00.000Z");
  setLivePause(true);
  mockData["events.list"] = PAUSED_EVENTS;
  mockData["recordings.library"] = SEASON2_LIBRARY;
  mockData["seasonSchedule.state"] = PAUSED_SEASON_STATE;
}

/** The same Season on 2 November, two days before Week 6. */
function setSeasonRunning() {
  setClock(RUNNING_NOW);
  setLivePause(false);
  mockData["events.list"] = RUNNING_EVENTS;
  mockData["recordings.library"] = SEASON2_LIBRARY;
  mockData["seasonSchedule.state"] = RUNNING_SEASON_STATE;
}

/** The pause lifted, and no new dates set: after the last planned week has gone by. */
function setSeasonWaiting() {
  setSeasonPaused();
  setClock("2027-01-05T18:00:00.000Z");
  setLivePause(false);
}

/** Back after the pause: weeks 7 to 13 on new dates in 2027. */
function setSeasonBack() {
  setClock(BACK_NOW);
  // Both series are paused in real life and the return lifts one. With both off,
  // /season2 under the pause notice went unseen (2026-12-23).
  mockData["events.livePause"] = { season2: false, open_access: true };
  mockData["events.list"] = BACK_EVENTS;
  mockData["recordings.library"] = SEASON2_LIBRARY;
  mockData["seasonSchedule.state"] = BACK_SEASON_STATE;
}

/** The admin's side of it: the pause on, every old date gone, seven weeks to place. */
function setSeasonToBringBack() {
  setClock("2026-12-23T18:00:00.000Z");
  mockData["events.adminLivePause"] = { paused: true, sessions: [] };
  mockData["liveReturn.adminState"] = RETURN_STATE;
  mockData["liveReturn.adminLetter"] = { ready: false, why: "paused" };
}

const SEASON_FACTS = { slotLabel: "Wednesdays at 10am Pacific", voteOpen: true, sessions: LETTER_SESSIONS.map((s) => ({ ...s, start: s.start.toISOString() })) };
const SEASON_LETTER = seasonReturnLetter("Season Two", SEASON_FACTS);
const EARLIER = new Date("2027-01-15T18:00:00.000Z");
const SEASON_READER: ReturnLetterPerson = {
  name: "Maya",
  replaces: null,
  footer: { reason: "Your project is in the Season.", linkLabel: "Stop these emails", url: "https://regencivics.earth/email-preferences" },
};
const CIRCLE_FACTS = {
  slotLabel: "Wednesdays, 4:00pm PT",
  voteOpen: true,
  sessions: ["2027-01-28T00:00:00.000Z", "2027-02-04T00:00:00.000Z", "2027-02-11T00:00:00.000Z", "2027-02-18T00:00:00.000Z"]
    .map((start) => ({ week: null, title: "Interoperability Circle", start })),
};
const CIRCLE_LETTER = circleReturnLetter(CIRCLE_FACTS);
const CIRCLE_READER: ReturnLetterPerson = {
  name: "Bo",
  replaces: null,
  footer: { reason: "You are signed up for the Interoperability Circle.", linkLabel: "Leave the Circle", url: "https://regencivics.earth/interop-sessions" },
};

/** Season 2 back, with its letter as far as the story says. */
function setReturnLetter(over: Record<string, unknown> = {}) {
  setClock(BACK_NOW);
  const sessions = LETTER_SESSIONS.map((s) => ({ id: s.week, title: s.title, startTime: s.start, status: "upcoming" }));
  mockData["events.adminLivePause"] = ({ series }: { series: string }) => (series === "season2" ? { paused: false, sessions } : { paused: true, sessions: [] });
  mockData["liveReturn.adminState"] = { ...RETURN_STATE, canReturn: false, paused: false, weeks: [] };
  mockData["liveReturn.adminLetter"] = {
    ready: true, returnId: 1, facts: SEASON_FACTS, letter: { subject: SEASON_LETTER.subject(null), html: SEASON_LETTER.html({ ...SEASON_READER, name: "(their name)" }) }, replacing: null,
    reminders: { next: "2027-01-20T18:00:00.000Z", started: false },
    people: [
      { email: "maya@example.org", name: "Maya", reason: "project", fate: null }, { email: "kai@example.org", name: "Kai", reason: "project", fate: null },
      { email: "friend@example.org", name: "Friend of the farm", reason: "reminder", fate: null },
      { email: "a-rather-long-address-for-a-small-phone@a-land-project-somewhere.example.org", name: null, reason: "asked", fate: null },
      { email: "every-session@example.org", name: "Fran", reason: "always", fate: null },
    ],
    maybe: ["one@example.org", "two@example.org", "three@example.org"].map((email) => ({ email, name: null, reason: "maybe", fate: null })), maybeIncluded: false, maybeLeft: 3,
    unconfirmed: 2, sent: 0, left: 5, failed: [], outdatedWeeks: [], cameBack: 0, leftOut: [], pressedAt: null, sending: false, ...over,
  };
}

const AdminPanel = ({ children }: { children: ReactNode }) => <div className="bg-[#f0ebe3] p-4">{children}</div>;

/**
 * The page as a link to one of its sections opens it on a busy phone: what the
 * browser says about "in view" is handed over a second late and all at once,
 * oldest first, starting with where a section stood when it asked. A slowed
 * processor alone (SLOWED in audit.mjs) did that on one run in four, so the
 * check for sections that stay invisible went by luck.
 */
function openAt(id: string) {
  history.replaceState(null, "", `${location.pathname}${location.search}#${id}`);
  window.IntersectionObserver = class extends window.IntersectionObserver {
    constructor(tell: IntersectionObserverCallback, options?: IntersectionObserverInit) {
      const held: IntersectionObserverEntry[] = [];
      const say = (entries: IntersectionObserverEntry[], me: IntersectionObserver) => {
        if (!held.length) window.setTimeout(() => tell(held.splice(0), me), 1_000);
        held.push(...entries);
      };
      super(say, options);
      this.observe = (target) => {
        const { top, bottom } = target.getBoundingClientRect();
        say([{ target, isIntersecting: top < window.innerHeight && bottom > 0 } as IntersectionObserverEntry], this);
        super.observe(target);
      };
    }
  };
}

/**
 * The app opening such a link: the page's own code arrives while ScrollToTop
 * is waiting for the section. Drawn together, the jump came first and the
 * sections that then stayed invisible were never seen here (2026-12-23).
 */
function Late({ children }: { children: ReactNode }) {
  const [here, setHere] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setHere(true), 500);
    return () => window.clearTimeout(timer);
  }, []);
  return <div className="-m-6"><ScrollToTop />{here && children}</div>;
}

/** A finished letter's own styles and body, inside the harness, so the audit reads its words too. */
function Letter({ html }: { html: string }) {
  const css = html.match(/<style>([\s\S]*?)<\/style>/)?.[1] ?? "";
  const body = html.match(/<body[^>]*>([\s\S]*?)<\/body>/)?.[1] ?? "";
  return <div className="-m-6 bg-[#f5f5f5]"><style>{css}</style><div dangerouslySetInnerHTML={{ __html: body }} /></div>;
}

/** A page's words as somebody without JavaScript sees them (server/_core/page-words.ts), on the body's green from client/index.html. */
function PageWords({ words }: { words: string }) {
  return <div className="-m-6 bg-[#1a472a]" dangerouslySetInnerHTML={{ __html: pageWords(words) }} />;
}

/** The server's own /join page (server/lib/joinRedirect.ts): its styles and its main, inside the harness. */
function JoinPage({ pause }: { pause: Parameters<typeof joinLandingHtml>[0] }) {
  const html = joinLandingHtml(pause, { callTimeVote: !pause });
  const css = html.match(/<style>([\s\S]*?)<\/style>/)?.[1] ?? "";
  const body = html.match(/<body>([\s\S]*?)<\/body>/)?.[1] ?? "";
  return <div className="-m-6"><style>{css}</style><div dangerouslySetInnerHTML={{ __html: body }} /></div>;
}

/** The hero pages open on a quote the first time in a visit; a story shows the page (HeroPageLoader). */
function skipHeroQuote() {
  sessionStorage.setItem("hero-quote-seen", "1");
}

/** Its one button, pressed as the story opens. */
function Pressed({ children }: { children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => box.current?.querySelector("button")?.click(), []);
  return <div ref={box}>{children}</div>;
}

/** Two tools an applicant brings: one fine, one still missing its sentence (ADR-73). */
const DRAFT_TOOLS = JSON.stringify([
  { name: "Commons Treasury", url: "https://github.com/seedcommons/treasury", description: "A shared treasury template land projects adopt to pool and steward funds together.", kind: "software", isOpenSource: true },
  { name: "", url: "https://seedcommons.org/press-kit", description: "", kind: "physical", isOpenSource: false },
]);

const LIBRARY_TOOL = {
  id: 4, name: "Commons Treasury", slug: "commons-treasury", websiteUrl: "https://github.com/seedcommons/treasury",
  logoUrl: null, cardImageUrl: null,
  shortSummary: "A shared treasury template land projects adopt to pool and steward funds together.",
  longDescription: "Set up in an afternoon. Works with Hypha and any multisig. Ships with a plain-language agreement template.",
  pricingModel: "open_source", gettingStartedUrl: "https://seedcommons.org/start", isOpenSource: 1, isPhysical: 0, toolKind: "software",
  regions: ["Americas", "Europe"], integrations: null, problemStatements: null, status: "approved", totalClicks: 42, seasonSpotlight: null,
  createdAt: "2026-10-13", updatedAt: "2026-10-13",
  categories: [{ name: "Finance", slug: "finance" }, { name: "Governance", slug: "governance" }],
  partnerName: "Seed Commons", partnerUrl: "https://seedcommons.org", usedByProjects: 3, interopStage: "not_assessed",
  endorsements: [{ id: 1, userName: "Maya", comment: "We moved our land fund onto this in a week.", createdAt: "2026-10-10" }],
};

/* ------------------------------------------------ Week 3 board (2026-10-14) */

/**
 * Week 3's board, mid-session: 47 minutes in, three minutes into the stage the
 * room is on. Rows marked `mine` come back from whoami as this browser's own,
 * so take-back buttons, pressed picks and "Yours" tags show the way they do
 * live. Ids: 1xx this person, 2xx a teammate on the same card, 3xx other projects.
 */
type W3Row = { id: number; block: string | null; text: string; projectId: number | null; kind?: string; chosen?: boolean; mine?: boolean };

function w3Card(id: number, name: string, place: string | null = null, applicationId: number | null = null) {
  return { id, name, place, url: null, phase: null, whereNow: null, ready: [], nextMove: null, shared: false, hidden: false, applicationId, displayName: null };
}

const W3_CARDS = [
  w3Card(5, "Toa Hermitage", "Big Island, Hawai'i", 41),
  w3Card(7, "Amora", "Dominicalito, Costa Rica", 57),
  w3Card(9, "Lupine Hollow", "Willamette Valley, Oregon"),
  w3Card(11, "Riverbend Commons"),
];

const TOA = 5;
const AMORA = 7;
const LUPINE = 9;

/** Human needs picked and seeds planted on stage 6, read again on 7, 9 and 13. */
const W3_NEEDS_ROWS: W3Row[] = [
  { id: 101, block: "needs", text: "love", projectId: TOA, mine: true },
  { id: 102, block: "needs", text: "vitality", projectId: TOA, mine: true },
  { id: 103, block: "needs", text: "growth", projectId: TOA, mine: true },
  { id: 104, block: "needs", text: "play", projectId: TOA, mine: true },
  { id: 105, block: "top", text: "love", projectId: TOA, mine: true },
  { id: 106, block: "top", text: "vitality", projectId: TOA, mine: true },
  { id: 201, block: "needs", text: "love", projectId: TOA },
  { id: 202, block: "needs", text: "autonomy", projectId: TOA },
  { id: 203, block: "top", text: "love", projectId: TOA },
  { id: 301, block: "needs", text: "vitality", projectId: AMORA },
  { id: 302, block: "needs", text: "love", projectId: AMORA },
  { id: 303, block: "needs", text: "significance", projectId: AMORA },
  { id: 304, block: "top", text: "vitality", projectId: AMORA },
  { id: 305, block: "top", text: "love", projectId: AMORA },
  { id: 306, block: "top", text: "contribution", projectId: AMORA },
  { id: 307, block: "needs", text: "routine", projectId: LUPINE },
  { id: 308, block: "needs", text: "love", projectId: LUPINE },
  { id: 309, block: "top", text: "routine", projectId: LUPINE },
];

/** Stage 7's answers: today, the goal and who it's for, per seed. */
const W3_DEPTH_ROWS: W3Row[] = [
  { id: 210, block: "n-love", text: "deprived", projectId: TOA },
  { id: 110, block: "n-love", text: "unmet", projectId: TOA, mine: true },
  { id: 111, block: "g-love", text: "thriving", projectId: TOA, mine: true },
  { id: 112, block: "b-love", text: "100", projectId: TOA, mine: true },
  { id: 113, block: "n-vitality", text: "alive", projectId: TOA, mine: true },
  { id: 114, block: "g-vitality", text: "satisfied", projectId: TOA, mine: true },
  { id: 115, block: "whole", text: "50", projectId: TOA, mine: true },
  { id: 310, block: "n-vitality", text: "unmet", projectId: AMORA },
  { id: 311, block: "g-vitality", text: "thriving", projectId: AMORA },
  { id: 312, block: "n-love", text: "alive", projectId: AMORA },
  { id: 313, block: "g-love", text: "thriving", projectId: AMORA },
  { id: 314, block: "n-routine", text: "satisfied", projectId: LUPINE },
  { id: 315, block: "g-routine", text: "alive", projectId: LUPINE },
];

/** Stage 9's answers: who meets each seed. */
const W3_MEET_ROWS: W3Row[] = [
  { id: 120, block: "m-love", text: "circle", projectId: TOA, mine: true },
  { id: 220, block: "m-love", text: "play", projectId: TOA },
  { id: 320, block: "m-vitality", text: "household", projectId: AMORA },
  { id: 321, block: "m-love", text: "play", projectId: AMORA },
  { id: 322, block: "m-routine", text: "circle", projectId: LUPINE },
  { id: 121, block: "want", text: "Guest stays in the hale. A want, and it pays for the water", projectId: TOA, mine: true },
];

/** The rest of a project's card, so stage 13 reads like a real room. */
const W3_CARD_ROWS: W3Row[] = [
  { id: 130, block: "purpose", text: "twelve families living well on land we heal together", projectId: TOA, mine: true },
  { id: 131, block: "circles", text: "food", projectId: TOA, mine: true },
  { id: 132, block: "circles", text: "water", projectId: TOA, mine: true },
  { id: 133, block: "players", text: "13-30", projectId: TOA, mine: true },
  { id: 134, block: "players-now", text: "6-12", projectId: TOA, mine: true },
  { id: 330, block: "purpose", text: "a village where every child knows the forest by name", projectId: AMORA },
  { id: 331, block: "whole", text: "100", projectId: AMORA },
  { id: 332, block: "circles", text: "love", projectId: AMORA },
  { id: 333, block: "players", text: "31-150", projectId: AMORA },
  { id: 340, block: "purpose", text: "a seed library the whole valley can borrow from", projectId: LUPINE },
  { id: 350, block: "purpose", text: "Everyone here leaves with one friend they didn't have", projectId: null },
];

/** Questions on the wall, from three projects and the room. */
const W3_ASK_ROWS: W3Row[] = [
  { id: 360, kind: "ask", block: "s3", text: "How do we start a game with only four of us on the land?", projectId: AMORA, chosen: true },
  { id: 140, kind: "ask", block: "s3", text: "Can a land trust hold the land and the game both?", projectId: TOA, mine: true },
  { id: 361, kind: "ask", block: "s3", text: "Where do tokens come in, if human needs stay out of markets?", projectId: null },
  { id: 362, kind: "ask", block: "s7", text: "Is the three-year goal for the people living there now, or everyone who might come?", projectId: LUPINE },
];

function week3Board(stage: number, opts: {
  rows?: W3Row[];
  facilitator?: boolean;
  answerCounts?: Record<string, Record<string, number>>;
  anon?: { key: string; option: string }[];
  displayName?: string;
  /** "I'm here to learn today" in place of a project. */
  learn?: boolean;
} = {}) {
  const now = Date.now();
  const state = defaultBoardState(3);
  state.stage = stage;
  state.sessionStartedAt = now - 47 * 60_000;
  state.stageStartedAt = now - 3 * 60_000;
  const rows = opts.rows ?? [];
  const facilitator = !!opts.facilitator;
  mockData["sessionBoard.get"] = {
    week: 3,
    status: "open",
    version: 7,
    serverNow: now,
    state,
    canFacilitate: facilitator,
    notes: [],
    hands: {},
    offers: {},
    answerCounts: opts.answerCounts ?? {},
    checkins: { [TOA]: 2, [AMORA]: 3, [LUPINE]: 1 },
    offerPeople: null,
    projects: W3_CARDS,
    items: rows.map((r, i) => ({
      id: r.id, kind: r.kind ?? "answer", text: r.text, projectId: r.projectId, block: r.block, theme: null,
      chosen: !!r.chosen, votes: 0, roomVotes: 0, fromItemId: null, hidden: false, displayName: null,
      createdAt: new Date(now - (rows.length - i) * 60_000).toISOString(),
    })),
    facilitatorLists: facilitator
      ? {
        register: [],
        applications: [
          { id: 41, projectName: "Toa Hermitage" },
          { id: 57, projectName: "Amora" },
          { id: 63, projectName: "Green Gulch Land Trust" },
        ],
      }
      : null,
  };
  mockData["sessionBoard.version"] = { version: 7, status: "open" };
  if (facilitator) {
    // Facilitators are signed in. No guest rows, so no claim question over the board.
    mockData["auth.me"] = { id: 2, name: "Rye", email: "rye@example.org", role: "admin" };
    mockData["sessionBoard.guestRows.result"] = { rows: 0 };
  }
  mockData["sessionBoard.whoami.result"] = {
    itemIds: rows.filter((r) => r.mine).map((r) => r.id),
    projectIds: [],
    votes: [],
    hands: [],
    offers: [],
    anon: opts.anon ?? [],
    checkins: [TOA],
    canFacilitate: facilitator,
  };
  // Wednesday as it runs: Week 3 started 47 minutes ago, Week 4 is next.
  mockData["seasonSchedule.state"] = {
    sessions: [
      { week: 3, title: null, startTime: new Date(now - 47 * 60_000).toISOString(), endTime: new Date(now + 73 * 60_000).toISOString(), status: "scheduled" },
      { week: 4, title: null, startTime: new Date(now + 7 * 86_400_000).toISOString(), endTime: new Date(now + 7 * 86_400_000 + 120 * 60_000).toISOString(), status: "scheduled" },
    ],
  };
  try {
    localStorage.setItem("session-board:project:3", JSON.stringify(opts.learn ? { learn: true } : { cardId: TOA, name: "Toa Hermitage" }));
    if (opts.displayName) localStorage.setItem("session-board:name", opts.displayName);
  } catch {
    /* the story still renders with no pick kept */
  }
}

/** The page itself at /season2/week/3, so the header, rail and footer are in every Week 3 story. */
function Week3Page() {
  const { hook } = memoryLocation({ path: "/season2/week/3", static: true });
  return (
    <Router hook={hook}>
      <Route path="/season2/week/:week"><SessionBoard /></Route>
    </Router>
  );
}

/** Thirteen tiles from all three sources: this board's cards, Week 2's cards, and applications. */
const W3_TILES = [
  { ref: "p5", name: "Toa Hermitage", place: "Big Island, Hawai'i", cardId: TOA, from: "board", fromWeek: null, here: 2 },
  { ref: "p7", name: "Amora", place: "Dominicalito, Costa Rica", cardId: AMORA, from: "board", fromWeek: null, here: 3 },
  { ref: "p9", name: "Lupine Hollow", place: "Willamette Valley, Oregon", cardId: LUPINE, from: "board", fromWeek: null, here: 1 },
  { ref: "p11", name: "Riverbend Commons", place: null, cardId: 11, from: "board", fromWeek: null, here: 0 },
  { ref: "w2p14", name: "Cedar Spiral", place: "Vancouver Island, Canada", cardId: null, from: "earlier", fromWeek: 2, here: 0 },
  { ref: "w2p15", name: "The Long Field", place: "Devon, England", cardId: null, from: "earlier", fromWeek: 2, here: 0 },
  { ref: "w2p16", name: "Kinship Acres", place: null, cardId: null, from: "earlier", fromWeek: 2, here: 0 },
  { ref: "a63", name: "Green Gulch Land Trust", place: "Marin, California", cardId: null, from: "application", fromWeek: null, here: 0 },
  { ref: "a64", name: "Casa Semilla", place: "Oaxaca, Mexico", cardId: null, from: "application", fromWeek: null, here: 0 },
  { ref: "a65", name: "Sky Meadow Farm", place: "Vermont", cardId: null, from: "application", fromWeek: null, here: 0 },
  { ref: "a66", name: "Mossy Creek Village", place: "Asheville, North Carolina", cardId: null, from: "application", fromWeek: null, here: 0 },
  { ref: "a67", name: "Tierra Viva Regenerative Cooperative of the Southern Highlands", place: "Cusco, Peru", cardId: null, from: "application", fromWeek: null, here: 0 },
  { ref: "a68", name: "Hill Farm", place: "Vermont", cardId: null, from: "application", fromWeek: null, here: 0 },
];

/* ------------------------------------------------ profile: weekly sessions */

const W3_AT = "2026-10-14T18:05:00.000Z";
const W2_AT = "2026-10-07T18:40:00.000Z";

/* ------------------------------------------------ Week 4 board (2026-10-21) */

/**
 * Week 4's board, mid-session. Toa Hermitage's card here (5) carries its Week
 * 3 card (405) by application; Amora's (7) by the tile it was checked in from;
 * Lupine Hollow's (9) waits on the facilitator, found only by its name. The
 * Week 3 rows are what the `carry` read returns; Week 4's are this board's.
 */
const W4_CARDS = [
  w3Card(5, "Toa Hermitage", "Big Island, Hawai'i", 41),
  w3Card(7, "Amora", "Dominicalito, Costa Rica", 57),
  w3Card(9, "Lupine Hollow", "Willamette Valley, Oregon"),
];

const SEAT_WATER = JSON.stringify({ n: "Water keeper", c: "water", d: "vitality", a: "Living water for every household on the land", f: "The spring, the catchment, the water tests", h: "team", w: "Kai", t: "4 hours a week" });
const SEAT_RITES = JSON.stringify({ n: "Initiation guide", c: "festivals", d: "love", a: "Every newcomer welcomed through a first season and a welcome circle", f: "The welcome circle and its stories", h: "open", t: "One evening a month" });
const SEAT_SPRING = JSON.stringify({ n: "Voice of the spring", c: "water", d: "vitality", a: "The spring has a say in how much we draw", h: "being", w: "The spring, with Leilani speaking for it", t: "Sits in on every water decision" });
const OWN_PRACTICE = JSON.stringify({ l: "Spiritual practice", g: "thriving", b: "75" });
const DEC_WATER = JSON.stringify({ c: "water", o: "When we draw from the spring, and how much" });
const QUEST_SPRING = JSON.stringify({ q: "Clear the spring path with two neighbours before the rains", d: "vitality" });

/** This board's rows for Toa Hermitage (mine 1xx, a teammate 2xx) and Amora (3xx). */
const W4_ROWS: W3Row[] = [
  { id: 1101, block: "moved", text: "part", projectId: TOA, mine: true },
  { id: 1102, block: "c-vitality", text: "water", projectId: TOA, mine: true },
  { id: 1103, block: "c-vitality", text: "food", projectId: TOA, mine: true },
  { id: 1104, block: "c-love", text: "festivals", projectId: TOA, mine: true },
  { id: 1105, block: "circles-own", text: "Kitchen: feeding everyone", projectId: TOA, mine: true },
  { id: 1106, block: "seat-1", text: SEAT_WATER, projectId: TOA, mine: true },
  { id: 2101, block: "seat-1", text: SEAT_RITES, projectId: TOA },
  { id: 1107, block: "seat-2", text: SEAT_SPRING, projectId: TOA, mine: true },
  { id: 1108, block: "own-1", text: OWN_PRACTICE, projectId: TOA, mine: true },
  { id: 1109, block: "dec-1", text: DEC_WATER, projectId: TOA, mine: true },
  { id: 1110, block: "together", text: "join", projectId: TOA, mine: true },
  { id: 1111, block: "together", text: "land", projectId: TOA, mine: true },
  { id: 1112, block: "quest-1", text: QUEST_SPRING, projectId: TOA, mine: true },
  { id: 1113, block: "cown-1", text: JSON.stringify({ d: "custom:spiritual-practice", c: "festivals,own" }), projectId: TOA, mine: true },
  { id: 3101, block: "needs", text: "vitality", projectId: AMORA },
  { id: 3102, block: "top", text: "vitality", projectId: AMORA },
  { id: 3103, block: "seat-1", text: JSON.stringify({ n: "Garden lead", c: "food", d: "vitality", a: "Food from the garden every week", h: "team", w: "Dana", t: "Two mornings a week" }), projectId: AMORA },
];

const W3_FOR_TOA = 405;
const W3_FOR_AMORA = 407;

/** Toa Hermitage's and Amora's Week 3 answers, as the carry read returns them. */
const W4_CARRIED = [
  ["needs", "love", W3_FOR_TOA], ["needs", "vitality", W3_FOR_TOA], ["needs", "growth", W3_FOR_TOA],
  ["top", "love", W3_FOR_TOA], ["top", "vitality", W3_FOR_TOA],
  ["n-love", "unmet", W3_FOR_TOA], ["g-love", "thriving", W3_FOR_TOA], ["b-love", "100", W3_FOR_TOA],
  ["n-vitality", "alive", W3_FOR_TOA], ["g-vitality", "satisfied", W3_FOR_TOA],
  ["whole", "50", W3_FOR_TOA], ["players", "13-30", W3_FOR_TOA], ["players-now", "6-12", W3_FOR_TOA],
  ["circles", "water", W3_FOR_TOA], ["decide-now", "founder", W3_FOR_TOA], ["decide-aim", "consent", W3_FOR_TOA],
  ["purpose", "twelve families living well on land we heal together", W3_FOR_TOA],
  ["move", "Read our card with our people and change what doesn't fit", W3_FOR_TOA],
  ["other", "spiritual practice", W3_FOR_TOA], ["other", "wisdom", W3_FOR_TOA],
  ["needs", "love", W3_FOR_AMORA], ["whole", "25", W3_FOR_AMORA], ["players", "31-150", W3_FOR_AMORA],
].map(([block, text, projectId], i) => ({
  id: 9000 + i, kind: "answer", block, text, projectId, week: 3,
  createdAt: new Date(Date.now() - 7 * 86_400_000 + i * 60_000).toISOString(),
}));

function w4Carry() {
  return {
    fromWeeks: [3],
    cards: [
      { cardId: TOA, match: "application", from: [{ week: 3, cardId: W3_FOR_TOA, name: "Toa Hermitage" }], suggested: [] },
      { cardId: AMORA, match: "carried", from: [{ week: 3, cardId: W3_FOR_AMORA, name: "Amora" }], suggested: [] },
      { cardId: LUPINE, match: "suggested", from: [], suggested: [{ week: 3, cardId: 409, name: "Lupine Hollow" }] },
    ],
    rows: W4_CARRIED,
    asks: [
      { id: 9101, week: 3, text: "How do I define short-term roles in a way that invites people to step into them?", project: "Lupine Hollow", createdAt: new Date(Date.now() - 7 * 86_400_000).toISOString(), chosen: false },
      { id: 9102, week: 3, text: "How do we count contribution in a role-based economy?", project: "Toa Hermitage", createdAt: new Date(Date.now() - 7 * 86_400_000 + 60_000).toISOString(), chosen: false },
      { id: 9103, week: 3, text: "Can a wallet hold the rewards for a quest?", project: "Living University Network", createdAt: new Date(Date.now() - 4 * 86_400_000).toISOString(), chosen: true },
      { id: 9104, week: 3, text: "How do we register a rite of passage someone has already lived?", project: null, createdAt: new Date(Date.now() - 4 * 86_400_000 + 60_000).toISOString(), chosen: false },
    ],
  };
}

/** Green Gulch Land Trust: a card new today, with nothing from Week 3 (match "none"). */
const GULCH = 13;

function week4Board(stage: number, opts: {
  rows?: W3Row[];
  facilitator?: boolean;
  picked?: boolean;
  displayName?: string;
  /** The card this person tapped (Toa Hermitage by default). */
  project?: { cardId: number; name: string };
  /** Green Gulch on the board too, new today. */
  fresh?: boolean;
} = {}) {
  const now = Date.now();
  const state = defaultBoardState(4);
  state.stage = stage;
  state.sessionStartedAt = now - 52 * 60_000;
  state.stageStartedAt = now - 4 * 60_000;
  state.carry = { [String(AMORA)]: { from: W3_FOR_AMORA, by: "tile" } };
  const rows = opts.rows ?? W4_ROWS;
  const facilitator = !!opts.facilitator;
  mockData["sessionBoard.get"] = {
    week: 4, status: "open", version: 9, serverNow: now, state, canFacilitate: facilitator, notes: [],
    hands: {}, offers: {}, answerCounts: { "pulse-a": { clear: 3, deeper: 2, fast: 0, lost: 0 }, "pulse-b": { clear: 1, deeper: 0, fast: 0, lost: 0 } },
    checkins: { [TOA]: 2, [AMORA]: 3, [LUPINE]: 1, ...(opts.fresh ? { [GULCH]: 1 } : {}) }, offerPeople: null,
    projects: opts.fresh ? [...W4_CARDS, w3Card(GULCH, "Green Gulch Land Trust", "Marin, California", 63)] : W4_CARDS,
    items: rows.map((r, i) => ({
      id: r.id, kind: r.kind ?? "answer", text: r.text, projectId: r.projectId, block: r.block, theme: null,
      chosen: !!r.chosen, votes: 0, roomVotes: 0, fromItemId: null, hidden: false, displayName: null,
      createdAt: new Date(now - (rows.length - i) * 60_000).toISOString(),
    })),
    facilitatorLists: facilitator ? { register: [], applications: [{ id: 41, projectName: "Toa Hermitage" }, { id: 57, projectName: "Amora" }] } : null,
  };
  mockData["sessionBoard.version"] = { version: 9, status: "open" };
  const carry = w4Carry();
  if (opts.fresh) carry.cards.push({ cardId: GULCH, match: "none", from: [], suggested: [] });
  mockData["sessionBoard.carry"] = carry;
  if (facilitator) {
    mockData["auth.me"] = { id: 2, name: "Rye", email: "rye@example.org", role: "admin" };
    mockData["sessionBoard.guestRows.result"] = { rows: 0 };
  }
  mockData["sessionBoard.whoami.result"] = {
    itemIds: rows.filter((r) => r.mine).map((r) => r.id), projectIds: [], votes: [], hands: [], offers: [], anon: [],
    checkins: opts.picked === false ? [] : [opts.project?.cardId ?? TOA], earlier: [{ week: 3, cardId: W3_FOR_TOA, name: "Toa Hermitage" }], canFacilitate: facilitator,
  };
  mockData["seasonSchedule.state"] = {
    sessions: [
      { week: 4, title: null, startTime: new Date(now - 52 * 60_000).toISOString(), endTime: new Date(now + 68 * 60_000).toISOString(), status: "scheduled" },
      { week: 5, title: null, startTime: new Date(now + 7 * 86_400_000).toISOString(), endTime: new Date(now + 7 * 86_400_000 + 120 * 60_000).toISOString(), status: "scheduled" },
    ],
  };
  try {
    if (opts.picked === false) localStorage.removeItem("session-board:project:4");
    else localStorage.setItem("session-board:project:4", JSON.stringify(opts.project ?? { cardId: TOA, name: "Toa Hermitage" }));
    localStorage.setItem("session-board:last-project", JSON.stringify({ name: "Toa Hermitage", cardId: W3_FOR_TOA, ref: `p${W3_FOR_TOA}`, week: 3 }));
    if (opts.displayName) localStorage.setItem("session-board:name", opts.displayName);
  } catch {
    /* the story still renders with no pick kept */
  }
}

/** The page itself at /season2/week/4. */
function Week4Page() {
  const { hook } = memoryLocation({ path: "/season2/week/4", static: true });
  return (
    <Router hook={hook}>
      <Route path="/season2/week/:week"><SessionBoard /></Route>
    </Router>
  );
}

const W4_TILES = [
  { ref: "p5", name: "Toa Hermitage", place: "Big Island, Hawai'i", cardId: TOA, from: "board", fromWeek: null, here: 2 },
  { ref: "p7", name: "Amora", place: "Dominicalito, Costa Rica", cardId: AMORA, from: "board", fromWeek: null, here: 3 },
  { ref: "p9", name: "Lupine Hollow", place: "Willamette Valley, Oregon", cardId: LUPINE, from: "board", fromWeek: null, here: 1 },
  { ref: "w3p411", name: "Riverbend Commons", place: null, cardId: null, from: "earlier", fromWeek: 3, here: 0 },
  { ref: "a63", name: "Green Gulch Land Trust", place: "Marin, California", cardId: null, from: "application", fromWeek: null, here: 0 },
];

const SUBMISSION_WEEKS = [
  {
    ...weekHeading(2),
    week: 2,
    lastAt: W2_AT,
    projects: [{ cardId: 3, name: "Toa Hermitage", how: "added" }],
    entries: [
      { id: "w2-1", stage: "Drop in", label: "Your arrival word", value: "Grateful", project: null, anonymous: false, at: W2_AT },
      { id: "w2-2", stage: "Project circle", label: "A pain point you named", value: "Nobody owns the water schedule, so it slips every dry season", project: "Toa Hermitage", anonymous: false, at: W2_AT },
      { id: "w2-3", stage: "Project circle", label: "A growth opportunity you named", value: "A shared tool library with the two farms down the road", project: "Toa Hermitage", anonymous: false, at: W2_AT },
      { id: "w2-4", stage: "Harvest", label: "You voted for", value: "A shared tool library with the two farms down the road", project: null, anonymous: false, at: W2_AT },
      { id: "w2-5", stage: null, label: "You raised a hand for", value: "Week 4: Game & Organisation Co-Creation Part 2", project: null, anonymous: false, at: W2_AT },
    ],
  },
  {
    ...weekHeading(3),
    week: 3,
    lastAt: W3_AT,
    projects: [{ cardId: TOA, name: "Toa Hermitage", how: "checked in" }],
    entries: [
      { id: "w3-1", stage: "What you came for", label: "A question you asked", value: "Can a land trust hold the land and the game both?", project: "Toa Hermitage", anonymous: false, at: W3_AT },
      { id: "w3-2", stage: "What you came for", label: "What you wanted to leave with", value: "A first draft of our circles", project: "Toa Hermitage", anonymous: false, at: W3_AT },
      { id: "w3-3", stage: "What it's all for", label: "How well your main organisation meets your human needs", value: "Some", project: null, anonymous: true, at: W3_AT },
      { id: "w3-4", stage: "What it's all for", label: "Your project's first line", value: "twelve families living well on land we heal together", project: "Toa Hermitage", anonymous: false, at: W3_AT },
      { id: "w3-5", stage: "What your project is for", label: "A human need your project is here to meet", value: "Love", project: "Toa Hermitage", anonymous: false, at: W3_AT },
      { id: "w3-6", stage: "What your project is for", label: "A seed you planted", value: "Love", project: "Toa Hermitage", anonymous: false, at: W3_AT },
      { id: "w3-7", stage: "How deep, how wide", label: "Love: where your people are today", value: "Unmet", project: "Toa Hermitage", anonymous: false, at: W3_AT },
      { id: "w3-8", stage: "How deep, how wide", label: "Love: where you want them in three years", value: "Thriving", project: "Toa Hermitage", anonymous: false, at: W3_AT },
      { id: "w3-9", stage: "Tell us", label: "Something that landed for you", value: "Keeping human needs out of markets. I had never put it that plainly.", project: null, anonymous: false, at: W3_AT },
    ],
  },
];

/**
 * The audit self-test's controls that go away: Cancel leaves focus on the
 * page (bad), Take back moves it to the heading (good).
 */
function SelfTestGoesAway() {
  const [bad, setBad] = useState(true);
  const [good, setGood] = useState(true);
  const headRef = useRef<HTMLHeadingElement>(null);
  /** The run presses these two, so what they ask for is the visitor's own wish (harness/outside-hosts.mjs). */
  const askOutside = () => void fetch("https://after-a-press.example/").catch(() => undefined);
  return (
    <section>
      <h3 ref={headRef} tabIndex={-1}>Controls that go away</h3>
      {bad ? (
        <button type="button" className="min-h-11 rounded border border-[#1a472a] px-4 focus-visible:ring-2 focus-visible:ring-[#1a472a]" onClick={() => { askOutside(); setBad(false); }}>Cancel</button>
      ) : (
        <p>Bad: Cancel went, and focus went to the page.</p>
      )}
      {good ? (
        <button
          type="button"
          className="min-h-11 rounded border border-[#1a472a] px-4 focus-visible:ring-2 focus-visible:ring-[#1a472a]"
          onClick={() => {
            askOutside();
            setGood(false);
            requestAnimationFrame(() => headRef.current?.focus());
          }}
        >
          Take back
        </button>
      ) : (
        <p>Good: focus moved to the heading.</p>
      )}
    </section>
  );
}

/**
 * A thing that asks an outside company once it is nearly on screen, which is
 * how the hidden player under each film on /land asked YouTube.
 */
function SelfTestAsksWhenNear() {
  const ref = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    const io = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      io.disconnect();
      void fetch("https://asked-when-near.example/player").catch(() => undefined);
    }, { rootMargin: "250px" });
    if (ref.current) io.observe(ref.current);
    return () => io.disconnect();
  }, []);
  return <p ref={ref}>Bad: asks an outside company as it comes near</p>;
}

/* ------------------------------------------------ bioregion pickers */

const BIOREGIONS = [
  { id: 15, name: "Alaska & Yukon Interior", realm: "Nearctic", subrealm: "Northern North America" },
  { id: 21, name: "Amazon River Basin", realm: "Neotropical", subrealm: "South American Rainforests" },
  { id: 31, name: "Andes Cloud Forests", realm: "Neotropical", subrealm: "Northern South America" },
  { id: 22, name: "Atlantic Forest Brazil", realm: "Neotropical", subrealm: "South American Rainforests" },
  { id: 41, name: "Baltic Sea & Eastern Baltic", realm: "Palearctic", subrealm: "Northern Europe" },
  { id: 4, name: "California Coastal Sage & Chaparral", realm: "Nearctic", subrealm: "Southwestern North America" },
  { id: 46, name: "Central Asian Steppes & Deserts", realm: "Palearctic", subrealm: "Central Asia" },
  { id: 50, name: "Mesopotamia & Zagros", realm: "Palearctic", subrealm: "Middle East" },
  { id: 81, name: "New Zealand Archipelago", realm: "Australasian", subrealm: "New Zealand" },
  { id: 27, name: "Patagonian Steppe & Andes", realm: "Neotropical", subrealm: "Southern Cone" },
  { id: 53, name: "Yellow Sea & Bohai Sea Coast", realm: "Palearctic", subrealm: "East Asia" },
];

/** A chosen picker (the audit opens it) above an empty one, as on the board. */
function BioregionPickerDemo() {
  const [value, setValue] = useState<number | null>(22);
  const [filter, setFilter] = useState<number | null>(null);
  return (
    <div className="space-y-3">
      <BioregionSelect value={value} onChange={setValue} variant="dark" />
      <BioregionSelect value={filter} onChange={setFilter} placeholder="Any bioregion" variant="dark" />
    </div>
  );
}

function BioregionMultiDemo() {
  const [values, setValues] = useState<number[]>([21, 31]);
  return <BioregionMultiSelect values={values} onChange={setValues} placeholder="Add a bioregion…" variant="dark" />;
}

/** The profile page's own ground (PlayerProfile.tsx), around the Submissions tab. */
function ProfileGround({ children }: { children: ReactNode }) {
  return (
    <div className="-mx-6 -mb-6 min-h-screen bg-gradient-to-b from-[#1a472a] via-[#2d5a3d] to-[#1a472a]">
      <div className="mx-auto max-w-4xl px-4 py-8">{children}</div>
    </div>
  );
}

/* ------------------------------------------------ admin: the export */

const EXPORT_ROWS = [...W3_NEEDS_ROWS, ...W3_DEPTH_ROWS, ...W3_MEET_ROWS, ...W3_CARD_ROWS].map((r) => ({
  id: r.id, kind: r.kind ?? "answer", block: r.block, text: r.text, projectId: r.projectId, createdAt: W3_AT,
}));

const EXPORT_FIXTURE = {
  generatedAt: "2026-10-14T19:00:00.000Z",
  why: EXPORT_COPY.why,
  weeks: [
    {
      week: 2, ...weekHeading(2), status: "open",
      projects: [], anonymous: [], votes: [], summary: null, projectViews: [],
      rows: [
        {
          id: 90, kind: "pain", key: null, stage: "Project circle", label: "A pain point you named", value: "Nobody owns the water schedule",
          projectId: null, projectName: null, applicationId: null, displayName: "Rye", author: "signed-in",
          userId: 1, chosen: false, hidden: false, createdAt: W2_AT,
        },
      ],
    },
    {
      week: 3, ...weekHeading(3), status: "open",
      projects: [
        { cardId: TOA, name: "Toa Hermitage", place: "Big Island, Hawai'i", applicationId: 41, applicationName: "Toa Hermitage", applicationStatus: "approved", projectPath: "/project/41-toa-hermitage", adminPath: "/admin?tab=applications&open=41", hidden: false, addedBy: null, checkins: 2 },
        { cardId: AMORA, name: "Amora", place: "Dominicalito, Costa Rica", applicationId: 57, applicationName: "Amora", applicationStatus: "under_review", projectPath: null, adminPath: "/admin?tab=applications&open=57", hidden: false, addedBy: null, checkins: 3 },
        { cardId: LUPINE, name: "Lupine Hollow", place: "Willamette Valley, Oregon", applicationId: null, applicationName: null, applicationStatus: null, projectPath: null, adminPath: null, hidden: false, addedBy: "guest", checkins: 1 },
      ],
      rows: [],
      anonymous: [
        { key: "pulse-a", label: "How it was landing", value: "Clear", createdAt: W3_AT },
        { key: "pulse-a", label: "How it was landing", value: "Clear", createdAt: W3_AT },
        { key: "pulse-a", label: "How it was landing", value: "Too fast", createdAt: W3_AT },
        { key: "pulse-b", label: "How it was landing", value: "Want to go deeper", createdAt: W3_AT },
        { key: "useful", label: "How useful the session was", value: "Very", createdAt: W3_AT },
      ],
      votes: [],
      summary: needsSummary(EXPORT_ROWS),
      projectViews: [TOA, AMORA, LUPINE].map((id) => ({
        cardId: id,
        name: W3_CARDS.find((c) => c.id === id)!.name,
        lines: projectCardLines(projectView(EXPORT_ROWS, id)),
        villageOs: { needs: [] },
      })),
    },
    {
      week: 4, ...weekHeading(4), status: "none",
      projects: [], rows: [], anonymous: [], votes: [], summary: null, projectViews: [],
    },
  ],
};

/** A player strong in living and social capital, thin in financial. */
const TREE_SCORES: CapitalScores = {
  intellectual: 60, social: 140, material: 45, financial: 20, living: 180,
  cultural: 90, spiritual: 70, experiential: 110, healthVital: 95,
};

/**
 * A player two steps into Land, one into Play and three into the Co-op,
 * stored the way useProgressMap reads it ("regen-progress-map"), so the
 * hook's own rules apply: the session joined on the Co-op path counts on
 * Land and Ally too.
 */
const MAP_PROGRESS = { completedNodes: ["land-1", "land-2", "play-1", "fund-1", "fund-2", "fund-3"], visitedPages: [] as string[] };

/** The map, and a line under it naming what was opened (the full map shows a card). */
function ProgressMapStory() {
  const progress = useProgressMap();
  const [opened, setOpened] = useState<MapNode | null>(null);
  return (
    <div className="-m-6">
      <div className="relative w-full aspect-[3/2]">
        <ProgressMapSVG progress={progress} onNodeClick={setOpened} />
      </div>
      <p data-testid="map-opened" className="px-6 py-3 text-sm text-foreground">
        {opened ? `Opened: ${opened.landmark}, ${opened.label}` : "Tap a landmark, or press Enter on it, to open it."}
      </p>
    </div>
  );
}

/**
 * A Village profile in every state a steward meets (ADR-77): suggestions from
 * the application and the boards, a name the stewards wrote, a confirmed
 * block the boards have moved past, Village OS defaults, open launch
 * decisions, and an earlier card to claim.
 */
const PROFILE_ROW = (id: number, block: string, text: string, projectId: number, createdAt = "2026-10-14T17:30:00Z") => ({ id, kind: "answer", block, text, projectId, createdAt });
const PROFILE_SOURCES: ProfileSources = {
  application: { id: 63, projectName: "Green Gulch Land Trust", location: "Marin, California", country: "United States", vision: "A land trust for twelve families", latitude: 37.9, intendedPeopleCount: 40, status: "approved" },
  request: { villageName: "Green Gulch", tagline: null, memberWord: "Gulcher", timeZone: "America/Los_Angeles", preferredAddress: "green-gulch" },
  tools: ["Hypha", "Hylo"],
  weeks: [
    { week: 2, cards: [{ id: 21, name: "Green Gulch Land Trust" }], rows: [], pains: ["Nobody owns the water schedule, so it slips every dry season"], opps: ["A seed library with the two farms down the road"], phase: "root", whereNow: "Land in sight, six of us living nearby, a lease being drafted.", nextMove: null },
    { week: 3, cards: [{ id: 31, name: "Green Gulch Land Trust" }], rows: [
      PROFILE_ROW(1, "needs", "vitality", 31), PROFILE_ROW(2, "needs", "love", 31), PROFILE_ROW(3, "needs", "growth", 31),
      PROFILE_ROW(4, "top", "vitality", 31), PROFILE_ROW(5, "top", "love", 31),
      PROFILE_ROW(6, "n-vitality", "unmet", 31), PROFILE_ROW(7, "g-vitality", "thriving", 31), PROFILE_ROW(8, "b-vitality", "100", 31),
      PROFILE_ROW(9, "n-love", "alive", 31), PROFILE_ROW(10, "g-love", "satisfied", 31), PROFILE_ROW(11, "b-love", "75", 31),
      PROFILE_ROW(12, "whole", "50", 31), PROFILE_ROW(13, "purpose", "twelve families living well on land we heal together", 31),
      PROFILE_ROW(14, "rite", "A first season in a role, then a welcome circle", 31), PROFILE_ROW(15, "circles", "food", 31), PROFILE_ROW(16, "circles", "water", 31),
    ], pains: [], opps: [], phase: null, whereNow: null, nextMove: null },
    { week: 4, cards: [{ id: 41, name: "Green Gulch Land Trust" }], rows: [
      PROFILE_ROW(17, "seat-1", cardText("seat", { name: "Water keeper", circle: "water", need: "vitality", aim: "Living water for every household", answersFor: "The spring, the catchment and the water schedule", heldBy: "open", who: "", contribution: "4 hours a week" }), 41, "2026-10-21T18:00:00Z"),
      PROFILE_ROW(18, "seat-2", cardText("seat", { name: "Seed saver", circle: "food", need: "vitality", aim: "Seeds for every bed", answersFor: "The seed library", heldBy: "team", who: "Ana", contribution: "Two mornings a week" }), 41, "2026-10-21T18:05:00Z"),
      PROFILE_ROW(19, "dec-1", cardText("decide", { circle: "water", decidesOn: "How the spring is shared in a dry year", how: "consent" }), 41, "2026-10-21T18:10:00Z"),
      PROFILE_ROW(20, "quest-1", cardText("quest", { quest: "Map every seep and spring on the land with two neighbours", need: "vitality" }), 41, "2026-10-21T18:20:00Z"),
      PROFILE_ROW(21, "entry", "Come to a work day, then a welcome circle", 41, "2026-10-21T18:25:00Z"),
    ], pains: [], opps: [], phase: null, whereNow: null, nextMove: null },
  ],
  stored: {
    "identity.name": { value: "Green Gulch", how: "answered", updatedAt: "2026-10-21T19:00:00Z" },
    "seats.cards": { value: { seats: [] }, how: "confirmed", updatedAt: "2026-10-21T19:00:00Z" },
    "economy.issuanceCap": { value: "declined", how: "answered", updatedAt: "2026-10-21T19:00:00Z" },
  },
};
const PROFILE_FIXTURE = (() => {
  const profile = buildProfile(PROFILE_SOURCES);
  return {
    profile,
    claimable: [{ cardId: 88, week: 2, name: "Green Gulch", things: 4, why: "yours" as const }],
    claimed: [{ cardId: 21, week: 2, name: "Green Gulch Land Trust" }],
    applicationStatus: "approved",
    file: toVillageFile(profile, { now: new Date("2026-10-21T20:00:00Z") }),
  };
})();
const PROFILE_SETUP = () => {
  mockData["auth.me"] = SIGNED_IN;
  mockData["villageProfile.mine"] = { projects: [{ applicationId: 63, projectName: "Green Gulch Land Trust", status: "approved" }] };
  mockData["villageProfile.get"] = PROFILE_FIXTURE;
};

/** The SEEDS claim page opened partway, the way a saved draft opens it (ADR-86). */
const SEEDS_DRAFT = {
  seedsAccount: "anaribeiro12",
  found: true,
  totalUsd: 1240.5,
  transactions: [
    { transactionId: "a81c09f2b7d44e10", date: "2021-03-14T10:00:00Z", usdValue: 400 },
    { transactionId: "77be0c12d9a83f55", date: "2021-06-02T10:00:00Z", usdValue: 840.5 },
  ],
  existingStatus: "approved",
  choice: "custom",
  customText: "2,750.50",
  disputeExplanation: "March 2021: $1,240.50 from the sales contract.\nAugust 2021: bought $1,510 of SEEDS from a community member, paid by bank transfer.",
  disputeEvidence: [
    { name: "telos-explorer-balance.png", url: "https://assets.regencivics.earth/uploads/a.png", size: 2_400_000, type: "image/png" },
    { name: "bank-transfer-august-2021-with-a-long-name.pdf", url: "https://assets.regencivics.earth/uploads/b.pdf", size: 310_000, type: "application/pdf" },
  ],
  evidenceLinks: "https://explorer.telos.net/transaction/77be0c12d9a83f5577be0c12d9a83f5577be0c12d9a83f55",
  baseWalletAddress: "0xaAaF12bC34dE56f7890123456789012345678354e".slice(0, 42),
  email: "ana@example.org",
  step: 2,
};
const seedsDraft = (over: object, signedIn = true) => () => {
  mockData["auth.me"] = signedIn ? SIGNED_IN : null;
  localStorage.setItem("seeds-claim-draft", JSON.stringify({ ...SEEDS_DRAFT, ...over }));
};
const SEEDS_CLAIM_ROW = {
  id: 31, seedsAccount: "anaribeiro12", email: "ana@example.org", filerName: "Ana Ribeiro", userId: 7,
  originalUsdTotal: 1240.5, spentUsdAmount: 0, claimedUsdAmount: 2750.5, regenAmount: 27505, creditedRegen: 12405,
  baseWalletAddress: "0x1111111111111111111111111111111111111111", isDispute: true,
  disputeReason: SEEDS_DRAFT.disputeExplanation,
  // A picture that exists: uploads/a.png never did, so the admin's thumbnail
  // came back as an error and the new picture-missing check said so.
  evidenceUrls: JSON.stringify([
    "https://assets.regencivics.earth/core/core-crest-128.webp",
    "https://assets.regencivics.earth/uploads/b.pdf",
    "https://explorer.telos.net/transaction/77be0c12d9a83f5577be0c12d9a83f5577be0c12d9a83f55",
  ]),
  status: "pending",
  adminNotes: "[2026-12-22 18:30 UTC] Claimant sent a new version. Before: $1240.50, approved, wallet 0x1111111111111111111111111111111111111111.",
  reviewedAt: null, reviewedBy: null, createdAt: "2026-12-20T10:00:00Z", updatedAt: "2026-12-22T18:30:00Z",
};
const seedsAdmin = (over: object) => () => {
  mockData["seedsClaims.adminStats"] = {
    totalClaims: 1, pendingCount: 1, approvedCount: 0, deniedCount: 0, flaggedCount: 0, disputeCount: 1, totalRegenCommitted: 0,
  };
  mockData["seedsClaims.adminList"] = { claims: [{ ...SEEDS_CLAIM_ROW, ...over }], total: 1 };
};

/** United Planet app (ADR-81): the real pages inside the real shell, on canned data. */
/** Every version of one Quest's opening, as an editor sees them. */
const UP_WORDS_WHO = { id: 41, key: "quest.nutritious-food.opening", version: 2, words: "We remembered how to feed one another. Every meal began in living soil, and every grower was known by name.", by: "Lucian", at: "2027-01-05T14:20:00Z" };
function upWordsEditing(opts: { isAdmin?: boolean } = {}) {
  mockData["upWords.editing"] = {
    isAdmin: opts.isAdmin ?? false,
    current: [UP_WORDS_WHO, { id: 39, key: "league.air.leads", version: 2, words: null, by: "Nila", at: "2027-01-04T09:05:00Z" }, { id: 44, key: "upgrade.1.title", version: 2, words: UP_UPGRADES[0].title, by: "Nila", at: "2027-01-06T08:00:00Z" }],
    recent: [
      { id: 44, key: "upgrade.1.title", version: 2, words: UP_UPGRADES[0].title, by: "Nila", at: "2027-01-06T08:00:00Z" },
      UP_WORDS_WHO,
      { id: 39, key: "league.air.leads", version: 2, words: null, by: "Nila", at: "2027-01-04T09:05:00Z" },
      { id: 38, key: "quest.nutritious-food.opening", version: 1, words: "We remembered how to eat.", by: "Lucian", at: "2027-01-03T16:40:00Z" },
    ],
    upgrades: UP_UPGRADES.map((u, i) => ({ id: i + 1, slug: u.slug, title: u.title, story: u.story, questSlugs: u.questSlugs, status: u.status })),
    editors: opts.isAdmin ? [{ userId: 9, name: "Lucian Tarnowski", email: "lucian@example.org" }] : [],
  };
  mockData["upWords.versions"] = [
    { version: 2, words: UP_WORDS_WHO.words, by: "Lucian", at: UP_WORDS_WHO.at },
    { version: 1, words: opts.isAdmin ? "" : "We remembered how to eat.", by: "Lucian", at: "2027-01-03T16:40:00Z" },
    ...(opts.isAdmin ? [{ version: 1, words: "We remembered how to eat, and named a grower.", by: "Nila", at: "2027-01-02T10:00:00Z" }] : []),
  ].map((v, i, all) => ({ ...v, version: all.length - i }));
}
/** Every piece of the site an editor can change, at the longest the form allows. */
const UP_LONGEST_WORDS: UpWords = Object.fromEntries(
  UP_WORD_FIELDS.map((f) => {
    const talk = "Every neighbourhood remembered how to look after its rivers, forests, kitchens and children, and nobody went without. ";
    return [f.key, `${talk.repeat(4).slice(0, f.limit - 1).trimEnd()}${f.noStop ? "" : "."}`];
  }),
);

/** An editor on a page, with the button to edit it, or already editing it. */
function upEditing(opts: { on?: boolean; isAdmin?: boolean } = {}) {
  upSignedIn(opts.isAdmin ? { curator: true } : {});
  upOverview();
  upWordsEditing(opts);
  mockData["upWords.newestForEditor"] = { words: {} };
  if (opts.on) sessionStorage.setItem("up-editing", "1");
  else sessionStorage.removeItem("up-editing");
}
/** The page with its nav, footer and editing tools reading the words as the app gives them (UpApp.tsx). */
function UpEditStory({ path, children }: { path: string; children: ReactNode }) {
  return <UpWordsFromPage><UpStory path={path} tools={<UpEditTools />}>{children}</UpStory></UpWordsFromPage>;
}

function UpStory({ path, tools, children }: { path: string; tools?: ReactNode; children: ReactNode }) {
  const { hook } = memoryLocation({ path, static: true });
  return (
    <div className="-m-6">
      <UpBaseContext.Provider value="">
        <Router hook={hook}>
          <UpSignInProvider>
            <div className="up-root">
              <UpNav />
              <main className="up-main">{children}</main>
              <UpFooter />
              {tools}
            </div>
          </UpSignInProvider>
        </Router>
      </UpBaseContext.Provider>
      <Toaster />
    </div>
  );
}

/**
 * Opens the UP sign-in dialog just after mount, as a press would. Opened in the
 * mount itself, the provider's first effect shut it again, so until 2026-12-23
 * this story passed with no dialog on the screen.
 */
function UpOpenSignIn() {
  const signIn = useUpSignIn();
  useEffect(() => {
    const t = setTimeout(() => signIn.open("Sign in to signal the Upgrades you want to work on."), 100);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return null;
}

/** Arrive at /sign-in the way the server sends people back (shared/signInProblem.ts). */
const signInAt = (query: Record<string, string>) => () => {
  mockData["auth.me"] = null;
  const url = new URL(window.location.href);
  for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value);
  window.history.replaceState(null, "", url);
};
const SIGN_IN_PLACE = "/project/hill-farm?campaign=3#needs";
/** What the server answers when a story asks for an emailed link: sent, or too many from one connection. */
const emailLinkAnswers = (answer: "sent" | "busy") => {
  const real = window.fetch;
  window.fetch = (input, init) =>
    String(input) !== "/api/auth/email/request"
      ? real(input, init)
      : Promise.resolve(
          answer === "sent"
            ? new Response('{"success":true}', { status: 200 })
            : new Response(JSON.stringify({ error: TOO_MANY_REQUESTS }), { status: 429, headers: { "Retry-After": "34" } }),
        );
};

/** /network asks for the live list of games on mount. Here it gets no list, and keeps the registry's. */
const networkListAnswersNothing = () => {
  const real = window.fetch;
  window.fetch = (input, init) =>
    String(input) !== "/api/network/games.json" ? real(input, init) : Promise.resolve(new Response("{}", { status: 404 }));
};

/** Closes the dialog as soon as it opens, to measure the page underneath. */
function CloseDialogOnce({ children }: { children: ReactNode }) {
  useEffect(() => {
    const t = setTimeout(() => document.querySelector<HTMLElement>("[data-slot=dialog-close]")?.click(), 100);
    return () => clearTimeout(t);
  }, []);
  return <>{children}</>;
}

const UP_UPGRADES = UP_SAMPLE_UPGRADES.map((u, i) => ({
  id: i + 1,
  slug: u.slug,
  // One title fits on one line even on a phone: its link was 26px tall there,
  // and only the live run saw it, because every sample title wraps (2026-12-22).
  title: i === 0 ? "Local school meals" : u.title,
  story: u.story,
  questSlugs: [...u.questSlugs],
  status: (i === 0 ? "curated" : i === 1 ? "proposed" : "sample") as "curated" | "proposed" | "sample",
  sourceNote: u.sourceNote,
  signals: [14, 6, 3, 0, 9][i % 5],
  waiting: [2, 6, 3, 0, 1][i % 5],
  teams: [2, 0, 0, 0, 1][i % 5],
  seats: [
    [{ key: "building", league: "earth", count: 2 }, { key: "researching", league: "water", count: 1 }, { key: "facilitating", league: "fire", count: 1 }],
    [{ key: "building", league: "air", count: 1 }, { key: "facilitating", league: "water", count: 3 }, { key: "catalyzing", league: "earth", count: 1 }, { key: "storytelling", league: "fire", count: 1 }],
    [{ key: "researching", league: "fire", count: 1 }],
    [],
    [{ key: "facilitating", league: "water", count: 1 }, { key: "storytelling", league: null, count: 1 }],
  ][i % 5] as { key: string; league: "water" | "fire" | "air" | "earth" | null; count: number }[],
}));

function upOverview() {
  mockData["upGame.overview"] = { upgrades: UP_UPGRADES, gaians: 212, teams: 4, questJoins: { "nutritious-food": 12, "gender-harmony": 1 } };
}

function upSignedIn(opts: { curator?: boolean } = {}) {
  mockData["auth.me"] = { id: 7, name: "Ana Ribeiro", email: "ana@example.org", role: opts.curator ? "admin" : "user" };
  mockData["upGame.me"] = {
    passport: {
      league: "water",
      archetypeKey: "facilitating",
      councilRoles: ["weaver", "storyteller"],
      homePlace: "Lisbon, Portugal",
      gamesPlayed: "Bhutan 2025, Ibiza 2024",
      consentRecall: true,
      consentAttribution: false,
      consentAgent: false,
      availability: [9, 10, 11, 12, 33, 34, 35, 36, 129, 130, 131, 132],
      inviteCode: "k3Yd9_aPq2Lm",
      invitedBy: null,
      completedAt: "2026-12-10T10:00:00Z",
      bioregionId: 42,
      pastGameIds: [3],
      playedEveryGame: false,
    },
    councils: [{ memberId: 3, questSlug: "nutritious-food", bioregionName: null, kind: "member", councilRole: "treasurer", isFounding: true }],
    stars: {
      total: 13,
      entries: [
        { id: 4, amount: 5, label: "Brought someone in", createdAt: "2026-12-14T10:00:00Z" },
        { id: 3, amount: 2, label: "Joined an Upgrade team", createdAt: "2026-12-13T10:00:00Z" },
        { id: 2, amount: 1, label: "Signalled an Upgrade", createdAt: "2026-12-12T10:00:00Z" },
        { id: 1, amount: 3, label: "Made your passport", createdAt: "2026-12-10T10:00:00Z" },
      ],
    },
    quests: [{ slug: "nutritious-food", joinedAt: "2026-12-23T10:00:00Z" }, { slug: "water-security", joinedAt: "2026-12-20T10:00:00Z" }],
    signals: [
      { upgradeId: 1, slug: UP_UPGRADES[0].slug, title: UP_UPGRADES[0].title, note: "A farm in the Alentejo to test on", teamId: 3, createdAt: "2026-12-12T10:00:00Z" },
      { upgradeId: 5, slug: UP_UPGRADES[4].slug, title: UP_UPGRADES[4].title, note: null, teamId: null, createdAt: "2026-12-11T10:00:00Z" },
    ],
    teams: [
      {
        id: 3,
        upgradeSlug: UP_UPGRADES[0].slug,
        upgradeTitle: UP_UPGRADES[0].title,
        meetingAt: "2027-01-06T18:00:00Z",
        meetingLink: "https://meet.jit.si/UPGame-plastic-left-the-food-chain-a1b2c3",
        members: [
          { userId: 7, name: "Ana", archetypeKey: "facilitating", league: "water", isYou: true },
          { userId: 12, name: "Kenji", archetypeKey: "building", league: "earth", isYou: false },
          { userId: 15, name: "Amara", archetypeKey: "storytelling", league: "fire", isYou: false },
          { userId: 19, name: "Tashi", archetypeKey: "researching", league: "air", isYou: false },
        ],
      },
    ],
    invitedCount: 2,
    isCurator: Boolean(opts.curator),
  };
}

const UP_PAST_GAMES = [
  { id: 4, title: "Gaian Nation", place: "Costa Rica", startsOn: "2026-12-13" },
  { id: 3, title: "Mindful Happiness", place: "Bhutan", startsOn: "2026-10-18" },
  { id: 2, title: "Planetary Eclipse", place: "Ibiza, Spain", startsOn: "2026-08-09" },
];
const UP_BIOREGIONS = [
  { id: 41, name: "Isthmian-Atlantic Moist Forests", realm: "Central America" },
  { id: 42, name: "Azores Temperate Mixed Forests", realm: "Western Eurasia" },
  { id: 43, name: "Honshu Evergreen Forests", realm: "Eastern Eurasia" },
];
const upMember = (id: number, name: string, kind: "member" | "steward" | "partner", more: Record<string, unknown> = {}) => ({
  id, name, kind, councilRole: null, line: null, organisation: null, isFounding: true, ...more,
});

/** A Quest's Council part way through being gathered. */
function upCouncil(viewer: Record<string, unknown> | null) {
  mockData["bioregions.list"] = UP_BIOREGIONS;
  mockData["upCouncil.games.list"] = UP_PAST_GAMES;
  mockData["upCouncil.council"] = {
    members: [
      upMember(1, "Kenji Sato", "steward", { line: "Twenty years turning school kitchens and nearby farms into one system." }),
      upMember(2, "Lena Vogel", "partner", { organisation: "The Living Soil Foundation" }),
      upMember(3, "Amara Okafor", "member", { councilRole: "treasurer", organisation: "Lagos Food Commons", line: "Runs the market that pays growers first." }),
      upMember(4, "Tashi Dorji", "member", { councilRole: "storyteller" }),
    ],
    bioregional: [{ id: 9, name: "Azores Temperate Mixed Forests", members: [upMember(8, "Ines Medeiros", "member", { line: "Keeps the island's seed library." })] }],
    standing: [
      { id: 21, name: "Rosa Quispe", line: "I look after forty native potatoes with six families above Pisac, and I'd bring the growers' side of every decision.", behind: 7 },
      { id: 22, name: "Jonas Lind", line: "A cook who took one hospital's food from frozen to local in two years.", behind: 0 },
    ],
    places: [{ id: 42, name: "Azores Temperate Mixed Forests" }, { id: 41, name: "Isthmian-Atlantic Moist Forests" }],
    viewer,
  };
}

function upNoCouncil() {
  mockData["upCouncil.council"] = { members: [], bioregional: [], standing: [], places: [], viewer: null };
}

function upCouncilManage(access: "curator" | "steward") {
  mockData["upCouncil.manage.summary"] = { waiting: { "nutritious-food": 3 } };
  mockData["upCouncil.manage.overview"] = {
    access,
    councils: [
      {
        id: 1, bioregionId: null, bioregionName: null, places: { taken: 2, held: 1, open: 9 }, missing: ["wisdom_keeper", "under_30"],
        members: [upMember(1, "Kenji Sato", "steward"), upMember(3, "Amara Okafor", "member")],
        invitations: [
          { id: 5, name: "Mira Nair", kind: "member", declined: false, ended: false },
          { id: 6, name: "Paulo Reis", kind: "partner", declined: false, ended: true },
          { id: 7, name: "Sol Vega", kind: "member", declined: true, ended: false },
        ],
      },
      { id: 9, bioregionId: 42, bioregionName: "Azores Temperate Mixed Forests", places: { taken: 0, held: 0, open: 12 }, missing: [], members: [], invitations: [] },
    ],
    standing: [
      { id: 21, name: "Rosa Quispe", line: "I look after forty native potatoes with six families above Pisac.", status: "listed", behind: 7 },
      { id: 23, name: "Dev Anand", line: "I'd bring what we learned feeding a city through a flood.", status: "waiting", behind: 0 },
    ],
    recommendations: [{ id: 31, name: "Dr Elif Kaya", why: "She rebuilt the wheat landraces of her region and trains the millers who use them.", contact: "I can introduce you", status: "new", byName: "Ana", createdAt: "2026-12-20T10:00:00Z" }],
  };
}

/** What Ana wrote down: one confirmed, one waiting, one sent back. */
function upRecord(reviews = false) {
  const row = { version: 1, name: "Ana Ribeiro", upgradeSlug: null, upgradeTitle: null, reviewNote: null, reviewedAt: null, reviewedBy: null };
  mockData["upContributions.mine"] = {
    entries: [
      { ...row, id: 3, questSlug: "nutritious-food", what: "I drove the seedlings from the nursery in Beja to three school gardens, and stayed to plant them with the children.", doneOn: "2026-12-19", status: "waiting" },
      { ...row, id: 2, questSlug: "nutritious-food", upgradeSlug: UP_UPGRADES[0].slug, upgradeTitle: UP_UPGRADES[0].title, what: "I cooked for the harvest day.", doneOn: "2026-12-12", status: "sent_back", reviewedBy: "Kenji", reviewNote: "Lovely. Which harvest day was it, and how many people ate?" },
      { ...row, id: 1, questSlug: "water-security", what: "I translated the river guardians' charter into Portuguese.", doneOn: "2026-11-30", status: "confirmed", reviewedBy: "Amara" },
    ],
    reviews,
    toConfirm: reviews ? 3 : 0,
  };
}

/** What waits for a Steward or a curator, one of their own among it. */
function upToConfirm(access: "curator" | "steward") {
  const row = { version: 1, upgradeSlug: null, upgradeTitle: null, isYours: false, sentAt: "2026-12-20T10:00:00Z" };
  mockData["upContributions.waiting"] = {
    access,
    quests: access === "steward" ? ["nutritious-food"] : null,
    entries: [
      { ...row, id: 11, questSlug: "nutritious-food", who: "Rosa Quispe", what: "I showed twelve growers how to store native potatoes through the frost, over two days in Pisac.", doneOn: "2026-12-05" },
      { ...row, id: 12, questSlug: "nutritious-food", upgradeSlug: UP_UPGRADES[0].slug, upgradeTitle: UP_UPGRADES[0].title, who: "Jonas Lind", what: "I found three suppliers of paper crates and wrote up what each one costs the farm in time.", doneOn: "2026-12-16" },
      { ...row, id: 13, questSlug: "nutritious-food", who: "Ana Ribeiro", what: "I drove the seedlings from the nursery in Beja to three school gardens.", doneOn: "2026-12-19", isYours: true },
    ],
  };
}

/** Put a private link's token where App.tsx would have. */
function upPrivateLink(page: "council" | "partner") {
  sessionStorage.setItem(`up-${page}-link`, "x".repeat(43));
}

function upSignedOut() {
  mockData["auth.me"] = null;
  mockData["upGame.me"] = undefined;
  mockData["upContributions.mine"] = undefined;
}

/** The Circle on a break, as interopSessions.* returns it. */
function setInteropData() {
  mockData["interopSessions.tally"] = {
    slots: [
      { slot: "tue", count: 1, names: [], members: [] },
      { slot: "wed", count: 3, names: [], members: [] },
      { slot: "thu", count: 1, names: [], members: [] },
    ],
    total: 5,
    offered: [
      { key: "tue", weekday: 2, hourPT: 10, label: "Tuesdays, 10:00am PT", zones: "10:00am PT · 1:00pm ET" },
      { key: "wed", weekday: 3, hourPT: 16, label: "Wednesdays, 4:00pm PT", zones: "4:00pm PT · 7:00pm ET" },
      { key: "thu", weekday: 4, hourPT: 18, label: "Thursdays, 6:00pm PT", zones: "6:00pm PT · 9:00pm ET" },
    ],
  };
  mockData["interopSessions.schedule"] = { slot: "wed", pinned: false, paused: true, sessions: [], members: 1 };
  mockData["interopSessions.directory"] = { entries: [], total: 0 };
}

/** The forum as /community reads it: a few topics, and threads weeks old, latest or most replied first. */
function setCommunityData() {
  mockData["forum.categories"] = [
    { id: 1, slug: "general", name: "General Discussion", description: "Open conversation", icon: "MessageCircle", postCount: 7 },
    { id: 2, slug: "land-projects", name: "Land Projects", description: "Each project's own space", icon: "Trees", postCount: 10 },
    { id: 13, slug: "rites-of-passage", name: "Rites of Passage", description: "The quests, in order", icon: "Sparkles", postCount: 15 },
    { id: 24, slug: "session-recordings", name: "Session Recordings", description: "Every live session", icon: "BookOpen", postCount: 8 },
    { id: 31, slug: "all-other-quests", name: "All the Other Quests", description: "What people made", icon: "Leaf", postCount: 9 },
  ];
  const threads = [
    { id: 688, categoryId: 24, title: "Playing our infinite game: claiming quests and contributions", authorName: "ReGen Civics Core", replyCount: 1, createdAt: "2026-10-08T15:34:00Z", lastReplyAt: "2026-10-21T01:06:39Z",
      content: "Recording from Saturday, March 22, 2025 (33 min).\n\n**[Watch the recording on YouTube](https://www.youtube.com/)**\n\n## What we covered\n\nHow to claim your share of the emerging economy by completing quests or contributing your time, and what happens after you do." },
    { id: 700, categoryId: 2, title: "Hill Farm", authorName: "ReGen Civics Team", replyCount: 2, createdAt: "2026-10-15T20:00:00Z", lastReplyAt: "2026-10-15T21:34:28Z",
      content: "## Welcome to Hill Farm's space in the Gathering Grove\n\nYou're the steward here." },
    { id: 684, categoryId: 31, title: "Study natural hygiene: key learnings", authorName: "Ana Ribeiro", replyCount: 0, createdAt: "2026-10-12T15:34:00Z", lastReplyAt: null,
      content: "I spent the past weeks reading into the natural hygiene tradition. The core claim is simple: health is produced by conditions. Clean water, whole food, rest, movement and good company do most of the work, and the body does the rest." },
    { id: 683, categoryId: 31, title: "My financial system map and the regenerative shift I am making this year, one account at a time", authorName: "Ana Ribeiro", replyCount: 1, createdAt: "2026-10-08T09:35:00Z", lastReplyAt: "2026-10-10T09:35:00Z",
      content: "**Where my money lives today:**\n\n- A checking account at a big bank\n- A retirement fund I never look at\n\nHere is what I am moving first, and why the credit union came out ahead." },
    { id: 675, categoryId: 24, title: "54", authorName: "ReGen Civics Core", replyCount: 1, createdAt: "2026-10-08T15:30:00Z", lastReplyAt: "2026-10-08T23:33:16Z",
      content: "Recording from Monday, July 17, 2023.\n\nThis session focused on resourcing regenerative realities." },
    { id: 618, categoryId: 13, title: "Quest 11: Coordination Patterns, How We Organize", authorName: "ReGen Civics Team", replyCount: 2, createdAt: "2026-03-28T00:53:05Z", lastReplyAt: "2026-10-08T05:47:00Z",
      content: "Quest 11 is about understanding how we coordinate as groups. Exploring governance, decision-making, and collective action." },
    { id: 617, categoryId: 13, title: "Quest 10: Communication Patterns, How We Relate", authorName: "ReGen Civics Team", replyCount: 3, createdAt: "2026-03-28T00:53:04Z", lastReplyAt: "2026-10-08T05:46:55Z",
      content: "Quest 10 is about exploring and improving our patterns of communication. Learning to listen deeply and speak authentically." },
    { id: 602, categoryId: 1, title: "Say hello", authorName: "Tomás Vidal", replyCount: 0, createdAt: "2025-12-02T18:00:00Z", lastReplyAt: null,
      content: "https://example.org/hello" },
  ];
  mockData["forum.posts"] = (input: { order?: string }) => ({
    posts: input.order === "popular" ? [...threads].sort((a, b) => b.replyCount - a.replyCount).slice(0, 3) : threads,
    nextCursor: null,
  });
  mockData["forum.posts.hasNextPage"] = true;
}

/** The feed alone, on the page's own dark green and width. */
const communityFeed = () => (
  <div className="-m-6 min-h-screen bg-gradient-to-b from-[#0a1f12] via-[#0d2818] to-[#122e1c] px-4 py-6">
    <div className="mx-auto max-w-4xl"><CommunityFeedTabs /></div>
  </div>
);

/** Two bounties someone can claim and one already claimed; the first carries the circle colour that failed as text. */
function setBountyData() {
  const bounty = (id: number, title: string, more: object) => ({
    id, sourceType: "call_task", title, tokenType: "regen", tier: "small", workStatus: "accepted", evidenceQuote: null, evidenceTs: null,
    body: "The guide new land projects read first, in Spanish, checked by someone who farms in it.",
    roleSlug: "incubator-guide", roleName: "Incubator Guide", roleCircle: "Projects Circle", roleColor: "#4a7c59",
    recordingTitle: null, recordingVideoId: null, createdAt: new Date(Date.now() - 3 * 86_400_000).toISOString(), expiresAt: null,
    valuationBreakdown: { amount: 250, scopeTier: "small", base: 250 },
    openRoles: [{ id: id * 10, role: "doer", amount: 250, payStatus: "unfilled" }], ...more,
  });
  const rows = [
    bounty(41, "Translate the welcome guide into Spanish", {
      evidenceQuote: "Half the people who write to us read Spanish first, and the guide stops them on page one.", recordingTitle: "Interoperability Circle, October 7", recordingVideoId: "example", evidenceTs: 90,
    }),
    bounty(42, "Draw the water map for Hill Farm, from the spring to the lower pond, with every tank and valve on it", {
      tier: "medium", roleName: "Bioregional Weaver", roleCircle: "Land Circle", roleColor: "#d97706", expiresAt: new Date(Date.now() + 5 * 86_400_000).toISOString(), valuationBreakdown: { amount: 1125 },
    }),
    bounty(43, "Caption the September sessions", { openRoles: [], roleName: null, tier: "trivial" }),
  ];
  mockData["bounties.listBoard"] = rows;
  mockData["bounties.get"] = {
    ...rows[0], roles: rows[0].openRoles,
    sociocraticOverview: { purpose: "People who read Spanish first can start on their own.", steps: ["Translate the guide", "Ask a grower to read it", "Send the text"], definitionOfDone: "The Spanish guide is on the site." },
  };
}

/**
 * A picture whose request never answers (harness/vite.config.ts holds it
 * open). It starts on the page's first scroll, after the page has loaded,
 * so the audit's wait for a quiet network isn't held up by it; a timer
 * guessed at how long the load would take (review of PR 301).
 */
function SelfTestNeverAnswers() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const start = () => setOn(true);
    window.addEventListener("scroll", start, { once: true, passive: true });
    return () => window.removeEventListener("scroll", start);
  }, []);
  return on ? <img src="/__audit/never-answers.webp" alt="Bad: a picture that never answers" className="h-11 w-11" /> : null;
}

export const STORIES: Record<string, Story> = {
  /**
   * Meant to fail: one deliberately broken example per check, beside a good
   * one, so a change to harness/audit-checks.mjs can be proven to still bite
   * (CLAUDE.md, UI readability gate, step 3). `pnpm ui:audit` skips it unless
   * named.
   */
  "audit-selftest": {
    title: "Audit self-test: each check's bad example, beside a good one",
    render: () => (
      <>
      <div className="space-y-4 bg-white p-6 text-[#1a472a]">
        {/* The site's global focus ring (index.css) covers plain outline-none,
            so the bad examples override it the way a real regression would. */}
        <style>{`
          .audit-no-focus:focus-visible { outline: none !important; box-shadow: none !important; }
          .audit-faint-focus:focus-visible { outline: none !important; box-shadow: 0 0 0 2px #e9f5e9 !important; }
          @keyframes audit-bg-slide { from { background-position: 0% 0; } to { background-position: 100% 0; } }
          .audit-bg-slide { background: linear-gradient(90deg, #ffffff, #c8ecc8); background-size: 200% 100%; animation: audit-bg-slide 4s linear infinite; }
          @keyframes audit-blur-pulse { from { filter: blur(0); } to { filter: blur(2px); } }
          .audit-blur-pulse { animation: audit-blur-pulse 3s ease-in-out infinite alternate; }
          .audit-svg-ring { display: none; }
          .audit-svg-btn:focus-visible { outline: none; box-shadow: none; }
          .audit-svg-btn:focus-visible .audit-svg-ring { display: inline; }
          .audit-abs-btn { position: absolute; top: 6px; right: 6px; min-height: 44px; padding: 0 14px; border: 2px solid #1a472a; border-radius: 10px; background: #ffffff; color: #1a472a; }
          .audit-field { min-height: 44px; width: 260px; padding: 0 12px; border: 2px solid #1a472a; border-radius: 10px; background: #ffffff; color: #1a472a; }
          .audit-faint-ph::placeholder { color: #c9d6c9; opacity: 1; }
          .audit-strong-ph::placeholder { color: #4a5d4a; opacity: 1; }
          .audit-faint-ink { color: #c9d6c9; }
          .audit-mark::before { content: "✓"; margin-right: 6px; }
          .audit-mark-quiet::before { content: "✓"; content: "✓" / ""; margin-right: 6px; }
        `}</style>
        {/* Placeholder and typed text: what a field shows before and after
            someone types, each against the field's fill. Never had a bad case
            until 2026-12-17, so neither check had been shown to bite. */}
        <div className="flex flex-wrap gap-4">
          <input className="audit-field audit-faint-ph" placeholder="Bad: a faint example" aria-label="Bad placeholder" />
          <input className="audit-field audit-strong-ph" placeholder="Good: a clear example" aria-label="Good placeholder" />
          <input className="audit-field audit-faint-ink" defaultValue="Bad: faint typed words" aria-label="Bad typed text" />
          <input className="audit-field audit-faint-ink" aria-label="Bad: an empty box that will type faint words" />
          <input className="audit-field" defaultValue="Good: clear typed words" aria-label="Good typed text" />
        </div>
        {/* Shape: words that don't break press a round badge into an oval (bad),
            and one that keeps its place keeps its shape (good). */}
        <div className="flex w-48 items-center gap-2">
          <span className="h-10 w-10 shrink rounded-full bg-[#1a472a]" aria-hidden="true" />
          <p className="shrink-0 whitespace-nowrap text-sm">Bad: this badge is an oval</p>
        </div>
        <div className="flex w-48 items-center gap-2">
          <span className="h-10 w-10 rounded-full bg-[#1a472a]" aria-hidden="true" />
          <p className="min-w-0 text-sm">Good: this one stays round beside long words</p>
        </div>
        {/* Sideways scroll: a box wider than the screen moves the whole page
            sideways (bad); a wide table in its own scrolling box does not
            (good). */}
        <div style={{ width: "calc(100vw + 40px)", height: 4, background: "#1a472a" }} aria-hidden="true" />
        <div style={{ overflowX: "auto" }} className="rounded border border-[#1a472a]">
          <p style={{ width: "calc(100vw + 200px)", margin: 0, padding: 8 }}>Good: a wide table scrolls inside its own box.</p>
        </div>
        {/* Placement: both buttons are placed by one class. On phones the hub's
            touch rule makes the bad one position: relative, so it falls into
            the flow; the good one opts out with .no-touch-extend. */}
        <div className="flex gap-4">
          <div style={{ position: "relative", height: 60, width: 220 }} className="rounded border border-[#1a472a]">
            <button type="button" className="audit-abs-btn">Bad: placed</button>
          </div>
          <div style={{ position: "relative", height: 60, width: 220 }} className="rounded border border-[#1a472a]">
            <button type="button" className="audit-abs-btn no-touch-extend">Good: placed</button>
          </div>
        </div>
        {/* SVG buttons: Tab must reach them, and focus must show in what they
            draw, since Safari paints no outline or box-shadow on a shape
            inside an SVG. The second one leaves focus to the site's ring. */}
        <svg width="240" height="60" viewBox="0 0 240 60" role="group" aria-label="SVG buttons" style={{ background: "#0a1a10" }}>
          <g role="button" aria-label="Bad: an SVG button Tab never reaches">
            <circle cx="30" cy="30" r="26" fill="#7dd87d" />
          </g>
          <g role="button" tabIndex={0} aria-label="Bad: SVG focus left to the outline">
            <circle cx="90" cy="30" r="26" fill="#7dd87d" />
          </g>
          <g role="button" tabIndex={0} aria-label="Bad: a faint drawn ring" className="audit-svg-btn">
            <circle cx="150" cy="30" r="22" fill="#7dd87d" />
            <circle className="audit-svg-ring" cx="150" cy="30" r="27" fill="none" stroke="#1c2e22" strokeWidth="3" />
          </g>
          <g role="button" tabIndex={0} aria-label="Good: a drawn ring" className="audit-svg-btn">
            <circle cx="210" cy="30" r="22" fill="#7dd87d" />
            <circle className="audit-svg-ring" cx="210" cy="30" r="27" fill="none" stroke="#ffffff" strokeWidth="3" />
          </g>
        </svg>
        {/* Endless motion: the two bad ones run on the main thread, the good
            one (opacity on an ordinary element) runs on the compositor. */}
        <svg width="40" height="20" aria-hidden="true">
          <circle cx="10" cy="10" r="6" fill="#1a472a" className="animate-pulse" />
          <circle cx="30" cy="10" r="5" fill="#1a472a">
            <animate attributeName="r" values="4;6;4" dur="2s" repeatCount="indefinite" />
          </circle>
        </svg>
        <p className="audit-bg-slide rounded px-3 py-2">Bad: a background that slides forever</p>
        <span aria-hidden="true" className="audit-blur-pulse inline-block h-3 w-3 rounded-full bg-[#1a472a]" />
        <p className="flex items-center gap-2 px-3 py-2">
          <span aria-hidden="true" className="animate-pulse inline-block h-3 w-3 rounded-full bg-[#1a472a]" />
          Good: an opacity pulse on an ordinary element
        </p>
        {/* What is behind words: a backdrop laid beside them (as the season
            wheel's skies are), the part of a gradient they sit on, and a
            glow drawn over a plain fill. */}
        <div className="relative rounded px-3 py-2">
          <div aria-hidden="true" className="absolute inset-0 rounded bg-[#0d2818]" />
          <p className="relative text-white">Good: light words on the dark layer behind them</p>
          <p className="relative text-[#2d5a3d]">Bad: dark words on the dark layer behind them</p>
        </div>
        <div className="rounded bg-gradient-to-b from-[#0d2818] to-[#f0ebe3] px-3 py-2">
          <p className="text-white">Good: light words on the gradient's dark top</p>
          <p className="mt-16 text-white">Bad: light words on its pale bottom</p>
        </div>
        <div
          className="flex justify-between rounded bg-[#0d2818] px-3 py-2"
          style={{ backgroundImage: "radial-gradient(circle at 0 0, rgba(255,255,255,0.95), transparent 160px)" }}
        >
          <p className="w-32 text-white">Bad: in the glow</p>
          <p className="w-32 text-right text-white">Good: far from it</p>
        </div>
        {/* An emoji paints in its own colours, so its CSS colour is never
            measured; words beside it still are. */}
        <div className="flex flex-wrap items-center gap-3 rounded bg-[#e8e4de] px-3 py-2">
          <span className="text-[#e8e4de]">🌕</span>
          <span>Good: the moon beside me is not measured</span>
          <span className="text-[#e8e4de]">Bad: words the colour of their bar</span>
        </div>
        <button type="button" className="audit-no-focus min-h-11 rounded border border-[#1a472a] px-4">Bad: no focus style</button>
        <button type="button" className="audit-faint-focus min-h-11 rounded border border-[#1a472a] px-4">Bad: faint focus ring</button>
        <button type="button" className="min-h-11 rounded border border-[#1a472a] px-4 focus-visible:ring-2 focus-visible:ring-[#1a472a]">Good: clear focus ring</button>
        {/* The site's own ring, faded in by transition-all: judged once it rests. */}
        <button type="button" className="min-h-11 rounded border border-[#1a472a] px-4 transition-all duration-500">Good: a ring that fades in</button>
        <p>
          Read <a href="#a" className="text-[#2d5a3d] no-underline">the colour-only link</a> in this sentence, and{" "}
          <a href="#b" className="underline">the underlined link</a> too.
        </p>
        <div className="flex gap-2">
          <button type="button" aria-pressed="true" className="min-h-11 rounded border border-[#1a472a] bg-[#1a472a] px-3 text-white focus-visible:ring-2 focus-visible:ring-[#1a472a]">Bad on</button>
          <button type="button" aria-pressed="false" className="min-h-11 rounded border border-[#1a472a] bg-white px-3 text-[#1a472a] focus-visible:ring-2 focus-visible:ring-[#1a472a]">Bad off</button>
        </div>
        <div className="flex gap-2">
          <button type="button" aria-pressed="true" className="min-h-11 rounded border-2 border-[#1a472a] px-3 font-semibold focus-visible:ring-2 focus-visible:ring-[#1a472a]">✓ Good on</button>
          <button type="button" aria-pressed="false" className="min-h-11 rounded border border-[#1a472a] px-3 focus-visible:ring-2 focus-visible:ring-[#1a472a]">Good off</button>
        </div>
        {/* A tick drawn by CSS joins the button's name (bad) unless its alt text
            is empty (good). */}
        <div className="flex gap-2">
          <button type="button" className="audit-mark min-h-11 rounded border border-[#1a472a] px-3 focus-visible:ring-2 focus-visible:ring-[#1a472a]">Bad: a tick read aloud</button>
          <button type="button" className="audit-mark-quiet min-h-11 rounded border border-[#1a472a] px-3 focus-visible:ring-2 focus-visible:ring-[#1a472a]">Good: a quiet tick</button>
        </div>
        {/* A search box drawn by its row: the row's line is its edge. */}
        <div className="flex items-center gap-2 border-b border-[#e8e4de] px-2">
          <input aria-label="Bad: a search row with a faint line" placeholder="Search" className="h-11 flex-1 bg-transparent outline-none placeholder:text-[#1a472a]/80" />
        </div>
        <div className="flex items-center gap-2 border-b border-[#1a472a] px-2">
          <input aria-label="Good: a search row with a clear line" placeholder="Search" className="h-11 flex-1 bg-transparent outline-none placeholder:text-[#1a472a]/80" />
        </div>
        {/* Text cut off by a box that hides overflow: across, a long name
            cut mid-word beside one that ends in an ellipsis; down, lines
            below a fixed height beside lines clamped with an ellipsis. */}
        <div className="w-56 overflow-hidden whitespace-nowrap rounded border border-[#1a472a] px-2 py-1">Bad: a long name cut off where its box ends, mid-word</div>
        <div className="w-56 truncate rounded border border-[#1a472a] px-2 py-1">Good: a long name that ends in an ellipsis instead</div>
        <div className="h-6 w-64 overflow-hidden rounded border border-[#1a472a] px-2 text-sm leading-5">Bad: several lines of words in a box one line tall, so all but the first are cut off where nobody can read them.</div>
        <div className="w-64 line-clamp-1 rounded border border-[#1a472a] px-2 text-sm leading-5">Good: several lines of words clamped to one, so it ends in an ellipsis that says there is more.</div>
        {/* Words that run past the sides of their own button, beside a label
            that fits and a count hung on a corner on purpose. */}
        <div className="flex gap-8">
          <button type="button" className="flex min-h-11 w-28 items-center justify-center whitespace-nowrap rounded bg-[#1a472a] text-white focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#1a472a]">
            <span className="rounded bg-[#1a472a] py-3">Bad: words past both sides</span>
          </button>
          <button type="button" className="relative flex min-h-11 w-28 items-center justify-center whitespace-nowrap rounded bg-[#1a472a] text-white focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#1a472a]">
            Good: fits
            <span className="absolute -right-3 -top-2 rounded bg-[#1a472a] px-1 text-xs text-white">12</span>
          </button>
        </div>
        {/* A hint under a field: the bad one isn't tied to its field, the good one is. */}
        <div>
          <label htmlFor="audit-hint-bad">Bad: who holds it</label>
          <input id="audit-hint-bad" className="min-h-11 w-full rounded border border-[#1a472a] px-3" defaultValue="Ana" />
          <p id="audit-hint-bad-p">Bad: ask them first, this board is public.</p>
        </div>
        <div>
          <label htmlFor="audit-hint-good">Good: who holds it</label>
          <input id="audit-hint-good" aria-describedby="audit-hint-good-p" className="min-h-11 w-full rounded border border-[#1a472a] px-3" defaultValue="Ana" />
          <p id="audit-hint-good-p">Good: ask them first, this board is public.</p>
        </div>
        {/* A Save that can't say why: disabled with words in the form, beside one that stays focusable. */}
        <form onSubmit={(e) => e.preventDefault()}>
          <label htmlFor="audit-save-bad">Bad: seat name</label>
          <input id="audit-save-bad" className="min-h-11 w-full rounded border border-[#1a472a] px-3" defaultValue="Seed saver" />
          <button type="submit" disabled className="min-h-11 rounded border border-[#1a472a] px-4">Bad: Save, disabled</button>
        </form>
        <form onSubmit={(e) => e.preventDefault()}>
          <label htmlFor="audit-save-good">Good: seat name</label>
          <input id="audit-save-good" className="min-h-11 w-full rounded border border-[#1a472a] px-3" defaultValue="Seed saver" />
          <button type="submit" aria-disabled="true" className="min-h-11 rounded border border-[#1a472a] px-4 focus-visible:ring-2 focus-visible:ring-[#1a472a]">Good: Save, says why</button>
        </form>
        {/* A read-only form (a board closed to writing) shows saved words with
            every field and its Save disabled: nothing can be typed, so there
            is nothing for Save to explain. */}
        <form onSubmit={(e) => e.preventDefault()}>
          <label htmlFor="audit-save-readonly">Good: a saved note on a closed board</label>
          <input id="audit-save-readonly" disabled className="min-h-11 w-full rounded border border-[#1a472a] px-3 text-[#1a472a]" defaultValue="Seed saver" />
          <button type="submit" disabled className="min-h-11 rounded border border-[#1a472a] px-4">Save</button>
        </form>
        <SelfTestGoesAway />
        {/* Rows in a list are tap targets like any button. */}
        <div role="listbox" aria-label="Rows">
          <div role="option" aria-selected="false" className="flex h-5 items-center px-2 text-sm">Bad: a 20px row</div>
          <div role="option" aria-selected="false" className="flex min-h-11 items-center px-2 text-sm">Good: a 44px row</div>
        </div>
        {/* A layer portaled out of the story (a popover, a Select list, a
            dialog) is measured too. On the dark popover fill, the dark words
            fail and the light green ones pass. */}
        <Popover open>
          <PopoverAnchor asChild>
            <span className="inline-block" />
          </PopoverAnchor>
          <PopoverContent align="start" onOpenAutoFocus={(e) => e.preventDefault()}>
            <p className="text-[#1a472a]">Bad: dark words in a popover outside the story</p>
            <p className="text-[#7dd87d]">Good: light green words in it</p>
            {/* Keys are looked for in open layers too. */}
            <div role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") e.preventDefault(); }} className="mt-2 rounded border border-[#7dd87d] p-2">
              <button type="button" className="min-h-11 rounded border border-[#7dd87d] px-3">Bad: keys taken in a popover</button>
            </div>
          </PopoverContent>
        </Popover>
        {/* A bordered box: the bad one lost its padding, so its words sit on the border. */}
        <div className="rounded-xl border border-[#1a472a]" style={{ padding: 0 }}><p>Bad: words on the border</p></div>
        <div className="rounded-xl border border-[#1a472a] p-4"><p>Good: words with room</p></div>
        {/* A bar pinned to the foot of the screen, over one pinned button (bad)
            and under another (good), the way the bottom nav sat over the
            sticky main button on phones. The wrapper is what's pinned, as there. */}
        <div className="fixed bottom-3 left-2 z-40">
          <a href="#covered" className="inline-flex h-11 items-center rounded-lg bg-[#1a472a] px-4 text-white">Bad: behind the bar</a>
        </div>
        <div className="fixed bottom-20 right-2 z-40">
          <a href="#clear" className="inline-flex h-11 items-center rounded-lg bg-[#1a472a] px-4 text-white">Good: above the bar</a>
        </div>
        <div className="fixed bottom-0 left-0 z-50 h-16 w-56 border-t border-[#1a472a] bg-white" role="region" aria-label="Pinned bar" />
        {/* A bar pinned to the top of the screen (good: no gap above it), and
            under it two pinned buttons wider than a third of a phone (so they
            are not floating things). The bad one's top 8px lie under the bar,
            its middle and ends clear, as the site's header lay over the top of
            /fund's Sign; the good one only touches it. */}
        <div className="fixed left-2 top-8 z-40 w-[45%]">
          <a href="#edge-covered" className="flex h-11 w-full items-center rounded-lg bg-[#1a472a] px-2 text-xs text-white">Bad: edge</a>
        </div>
        <div className="fixed right-2 top-10 z-40 w-[45%]">
          <a href="#edge-clear" className="flex h-11 w-full items-center rounded-lg bg-[#1a472a] px-2 text-xs text-white">Good: clear</a>
        </div>
        <div role="region" aria-label="Good: a bar pinned to the top" className="fixed inset-x-0 top-0 z-50 h-10 border-b border-[#1a472a] bg-white" />
        {/* A bar pinned across the screen 112px down with only the buttons
            above it: the page's words slide past in the gap, as /fund's
            sections bar did once the header scrolled away. */}
        <div role="region" aria-label="Bad: a bar with a gap above it" className="fixed inset-x-0 top-28 z-40 h-10 border-b border-[#1a472a] bg-white" />
        {/* A transparent full-width holder pinned 200px down, as the "new
            version" notice's is before it has anything to say: not a bar, so
            no gap above it. */}
        <div role="region" aria-label="Good: a transparent holder" className="pointer-events-none fixed inset-x-0 top-[200px] z-40 h-10" />
        {/* A wide pinned button with a small pinned square on its left end:
            the middle is clear, the end is not. */}
        <div className="fixed bottom-36 left-2 z-40">
          <a href="#end-covered" className="inline-flex h-11 w-64 items-center justify-center rounded-lg bg-[#1a472a] text-white">Bad: one end covered</a>
        </div>
        <div className="fixed bottom-36 left-2 z-50 h-11 w-11 rounded-full border border-[#1a472a] bg-white" role="region" aria-label="Bad: a pinned square" />
        {/* A small ring pinned at the right edge, over the words of someone
            reading down (as the scroll ring was on phones, at the right). The back-to-top
            button in pinned-phone-actions shows only when someone scrolls up,
            and passes. The square above floats over words too. */}
        <div role="img" aria-label="Bad: a ring over the words" className="fixed left-8 top-1/3 z-40 h-10 w-10 rounded-full border-4 border-[#7dd87d] bg-[#0d2818]/90" />
        {/* A pill and a ring in one bare pinned wrapper, as a blog post's Share
            button and reading ring were on phones: the wrapper is too big to
            count, so what is inside it is measured. "Good: above the bar" is
            wider than a third of a phone, a pinned action left to the covered
            check, and passes this one. */}
        <div className="pointer-events-none fixed right-2 top-1/2 z-40 flex flex-col items-end gap-3">
          <a href="#pill" className="pointer-events-auto inline-flex h-11 items-center rounded-full bg-[#7dd87d] px-5 font-semibold text-[#0d2818]">Bad: a pill</a>
          <span role="img" aria-label="Bad: a ring in a wrapper" className="h-10 w-10 rounded-full border-4 border-[#7dd87d] bg-[#0d2818]/90" />
        </div>
        {/* A clamped line with a white picture under where its hidden lines
            would be, as a blog card's excerpt sat over the next card's picture
            on phones. Only the line that shows is measured, and passes. */}
        <div className="w-72 rounded bg-[#0d2818] p-2">
          <p className="line-clamp-1 text-white">Good: a clamped line, and the words it hides run on past the edge, under the white picture below, where nobody sees them.</p>
          <img alt="" className="block h-24 w-full" src={"data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10" fill="#ffffff"/></svg>')} />
        </div>
        {/* Words on a pinned photo that a pinned bar always lies over: they
            can't be measured anywhere, which is a finding, not a pass. The
            words on photos further up pass under the foot bar as the page
            scrolls, and are measured clear of it. */}
        <div className="fixed bottom-56 left-2 z-30 w-72 rounded bg-[#0d2818] bg-cover bg-center p-2" style={{ backgroundImage: "url(/images/backgrounds/community-hero.webp)" }}>
          <p className="text-white">Bad: words a bar always covers</p>
        </div>
        <div className="fixed bottom-56 left-0 z-50 h-14 w-80 border-y border-[#1a472a] bg-white" role="region" aria-label="Bar over the pinned photo" />
        {/* Sections that fade in on scroll, more than a screen down: their
            words are only measured if the audit really scrolls to them. */}
        {/* A screen of plain words, which also gives the floating check words
            to find under the pinned ring and square as the page is read down
            (an empty spacer here left them over nothing). */}
        <div className="min-h-screen space-y-3">
          {Array.from({ length: 14 }, (_, i) => (
            <p key={i}>Plain words in the page's flow, line {i + 1}: a land project and its people, the circles they keep and the work they share.</p>
          ))}
        </div>
        <AnimatedSection>
          <p className="text-[#c9d6c9]">Bad: faint words in a section that fades in on scroll</p>
          <p>Good: clear words in it</p>
        </AnimatedSection>
        <div style={{ opacity: 0 }}><p>Bad: words that never fade in</p></div>
        <SelfTestAsksWhenNear />
        {/* Reading order on a phone: the reversed box shows its second line
            first, while a screen reader reads the first line first. */}
        <div className="flex flex-col-reverse gap-1">
          <p>Bad: read first, shown second</p>
          <p>Bad: shown first, read second</p>
        </div>
        {/* Two controls swapped: Tab reaches the left one second. */}
        <div className="flex flex-row-reverse justify-end gap-2">
          <button type="button" className="min-h-11 rounded border border-[#1a472a] px-3">Bad: Tab 1st</button>
          <button type="button" className="min-h-11 rounded border border-[#1a472a] px-3">Bad: Tab 2nd</button>
        </div>
        <div className="flex flex-col gap-1">
          <p>Good: read first, shown first</p>
          <p>Good: read second, shown second</p>
        </div>
        {/* Words straight on a photo: colour maths can't read a picture, so
            these are measured from the screen. The faint words fail on the
            bright sky; the same words on a dark scrim pass. The box is dark
            green under its photo, so colour maths alone would pass the bad
            words: only the screen can fail them. */}
        <div className="rounded-xl bg-[#0d2818] bg-cover bg-center p-4" style={{ backgroundImage: "url(/images/backgrounds/community-hero.webp)" }}>
          <p className="text-[#f0ebe3]/70 text-lg">Bad: faint words straight on a bright photo</p>
          <p className="mt-6 inline-block rounded bg-black/75 px-2 py-1 text-white">Good: the same photo, words on a dark scrim</p>
        </div>
        {/* The same, with an ordinary <img> in the page's flow and the words
            pulled up over it, as Season2 and Opportunity do. */}
        {/* pb-20: the words are pulled up, so without it the photo hangs
            out of the box and over whatever comes next. */}
        <div className="rounded-xl bg-[#0d2818] p-4 pb-20">
          <img src="/images/backgrounds/community-hero.webp" alt="" className="h-48 w-full rounded object-cover" />
          <p className="relative -mt-36 px-2 text-lg text-[#f0ebe3]/70">Bad: faint words pulled over a photo in the flow</p>
          <p className="relative mx-2 mt-8 inline-block rounded bg-black/75 px-2 py-1 text-white">Good: the photo in the flow, words on a scrim</p>
        </div>
        {/* Two passages on a photo, each wider than any screen, more than a
            screen apart: neither can be measured, and each has to be said.
            Asked once at the end, only the one on the screen then was
            (review of PR 289, 2026-12-23). */}
        <div className="overflow-x-auto rounded bg-[#0d2818] bg-cover bg-center p-3" style={{ backgroundImage: "url(/images/backgrounds/community-hero.webp)" }}>
          <p className="whitespace-nowrap text-lg text-white">Bad: the first of two passages on a photo that are wider than any screen, so no screenshot ever holds a whole line of them and their contrast stays unknown, which the audit has to say out loud</p>
        </div>
        <div className="h-[120vh]" aria-hidden="true" />
        <div className="overflow-x-auto rounded bg-[#0d2818] bg-cover bg-center p-3" style={{ backgroundImage: "url(/images/backgrounds/community-hero.webp)" }}>
          <p className="whitespace-nowrap text-lg text-white">Bad: the second of two passages on a photo that are wider than any screen, so no screenshot ever holds a whole line of them and their contrast stays unknown, which the audit has to say out loud</p>
        </div>
        {/* A control whose only label is its icon: cream on white can't be
            seen, dark green can. The bad one has a screen-reader name, as
            the windows' close crosses did. */}
        <div className="flex gap-3">
          <button type="button" className="inline-flex h-11 w-11 items-center justify-center rounded text-[#f0ebe3]">
            <X className="h-4 w-4" aria-hidden="true" />
            <span className="sr-only">Bad: a cream cross on white</span>
          </button>
          <button type="button" aria-label="Good: a green cross on white" className="inline-flex h-11 w-11 items-center justify-center rounded text-[#1a472a]">
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        {/* A dark round button painted with a gradient, over a white picture,
            with a 52px icon whose square box reaches past the circle: only
            what lies inside the button counts (as the shortcuts button on
            /seasons, whose icon box corners read the painting). Beside it, a
            see-through round button with a pale icon on the same picture. */}
        <div className="relative flex h-20 w-48">
          <img alt="" className="absolute inset-0 h-full w-full" src={"data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10" fill="#ffffff"/></svg>')} />
          <button type="button" aria-label="Good: a big icon in a round button" className="no-touch-extend relative m-3 flex h-14 w-14 items-center justify-center rounded-full text-white" style={{ background: "linear-gradient(to top, #0a1f0f, #1a472a)" }}>
            <svg width="52" height="52" viewBox="0 0 52 52" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <circle cx="26" cy="26" r="10" />
              <circle cx="26" cy="16" r="10" />
              <circle cx="26" cy="36" r="10" />
            </svg>
          </button>
          <button type="button" aria-label="Bad: a pale icon in a see-through round button" className="no-touch-extend relative m-3 flex h-14 w-14 items-center justify-center rounded-full text-[#f0ebe3]">
            <svg width="52" height="52" viewBox="0 0 52 52" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <circle cx="26" cy="26" r="10" />
              <circle cx="26" cy="16" r="10" />
              <circle cx="26" cy="36" r="10" />
            </svg>
          </button>
        </div>
        {/* Something meant to stay in view: sticky inside a box that clips and
            never scrolls (it can't hold) beside sticky inside a box that
            scrolls; and sticky to the page while taller than the screen
            beside a short one. Each sits in a parent of its own height, so
            nothing here moves while the story is read. */}
        <div className="flex gap-3">
          <div className="h-24 w-48 overflow-hidden border border-[#1a472a]">
            <p className="sticky top-0 bg-white px-2 text-sm text-[#1a472a]">Bad: sticky in a box that never scrolls</p>
          </div>
          <div className="h-24 w-48 overflow-y-auto border border-[#1a472a]" tabIndex={0} aria-label="A box that scrolls">
            <p className="sticky top-0 bg-white px-2 text-sm text-[#1a472a]">Good: sticky in a box that scrolls</p>
            <div className="h-48" />
          </div>
        </div>
        <div className="h-[110vh] w-48">
          <div className="sticky top-0 h-full border border-[#1a472a] px-2 text-sm text-[#1a472a]">Bad: sticky and taller than the screen</div>
        </div>
        <div className="h-10 w-48">
          <div className="sticky top-0 h-full border border-[#1a472a] px-2 text-sm text-[#1a472a]">Good: sticky and short</div>
        </div>
        {/* A control under something of its own page, beside one that is over
            it, and a link folded away where nobody sees it. */}
        <div className="relative h-20 w-64 border">
          <button type="button" className="absolute right-1 top-1 h-11 w-24 bg-white text-xs text-black">Bad: under a box</button>
          <button type="button" className="absolute left-1 top-1 z-20 h-11 w-24 bg-white text-xs text-black">Good: over a box</button>
          <div className="absolute inset-0 z-10" />
        </div>
        <details>
          <summary className="min-h-11">Good: folded away</summary>
          <a href="#folded" className="inline-flex min-h-11 items-center underline">Good: a link nobody sees yet</a>
        </details>
        {/* A picture of ours that never arrives (the harness answers a
            missing file with a page, status 200), beside two that come from
            the live site, at the new address and the old one. */}
        <div className="flex gap-3">
          <img src="/images/audit-selftest-missing.webp" alt="Bad: a picture that never arrives" className="h-11 w-11" />
          <SelfTestNeverAnswers />
          <img src="/api/img?url=https%3A%2F%2Fassets.regencivics.earth%2Fcore%2Fcore-crest-128.webp&w=128" alt="Good: a picture through the image proxy" className="h-11 w-11" />
          <img src="/img/128/core/core-crest-128.webp" alt="Good: a picture at its own address" className="h-11 w-11" />
        </div>
        {/* Outside companies (harness/outside-hosts.mjs): a picture from one that
            isn't on the list, asked as the story loads, beside a film's still,
            which is. The other bad case sits below the tall gap, and the good
            one that waits for a press is Cancel and Take back above. */}
        <div className="flex gap-3">
          <img src="https://asked-on-load.example/picture.webp" alt="Bad: a picture from an outside company" className="h-11 w-11" />
          <img src="https://i.ytimg.com/vi/XdhPXocPf9g/default.jpg" alt="Good: a film's still picture" className="h-11 w-11" />
        </div>
        {/* A pressable card with a button inside. The bad card takes Enter and
            Space from it; the good one only acts on keys aimed at itself. */}
        <div role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") e.preventDefault(); }} className="rounded border border-[#1a472a] p-3">
          <p>Bad card</p>
          <button type="button" className="min-h-11 rounded border border-[#1a472a] px-3">Bad: its keys are taken</button>
        </div>
        <div role="button" tabIndex={0} onKeyDown={(e) => { if (e.target !== e.currentTarget) return; if (e.key === "Enter" || e.key === " ") e.preventDefault(); }} className="rounded border border-[#1a472a] p-3">
          <p>Good card</p>
          <button type="button" className="min-h-11 rounded border border-[#1a472a] px-3">Good: it keeps its keys</button>
        </div>
        {/* A button with a key handler of its own answers Enter itself, but
            Space still presses it, so a card that cancels Space takes it. */}
        <div role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === " ") e.preventDefault(); }} className="rounded border border-[#1a472a] p-3">
          <p>Bad card, Space</p>
          <button type="button" onKeyDown={(e) => { if (e.key === "Enter") e.stopPropagation(); }} className="min-h-11 rounded border border-[#1a472a] px-3">Bad: its own Enter, Space taken</button>
        </div>
        <div role="button" tabIndex={0} onKeyDown={(e) => { if (e.target !== e.currentTarget) return; if (e.key === " ") e.preventDefault(); }} className="rounded border border-[#1a472a] p-3">
          <p>Good card, Space</p>
          <button type="button" onKeyDown={(e) => { if (e.key === "Enter") e.stopPropagation(); }} className="min-h-11 rounded border border-[#1a472a] px-3">Good: its own Enter, its own Space</button>
        </div>
        {/* Swaps a neighbour-only comparison missed: words between two
            buttons, a button between two passages, and a pair inside a
            display: contents wrapper. */}
        <div className="flex flex-col gap-1">
          <button type="button" className="min-h-11 rounded border border-[#1a472a] px-3">Bad: Tab first, shown second</button>
          <p>Words that sit between the two buttons</p>
          <button type="button" className="order-first min-h-11 rounded border border-[#1a472a] px-3">Bad: Tab last, shown first</button>
        </div>
        <div className="flex flex-col gap-1">
          <p>Bad: this passage is read first, shown second</p>
          <button type="button" className="min-h-11 rounded border border-[#1a472a] px-3">A button between</button>
          <p className="order-first">Bad: this passage is read last, shown first</p>
        </div>
        <div className="flex flex-col-reverse gap-1">
          <div className="contents">
            <button type="button" className="min-h-11 rounded border border-[#1a472a] px-3">Bad: inside contents, Tab 1st</button>
            <button type="button" className="min-h-11 rounded border border-[#1a472a] px-3">Bad: inside contents, Tab 2nd</button>
          </div>
        </div>
        {/* A two-row carousel that fills column by column: Tab goes down,
            then up and right, which is the order it is laid out in. */}
        <div className="grid grid-rows-2 grid-flow-col auto-cols-max gap-2">
          <button type="button" className="min-h-11 rounded border border-[#1a472a] px-3">Good: column 1, top</button>
          <button type="button" className="min-h-11 rounded border border-[#1a472a] px-3">Good: column 1, below</button>
          <button type="button" className="min-h-11 rounded border border-[#1a472a] px-3">Good: column 2</button>
        </div>
        {/* A stat tile shows its number above its label; a screen reader reads
            "Seeds planted, 7", which is the right way round. */}
        <dl>
          <div className="flex flex-col-reverse">
            <dt>Good: seeds planted</dt>
            <dd className="text-2xl font-bold">7</dd>
          </div>
        </dl>
      </div>
      {/* Words with no fill of their own sit on the page the app paints
          (main.tsx PAGE): dark green, as the body is in the dark theme. On
          the harness's old parchment the bad one passed and the good one
          failed. */}
      <div className="space-y-2 p-6">
        <p className="text-[#1a472a]">Bad: dark words that lean on the page</p>
        <p className="text-foreground">Good: the page's own words</p>
      </div>
      </>
    ),
  },

  // The SEEDS claim page and its review tab (ADR-86, 2026-12-22): a claimant with
  // purchases on record had no way to enter a different total or add proof.
  "claim-seeds-start": {
    title: "SEEDS claim: an account somebody else filed for, after looking it up",
    setup: () => {
      mockData["auth.me"] = SIGNED_IN;
      localStorage.removeItem("seeds-claim-draft");
      mockData["seedsClaims.lookup.result"] = {
        found: true, totalUsd: 10, transactions: [],
        blocked: { reason: "other_owner", message: "Someone else has already filed for this SEEDS account. If it is yours, write to us from the Connect page and we will sort it out with you." },
      };
    },
    render: () => <ClaimSeeds />,
  },
  "claim-seeds-article": {
    title: "SEEDS article: the claim box, with the last day to claim, and the warning",
    render: () => <div className="mx-auto max-w-3xl px-6"><ClaimSeedsCTA /><FraudWarningCallout /></div>,
  },
  "claim-seeds-less": {
    title: "SEEDS claim: sold some of it, with the amount missing",
    setup: seedsDraft({ choice: "less", spentText: "", existingStatus: null }),
    render: () => <ClaimSeeds />,
  },
  "claim-seeds-custom": {
    title: "SEEDS claim: my total is different, filled in",
    setup: seedsDraft({}),
    render: () => <ClaimSeeds />,
  },
  "claim-seeds-custom-errors": {
    title: "SEEDS claim: a custom total with everything missing, after Continue",
    setup: seedsDraft({ customText: "", disputeExplanation: "", disputeEvidence: [], evidenceLinks: "", existingStatus: "flagged" }),
    render: () => <ClaimSeeds />,
  },
  "claim-seeds-custom-signed-out": {
    title: "SEEDS claim: no records, signed out",
    setup: seedsDraft({ found: false, totalUsd: 0, transactions: [], existingStatus: null, disputeEvidence: [] }, false),
    render: () => <ClaimSeeds />,
  },
  "claim-seeds-wallet": {
    title: "SEEDS claim: wallet and email, signed out, with a short address",
    setup: seedsDraft({ step: 3, choice: "all", baseWalletAddress: "0x12" }, false),
    render: () => <ClaimSeeds />,
  },
  "claim-seeds-confirm": {
    title: "SEEDS claim: confirm a custom claim",
    setup: seedsDraft({ step: 4 }),
    render: () => <ClaimSeeds />,
  },
  "claim-seeds-sent": {
    title: "SEEDS claim: a custom claim, sent",
    setup: () => {
      seedsDraft({ step: 4 })();
      mockData["seedsClaims.submit.result"] = { claimId: 31, autoApproved: false, needsReview: true, tokensOnProfile: false };
    },
    render: () => <ClaimSeeds />,
  },
  "admin-seeds-claim": {
    title: "Admin: a custom SEEDS claim, open for review",
    setup: seedsAdmin({}),
    render: () => <AdminSeedsClaimsTab />,
  },
  "admin-seeds-claim-deny": {
    title: "Admin: denying a SEEDS claim (dialog)",
    setup: seedsAdmin({ status: "approved", creditedRegen: 27505 }),
    render: () => <AdminSeedsClaimsTab />,
  },
  "admin-seeds-claim-denied": {
    title: "Admin: a denied SEEDS claim, with the way to open the account",
    setup: seedsAdmin({ status: "denied", creditedRegen: 0 }),
    render: () => <AdminSeedsClaimsTab />,
  },

  "alliance-apply-form": {
    title: "Become an Alliance Partner: the application form, mid-draft",
    setup: () => {
      mockData["auth.me"] = SIGNED_IN;
      mockData["allianceApplications.mine"] = [{ ...ALLIANCE_APP, status: "draft", submittedAt: null, supportDescription: "We run a flow fund" }];
    },
    render: () => <AllianceApply />,
  },

  "alliance-apply-tools": {
    title: "Alliance form: the Your tools section, after trying to send",
    setup: () => {
      mockData["auth.me"] = SIGNED_IN;
      mockData["allianceApplications.mine"] = [{ ...ALLIANCE_APP, status: "draft", submittedAt: null, tools: DRAFT_TOOLS, libraryTools: [] }];
    },
    render: () => <AllianceApply />,
  },

  "alliance-status-tools": {
    title: "Alliance status: approved, with tools listed and one in review",
    setup: () => {
      mockData["auth.me"] = SIGNED_IN;
      mockData["allianceApplications.mine"] = [{
        ...ALLIANCE_APP, status: "approved",
        libraryTools: [
          { toolId: 4, createdByApplication: true, name: "Commons Treasury", slug: "commons-treasury", websiteUrl: "https://github.com/seedcommons/treasury", shortSummary: null, status: "approved", toolKind: "software" },
          { toolId: 5, createdByApplication: true, name: "Press Kit", slug: "press-kit", websiteUrl: "https://seedcommons.org/press-kit", shortSummary: null, status: "pending", toolKind: "physical" },
        ],
      }];
      mockData["interopSessions.linkMyVote.result"] = { voted: true };
      setCirclePause(false);
    },
    render: () => <AllianceApplyStatus />,
  },

  "admin-tool-queue": {
    title: "Admin > Alliance: tools waiting for review",
    setup: () => {
      mockData["tools.listPending"] = [
        { id: 5, name: "Press Kit", slug: "press-kit", websiteUrl: "https://seedcommons.org/press-kit", shortSummary: "A printable kit for telling a land project's story at markets and gatherings.", longDescription: null, toolKind: "physical", isOpenSource: 0, contactEmail: "ana@seedcommons.org", createdAt: "2026-10-13", submitterName: "Ana Ribeiro", allianceApplicationId: 7, allianceOrganization: "Seed Commons", allianceStatus: "under_review" },
        { id: 6, name: "Soil Ledger", slug: "soil-ledger", websiteUrl: "https://soilledger.example/app", shortSummary: "Track soil tests across seasons.", longDescription: null, toolKind: "software", isOpenSource: 1, contactEmail: null, createdAt: "2026-10-12", submitterName: "Jo", allianceApplicationId: null, allianceOrganization: null, allianceStatus: null },
      ];
    },
    render: () => (
      <div className="bg-[#f0ebe3] p-4">
        <AdminToolQueue />
      </div>
    ),
  },

  "tool-detail-partner": {
    title: "A tool page: Alliance Partner, used by land projects, owner can edit",
    setup: () => {
      mockData["auth.me"] = SIGNED_IN;
      mockData["tools.getBySlug"] = LIBRARY_TOOL;
      mockData["tools.mine"] = [LIBRARY_TOOL];
      mockData["tools.list"] = [LIBRARY_TOOL, { ...LIBRARY_TOOL, id: 9, slug: "hylo", name: "Hylo", pricingModel: "free", partnerName: null, usedByProjects: 0 }];
    },
    render: () => {
      const { hook } = memoryLocation({ path: "/tools/commons-treasury", static: true });
      return (
        <Router hook={hook}>
          <Route path="/tools/:slug"><ToolDetail /></Route>
        </Router>
      );
    },
  },

  "apply-signed-out": {
    title: "/apply before signing in: Season 2 rolling, live sessions paused",
    setup: () => {
      mockData["events.livePause"] = { season2: true, open_access: true };
      mockData["companion.flags"] = { companion: true };
    },
    render: () => <div className="-m-6"><Apply /></div>,
  },

  "alliance-apply-signed-out": {
    title: "/apply/alliance before signing in, with the Circle on a break",
    theme: "dark",
    setup: () => {
      mockData["interopSessions.schedule"] = { slot: "wed", pinned: false, paused: true, sessions: [], members: 0 };
    },
    render: () => <div className="-m-6"><AllianceApply /></div>,
  },

  "season2-paused": {
    title: "/season2 with the live sessions paused",
    setup: () => {
      mockData["events.livePause"] = { season2: true, open_access: true };
    },
    render: () => <div className="-m-6"><Season2 /></div>,
  },
  "season2-no-dates": {
    title: "/season2 after the pause lifts, before new dates are set",
    setup: setSeasonWaiting,
    render: () => <div className="-m-6"><Season2 /></div>,
  },

  "season2-unknown": {
    title: "/season2 when neither the pause nor the sessions load",
    setup: () => setClock("2026-12-23T18:00:00.000Z"),
    render: () => <div className="-m-6"><Season2 /></div>,
  },

  "community-page-quiet": {
    title: "/community in a week with no posts and no replies",
    setup: () => {
      setCommunityData();
      mockData["forum.communityPulse"] = { posts7d: 0, replies7d: 0, activeMembers: 0 };
    },
    render: () => <div className="-m-6"><Community /></div>,
  },

  "community-latest-error": {
    title: "/community signed out, when the latest threads didn't load",
    setup: () => { setCommunityData(); mockData["forum.posts.error"] = true; },
    render: communityFeed,
  },

  "community-latest-more-failed": {
    title: "/community signed out, when the next page of threads didn't load",
    setup: () => { setCommunityData(); mockData["forum.posts.errorMore"] = true; },
    render: communityFeed,
  },

  "community-feed-member": {
    title: "/community signed in: the personal feed with its Latest tab",
    setup: () => {
      setCommunityData();
      mockData["auth.me"] = SIGNED_IN;
      mockData["forumFeed.feed"] = {
        posts: [
          { id: 684, title: "Study natural hygiene: key learnings", authorName: "Ana Ribeiro", categoryName: "All the Other Quests", bioregionName: "Cascadia", replyCount: 0, whyNeverRead: 1, whySameBioregion: 1 },
          { id: 683, title: "My financial system map and the regenerative shift I am making this year, one account at a time", authorName: "Ana Ribeiro", categoryName: "All the Other Quests", replyCount: 4, unreadReplies: 2, whyNewReplies: 1 },
          { id: 618, title: "Quest 11: Coordination Patterns, How We Organize", authorName: "ReGen Civics Team", categoryName: "Rites of Passage", replyCount: 2 },
        ],
        nextCursor: "x",
      };
      mockData["forumFeed.feed.hasNextPage"] = true;
    },
    render: communityFeed,
  },

  "community-feed-member-error": {
    title: "/community signed in, when the personal feed didn't load",
    setup: () => { mockData["auth.me"] = SIGNED_IN; mockData["forumFeed.feed.error"] = true; },
    render: communityFeed,
  },

  "bounties-empty": {
    title: "/bounties signed out, with nothing open",
    setup: () => { mockData["bounties.listBoard"] = []; },
    render: () => <div className="-m-6"><Bounties /></div>,
  },

  "bounties-propose": {
    title: "/bounties signed in with nothing open; the audit opens the proposal and sends it blank",
    setup: () => { mockData["auth.me"] = SIGNED_IN; mockData["bounties.listBoard"] = []; },
    render: () => <div className="-m-6"><Bounties /></div>,
  },

  "bounties-open": {
    title: "/bounties signed out, with two open and one claimed",
    setup: setBountyData,
    render: () => <div className="-m-6"><Bounties /></div>,
  },

  "bounties-open-member": {
    title: "/bounties signed in, working on one; the audit picks a size nothing matches",
    setup: () => {
      setBountyData();
      mockData["auth.me"] = SIGNED_IN;
      mockData["bounties.listMine"] = [{ payStatus: "filled" }];
      mockData["bounties.myRoles"] = ["incubator-guide"];
    },
    render: () => <div className="-m-6"><Bounties /></div>,
  },

  "bounties-error": {
    title: "/bounties when the board didn't load",
    setup: () => { mockData["bounties.listBoard.error"] = true; },
    render: () => <div className="-m-6"><Bounties /></div>,
  },

  "bounty-detail": {
    title: "/bounties/:id signed out",
    setup: setBountyData,
    render: () => <div className="-m-6"><BountyDetail /></div>,
  },

  "bounty-missing": {
    title: "/bounties/:id for a bounty that isn't on the board",
    setup: () => { mockData["bounties.get"] = null; },
    render: () => <div className="-m-6"><BountyDetail /></div>,
  },

  "admin-call-tasks-examples": {
    title: "Admin > Call Tasks: only the examples are left",
    setup: () => {
      mockData["bounties.adminCallTaskBoard"] = {
        rows: [], counts: { needs_people: 0, open: 0, overdue: 0, unassigned: 0, done: 0, stuck: 0 },
        examples: [
          { id: 7, title: "An invented bounty with a title long enough to wrap onto a second line on a phone", createdAt: "2026-07-02T17:59:12Z" },
          { id: 3, title: "Another invented bounty", createdAt: "2026-07-02T17:59:12Z" },
        ],
      };
    },
    render: () => <AdminCallTaskBoard />,
  },

  "interop-paused": {
    title: "Interoperability Circle page while the Circle is on a break",
    setup: () => setInteropData(),
    render: () => <InteropSessions />,
  },

  "interop-season2-paused": {
    title: "/interop-sessions with Season 2 paused and the Circle on a break",
    setup: () => {
      setInteropData();
      mockData["events.livePause"] = { season2: true, open_access: true };
    },
    render: () => <div className="-m-6"><InteropSessions /></div>,
  },

  "admin-interop-paused": {
    title: "Admin > Events: Interoperability Circle panel, paused",
    setup: () => {
      mockData["interopSessions.adminState"] = {
        slot: "wed", pinned: null, leader: "wed", leaderSince: null, applied: "wed",
        counts: { mon: 0, tue: 1, wed: 3, thu: 1, fri: 0, sat: 0, sun: 0 },
        paused: true,
        offered: [
          { key: "tue", weekday: 2, hourPT: 10, label: "Tuesdays, 10:00am PT", zones: "" },
          { key: "wed", weekday: 3, hourPT: 16, label: "Wednesdays, 4:00pm PT", zones: "" },
        ],
        sessions: [{ id: 160, startTime: "2026-11-05T00:00:00Z", status: "cancelled", manualOverride: false, signups: 1 }],
      };
    },
    render: () => (
      <div className="bg-[#f0ebe3] p-4">
        <AdminInteropCircle />
      </div>
    ),
  },

  "admin-live-pause": {
    title: "Admin > Events: Season 2 and Open Access pause cards, paused with the old dates still ahead",
    setup: () => {
      setClock("2026-11-10T18:00:00.000Z");
      mockData["events.adminLivePause"] = {
        paused: true,
        sessions: [
          { id: 301, title: "Week 8: Tending the commons", startTime: "2026-11-14T19:00:00Z", status: "cancelled" },
          { id: 302, title: "Week 9: Shared books", startTime: "2026-11-21T19:00:00Z", status: "cancelled" },
        ],
      };
      mockData["liveReturn.adminState"] = RETURN_STATE;
      mockData["liveReturn.adminLetter"] = { ready: false, why: "paused" };
    },
    render: () => (
      <div className="bg-[#f0ebe3] p-4">
        <AdminLivePause />
      </div>
    ),
  },

  // Bringing the sessions back (ADR-97), in the order an admin meets it.
  "admin-sessions-back": {
    title: "Admin > Events: bring the sessions back, at the vote's time",
    setup: setSeasonToBringBack,
    render: () => <AdminPanel><AdminLivePause /></AdminPanel>,
  },
  "admin-sessions-back-by-hand": {
    title: "Admin > Events: a time the admin sets, one date skipped, one that clashes",
    setup: setSeasonToBringBack,
    render: () => <AdminPanel><AdminLivePause /></AdminPanel>,
  },
  "admin-sessions-back-no-date": {
    title: "Admin > Events: bring the sessions back, with the first date missing",
    setup: setSeasonToBringBack,
    render: () => <AdminPanel><AdminLivePause /></AdminPanel>,
  },
  "admin-return-letter": {
    title: "Admin > Events: the sessions are back and nobody has been told",
    setup: () => setReturnLetter(),
    render: () => <AdminPanel><AdminLivePause /></AdminPanel>,
  },
  "admin-return-letter-again": {
    title: "Admin > Events: new dates after a letter has gone, for three who had it and two who had not",
    setup: () => {
      setReturnLetter();
      const card = mockData["liveReturn.adminLetter"] as { people: Record<string, unknown>[] };
      mockData["liveReturn.adminLetter"] = {
        ...card,
        people: card.people.map((p, i) => (i < 3 ? { ...p, earlier: EARLIER } : p)),
        replacing: { subject: SEASON_LETTER.subject(EARLIER), html: SEASON_LETTER.html({ ...SEASON_READER, name: "(their name)", replaces: EARLIER }), letterOf: EARLIER },
      };
    },
    render: () => <AdminPanel><AdminLivePause /></AdminPanel>,
  },
  "admin-pause-asking": {
    title: "Admin > Events: the last question before a pause",
    setup: () => setReturnLetter({ pressedAt: "2027-01-20T17:00:00.000Z", sent: 5, left: 0 }),
    render: () => <AdminPanel><AdminLivePause /></AdminPanel>,
  },
  "admin-sessions-back-warnings": {
    title: "Admin > Events: dates on short notice that run past the day the round opens",
    setup: () => { setSeasonToBringBack(); setClock("2027-02-10T18:00:00.000Z"); },
    render: () => <AdminPanel><AdminLivePause /></AdminPanel>,
  },
  "admin-return-letter-asking": {
    title: "Admin > Events: who gets the letter with the maybes ticked, and the last question before it goes",
    setup: () => setReturnLetter(),
    render: () => <AdminPanel><AdminLivePause /></AdminPanel>,
  },
  "admin-return-letter-sending": {
    title: "Admin > Events: the letter on its way, with a way to stop it",
    setup: () => setReturnLetter({ pressedAt: "2027-01-20T17:58:00.000Z", sending: true, sent: 2, left: 3 }),
    render: () => <AdminPanel><AdminLivePause /></AdminPanel>,
  },
  "admin-return-letter-stopped": {
    title: "Admin > Events: the letter stopped after two people, with three left to write to",
    setup: () => setReturnLetter({ pressedAt: "2027-01-20T17:58:00.000Z", sent: 2, left: 3 }),
    render: () => <AdminPanel><AdminLivePause /></AdminPanel>,
  },
  "admin-return-letter-old-date": {
    title: "Admin > Events: Week 8 moved by hand after the letter, so two people hold the old date",
    setup: () => {
      setReturnLetter({ pressedAt: "2027-01-20T17:00:00.000Z" });
      const card = mockData["liveReturn.adminLetter"] as { people: Record<string, unknown>[] };
      mockData["liveReturn.adminLetter"] = {
        ...card, sent: 3, left: 2, outdatedWeeks: [8],
        people: card.people.map((p, i) => (i < 2 ? { ...p, outdated: true, earlier: EARLIER } : { ...p, fate: "sent" })),
        replacing: { subject: SEASON_LETTER.subject(EARLIER), html: SEASON_LETTER.html({ ...SEASON_READER, name: "(their name)", replaces: EARLIER }), letterOf: EARLIER },
      };
    },
    render: () => <AdminPanel><AdminLivePause /></AdminPanel>,
  },
  "admin-return-letter-came-back": {
    title: "Admin > Events: the mail service gave two letters back, and a project is left out by its Season's number",
    setup: () => setReturnLetter({ pressedAt: "2027-01-20T17:00:00.000Z", sent: 3, left: 2, cameBack: 2, unconfirmed: 0, leftOut: [{ project: "A land project with a long name on a small phone", season: 3 }] }),
    render: () => <AdminPanel><AdminLivePause /></AdminPanel>,
  },
  "admin-return-letter-sent": {
    title: "Admin > Events: the letter sent, with one address refused and one person new",
    setup: () => setReturnLetter({ pressedAt: "2027-01-20T17:00:00.000Z", sent: 3, left: 1, failed: ["old-address@example.org"], unconfirmed: 0 }),
    render: () => <AdminPanel><AdminLivePause /></AdminPanel>,
  },
  "admin-circle-return-letter": {
    title: "Admin > Events: the Circle is back, and its members have not been told",
    setup: () => {
      setClock(BACK_NOW);
      mockData["interopSessions.adminState"] = {
        slot: "wed", pinned: null, leader: "wed", leaderSince: null, applied: "wed",
        counts: { mon: 0, tue: 1, wed: 3, thu: 1, fri: 0, sat: 0, sun: 0 },
        paused: false,
        offered: [
          { key: "tue", weekday: 2, hourPT: 10, label: "Tuesdays, 10:00am PT", zones: "" },
          { key: "wed", weekday: 3, hourPT: 16, label: "Wednesdays, 4:00pm PT", zones: "" },
        ],
        sessions: [{ id: 160, startTime: "2027-01-28T00:00:00Z", status: "upcoming", manualOverride: false, signups: 2 }],
      };
      mockData["liveReturn.adminLetter"] = {
        ready: true, returnId: 1, facts: CIRCLE_FACTS, letter: { subject: CIRCLE_LETTER.subject(null), html: CIRCLE_LETTER.html(CIRCLE_READER) }, replacing: null,
        reminders: { next: "2027-01-27T00:00:00.000Z", started: false }, unconfirmed: 0, sent: 0, left: 2,
        people: [{ email: "bo@example.org", name: "Bo", reason: "circle", fate: null }, { email: "sam@example.org", name: null, reason: "circle", fate: null }],
        maybe: [], maybeIncluded: false, maybeLeft: 0, failed: [], outdatedWeeks: [], cameBack: 0, leftOut: [], pressedAt: null, sending: false,
      };
    },
    render: () => <AdminPanel><AdminInteropCircle /></AdminPanel>,
  },
  "admin-season-schedule-by-hand": {
    title: "Admin > Events: Season Schedule, with a time set by hand and a note from the break",
    setup: () => {
      setClock(BACK_NOW);
      const { tally, sessions, ...state } = BACK_SEASON_STATE;
      mockData["seasonSchedule.adminState"] = {
        ...state, setByHand: true, held: { key: "sun", hourPT: 9 }, pinned: null, voted: state.scheduled, leaderSince: null,
        scheduled: { key: "sun", hourPT: 9, weekday: 0, day: "Sunday", days: "Sundays", hour: "9am", label: "Sundays at 9am Pacific", weekend: true },
        applied: { key: "sun", hourPT: 9 }, decidedAt: "2026-10-02T00:00:00.000Z", opening: { key: "sat", hourPT: 11 }, defaultFollowsFrom: "2026-10-02T00:00:00.000Z",
        tally: { slots: tally.map((t) => ({ ...t, hands: 3, projects: 2 })), counts: {}, voters: 4, projects: 4 },
        sessions: sessions.map((s, i) => ({ ...s, id: s.week, staysPut: i === 8 })),
      };
      mockData["seasonSchedule.adminFeedback"] = [
        { id: 1, week: null, displayName: "Jo", projectName: "Cedar Spiral", topic: "How do we keep going meanwhile?", facilitation: null, isPublic: true, createdAt: "2026-11-20T18:00:00.000Z" },
      ];
    },
    render: () => <AdminPanel><AdminSeasonSchedule /></AdminPanel>,
  },
  "letter-season-back": {
    title: "The letter: Season Two is back",
    theme: "light",
    render: () => <Letter html={SEASON_LETTER.html(SEASON_READER)} />,
  },
  "letter-season-again": {
    title: "The letter: new dates for Season Two, to someone who had the last one",
    theme: "light",
    render: () => <Letter html={SEASON_LETTER.html({ ...SEASON_READER, replaces: EARLIER })} />,
  },
  "letter-circle-back": {
    title: "The letter: the Interoperability Circle is back",
    theme: "light",
    render: () => <Letter html={CIRCLE_LETTER.html(CIRCLE_READER)} />,
  },

  "admin-outbound-live-sessions": {
    title: "Admin > Outbound Write: a letter to Season 2 members and the Open Access list",
    setup: () => {
      mockData["outbound.listAudiences"] = { campaigns: [], allCampaigns: 3, waitlists: [], seasonDigests: [], liveSessions: 57 };
      mockData["newsletter.listActive"] = [];
      mockData["email.getCustomTemplates"] = [];
    },
    render: () => (
      <div className="bg-[#f0ebe3] p-4">
        <AdminOutboundWrite
          prefill={{
            subject: "Thank you for Season 2",
            body: "Hi {name},\n\nThank you for being part of Season 2. We learned a ton together.",
            layout: "plain",
            source: "all",
            list: { kind: "live_sessions" },
          }}
        />
      </div>
    ),
  },

  "admin-live-running": {
    title: "Admin > Events: Season 2 and Open Access pause cards, running",
    setup: () => {
      mockData["events.adminLivePause"] = { paused: false, sessions: [] };
    },
    render: () => (
      <div className="bg-[#f0ebe3] p-4">
        <AdminLivePause />
      </div>
    ),
  },

  "live-pause-notice": {
    title: "The pause notice on /season2, with both series paused",
    setup: () => {
      mockData["events.livePause"] = { season2: true, open_access: true };
    },
    // The page's own background (Season2.tsx); the section has none of its own.
    render: () => (
      <div className="min-h-screen bg-gradient-to-b from-[#0d2818] via-[#1a472a] to-[#0d2818]">
        <Season2Calendar />
      </div>
    ),
  },

  "live-pause-one-series": {
    title: "The /season2 calendar section with only Open Access paused",
    setup: () => {
      mockData["events.livePause"] = { season2: false, open_access: true };
    },
    // The page's own background (Season2.tsx); the section has none of its own.
    render: () => (
      <div className="min-h-screen bg-gradient-to-b from-[#0d2818] via-[#1a472a] to-[#0d2818]">
        <Season2Calendar />
      </div>
    ),
  },

  "live-pause-notice-alone": {
    title: "The pause notice by itself",
    render: () => <LivePauseNotice />,
  },

  "tools-library-cards": {
    title: "The Tools Library with a partner's tool",
    setup: () => {
      mockData["tools.list"] = [LIBRARY_TOOL, { ...LIBRARY_TOOL, id: 9, slug: "hylo", name: "Hylo", pricingModel: "free", partnerName: null, usedByProjects: 0, shortSummary: "Community coordination platform connecting people and projects." }];
      mockData["tools.categories"] = [{ id: 1, name: "Finance", slug: "finance", toolCount: 1 }];
    },
    render: () => <ToolsLibrary />,
  },

  "apply-status-tools-picker": {
    title: "Land project status: accepted, with the tools picker",
    setup: () => {
      mockData["auth.me"] = SIGNED_IN;
      mockData["applications.myApplications"] = [{ id: 3, projectName: "Hill Farm", status: "approved", location: "Vermont", season: 2, submittedAt: "2026-10-01" }];
      mockData["tools.options"] = [
        { id: 1, name: "Gitcoin", slug: "gitcoin", toolKind: null },
        { id: 2, name: "Hypha", slug: "hypha", toolKind: null },
        { id: 3, name: "Hylo", slug: "hylo", toolKind: null },
        { id: 4, name: "Commons Treasury", slug: "commons-treasury", toolKind: "software" },
      ];
      mockData["tools.projectTools"] = [2, 3];
      mockData["seasonSchedule.linkMyVote.result"] = { voted: false };
      setSeasonRunning();
    },
    render: () => <ApplyStatus />,
  },

  "tool-submit": {
    title: "Submit a tool: the first step",
    setup: () => { mockData["auth.me"] = SIGNED_IN; },
    render: () => <ToolSubmit />,
  },

  "alliance-status-approved": {
    title: "Alliance Partner status: approved, not voted yet",
    setup: () => {
      mockData["auth.me"] = SIGNED_IN;
      mockData["allianceApplications.mine"] = [{ ...ALLIANCE_APP, status: "approved" }];
      mockData["interopSessions.linkMyVote.result"] = { voted: false };
      setCirclePause(false);
    },
    render: () => <AllianceApplyStatus />,
  },

  "alliance-status-paused": {
    title: "Alliance Partner status: approved while the Circle is on a break",
    setup: () => {
      mockData["auth.me"] = SIGNED_IN;
      mockData["allianceApplications.mine"] = [{ ...ALLIANCE_APP, status: "approved" }];
      mockData["interopSessions.linkMyVote.result"] = { voted: false };
      setCirclePause(true);
    },
    render: () => <div className="-m-6"><AllianceApplyStatus /></div>,
  },

  "alliance-status-unknown": {
    title: "Alliance Partner status: approved, before the site knows whether the Circle is running",
    setup: () => {
      mockData["auth.me"] = SIGNED_IN;
      mockData["allianceApplications.mine"] = [{ ...ALLIANCE_APP, status: "approved" }];
    },
    render: () => <div className="-m-6"><AllianceApplyStatus /></div>,
  },

  "apply-status-paused": {
    title: "Land project status: accepted while the calls are paused",
    setup: () => {
      mockData["auth.me"] = SIGNED_IN;
      mockData["applications.myApplications"] = [{ id: 3, projectName: "Hill Farm", status: "approved", location: "Vermont", season: 2, submittedAt: "2026-12-20" }];
      mockData["tools.options"] = [];
      mockData["tools.projectTools"] = [];
      mockData["seasonSchedule.linkMyVote.result"] = { voted: false };
      setLivePause(true);
    },
    render: () => <div className="-m-6"><ApplyStatus /></div>,
  },

  "apply-status-no-dates": {
    title: "Land project status: accepted after the pause lifts, before new dates are set",
    setup: () => {
      mockData["auth.me"] = SIGNED_IN;
      mockData["applications.myApplications"] = [{ id: 3, projectName: "Hill Farm", status: "approved", location: "Vermont", season: 2, submittedAt: "2026-12-20" }];
      mockData["tools.options"] = [];
      mockData["tools.projectTools"] = [];
      mockData["seasonSchedule.linkMyVote.result"] = { voted: false };
      setSeasonWaiting();
    },
    render: () => <div className="-m-6"><ApplyStatus /></div>,
  },

  "apply-success": {
    title: "/apply/success while the calls run",
    setup: setSeasonRunning,
    render: () => <div className="-m-6"><ApplySuccess /></div>,
  },

  "apply-success-no-dates": {
    title: "/apply/success after the pause lifts, before new dates are set",
    setup: setSeasonWaiting,
    render: () => <div className="-m-6"><ApplySuccess /></div>,
  },

  "apply-success-paused": {
    title: "/apply/success while the calls are paused",
    setup: () => setLivePause(true),
    render: () => <div className="-m-6"><ApplySuccess /></div>,
  },

  "apply-signed-in": {
    title: "/apply signed in: the heading follows the window (Season 2 rolling)",
    setup: () => {
      mockData["auth.me"] = SIGNED_IN;
      mockData["applications.myApplications"] = [];
      mockData["companion.flags"] = { companion: false };
      setLivePause(true);
    },
    render: () => <div className="-m-6"><Apply /></div>,
  },

  "join-live": {
    title: "/join while the calls run (server page)",
    theme: "light",
    render: () => <JoinPage pause={null} />,
  },

  "join-paused": {
    title: "/join while every series is paused (server page)",
    theme: "light",
    render: () => <JoinPage pause="live" />,
  },

  "join-circle-paused": {
    title: "/join from a Circle invite while the Circle is on a break (server page)",
    theme: "light",
    render: () => <JoinPage pause="circle" />,
  },

  "alliance-status-changes": {
    title: "Alliance Partner status: changes requested, with the review note",
    setup: () => {
      mockData["auth.me"] = SIGNED_IN;
      mockData["allianceApplications.mine"] = [{ ...ALLIANCE_APP, status: "changes_requested", reviewNote: "Could you add a link to the treasury template?" }];
    },
    render: () => <AllianceApplyStatus />,
  },

  "alliance-admin-applications": {
    title: "Admin > Alliance: applications list with the invite backlog",
    setup: () => {
      mockData["allianceApplications.list"] = [
        ALLIANCE_APP,
        { ...ALLIANCE_APP, id: 8, organizationName: "Mycelium Mapping Co", contactName: "Jo", contactEmail: "jo@mycelium.org", status: "approved", sourceInquiryId: 42, roles: JSON.stringify(["Technology"]) },
      ];
      mockData["allianceApplications.inviteBacklog"] = [{ id: 8, organizationName: "Mycelium Mapping Co", contactEmail: "jo@mycelium.org" }];
    },
    render: () => (
      <div className="bg-[#f0ebe3] p-4">
        <AdminAllianceApplications />
      </div>
    ),
  },

  /**
   * The first-run quest intro over the bottom nav. Two things to check:
   * nothing scrolls horizontally, and the Next / Skip controls clear the bar.
   */
  "quest-game-intro": {
    title: "Quest intro overlay, with the fixed bottom nav in place",
    setup: () => {
      localStorage.removeItem("regen_game_entered");
    },
    render: () => (
      <>
        <QuestGameIntro onEnter={() => undefined} />
        <BottomNavStandIn />
      </>
    ),
  },

  /**
   * The offer of a new version (ServiceWorkerRegister). It sits at the top,
   * under the header, so the phone's tab bar and the cookie strip at the
   * bottom never cover it. With nothing to lose it is one tap.
   */
  "update-ready-button": {
    title: "A new version is ready, nothing to lose",
    render: () => (
      <>
        <div className="min-h-[70vh] px-6 pt-40 text-foreground">
          <p className="max-w-prose text-lg">The cursor is in an empty field, so the page waits for the next page or a tap.</p>
        </div>
        <UpdateOfferRegion>
          <UpdateOffer canLoseWork={false} onRefresh={() => {}} onLater={() => {}} />
        </UpdateOfferRegion>
        <BottomNavStandIn />
      </>
    ),
  },

  /** The same offer while someone's words are unsent: it says so, and takes two steps. */
  "update-ready-unsent": {
    title: "A new version is ready while a forum post is half written",
    render: () => (
      <>
        <div className="min-h-[70vh] px-6 pt-48 text-foreground">
          <p className="max-w-prose text-lg">A forum post, half written, stays as it is until its writer sends it or chooses to refresh.</p>
        </div>
        <UpdateOfferRegion>
          <UpdateOffer canLoseWork onRefresh={() => {}} onLater={() => {}} />
        </UpdateOfferRegion>
        <BottomNavStandIn />
      </>
    ),
  },

  /** A tab whose file is gone after a deploy, while someone writes beside it (PieceBoundary). */
  "piece-needs-new-version": {
    title: "A piece of the page needs the new version",
    render: () => {
      const Gone = (): never => {
        throw new Error("Failed to fetch dynamically imported module: /assets/AdminEditsTab-old.js");
      };
      return (
        <div className="max-w-xl space-y-4 p-6 text-foreground">
          <p className="text-lg">The rest of the page stays as it was.</p>
          <PieceBoundary label="This tab">
            <Gone />
          </PieceBoundary>
        </div>
      );
    },
  },

  /** A page whose file can't come, with a half-written message elsewhere, after "Open this page" (ErrorBoundary). */
  "page-no-signal": {
    title: "No signal: the page can't come, unsent words wait, and the site gave no answer",
    setup: () => {
      Object.defineProperty(navigator, "onLine", { configurable: true, get: () => false });
      const real = window.fetch;
      window.fetch = (at, init) => (init?.method === "HEAD" ? Promise.reject(new TypeError("Failed to fetch")) : real(at, init));
      registerUnsentWords(() => true);
    },
    render: () => {
      const Gone = (): never => {
        throw new Error("Failed to fetch dynamically imported module: /assets/Fund-old.js");
      };
      return <div className="-m-6"><ErrorBoundary><Gone /></ErrorBoundary></div>;
    },
  },

  /** The campaign builder brought a draft back from this browser (CreateCampaign). */
  "campaign-draft-restored": {
    title: "A campaign draft came back, with Start over",
    render: () => (
      <div className="max-w-3xl p-6">
        <DraftRestoredLine savedAt={Date.UTC(2026, 11, 22, 18, 30)} onStartOver={() => {}} />
      </div>
    ),
  },

  /**
   * The first-visit welcome (RegenIntroGate). Since 2026-12-17 it renders with
   * the app's first paint (it was a lazy chunk) and shows a 288px emblem.
   */
  "welcome-gate": {
    title: "First-visit welcome dialog over the page",
    setup: () => {
      localStorage.removeItem("regen-intro-seen");
    },
    render: () => <RegenIntroGate />,
  },

  "alliance-inquiry-list": {
    title: "Admin Alliance Partner Inquiries: application blurb on each row",
    render: () => (
      <AdminAllianceTab
        inquiries={ALLIANCE_INQUIRIES}
        InquirySectionComp={InquirySection}
      />
    ),
  },

  "harvest-compose": {
    title: "Harvest Compose idea box with the shared dictation mic",
    theme: "light",
    render: () => (
      <div className="max-w-3xl">
        <ComposeBox onComposed={() => undefined} />
      </div>
    ),
  },

  "email-draft-agent": {
    title: "Write with me chat input with the shared dictation mic",
    theme: "light",
    render: () => (
      <div className="max-w-xl">
        <EmailDraftAgent
          currentSubject="Season update"
          currentBody="Friends,"
          statusLabel="all subscribers"
          recipientCount={12}
          variant="newsletter"
          onApply={() => undefined}
        />
      </div>
    ),
  },

  "dictation-blocked-mic": {
    title: "DictationButton when the browser has Blocked the microphone",
    theme: "light",
    setup: () => {
      class FakeSpeechRecognition {
        continuous = false;
        interimResults = false;
        lang = "";
        onresult = null;
        onerror = null;
        onend = null;
        start() {}
        stop() {}
        abort() {}
      }
      Object.defineProperty(window, "SpeechRecognition", {
        configurable: true,
        value: FakeSpeechRecognition,
      });
      Object.defineProperty(navigator, "permissions", {
        configurable: true,
        value: {
          query: async () => ({ state: "denied", onchange: null }),
        },
      });
    },
    render: () => <BlockedMicStory />,
  },

  "admin-ai-chat": {
    title: "Admin AI chatbot input with the shared dictation mic",
    setup: () => {
      mockData["auth.me"] = { id: "u1", role: "admin", name: "Rye" };
      mockData["quickNotes.status"] = { ready: true, voice: true };
    },
    render: () => (
      <div className="relative min-h-[560px]">
        <AdminAIAssistant context={{ activeTab: "overview" }} />
      </div>
    ),
  },

  "broadcast-message": {
    title: "Broadcast Message field with the shared dictation mic",
    theme: "light",
    setup: () => {
      mockData["admin.broadcast.getBufferProfiles"] = [
        { id: "tw", service: "twitter", service_username: "regencivics", formatted_username: "@regencivics" },
        { id: "li", service: "linkedin", service_username: "regencivics", formatted_username: "ReGen Civics" },
      ];
    },
    render: () => (
      <div className="max-w-3xl p-4">
        <AdminBroadcastPanel />
      </div>
    ),
  },

  "publication-review": {
    title: "Publication review: fact flags, first comment, weekly note",
    theme: "light",
    setup: () => {
      mockData["harvest.publicationReview"] = REVIEW_FIXTURE;
      mockData["harvest.sendPreview.result"] = {
        subject: "A note from the land",
        recipientCount: 12,
        confirmToken: "harness-token",
      };
    },
    render: () => (
      <div className="max-w-3xl">
        <PublicationReview publicationId={1} />
      </div>
    ),
  },

  /**
   * Matches the live 30d snapshot: page views and CTA clicks are 0, apply /
   * share / newsletter events are present. Use this to check empty-card
   * treatment and the apply conversion strip.
   */
  "behavior-analytics": {
    title: "Behavior analytics, current 30d shape (zeros + apply funnel)",
    theme: "light",
    setup: () => {
      mockData["analytics.funnel"] = {
        pageViews: 0,
        ctaClicks: 0,
        applySubmitted: 3,
        loiSubmitted: 0,
      };
      mockData["analytics.top"] = [
        { event: "apply_started", count: 7 },
        { event: "apply_form_submitted", count: 3 },
        { event: "newsletter_signup", count: 3 },
        { event: "share_clicked", count: 3 },
        { event: "apply_step_2", count: 2 },
        { event: "apply_step_3", count: 2 },
        { event: "apply_step_4", count: 2 },
        { event: "apply_step_5", count: 2 },
      ];
      mockData["analytics.volume"] = CURRENT_VOLUME_FIXTURE;
    },
    render: () => (
      <div className="max-w-6xl">
        <AdminEventAnalytics />
      </div>
    ),
  },

  /**
   * A fuller series so the multi-line volume chart and live sparklines
   * are visible, including page views and CTA clicks.
   */
  "behavior-analytics-rich": {
    title: "Behavior analytics, richer series (page views + CTA + apply)",
    theme: "light",
    setup: () => {
      mockData["analytics.funnel"] = {
        pageViews: 184,
        ctaClicks: 22,
        applySubmitted: 5,
        loiSubmitted: 1,
      };
      mockData["analytics.top"] = [
        { event: "page_view", count: 184 },
        { event: "cta_click", count: 22 },
        { event: "apply_started", count: 11 },
        { event: "apply_form_submitted", count: 5 },
        { event: "newsletter_signup", count: 8 },
        { event: "share_clicked", count: 6 },
        { event: "apply_step_2", count: 9 },
        { event: "loi_submitted", count: 1 },
      ];
      mockData["analytics.volume"] = RICH_VOLUME_FIXTURE;
    },
    render: () => (
      <div className="max-w-6xl">
        <AdminEventAnalytics />
      </div>
    ),
  },

  /**
   * /seasons: the ReGen Civics Year wheel on top of the page. Check the wheel
   * at 390 and 1280, that every corner tab clears the ring, and that the
   * panel, particles and village painting all follow the chosen season.
   */
  // /schedule, /season-schedule and /seasons in each state the Season can be in
  // (shared/seasonProgress.ts), 2026-12-23.
  "schedule-paused": {
    title: "/schedule while the live sessions are paused",
    setup: setSeasonPaused,
    render: () => <div className="-m-6"><Schedule /></div>,
  },
  "schedule-paused-sent": {
    title: "/schedule paused, after asking to hear when dates return",
    setup: setSeasonPaused,
    render: () => <div className="-m-6"><Schedule /></div>,
  },
  "schedule-season-paused": {
    title: "/schedule signed in, Season Two paused, Open Access calls and a gathering ahead",
    setup: () => {
      setSeasonPaused();
      mockData["events.livePause"] = { season2: true, open_access: false };
      mockData["auth.me"] = SIGNED_IN;
      mockData["events.myTokenBalance"] = { balance: 12, entries: [{}, {}, {}] };
      mockData["events.list"] = [
        ...PAUSED_EVENTS,
        weekEvent(1, "2027-01-10T18:00:00.000Z", "upcoming", { id: 300, title: "Midwinter gathering", type: "special", season: null, episodeNumber: null }),
      ];
    },
    render: () => <div className="-m-6"><Schedule /></div>,
  },
  "schedule-recordings-failed": {
    title: "/schedule paused, with the sessions not loading",
    setup: () => { setSeasonPaused(); delete mockData["events.list"]; },
    render: () => <div className="-m-6"><Schedule /></div>,
  },
  "schedule-loading": {
    title: "/schedule before it knows anything",
    setup: () => {
      setClock("2026-12-23T18:00:00.000Z");
      mockData["events.livePause.loading"] = true;
      mockData["events.list.loading"] = true;
    },
    render: () => <div className="-m-6"><Schedule /></div>,
  },
  "schedule-unknown": {
    title: "/schedule when neither the pause nor the sessions load",
    setup: () => setClock("2026-12-23T18:00:00.000Z"),
    render: () => <div className="-m-6"><Schedule /></div>,
  },
  "schedule-no-dates": {
    title: "/schedule after the pause lifts, before new dates are set",
    setup: () => { setSeasonPaused(); setLivePause(false); },
    render: () => <div className="-m-6"><Schedule /></div>,
  },
  "schedule-running": {
    title: "/schedule while the Season runs",
    setup: setSeasonRunning,
    render: () => <div className="-m-6"><Schedule /></div>,
  },
  "season-schedule-paused": {
    title: "/season-schedule while Season Two is paused",
    setup: setSeasonPaused,
    render: () => <div className="-m-6"><SeasonSchedule /></div>,
  },
  "season-schedule-no-dates": {
    title: "/season-schedule after the pause lifts, before new dates are set: the vote is open",
    setup: setSeasonWaiting,
    render: () => <div className="-m-6"><SeasonSchedule /></div>,
  },
  "season-schedule-unknown": {
    title: "/season-schedule when nothing loads",
    setup: () => setClock("2026-12-23T18:00:00.000Z"),
    render: () => <div className="-m-6"><SeasonSchedule /></div>,
  },
  "season-schedule-running": {
    title: "/season-schedule while the Season runs",
    setup: setSeasonRunning,
    render: () => <div className="-m-6"><SeasonSchedule /></div>,
  },
  "season-schedule-back": {
    title: "/season-schedule back after the pause: new dates, and the vote counts from them",
    setup: setSeasonBack,
    render: () => <div className="-m-6"><SeasonSchedule /></div>,
  },
  "season-schedule-from-letter": {
    title: "/season-schedule as the button in the letter about new dates opens it, at #weeks, on a slow phone",
    setup: () => { setSeasonBack(); openAt("weeks"); },
    render: () => <Late><SeasonSchedule /></Late>,
  },
  "interop-from-letter": {
    title: "/interop-sessions as the button in the Circle's letter opens it, at #sessions, on a slow phone",
    setup: () => {
      setClock(BACK_NOW);
      setInteropData();
      mockData["events.livePause"] = { season2: false, open_access: true };
      mockData["interopSessions.schedule"] = {
        slot: "wed", pinned: false, paused: false, members: 2,
        sessions: CIRCLE_FACTS.sessions.map((s, i) => ({ id: 160 + i, startTime: s.start })),
      };
      openAt("sessions");
    },
    render: () => <Late><InteropSessions /></Late>,
  },
  "season-schedule-by-hand": {
    title: "/season-schedule with a time the organizers set: no vote",
    setup: () => { setSeasonBack(); mockData["seasonSchedule.state"] = { ...BACK_SEASON_STATE, setByHand: true }; },
    render: () => <div className="-m-6"><SeasonSchedule /></div>,
  },
  "schedule-back": {
    title: "/schedule back after the pause, with the Open Access calls still paused",
    setup: setSeasonBack,
    render: () => <div className="-m-6"><Schedule /></div>,
  },
  "seasons-back": {
    title: "/seasons back after the pause, with the dates across two years",
    setup: setSeasonBack,
    render: () => <div className="-m-6"><Seasons /></div>,
  },
  "season2-back": {
    title: "/season2 back after the pause, with the dates across two years",
    setup: setSeasonBack,
    render: () => <div className="-m-6"><Season2 /></div>,
  },
  "seasons-no-dates": {
    title: "/seasons after the pause lifts, before new dates are set",
    setup: setSeasonWaiting,
    render: () => <div className="-m-6"><Seasons /></div>,
  },
  "seasons-running": {
    title: "/seasons in the Design Season, with the sessions running",
    setup: setSeasonRunning,
    render: () => <div className="-m-6"><Seasons /></div>,
  },
  "seasons-unknown": {
    title: "/seasons when the schedule and the pause do not load",
    setup: () => setClock("2026-12-23T18:00:00.000Z"),
    render: () => <div className="-m-6"><Seasons /></div>,
  },

  "seasons-page": {
    title: "/seasons: the ReGen Civics Year, in the Resource Season with the live sessions paused",
    setup: () => {
      setSeasonPaused();
      // The roles table as /team reads it, after the 2026-09-24 season moves.
      mockData["roles.list"] = [
        { title: "Season Facilitator", kind: "game", seasons: ["winter", "spring", "summer", "fall"] },
        { title: "Incubator Guide", kind: "game", seasons: ["winter", "spring"] },
        { title: "Game Designer", kind: "game", seasons: ["winter", "spring"] },
        { title: "Skills Builder", kind: "game", seasons: ["winter"] },
        { title: "Tool Curator", kind: "game", seasons: ["winter", "spring"] },
        { title: "Alliance Weaver", kind: "game", seasons: ["spring", "summer"] },
        { title: "Outreach Writer", kind: "game", seasons: ["spring", "summer"] },
        { title: "Storyteller", kind: "game", seasons: ["winter", "spring", "summer"] },
        { title: "Quest Steward", kind: "game", seasons: ["winter", "spring", "summer"] },
        { title: "Treasury Steward", kind: "game", seasons: ["winter", "spring", "summer", "fall"] },
        { title: "Forum Gardener", kind: "game", seasons: ["winter", "spring", "summer", "fall"] },
        { title: "Design Season Organizer", kind: "game", seasons: ["winter"] },
        { title: "Resource Season Organizer", kind: "game", seasons: ["spring"] },
        { title: "Build Season Organizer", kind: "game", seasons: ["summer"] },
        { title: "Rest Season Organizer", kind: "game", seasons: ["fall"] },
        { title: "Assembly Steward", kind: "game", seasons: ["winter", "spring", "summer"] },
        { title: "Fund Steward", kind: "fund", seasons: ["winter", "spring", "summer", "fall"] },
      ];
    },
    render: () => (
      <div className="-m-6">
        <Seasons />
      </div>
    ),
  },

  /** /team's rhythm cards, which read the same four seasons as the wheel. */
  "team-season-rhythm": {
    title: "/team: The Rhythm of the Infinite Game",
    render: () => (
      <div className="-m-6">
        <SeasonalRhythmSection />
      </div>
    ),
  },

  /**
   * The crowdpool readiness checklist as /create-campaign#ready shows it, on the
   * page's parchment. Ticks persist per storageKey in this browser only.
   */
  "crowdpool-readiness": {
    title: "/create-campaign#ready: Ready to crowdpool",
    render: () => (
      <div className="-m-6 bg-[#f8f5f0] p-6">
        <div className="max-w-3xl mx-auto">
          <CrowdpoolReadiness id="ready" storageKey="harness" />
        </div>
      </div>
    ),
  },

  /**
   * Week board shell. `stage` is the room's stage index. The live Week 2 plan
   * is Rieki's minutes, including 6 for Get your Village OS.
   */
  "week-board-welcome": {
    title: "Week board: Welcome, today's total",
    setup: () => {
      const state = defaultBoardState(2);
      state.stage = 0;
      state.plan = [5, 8, 10, 10, 5, 42, 12, 15, 7, 3, 6];
      mockData["sessionBoard.get"] = {
        week: 2,
        status: "open",
        version: 1,
        serverNow: Date.now(),
        state,
        canFacilitate: true,
        notes: [],
        hands: {},
        offers: {},
        offerPeople: null,
        projects: [],
        items: [],
      };
      mockData["sessionBoard.version"] = { version: 1, status: "open" };
    },
    render: () => {
      const { hook } = memoryLocation({ path: "/season2/week/2", static: true });
      return (
        <Router hook={hook}>
          <Route path="/season2/week/:week"><SessionBoard /></Route>
        </Router>
      );
    },
  },

  "week-board-village": {
    title: "Week board: Building in Village OS",
    setup: () => {
      const state = defaultBoardState(2);
      state.stage = 3;
      state.plan = [5, 8, 10, 10, 5, 42, 12, 15, 7, 3, 6];
      mockData["sessionBoard.get"] = {
        week: 2,
        status: "open",
        version: 1,
        serverNow: Date.now(),
        state,
        canFacilitate: false,
        notes: [],
        hands: {},
        offers: {},
        offerPeople: null,
        projects: [],
        items: [],
      };
      mockData["sessionBoard.version"] = { version: 1, status: "open" };
    },
    render: () => {
      const { hook } = memoryLocation({ path: "/season2/week/2", static: true });
      return (
        <Router hook={hook}>
          <Route path="/season2/week/:week"><SessionBoard /></Route>
        </Router>
      );
    },
  },

  /** /village-os as it ships: the code, the setup guide and the starter kit open (ADR-103), membership waiting. */
  "village-os": {
    title: "/village-os: Start your own game",
    setup: () => {
      mockData["villageOs.setupPrompt"] = { text: "I am a community founder. I want to run my own village on Village OS." };
      mockData["churchDonations.zeffyEnabled"] = {
        enabled: true,
        embedUrl: "https://www.zeffy.com/en-US/embed/donation-form/donation-312",
      };
    },
    render: () => (
      <div className="-m-6">
        <VillageOs />
      </div>
    ),
  },
  "village-os-calls-paused": {
    title: "/village-os while the live calls are paused",
    setup: () => { mockData["events.livePause"] = { season2: true, open_access: true }; },
    render: () => (
      <div className="-m-6">
        <VillageOs />
      </div>
    ),
  },

  /**
   * /network, as it draws from the registry before the live list answers. Its
   * "Readable by machines" card says what we publish and what a game can
   * publish.
   */
  network: {
    title: "/network: the network of games, and its Readable by machines card",
    setup: networkListAnswersNothing,
    render: () => (
      <div className="-m-6">
        <Network />
      </div>
    ),
  },

  /** The wheel alone, as it looks in the middle of spring. */
  "season-wheel-spring": {
    title: "Season wheel on 2027-01-20 (spring, Season 2)",
    render: () => (
      <div className="-m-6">
        <SeasonWheel now={new Date("2027-01-20T18:00:00Z")} />
      </div>
    ),
  },

  /**
   * Summer's sky is the lightest behind the dimmed FALL corner label, so this
   * is where that label is closest to 4.5:1 (2026-10-20).
   */
  "season-wheel-summer": {
    title: "Season wheel on 2027-05-05 (summer, Season 2)",
    render: () => (
      <div className="-m-6">
        <SeasonWheel now={new Date("2027-05-05T18:00:00Z")} />
      </div>
    ),
  },

  /** Fall chosen: the ember color on its own sky, in the panel and the moves below. */
  "season-wheel-fall": {
    title: "Season wheel on 2027-08-05 (fall, Season 2)",
    render: () => (
      <div className="-m-6">
        <SeasonWheel now={new Date("2027-08-05T18:00:00Z")} />
      </div>
    ),
  },

  /**
   * The Living Tree as /quest and the profile draw it (LivingTreeV2 over its
   * painted plate), in flower and in fruit, and the drawn tree it falls back
   * to when a plate fails. Both hold still: no endless SVG animation.
   */
  "living-tree": {
    title: "Living Tree: a fruiting tree in flower, and its drawn fallback",
    render: () => (
      <div className="grid gap-6 md:grid-cols-2">
        <div className="flex items-center justify-center rounded-2xl bg-gradient-to-br from-[#f0f7f0] to-[#faf6f1] p-6">
          <div className="w-full max-w-[320px]">
            <LivingTreeV2 capitalScores={TREE_SCORES} seasonsCompleted={6} totalContributionScore={900} currentSeasonActions={12} />
          </div>
        </div>
        <div className="flex items-center justify-center rounded-2xl bg-gradient-to-br from-[#f0f7f0] to-[#faf6f1] p-6">
          <div className="w-full max-w-[320px]">
            <LivingTree capitalScores={TREE_SCORES} seasonsCompleted={6} totalContributionScore={900} currentSeasonActions={12} />
          </div>
        </div>
      </div>
    ),
  },

  /**
   * The progress map CommandPanel opens full screen (ProgressMapSVG), with
   * landmarks done, open and locked on every path. The audit tabs to each
   * open landmark and, on a phone, where the map is 390px wide and a
   * landmark 23px, measures the hit disc each one carries.
   */
  "progress-map": {
    title: "Progress map: landmarks done, open and locked on all four paths",
    setup: () => {
      localStorage.setItem("regen-progress-map", JSON.stringify(MAP_PROGRESS));
    },
    render: () => <ProgressMapStory />,
  },

  /**
   * The same progress, full screen as CommandPanel opens it (ProgressMap),
   * with The Great Terrace opened from the keyboard: its card takes focus,
   * and "Close detail" hands focus back to the landmark.
   */
  "progress-map-open": {
    title: "Progress map, full screen: The Great Terrace opened with Enter",
    setup: () => {
      localStorage.setItem("regen-progress-map", JSON.stringify(MAP_PROGRESS));
    },
    render: () => <ProgressMapOverlay onClose={() => {}} />,
  },

  /**
   * Week 3, stage 2 "Tap your project", as a guest on a phone: thirteen tiles
   * from this board, Week 2 and applications (so the filter shows), Toa
   * Hermitage picked. The audit taps "Change project" and opens "Add your
   * project" with a name typed, so the tiles, the pressed pick and the add
   * form are all measured.
   */
  "week3-checkin": {
    title: "Week 3, Tap your project: tiles from all three sources, one picked, adding a project",
    setup: () => {
      week3Board(1);
      mockData["sessionBoard.checkInOptions"] = { tiles: W3_TILES };
    },
    render: () => <Week3Page />,
  },

  /** The same stage for the facilitator: "You're with ...", the name field, and card care open. */
  "week3-checkin-host": {
    title: "Week 3, Tap your project: picked, facilitator, link, merge and hide open",
    setup: () => {
      week3Board(1, { facilitator: true, displayName: "Rye" });
      mockData["sessionBoard.checkInOptions"] = { tiles: W3_TILES.slice(0, 6) };
    },
    render: () => <Week3Page />,
  },

  /**
   * Stage 4 for someone here to learn: the "Answering for the room" chip, the
   * question wall as a guest sees it (an answered one, one of mine), and hopes.
   */
  "week3-came-for": {
    title: "Week 3, What you came for: here to learn, the question wall, a two-line note",
    setup: () => {
      week3Board(3, {
        learn: true,
        rows: [
          ...W3_ASK_ROWS,
          { id: 150, block: "hope", text: "How other projects decide who joins", projectId: null, mine: true },
          { id: 250, block: "hope", text: "Clarity on who decides what", projectId: TOA },
          { id: 363, block: "hope", text: "How to bring the neighbours in", projectId: AMORA },
        ],
      });
    },
    render: () => <Week3Page />,
  },

  /**
   * Stage 6 "What it's all for": the room's anonymous pick with counts, the
   * private card with words tapped in (the audit types and taps), and the
   * project's first line under the "For Toa Hermitage" chip.
   */
  "week3-prompt": {
    title: "Week 3, What it's all for: anonymous pick, the private card, a note for the project",
    setup: () => {
      week3Board(5, {
        rows: [
          { id: 130, block: "purpose", text: "twelve families living well on land we heal together", projectId: TOA, mine: true },
          { id: 330, block: "purpose", text: "a village where every child knows the forest by name", projectId: AMORA },
        ],
        answerCounts: { mate: { hardly: 1, little: 3, some: 4, mostly: 2, fully: 0 } },
        anon: [{ key: "mate", option: "some" }],
      });
    },
    render: () => <Week3Page />,
  },

  /** Stage 7: four human needs picked, two seeds planted, teammates' counts, and Across the room. */
  "week3-needs-pick": {
    title: "Week 3, What your project is for: some picked, seeds planted",
    setup: () => {
      week3Board(6, {
        rows: [...W3_NEEDS_ROWS, { id: 107, block: "other", text: "Belonging to a place", projectId: TOA, mine: true }],
      });
    },
    render: () => <Week3Page />,
  },

  /** Stage 8: a seed with today and the goal set (so the rung's meaning shows), a teammate who differs, and the ladder. */
  "week3-needs-depth": {
    title: "Week 3, How deep, how wide: today and goal set, the rung meaning, the room's ladder",
    setup: () => {
      week3Board(7, {
        rows: [...W3_NEEDS_ROWS, ...W3_DEPTH_ROWS],
        answerCounts: { "pulse-a": { clear: 5, deeper: 2, fast: 1, lost: 0 } },
        anon: [{ key: "pulse-a", option: "clear" }],
      });
    },
    render: () => <Week3Page />,
  },

  /** Stage 10: who meets each seed, with the deck's tip opened on "A market", and The room leans. */
  "week3-needs-meet": {
    title: "Week 3, Who meets each need: ways with small print, a tip open, the room leans",
    setup: () => {
      week3Board(9, { rows: [...W3_NEEDS_ROWS, ...W3_DEPTH_ROWS, ...W3_MEET_ROWS] });
    },
    render: () => <Week3Page />,
  },

  /** Stage 14: "Polish your first line" and every project's card, read aloud. */
  "week3-room-card": {
    title: "Week 3, Your project in one breath: the first line and every project's card",
    setup: () => {
      week3Board(13, { rows: [...W3_NEEDS_ROWS, ...W3_DEPTH_ROWS, ...W3_MEET_ROWS, ...W3_CARD_ROWS] });
    },
    render: () => <Week3Page />,
  },

  /** Stage 15 for the facilitator: the wall with Mark answered, the box picks, one move, Week 4 picks. */
  "week3-questions": {
    title: "Week 3, Your questions and next week: facilitator marks answered",
    setup: () => {
      week3Board(14, {
        facilitator: true,
        rows: [
          ...W3_ASK_ROWS,
          { id: 160, block: "box", text: "vision", projectId: TOA, mine: true },
          { id: 161, block: "box", text: "patterns", projectId: TOA, mine: true },
          { id: 162, block: "week4", text: "circles", projectId: TOA, mine: true },
        ],
      });
    },
    render: () => <Week3Page />,
  },

  /** Stage 16: the Season feedback box (Week 4 from the schedule), one line, and the anonymous pick. */
  "week3-tellus": {
    title: "Week 3, Tell us: the feedback box with a topic typed and shared",
    setup: () => {
      week3Board(15, {
        rows: [{ id: 170, block: "landed", text: "Keeping human needs out of markets", projectId: null, mine: true }],
        answerCounts: { useful: { notyet: 0, little: 1, useful: 3, very: 4, exactly: 2 } },
        anon: [{ key: "useful", option: "very" }],
      });
    },
    render: () => <Week3Page />,
  },

  /** Stage 17: closing words (one of mine, with its take-back), Week 3's numbers, and the board staying open. */
  "week3-close": {
    title: "Week 3, Close: closing words and the week's numbers",
    setup: () => {
      week3Board(16, {
        rows: [
          ...W3_NEEDS_ROWS,
          ...W3_ASK_ROWS,
          { id: 380, kind: "leave", block: null, text: "Rooted", projectId: null },
          { id: 381, kind: "leave", block: null, text: "Curious", projectId: null },
          { id: 180, kind: "leave", block: null, text: "Grateful", projectId: null, mine: true },
        ],
      });
    },
    render: () => <Week3Page />,
  },

  /** Stage 1, the first screen everyone sees on Wednesday: Welcome, Part 1 of 2. */
  "week3-welcome": {
    title: "Week 3, Welcome: the first screen, as a guest",
    setup: () => {
      week3Board(0);
    },
    render: () => <Week3Page />,
  },

  /** Stage 3, Drop in: the breath and an arrival word, one of mine with its take-back. */
  "week3-dropin": {
    title: "Week 3, Drop in: the breath and arrival words",
    setup: () => {
      week3Board(2, {
        rows: [
          { id: 390, kind: "arrive", block: null, text: "Rested", projectId: null },
          { id: 190, kind: "arrive", block: null, text: "Hopeful", projectId: null, mine: true },
        ],
      });
    },
    render: () => <Week3Page />,
  },

  /** Stage 5, Why now: the clip link and one line for the project. */
  "week3-whynow": {
    title: "Week 3, Why now: the clip and one line",
    setup: () => {
      week3Board(4, { rows: [{ id: 191, block: "whynow", text: "We have less time than I thought to get the water right", projectId: TOA, mine: true }] });
    },
    render: () => <Week3Page />,
  },

  /** Stage 9, Living ways: the chestnut line, empty so its example shows, and the allies pick. */
  "week3-living": {
    title: "Week 3, Living ways: the chestnut and the allies",
    setup: () => {
      week3Board(8, { rows: [...W3_NEEDS_ROWS, { id: 192, block: "allies", text: "birds", projectId: TOA, mine: true }] });
    },
    render: () => <Week3Page />,
  },

  /** Stages 11 to 13: who decides, circles and players, from the centre out. */
  "week3-decides": {
    title: "Week 3, Who decides: today and the aim, and a game in place of a meeting",
    setup: () => {
      week3Board(10, { rows: W3_NEEDS_ROWS });
    },
    render: () => <Week3Page />,
  },
  "week3-circles": {
    title: "Week 3, Circles and players",
    setup: () => {
      week3Board(11, { rows: [...W3_NEEDS_ROWS, ...W3_CARD_ROWS] });
    },
    render: () => <Week3Page />,
  },
  "week3-centre": {
    title: "Week 3, From the centre out: one economy and one rite",
    setup: () => {
      week3Board(12, { rows: W3_NEEDS_ROWS });
    },
    render: () => <Week3Page />,
  },

  /** Week 4, Tap your project, nothing picked yet on this browser: "Last week you were with Toa Hermitage. Same today?" */
  "week4-checkin-same": {
    title: "Week 4, Tap your project: Same today?, from last week's pick",
    setup: () => {
      week4Board(1, { picked: false });
      mockData["sessionBoard.checkInOptions"] = { tiles: W4_TILES };
    },
    render: () => <Week4Page />,
  },

  /** Week 4, Your Week 3 card: last week's card, the gaps, last week's move, and Week 3's open questions. */
  "week4-carry": {
    title: "Week 4, Your Week 3 card: carried by application, gaps, did your move happen",
    setup: () => week4Board(4),
    render: () => <Week4Page />,
  },

  /** The same stage for the facilitator: a card found only by its name, waiting for a yes. */
  "week4-carry-host": {
    title: "Week 4, Your Week 3 card: the facilitator confirms a name match",
    setup: () => week4Board(4, { facilitator: true, displayName: "Rye" }),
    render: () => <Week4Page />,
  },

  /** Your human needs: carried picks and seeds, an own human need, last week's other one to add, the copy. */
  "week4-needs": {
    title: "Week 4, Your human needs: carried picks, seeds with last week's answers, your own",
    setup: () => week4Board(5),
    render: () => <Week4Page />,
  },

  /** Circles for each human need, with last week's players under the row. */
  "week4-circles": {
    title: "Week 4, Circles for each human need: carried human needs, circles picked",
    setup: () => week4Board(6),
    render: () => <Week4Page />,
  },

  /** Seats in each circle: a seat held by the team, an open one, one held by a being; the add form open. */
  "week4-seats": {
    title: "Week 4, Seats in each circle: seats per human need, the add form open",
    setup: () => week4Board(7),
    render: () => <Week4Page />,
  },

  /** Who decides what: what a circle decides, what everyone decides, last week's way under the row. */
  "week4-decide": {
    title: "Week 4, Who decides what: circles and what they decide",
    setup: () => week4Board(8),
    render: () => <Week4Page />,
  },

  /** Your first quest: one saved, the form for another. */
  "week4-quests": {
    title: "Week 4, Your first quest",
    setup: () => week4Board(9),
    render: () => <Week4Page />,
  },

  /** Your Game, built: every project's card with Copy for Village OS, the card's text open. */
  "week4-built": {
    title: "Week 4, Your Game, built: the cards and Copy for Village OS",
    setup: () => week4Board(10),
    render: () => <Week4Page />,
  },

  /** The close with Week 4's numbers. */
  "week4-close": {
    title: "Week 4, Close: projects, human needs with a circle, seats, questions",
    setup: () => week4Board(13),
    render: () => <Week4Page />,
  },

  /** The last page, with every week's board linked (Rye, 2026-10-21). */
  "week4-village": {
    title: "Week 4, Get your Village OS: the last page, with every week's board",
    setup: () => {
      week4Board(14);
      // Weeks 2 and 3 have run; Week 5 hasn't, so it stays off the list.
      const sched = mockData["seasonSchedule.state"] as { sessions: { week: number; title: null; startTime: string; endTime: string; status: string }[] };
      const at = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
      sched.sessions.unshift(
        { week: 2, title: null, startTime: at(14), endTime: at(14), status: "done" },
        { week: 3, title: null, startTime: at(7), endTime: at(7), status: "done" },
      );
    },
    render: () => <Week4Page />,
  },

  /** Week 4's welcome, saying back what Week 3's board told us (Rye, 2026-10-21). */
  "week4-welcome": {
    title: "Week 4, Welcome: what you told us last week, then the run of show",
    setup: () => week4Board(0, { facilitator: true, displayName: "Rye" }),
    render: () => <Week4Page />,
  },

  /** Week 4 opens on every question from Week 3's board, oldest first (Rye, 2026-10-20). */
  "week4-asks": {
    title: "Week 4, Last week's questions: every Week 3 question, the notes, one asked today",
    setup: () => {
      week4Board(3, { rows: [...W4_ROWS, { id: 1201, kind: "ask", block: "s3", text: "Where do the quests live once our village is set up?", projectId: TOA, mine: true }] });
      (mockData["sessionBoard.get"] as { notes: unknown[] }).notes = [
        { topic: "How to practise this in our own context, and the legal structure for roles", displayName: "Justin Taylor", projectName: "Samara's Sanctuary Studios" },
        { topic: "Peer review?", displayName: null, projectName: "Templeofroots.com" },
      ];
    },
    render: () => <Week4Page />,
  },

  /** The same stage for the facilitator: Answered on each Week 3 question. */
  "week4-asks-host": {
    title: "Week 4, Last week's questions: the facilitator marks each one Answered",
    setup: () => week4Board(3, { facilitator: true, displayName: "Rye" }),
    render: () => <Week4Page />,
  },

  /** The closing questions stage: today's wall, then what Week 3 still has open. */
  "week4-questions": {
    title: "Week 4, Your questions, and Week 5: Week 3's questions still open under today's",
    setup: () => week4Board(11, { facilitator: true, displayName: "Rye" }),
    render: () => <Week4Page />,
  },

  /** A card found only by its name, before the facilitator's yes: the write stages wait (2026-10-15). */
  "week4-pending": {
    title: "Week 4, Seats in each circle: a card waiting on the facilitator, Start without Week 3",
    setup: () => week4Board(7, { project: { cardId: LUPINE, name: "Lupine Hollow" } }),
    render: () => <Week4Page />,
  },

  /** The facilitator on a write stage: the cards found by name, confirmed wherever the room is. */
  "week4-seats-host": {
    title: "Week 4, Seats in each circle: the facilitator's cards found by name",
    setup: () => week4Board(7, { facilitator: true, displayName: "Rye" }),
    render: () => <Week4Page />,
  },

  /** Two Week 3 cards share Lupine Hollow's name (a stray and the real one): the facilitator picks by their answers. */
  "week4-carry-two-same-name": {
    title: "Week 4, Your Week 3 card: the facilitator picks between two cards with one name",
    setup: () => {
      week4Board(4, { facilitator: true, displayName: "Rye" });
      const carry = mockData["sessionBoard.carry"] as ReturnType<typeof w4Carry>;
      const lupine = carry.cards.find((c) => c.cardId === LUPINE)!;
      lupine.suggested = [
        { week: 3, cardId: 408, name: "Lupine Hollow", answers: 1 } as never,
        { week: 3, cardId: 409, name: "Lupine Hollow", answers: 31 } as never,
      ];
    },
    render: () => <Week4Page />,
  },

  /** A project new today: no "did last week's move happen", and a lede for starting fresh. */
  "week4-carry-fresh": {
    title: "Week 4, Your Week 3 card: a project new today",
    setup: () => week4Board(4, { fresh: true, project: { cardId: GULCH, name: "Green Gulch Land Trust" } }),
    render: () => <Week4Page />,
  },

  /** Your human needs for a project new today: nothing named last week. */
  "week4-needs-fresh": {
    title: "Week 4, Your human needs: a project new today",
    setup: () => week4Board(5, { fresh: true, project: { cardId: GULCH, name: "Green Gulch Land Trust" } }),
    render: () => <Week4Page />,
  },

  /** Stage 18, after the Close: get your Village OS. */
  "week3-village": {
    title: "Week 3, Your village: get your Village OS",
    setup: () => {
      week3Board(17);
    },
    render: () => <Week3Page />,
  },

  /** The profile's Submissions, Weekly sessions: Week 3 open, Week 2 opened by the audit. */
  "profile-weekly-sessions": {
    title: "Profile > Submissions: Weekly sessions, Week 3 and Week 2",
    setup: () => {
      mockData["auth.me"] = SIGNED_IN;
      mockData["sessionBoard.mySubmissions"] = { weeks: SUBMISSION_WEEKS };
      try { localStorage.removeItem("season-voter-key"); } catch { /* nothing kept */ }
    },
    render: () => (
      <ProfileGround>
        <SessionSubmissions />
      </ProfileGround>
    ),
  },

  /** The site could not read the profile. It used to show the form to make one (2026-12-23). */
  "profile-unread": {
    title: "/profile when the profile does not load",
    theme: "dark",
    setup: () => {
      mockData["auth.me"] = SIGNED_IN;
      mockData["playerProfiles.me.error"] = true;
    },
    render: () => <div className="-m-6"><PlayerProfile /></div>,
  },

  /** Signed in on a browser that answered as a guest: the claim question, before anything moves. */
  "profile-guest-claim": {
    title: "Profile > Submissions: We found 4 answers given as a guest in this browser",
    setup: () => {
      mockData["auth.me"] = SIGNED_IN;
      mockData["sessionBoard.mySubmissions"] = { weeks: [] };
      mockData["sessionBoard.guestRows.result"] = { rows: 4 };
      try {
        localStorage.setItem("season-voter-key", "s0123456789abcdef0123456789abcdef");
        localStorage.removeItem(`session-board:claim-declined:${SIGNED_IN.id}`);
      } catch { /* the question needs the key */ }
    },
    render: () => (
      <ProfileGround>
        <SessionSubmissions />
        <Toaster />
      </ProfileGround>
    ),
  },

  "profile-invite-card": {
    title: "Profile > Contributions: your invite link and what came of it",
    setup: () => {
      mockData["auth.me"] = SIGNED_IN;
      mockData["sharing.myStats"] = { available: true, joined: 3, visits: 27, shares: 8 };
    },
    render: () => <ProfileGround><InviteCard /></ProfileGround>,
  },

  /** What members see until migration 0308 is applied. */
  "profile-invite-card-no-numbers": {
    title: "Profile > Contributions: your invite link, numbers not available",
    setup: () => {
      mockData["auth.me"] = SIGNED_IN;
      mockData["sharing.myStats"] = { available: false, joined: 0, visits: 0, shares: 0 };
    },
    render: () => <ProfileGround><InviteCard /></ProfileGround>,
  },

  /** Admin > Events: the export panel after "See each week's summary", every disclosure open. Light theme. */
  "admin-session-export": {
    title: "Admin > Events: Weekly session answers, each week's summary",
    setup: () => {
      mockData["sessionBoard.adminExport"] = EXPORT_FIXTURE;
    },
    render: () => (
      <div className="bg-[#f0ebe3] p-4">
        <SessionBoardExport />
      </div>
    ),
  },
  /** Your Village OS 1.0 (ADR-77): every decision's state, the file, a card to claim. Public, dark html. */
  "village-profile": {
    title: "Your Village OS 1.0: a steward's profile, every state",
    setup: PROFILE_SETUP,
    render: () => <VillageProfile />,
  },

  /** The same page with a steward writing their own answer. */
  "village-profile-editing": {
    title: "Your Village OS 1.0: writing your own answer",
    setup: PROFILE_SETUP,
    render: () => <VillageProfile />,
  },

  /** The question before a steward's own words are taken out for good. */
  "village-profile-take-out": {
    title: "Your Village OS 1.0: taking your own words out",
    setup: PROFILE_SETUP,
    render: () => <VillageProfile />,
  },

  /** Somebody on the team who isn't one of the project's stewards. */
  "village-profile-not-yours": {
    title: "Your Village OS 1.0: opened by somebody who isn't a steward",
    setup: () => {
      PROFILE_SETUP();
      mockData["villageProfile.mine"] = { projects: [] };
      mockData["villageProfile.get.error"] = Object.assign(new Error("Only this project's stewards can open its Village profile."), { data: { code: "FORBIDDEN" } });
      window.history.replaceState(null, "", `${window.location.pathname}?a=63${window.location.hash}`);
    },
    render: () => <VillageProfile />,
  },

  /** Signed in with no Season 2 project of their own. */
  "village-profile-none": {
    title: "Your Village OS 1.0: no project under this account",
    setup: () => {
      mockData["auth.me"] = SIGNED_IN;
      mockData["villageProfile.mine"] = { projects: [] };
    },
    render: () => <VillageProfile />,
  },

  /** Ask us to host your village: the form with its two consents, and the admin queue with both wordings in it. */
  "village-os-host": {
    title: "/village-os/host: the form and the admin queue",
    theme: "dark",
    setup: () => {
      mockData["auth.me"] = SIGNED_IN;
      mockData["villageOs.offer"] = { membershipUrl: null };
      mockData["villageOs.eligibility"] = {
        signedIn: true,
        isAdmin: true,
        applications: [{ id: 63, projectName: "Green Gulch Land Trust", accepted: true }],
        requests: [{ id: 5, applicationId: 63, villageName: "Green Gulch", status: "requested", createdAt: "2026-12-26T18:00:00Z" }],
      };
      const asked = {
        userId: 7, preferredAddress: "green-gulch", ownDomain: "greengulch.example", country: "United States", timeZone: "America/Los_Angeles",
        language: null, memberWord: "Gulcher", currencyName: null, tagline: null, circleInterest: true, status: "requested" as const, adminNote: null,
      };
      const seed = applicationToVillageSeed(
        { projectName: "Green Gulch Land Trust", location: "Marin, California", country: "United States", vision: "A land trust for twelve families", governanceApproach: "Consent in a weekly circle" },
        { villageName: "Green Gulch", memberWord: "Gulcher" },
      );
      mockData["villageOs.adminQueue"] = [
        { ...asked, id: 5, applicationId: 63, projectName: "Green Gulch Land Trust", villageName: "Green Gulch", agreedTo: "everything", agreedToHosting: true, createdAt: "2026-12-26T18:00:00Z", updatedAt: "2026-12-26T18:00:00Z", seed },
        { ...asked, id: 4, applicationId: 64, projectName: "Casa Semilla", villageName: "Semilla", agreedTo: "application", agreedToHosting: false, createdAt: "2026-10-08T04:43:00Z", updatedAt: "2026-10-08T04:43:00Z", seed: { ...seed, villageName: "Semilla" } },
      ];
    },
    render: () => <div className="-m-6"><VillageOsHost /></div>,
  },

  /** Admin > Events: every project's profile at a glance, after "See every project's profile". Light theme. */
  "admin-village-profiles": {
    title: "Admin > Events: Village profiles",
    setup: () => {
      mockData["villageProfile.adminList"] = {
        profiles: [
          { applicationId: 63, projectName: "Green Gulch Land Trust", status: "approved", weeks: [2, 3, 4], launch: { total: 9, ready: 3 }, yours: 3, suggested: 12 },
          { applicationId: 64, projectName: "Casa Semilla", status: "under_review", weeks: [3], launch: { total: 9, ready: 1 }, yours: 0, suggested: 6 },
          { applicationId: 68, projectName: "Hill Farm", status: "submitted", weeks: [], launch: { total: 9, ready: 1 }, yours: 0, suggested: 3 },
        ],
      };
    },
    render: () => (
      <div className="bg-[#f0ebe3] p-4">
        <AdminVillageProfiles />
      </div>
    ),
  },

  /** The bioregion picker (the board, multiplayer, a new post, the new-profile form), open: one chosen, another highlighted. Dark html. */
  "bioregion-picker": {
    title: "Bioregion picker: the open list, one bioregion chosen and another highlighted",
    setup: () => {
      mockData["bioregions.list"] = BIOREGIONS;
    },
    render: () => (
      <ProfileGround>
        <div className="max-w-sm">
          <BioregionPickerDemo />
        </div>
      </ProfileGround>
    ),
  },

  /** Profile settings: the several-choice picker, open with two chosen. */
  "bioregion-multi-picker": {
    title: "Profile settings: the bioregion picker for several, open with two chosen",
    setup: () => {
      mockData["bioregions.list"] = BIOREGIONS;
    },
    render: () => (
      <ProfileGround>
        <div className="max-w-sm">
          <BioregionMultiDemo />
        </div>
      </ProfileGround>
    ),
  },

  /** The same picker when nothing matches: Suggest the name typed. */
  "bioregion-multi-empty": {
    title: "Profile settings: no bioregion matches, Suggest it",
    setup: () => {
      mockData["bioregions.list"] = BIOREGIONS;
    },
    render: () => (
      <ProfileGround>
        <div className="max-w-sm">
          <BioregionMultiDemo />
        </div>
      </ProfileGround>
    ),
  },

  /** /opportunity: the cooperative treasury, long form (ADR-78). */
  "opportunity-page": {
    title: "/opportunity: the cooperative treasury",
    render: () => (
      <div className="-m-6">
        <Opportunity />
      </div>
    ),
  },

  /** /loi: the letter of intent, filled in by the BEFORE step in audit.mjs. */
  "loi-letter": {
    title: "/loi: sign a letter of intent, mid-fill",
    render: () => (
      <div className="-m-6">
        <LOI />
      </div>
    ),
  },

  /** /loi?path=interest: the second path, for land, skills and time. */
  "loi-interest": {
    title: "/loi?path=interest: tell us you're interested",
    setup: () => {
      const url = new URL(window.location.href);
      url.searchParams.set("path", "interest");
      window.history.replaceState(null, "", url);
    },
    render: () => (
      <div className="-m-6">
        <LOI />
      </div>
    ),
  },

  /** /fund: the cooperative treasury overview. */
  "fund-page": {
    title: "/fund: the cooperative treasury overview",
    render: () => (
      <div className="-m-6">
        <Fund />
      </div>
    ),
  },

  /**
   * /fund's first screen on a phone as a newcomer meets it: the section bar
   * under the header, the cookie question above the tab bar. Three full-width
   * bars took 156 of 844 pixels, and the cookie card a third of the screen
   * (2026-12-23). Signed out and signed in.
   */
  "fund-first-screen": {
    title: "/fund's first screen: the section bar and the cookie question, signed out",
    setup: () => {
      mockData["auth.me"] = null;
      try { localStorage.removeItem(COOKIE_CHOICE_KEY); } catch { /* storage blocked */ }
    },
    render: () => (
      <div className="-m-6">
        <Fund />
        <CookieConsent />
        <BottomNavStandIn />
      </div>
    ),
  },
  "fund-first-screen-signed-in": {
    title: "/fund's first screen: the section bar and the cookie question, signed in",
    setup: () => {
      mockData["auth.me"] = SIGNED_IN;
      try { localStorage.removeItem(COOKIE_CHOICE_KEY); } catch { /* storage blocked */ }
    },
    render: () => (
      <div className="-m-6">
        <Fund />
        <CookieConsent />
        <BottomNavStandIn />
      </div>
    ),
  },

  /**
   * Whole pages from the live audit of every route (2026-12-24), so what it
   * found on them stays fixed: /team (and /about, which sends there), /connect
   * and the home page, signed out.
   */
  "team-page": {
    title: "/team: the roles, how they work together, and how to apply",
    setup: () => { mockData["auth.me"] = null; },
    render: () => <div className="-m-6"><Team /></div>,
  },
  "connect-page": {
    title: "/connect: what brings you here, and the form",
    setup: () => { mockData["auth.me"] = null; },
    render: () => <div className="-m-6"><Connect /></div>,
  },
  "home-page": {
    title: "/: the home page, signed out",
    setup: () => { mockData["auth.me"] = null; },
    render: () => <div className="-m-6"><Home /></div>,
  },
  "co-creators-guide-page": {
    title: "/co-creators-guide: how to play the game in Hypha",
    setup: () => { mockData["auth.me"] = null; },
    render: () => <div className="-m-6"><ReGenCoCreatorsGuide /></div>,
  },
  "showcase-page": {
    title: "/showcase: search, filters and the two tabs on a white sheet",
    setup: () => { mockData["auth.me"] = null; },
    render: () => <div className="-m-6"><Showcase /></div>,
  },
  "hymn-book-page": {
    title: "/hymn-book: the songbook, its player and the submit form, signed in",
    setup: () => { mockData["auth.me"] = SIGNED_IN; },
    render: () => <div className="-m-6"><AudioProvider><HymnBook /></AudioProvider></div>,
  },
  "blog-post-page": {
    title: "/blog/what-steers-civilization: a post, its share links and related posts",
    setup: () => { mockData["auth.me"] = null; },
    render: () => <div className="-m-6"><BlogPostPage /></div>,
  },
  "not-found-page": {
    title: "/404: the lost path and where to go instead",
    render: () => <div className="-m-6"><NotFound /></div>,
  },
  "socials-page": {
    title: "/socials: where the community gathers",
    render: () => <div className="-m-6"><Socials /></div>,
  },
  "quest-page": {
    title: "/quest: the seasons' rites and quests, signed in, past the intro",
    setup: () => {
      mockData["auth.me"] = SIGNED_IN;
      try { localStorage.setItem("regen_game_entered", "true"); } catch { /* storage blocked */ }
    },
    render: () => <div className="-m-6"><Quest /></div>,
  },
  "home-page-full": {
    title: "/: the full landing page, signed in, the welcome dismissed",
    setup: () => {
      mockData["auth.me"] = SIGNED_IN;
      try { localStorage.setItem("regen_civics_onboarding_dismissed", "true"); } catch { /* storage blocked */ }
    },
    render: () => <div className="-m-6"><Home /></div>,
  },

  /** /ship/crew before the village is up: the door reads "opening soon". */
  "ship-crew-shut": {
    title: "/ship/crew: Join the Crew, door shut",
    setup: () => {
      mockData["ship.featureFlags"] = { concierge: true, offering: false, offeringUrl: null, gift: false, giftUrl: null, platformListing: false, platformListingUrl: null, tracker: false, sponsor: false, entryThreshold: 150, sponsorGoalCents: 210000, crewDoorUrl: null };
    },
    render: () => (
      <div className="-m-6">
        <ShipCrew />
      </div>
    ),
  },

  /** /ship/crew once PIRATES_VILLAGE_URL is set: Hail the ship and the crew's home. */
  "ship-crew-open": {
    title: "/ship/crew: Join the Crew, door open",
    setup: () => {
      mockData["ship.featureFlags"] = { concierge: true, offering: false, offeringUrl: null, gift: false, giftUrl: null, platformListing: false, platformListingUrl: null, tracker: false, sponsor: false, entryThreshold: 150, sponsorGoalCents: 210000, crewDoorUrl: "https://pirates.regencivics.earth" };
    },
    render: () => (
      <div className="-m-6">
        <ShipCrew />
      </div>
    ),
  },

  /** /ship/shipwright signed out: a sign-in card, no question box. */
  "ship-shipwright-signed-out": {
    title: "/ship/shipwright: signed out",
    setup: () => {
      mockData["auth.me"] = null;
    },
    render: () => (
      <div className="-m-6">
        <ShipShipwright />
      </div>
    ),
  },

  /** /ship/shipwright signed in: the Shipwright's question box. */
  "ship-shipwright-signed-in": {
    title: "/ship/shipwright: signed in",
    setup: () => {
      mockData["auth.me"] = SIGNED_IN;
    },
    render: () => (
      <div className="-m-6">
        <ShipShipwright />
      </div>
    ),
  },
  /**
   * /ship, the ReGen Ship's home: its green buttons ("Enter the Sanctuary of
   * Love", "Enter the Galley") are shadcn Buttons on #2f5d3a. Without their
   * own text colour they took the theme's dark primary-foreground, 2.57:1,
   * on /ship and four more ship pages (live audit, 2026-12-22).
   */
  "ship-home": {
    title: "/ship: the ReGen Ship, with its green buttons",
    setup: () => {
      mockData["ship.featureFlags"] = { concierge: true, offering: false, offeringUrl: null, gift: false, giftUrl: null, platformListing: false, platformListingUrl: null, tracker: false, sponsor: false, entryThreshold: 150, sponsorGoalCents: 210000, crewDoorUrl: null };
    },
    render: () => (
      <div className="-m-6">
        <Ship />
      </div>
    ),
  },

  /**
   * /custom-games/apply: Sylva's invitation on the white application card.
   * The card is the dark theme's bg-card, and the white form around it
   * (.apply-form-dark) turns every text-muted-foreground dark green, so two
   * of its lines sat at 1.8:1 (2026-12-22).
   */
  "sylva-invitation": {
    title: "/custom-games/apply: Sylva's invitation on the white form",
    setup: () => {
      mockData["companion.flags"] = { companion: true };
    },
    render: () => (
      <div className="-m-6 min-h-screen bg-[#f0ebe3] p-6">
        <Card className="mx-auto max-w-3xl bg-white p-6 apply-form-dark">
          <FormCompanion formId="custom-game-application" onField={() => undefined} />
        </Card>
      </div>
    ),
  },


  // Five pages that had never been measured, each with words nobody could read
  // (2026-12-23): a card that went black with the site while its words stayed
  // dark green, buttons with a dark fill and no text colour of their own, and
  // words straight on a picture.
  "my-applications-signed-out": {
    title: "/my-applications before signing in",
    setup: () => { mockData["auth.me"] = null; },
    render: () => <div className="-m-6"><MyApplications /></div>,
  },
  "compare-projects-empty": {
    title: "/compare-projects with no campaigns yet",
    setup: () => { mockData["campaigns.list"] = []; },
    render: () => <div className="-m-6"><ProjectComparison /></div>,
  },
  "ship-crew-list-expired": {
    title: "/ship/crew-list/confirm with a link that no longer works",
    render: () => <div className="-m-6"><ShipCrewListAction mode="confirm" /></div>,
  },
  "ship-crew-list-off-already": {
    title: "/ship/crew-list/unsubscribe with a link that is on no row",
    render: () => <div className="-m-6"><ShipCrewListAction mode="unsubscribe" /></div>,
  },
  /** The booking page's crew list card, after a letter that couldn't be sent. */
  "ship-crew-list-no-letter": {
    title: "Join the crew list, when the letter to confirm couldn't go out",
    setup: () => { mockData["ship.crewList.join.result"] = { ok: true, pendingConfirmation: true, letter: "notSent" }; },
    render: () => <div className="mx-auto max-w-2xl"><CrewListJoin source="book_page" /></div>,
  },
  /**
   * Welcome Aboard's share icon with its panel open. The panel is full-screen,
   * and the icon's own wrapper used to shrink it to the size of the icon
   * (2026-12-23), so the icon sits in a row here, as it does on the page.
   */
  "share-panel": {
    title: "Welcome Aboard: share a quest",
    render: () => (
      <div className="flex items-center gap-3 p-6">
        <span className="text-sm text-white">Join the discussion</span>
        <SharePanel questTitle="Introduce yourself" questTagline="Say hello to the community." forumUrl="/community" />
      </div>
    ),
  },
  "blog-page": {
    title: "/blog: the banner and the first posts",
    setup: () => { mockData["blog.listPublished"] = []; mockData["videoSuggestions.list"] = []; },
    render: () => <div className="-m-6"><LanguageProvider><Blog /></LanguageProvider></div>,
  },
  /** Every face a film can wear before it is pressed. Nothing here asks its service for anything yet. */
  "film-faces": {
    title: "Films before a press: ours, a member's from each service, one that isn't ready, and one we can only link to",
    render: () => (
      <div className="grid max-w-4xl gap-6 md:grid-cols-2">
        <AutoplayVideo
          videoId="slsblbvYHUk"
          title="Land Projects - Stewards of Regeneration"
          thumbnailUrl="https://i.ytimg.com/vi/slsblbvYHUk/hqdefault.jpg"
          length="3:24"
          playLabel="Watch Introduction"
        />
        <AutoplayVideo videoId="C9U0JTsqKv8" title="A film whose length we could not confirm" thumbnailUrl="https://i.ytimg.com/vi/C9U0JTsqKv8/hqdefault.jpg" />
        <AutoplayVideo videoId="" comingSoon title="A film still being made" thumbnailUrl="/images/quests/quest-00-fire.webp" />
        <VideoEmbed url="https://www.youtube.com/watch?v=jxKR-WneJp0" title="Hill Farm in spring" />
        <VideoEmbed url="https://vimeo.com/76979871" title="A walk around the lower pond" />
        <VideoEmbed url="https://www.loom.com/share/0123456789abcdef0123456789abcdef" />
        <VideoEmbed url="https://example.wistia.com/medias/abcde12345" title="The barn raising" />
        <VideoEmbed url="https://films.example/hill-farm.mp4" title="Hill Farm, a year on" />
        <VideoEmbed url="https://www.dailymotion.com/video/x84sh87" title="A film that opens on its own site" />
      </div>
    ),
  },
  "film-pressed": {
    title: "A film just after a press: on its way over a bright still, stopped by a content blocker, and offline",
    // What a browser says without a connection; the harness itself still has one.
    setup: () => { Object.defineProperty(navigator, "onLine", { configurable: true, get: () => false }); },
    render: () => (
      <div className="grid max-w-4xl gap-6 md:grid-cols-2">
        {[<FilmLoading />, <FilmStuck elsewhere={{ name: "YouTube", href: "https://www.youtube.com/watch?v=XdhPXocPf9g" }} />].map((says, i) => (
          <div key={i} className="relative aspect-video overflow-hidden rounded-xl bg-cover bg-center" style={{ backgroundImage: "url(https://i.ytimg.com/vi/XdhPXocPf9g/hqdefault.jpg)" }}>
            {says}
          </div>
        ))}
        <Pressed>
          <AutoplayVideo videoId="slsblbvYHUk" title="Land Projects" thumbnailUrl="https://i.ytimg.com/vi/slsblbvYHUk/hqdefault.jpg" length="3:24" playLabel="Watch Introduction" />
        </Pressed>
      </div>
    ),
  },
  /** The outside-company check listens here: the Guide's voice is a big download, and she sits on every page. */
  "guide-closed": {
    title: "Any page, for a member whose Guide speaks: the Guide closed, nothing pressed",
    setup: () => {
      mockData["auth.me"] = SIGNED_IN;
      mockData["guide.mine"] = { guideName: "Fern", portraitKey: "grandmother", tone: "warm", voiceEnabled: true };
    },
    render: () => (
      <GuideProvider>
        <p>A page nobody has pressed anything on.</p>
        <ReGenGuide />
      </GuideProvider>
    ),
  },
  "watch-page": {
    title: "/watch: a film with the guide beside it, before anybody presses play",
    setup: () => { mockData["videoTutor.status"] = { configured: true, hasTranscript: true }; },
    render: () => {
      const { hook } = memoryLocation({ path: "/watch/U5ZTTy0SCaA", static: true });
      return (
        <Router hook={hook}>
          <Route path="/watch/:videoId"><Watch /></Route>
        </Router>
      );
    },
  },
  "land-page": {
    title: "/land while the live sessions are paused",
    setup: () => { skipHeroQuote(); setSeasonPaused(); },
    render: () => <div className="-m-6"><Land /></div>,
  },
  "land-session-ahead": {
    title: "/land with a session on the calendar",
    setup: () => { skipHeroQuote(); setSeasonRunning(); },
    render: () => <div className="-m-6"><Land /></div>,
  },
  "game-page": {
    title: "/game: what the game is, and how to start",
    setup: skipHeroQuote,
    render: () => <div className="-m-6"><Game /></div>,
  },
  "governance-page": {
    title: "/governance: how decisions are made, and the dashboard in progress",
    setup: () => { mockData["auth.me"] = null; },
    render: () => <div className="-m-6"><Governance /></div>,
  },
  "tokenomics-page": {
    title: "/tokenomics: the token steps and where votes happen",
    setup: () => { mockData["auth.me"] = null; },
    render: () => <div className="-m-6"><Tokenomics /></div>,
  },
  "glossary-page": {
    title: "/glossary: the terms and their links, signed out",
    setup: () => { mockData["auth.me"] = null; mockData["glossary.list"] = []; },
    render: () => <div className="-m-6"><Glossary /></div>,
  },
  "economy-page": {
    title: "/economy: the bionomics architecture and its first sketch",
    setup: () => { mockData["auth.me"] = null; },
    render: () => <div className="-m-6"><Bionomics /></div>,
  },
  "map-page": {
    title: "/map: the land projects and allies, with their cards",
    setup: () => { mockData["auth.me"] = null; },
    render: () => <div className="-m-6"><MapPage /></div>,
  },
  "game-mechanics-page": {
    title: "/game-mechanics: the game's numbers and what they do",
    setup: () => { mockData["auth.me"] = null; },
    render: () => <div className="-m-6"><GameMechanics /></div>,
  },
  "shape-next-session-page": {
    title: "/shape-next-session: the form for the next session",
    setup: () => {
      mockData["auth.me"] = null;
      mockData["events.list"] = [{ id: 12, title: "Week 7: Funding the work", status: "upcoming", startTime: "2027-01-13T18:00:00.000Z" }];
    },
    render: () => <div className="-m-6"><ShapeNextSession /></div>,
  },
  "shape-next-session-no-date": {
    title: "/shape-next-session while no session has a date",
    setup: () => { mockData["auth.me"] = null; mockData["events.list"] = []; },
    render: () => <div className="-m-6"><ShapeNextSession /></div>,
  },
  "investor-contact-page": {
    title: "/investor/contact: write to the cooperative's team",
    setup: () => { mockData["auth.me"] = null; },
    render: () => <div className="-m-6"><InvestorContact /></div>,
  },
  "profile-page": {
    title: "/profile: a new Explorer's own profile, signed in",
    theme: "dark",
    setup: () => {
      mockData["auth.me"] = SIGNED_IN;
      mockData["playerProfiles.me"] = {
        id: 1, userId: 1, displayName: "Ana Ribeiro", bio: "Growing beans and community on the lower terraces.",
        citizenshipTier: "explorer", isVerified: false, rvoiceBalance: 0, rgenBalance: 0,
        collaborationStatus: "seeking_collaborators", bioregionId: null, avatarUrl: null,
      };
    },
    render: () => <div className="-m-6"><PlayerProfile /></div>,
  },
  "play-page": {
    title: "/play: ways to play, with its film",
    setup: skipHeroQuote,
    render: () => <div className="-m-6"><Play /></div>,
  },
  "quest-detail": {
    title: "A quest's guide, open on its film",
    render: () => <QuestGuide quest={{ ...QUEST_GUIDES["quest-0"], imageUrl: "/images/quests/quest-00-fire.webp" }} isOpen onClose={() => undefined} />,
  },
  "ally-page": {
    title: "/ally: the alliance path",
    render: () => <div className="-m-6"><Ally /></div>,
  },
  /**
   * The church's giving page. No page of the church's had a story, so nobody
   * looked when "Give now" at its foot led away from the giving form, from
   * July to December 2026.
   */
  "core-donate": {
    title: "The church's giving page",
    theme: "light",
    setup: () => {
      mockData["churchDonations.zeffyEnabled"] = { enabled: true, embedUrl: "about:blank" };
      mockData["churchDonations.donationsEnabled"] = { enabled: false };
    },
    render: () => <div className="core-root -m-6"><CoreDonate /></div>,
  },
  /**
   * A long page on a phone, scrolled: the sticky main button, Scroll to top
   * and the bottom bar all pinned at once. The covered check scrolls it and
   * tests each pinned control's middle and both ends. Miss that taught
   * this: Scroll to top lay on the left end of Apply on /season2, /land,
   * /play and /custom-games, and no story had the two together (2026-12-23).
   */
  "pinned-phone-actions": {
    title: "A long page, scrolled: the sticky main button, Scroll to top, the shortcuts button and the bottom bar",
    render: () => (
      <div className="-m-6">
        <div className="space-y-4 p-6">
          {Array.from({ length: 30 }, (_, i) => (
            <p key={i} className="text-foreground">
              Section {i + 1}. A land project and its people, the circles they keep and the work they share, written long enough that the page scrolls.
            </p>
          ))}
        </div>
        <StickyThumbCta href="/loi" label="Sign a letter of intent" where="story" page="/fund" tone="amber" />
        <ScrollToTop />
        <AudioProvider><WizardRadialMenu /></AudioProvider>
        <BottomNavStandIn />
      </div>
    ),
  },

  /**
   * /fund's section menu on a phone, open over a scrolled page. Its layer sat
   * inside the page's own, so Scroll to top lay over the start of a row and
   * the bottom bar over the last ones, whatever its z-index said. No story
   * had a hand-made panel open with the floating controls around it, and it
   * went live (2026-12-23).
   */
  "sections-menu": {
    title: "A page's section menu on a phone, open over the bottom bar and Scroll to top",
    render: () => (
      <div className="-m-6">
        {/* The app lays a page out in a layer of its own (PageBackground). */}
        <div className="relative z-10">
          <MobileTableOfContents
            fallbackTitle="Cooperative"
            sections={["Design principles", "Nine forms of capital", "Who it's for", "How to take part", "Where it stands", "Questions"].map((title) => ({ id: title.toLowerCase().replace(/[^a-z]+/g, "-"), title }))}
            actions={[
              { label: "Sign a letter of intent", href: "/loi", icon: PenLine },
              { label: "Book a call", href: "/connect", icon: Calendar },
            ]}
          />
          <div className="space-y-4 p-6 pt-56">
            {Array.from({ length: 30 }, (_, i) => (
              <p key={i} className="text-foreground">
                Section {i + 1}. Land projects and people pool what they have, and each one keeps a vote, written long enough that the page scrolls.
              </p>
            ))}
          </div>
        </div>
        <ScrollToTop />
        <BottomNavStandIn />
      </div>
    ),
  },

  /**
   * The first window a new member meets: the onboarding wizard, on every
   * page after a first sign-in. The live run switches it off so the pages
   * behind it get measured, so this story is where it is measured.
   */
  "onboarding-wizard": {
    title: "First sign-in: the onboarding wizard",
    setup: () => {
      try { localStorage.removeItem("onboarding_complete"); } catch { /* storage blocked */ }
    },
    render: () => <OnboardingWizard user={{ createdAt: new Date().toISOString() }} />,
  },

  /** The second: "your quests are ready", on /profile only (PlayerProfile.tsx). */
  "quest-start-popup": {
    title: "/profile, first visit: your quests are ready",
    setup: () => {
      try { localStorage.removeItem("hasSeenQuestPrompt"); } catch { /* storage blocked */ }
    },
    render: () => <QuestStartPopup onNavigateToQuests={() => undefined} />,
  },

  /**
   * A dialog with a footer, open. The shared footer showed its main action
   * first on phones (flex-col-reverse) while Tab reached Cancel first; the
   * reading-order check reads the open dialog, which renders outside the
   * story, through the layers it measures (2026-12-23).
   */
  "dialog-footer": {
    title: "A dialog with Cancel and a main action in its footer",
    render: () => (
      <Dialog open>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Leave this season?</DialogTitle>
            <DialogDescription>Your answers stay saved, and you can come back any week before the season ends.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline">Stay in the season</Button>
            <Button>Leave for now</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    ),
  },

  /**
   * Three windows nobody had measured open (review of PR 283, 2026-12-23):
   * site search, with a word typed so its results show; the weights sheet on
   * /calculator, whose close button had dropped to the sheet's foot on
   * phones; and "Delete Thread?", whose Delete sat where Cancel had been.
   */
  "site-search-open": {
    title: "Site search, open, with results for a word",
    render: () => <CommandPalette />,
  },
  "calculator-weights-open": {
    title: "/calculator: the weights sheet, open",
    render: () => <div className="p-6"><CalculatorWeightsSheet /></div>,
  },
  /** The same thread with nothing open: its actions, replies and words, measured with no dialog over them. */
  /** Crowd pooling's "Suggest Upgrades" sheet, open: the same white-sheet tabs as the weights sheet. */
  "suggest-upgrades-open": {
    title: "Crowd pooling: the suggest-upgrades sheet, open",
    render: () => <div className="p-6"><SuggestUpgradesSheet onSelectRole={() => undefined} /></div>,
  },
  "community-thread": {
    title: "/community/post/7: a thread of Ana's, with two replies",
    setup: () => {
      mockData["auth.me"] = SIGNED_IN;
      mockData["forum.postById"] = OWN_THREAD;
      mockData["forum.replies"] = THREAD_REPLIES;
    },
    render: () => <div className="-m-6"><ThreadPage /></div>,
  },
  /** A thread with a link in it, and one in a reply: their cards on white. No story had a link or a card, so pale green and pale grey on white went by (2026-12-25). */
  "community-thread-link": {
    title: "/community/post/7: a thread with a link, and its card",
    setup: () => {
      mockData["auth.me"] = SIGNED_IN;
      mockData["forum.postById"] = { ...OWN_THREAD, content: `${OWN_THREAD.content} What we did last year: https://example.org/seed-swap` };
      mockData["forum.replies"] = [{ ...THREAD_REPLIES[0], content: "We wrote ours down too: https://www.example.org/beans" }];
      mockData["forum.fetchLinkPreview"] = {
        title: "A seed swap in one afternoon: tables, labels and what to do with the squash nobody takes home",
        description: "How forty people found new homes for three hundred jars, and what we would do differently next spring.",
        image: null, siteName: null, url: "https://example.org/seed-swap",
      };
    },
    render: () => <div className="-m-6"><ThreadPage /></div>,
  },
  /** The thread with a reply's More menu open, its flag choices in words (audit.mjs opens it). */
  "community-reply-flag": {
    title: "/community/post/7: flagging a reply",
    setup: () => {
      mockData["auth.me"] = SIGNED_IN;
      mockData["forum.postById"] = OWN_THREAD;
      mockData["forum.replies"] = THREAD_REPLIES;
    },
    render: () => <div className="-m-6"><ThreadPage /></div>,
  },
  "community-delete-thread": {
    title: "/community/post/7: Delete Thread?, open",
    setup: () => {
      mockData["auth.me"] = SIGNED_IN;
      mockData["forum.postById"] = OWN_THREAD;
      mockData["forum.replies"] = THREAD_REPLIES;
    },
    render: () => <div className="-m-6"><ThreadPage /></div>,
  },

  "up-home": {
    title: "United Planet: home, signed out",
    setup: () => { upSignedOut(); upOverview(); },
    render: () => <UpStory path="/"><UpHome /></UpStory>,
  },
  "up-home-signed-in": {
    title: "United Planet: home, signed in with a passport, Stars and a signal",
    setup: () => { upSignedIn(); upOverview(); upRecord(true); },
    render: () => <UpStory path="/"><UpHome /></UpStory>,
  },
  "up-home-signed-in-new": {
    title: "United Planet: home, signed in with a new passport, no seats or team yet",
    setup: () => {
      upSignedIn();
      upOverview();
      const me = mockData["upGame.me"] as { stars: unknown; signals: unknown; teams: unknown; invitedCount: number };
      mockData["upGame.me"] = {
        ...me,
        stars: { total: 3, entries: [{ id: 1, amount: 3, label: "Made your passport", createdAt: "2026-12-17T10:00:00Z" }] },
        signals: [],
        teams: [],
        invitedCount: 0,
      };
    },
    render: () => <UpStory path="/"><UpHome /></UpStory>,
  },
  "up-quest": {
    title: "United Planet: Nutritious Food Quest, signed in, with a team and its first Council Members",
    setup: () => { upSignedIn(); upOverview(); upCouncil(null); },
    render: () => <UpStory path="/quests/nutritious-food"><UpQuest slug="nutritious-food" /></UpStory>,
  },
  "up-quest-not-joined": {
    title: "United Planet: a Quest's page, signed in and not joined yet",
    setup: () => { upSignedIn(); (mockData["upGame.me"] as { quests: unknown[] }).quests = []; upOverview(); upCouncil(null); },
    render: () => <UpStory path="/quests/nutritious-food"><UpQuest slug="nutritious-food" /></UpStory>,
  },
  "up-quest-empty": {
    title: "United Planet: a Quest with no Upgrades and nobody on its Council yet",
    setup: () => { upSignedOut(); upOverview(); upNoCouncil(); },
    render: () => <UpStory path="/quests/gender-harmony"><UpQuest slug="gender-harmony" /></UpStory>,
  },
  "up-quest-first": {
    title: "United Planet: a Quest with sample Upgrades and no team yet, as every live Quest stood on 2026-12-22",
    setup: () => {
      upSignedOut();
      upOverview();
      mockData["upGame.overview"] = { upgrades: UP_UPGRADES.map((u) => ({ ...u, status: "sample", teams: 0, signals: 0, waiting: 0, seats: [] })), gaians: 2, teams: 0, questJoins: {} };
      upNoCouncil();
    },
    render: () => <UpStory path="/quests/nutritious-food"><UpQuest slug="nutritious-food" /></UpStory>,
  },
  "up-quest-failed": {
    title: "United Planet: a Quest whose missions and Council didn't load",
    setup: () => {
      upSignedOut();
      mockData["upGame.overview.error"] = true;
      mockData["upCouncil.council.error"] = true;
    },
    render: () => <UpStory path="/quests/nutritious-food"><UpQuest slug="nutritious-food" /></UpStory>,
  },
  "up-quest-loading": {
    title: "United Planet: a Quest before its Upgrades arrive, as the server draws it",
    setup: () => { upSignedOut(); },
    render: () => <UpStory path="/quests/nutritious-food"><UpQuestView quest={getUpQuest("nutritious-food")!} upgrades={null} /></UpStory>,
  },
  "up-quests": {
    title: "United Planet: the 16 Quests",
    setup: () => { upSignedOut(); upOverview(); },
    render: () => <UpStory path="/quests"><UpQuests /></UpStory>,
  },
  "up-upgrade": {
    title: "United Planet: one Upgrade, signed in and signalled",
    setup: () => {
      upSignedIn();
      upOverview();
      mockData["upGame.upgrade"] = { upgrade: UP_UPGRADES[4], mine: { note: "Three days a week, and a network of village schools", teamId: null }, sources: [{ id: 1, game: { title: "Mindful Happiness", place: "Bhutan" }, speaker: "Amara Okafor", quote: "Every school in the valley bought its food from farms a day's drive away.", startSec: 3734, clipUrl: "https://share.descript.com/view/example" }] };
    },
    render: () => <UpStory path={`/upgrades/${UP_UPGRADES[4].slug}`}><UpUpgrade slug={UP_UPGRADES[4].slug} /></UpStory>,
  },
  "up-passport": {
    title: "United Planet: passport with a team, Stars and a personal link",
    setup: () => { upSignedIn(); upOverview(); upRecord(); mockData["bioregions.list"] = UP_BIOREGIONS; mockData["upCouncil.games.list"] = UP_PAST_GAMES; },
    render: () => <UpStory path="/passport"><UpPassport /></UpStory>,
  },
  "up-passport-signed-out": {
    title: "United Planet: passport, signed out",
    setup: () => { upSignedOut(); upOverview(); },
    render: () => <UpStory path="/passport"><UpPassport /></UpStory>,
  },
  "up-how-it-works": {
    title: "United Planet: how the game works",
    setup: () => { upSignedOut(); upOverview(); },
    render: () => <UpStory path="/how-it-works"><UpHowItWorks /></UpStory>,
  },
  "up-invite": {
    title: "United Planet: a personal invitation, signed out",
    setup: () => {
      upSignedOut();
      mockData["upGame.invitation"] = {
        name: "Tashi Dorji",
        league: "air",
        gamesPlayed: "Bhutan 2025",
        personalNote: "Your words on Air Day in Punakha are in three of our Upgrades. We'd love you in the Societal Thriving Quest.",
        accepted: false,
        fromName: "Lucian",
      };
    },
    render: () => <UpStory path="/invite/Zk1pQ8wLr4sT6vY2nB0cXe9h"><UpInvite token="Zk1pQ8wLr4sT6vY2nB0cXe9h" /></UpStory>,
  },
  "up-curate": {
    title: "United Planet: curator tools, Upgrades tab",
    setup: () => {
      upSignedIn({ curator: true });
      upOverview();
      mockData["upGame.curate.dashboard"] = {
        isAdmin: true,
        upgrades: UP_UPGRADES,
        invitations: [
          { id: 2, name: "Tashi Dorji", email: "tashi@example.org", league: "air", gamesPlayed: "Bhutan 2025", personalNote: null, status: "draft", token: null, createdByName: "Lucian", approvedByName: null, createdAt: "2026-12-15T10:00:00Z" },
          { id: 1, name: "Amara Okafor", email: null, league: "fire", gamesPlayed: null, personalNote: null, status: "approved", token: "Qm8rT2vXk9pL4sW1nB7cY0eA", createdByName: "Lucian", approvedByName: "Rye", createdAt: "2026-12-14T10:00:00Z" },
        ],
        curators: [{ userId: 9, name: "Lucian Tarnowski", email: "lucian@example.org" }],
      };
    },
    render: () => <UpStory path="/curate"><UpCurate /></UpStory>,
  },
  "up-words": {
    title: "United Planet: the Words tab, as an editor, with one piece open and one piece's versions",
    setup: () => {
      upSignedIn();
      mockData["upGame.me"] = { ...(mockData["upGame.me"] as object), isCurator: false, canEditWords: true };
      upWordsEditing();
      mockData["upWords.save.result"] = { ok: false, now: { words: "Food that feeds the whole web of life.", by: "Nila", at: "2027-01-06T08:00:00Z" } };
    },
    render: () => <UpStory path="/curate"><UpCurate /></UpStory>,
  },
  "up-words-leagues": {
    title: "United Planet: the Words tab, Leagues, with a search",
    setup: () => { upSignedIn(); upWordsEditing(); },
    render: () => <UpStory path="/curate"><section className="up-hero"><div className="up-wrap"><UpCurateWords /></div></section></UpStory>,
  },
  "up-words-empty": {
    title: "United Planet: the Words tab before anyone has changed a word",
    setup: () => { upSignedIn(); upWordsEditing(); mockData["upWords.editing"] = { ...(mockData["upWords.editing"] as object), current: [], recent: [] }; },
    render: () => <UpStory path="/curate"><section className="up-hero"><div className="up-wrap"><UpCurateWords /></div></section></UpStory>,
  },
  "up-words-money": {
    title: "United Planet: the Words tab, words held back for reading as a promise about money",
    setup: () => { upSignedIn(); upWordsEditing(); mockData["upWords.save.result"] = { ok: false, claim: "expected returns", canSave: false }; },
    render: () => <UpStory path="/curate"><section className="up-hero"><div className="up-wrap"><UpCurateWords /></div></section></UpStory>,
  },
  "up-words-versions": {
    title: "United Planet: one opening's versions, as an admin about to erase one",
    setup: () => { upSignedIn({ curator: true }); upWordsEditing({ isAdmin: true }); },
    render: () => <UpStory path="/curate"><section className="up-hero"><div className="up-wrap"><UpCurateWords /></div></section></UpStory>,
  },
  "up-words-retired": {
    title: "United Planet: a retired Upgrade's words, as an admin, who may only erase from its history",
    setup: () => {
      upSignedIn({ curator: true });
      upWordsEditing({ isAdmin: true });
      const editing = mockData["upWords.editing"] as { upgrades: { status: string }[] };
      mockData["upWords.editing"] = { ...editing, upgrades: editing.upgrades.slice(0, 2).map((u, i) => (i === 0 ? { ...u, status: "retired" } : u)) };
    },
    render: () => <UpStory path="/curate"><section className="up-hero"><div className="up-wrap"><UpCurateWords /></div></section></UpStory>,
  },
  "up-words-latest": {
    title: "United Planet: the Words tab's latest changes, as an admin",
    setup: () => { upSignedIn({ curator: true }); upWordsEditing({ isAdmin: true }); },
    render: () => <UpStory path="/curate"><section className="up-hero"><div className="up-wrap"><UpCurateWords /></div></section></UpStory>,
  },
  "up-quest-own-words": {
    title: "United Planet: a Quest that opens on an editor's words, with no label",
    setup: () => { upSignedOut(); upOverview(); upNoCouncil(); },
    render: () => <UpStory path="/quests/gender-harmony"><UpWordsProvider value={{ "quest.gender-harmony.opening": "We found our balance. Every circle that held power held it in both hands, the feminine and the masculine, and children grew up thinking it had always been so." }}><UpQuest slug="gender-harmony" /></UpWordsProvider></UpStory>,
  },
  "up-quest-longest-words": {
    title: "United Planet: a Quest's page with an editor's words as long as they can be",
    setup: () => { upSignedOut(); upOverview(); upCouncil(null); },
    render: () => <UpStory path="/quests/nutritious-food"><UpWordsProvider value={UP_LONGEST_WORDS}><UpQuest slug="nutritious-food" /></UpWordsProvider></UpStory>,
  },
  "up-quests-longest-words": {
    title: "United Planet: the 16 Quests with every line as long as it can be",
    setup: () => { upSignedOut(); upOverview(); },
    render: () => <UpStory path="/quests"><UpWordsProvider value={UP_LONGEST_WORDS}><UpQuests /></UpWordsProvider></UpStory>,
  },
  "up-league-longest-words": {
    title: "United Planet: a League's page with every line as long as it can be",
    setup: () => { upSignedOut(); upOverview(); },
    render: () => <UpStory path="/leagues/air"><UpWordsProvider value={UP_LONGEST_WORDS}><UpLeague league="air" /></UpWordsProvider></UpStory>,
  },
  "up-home-longest-words": {
    title: "United Planet: the home page, and the footer, with every piece as long as it can be",
    setup: () => { upSignedOut(); upOverview(); },
    render: () => <UpWordsProvider value={UP_LONGEST_WORDS}><UpStory path="/"><UpHome /></UpStory></UpWordsProvider>,
  },
  "up-how-longest-words": {
    title: "United Planet: how the game works, with every piece as long as it can be",
    setup: () => { upSignedOut(); upOverview(); },
    render: () => <UpStory path="/how-it-works"><UpWordsProvider value={UP_LONGEST_WORDS}><UpHowItWorks /></UpWordsProvider></UpStory>,
  },
  "up-games": {
    title: "United Planet: the twelve games of 2027",
    setup: () => { upSignedOut(); upOverview(); },
    render: () => <UpStory path="/games"><UpGames /></UpStory>,
  },
  "up-games-longest-words": {
    title: "United Planet: the games, with every piece as long as it can be",
    setup: () => { upSignedOut(); upOverview(); },
    render: () => <UpStory path="/games"><UpWordsProvider value={UP_LONGEST_WORDS}><UpGames /></UpWordsProvider></UpStory>,
  },
  "up-embassies": {
    title: "United Planet: the Embassies",
    setup: () => { upSignedOut(); upOverview(); },
    render: () => <UpStory path="/embassies"><UpEmbassies /></UpStory>,
  },
  "up-embassies-longest-words": {
    title: "United Planet: the Embassies, with every piece as long as it can be",
    setup: () => { upSignedOut(); upOverview(); },
    render: () => <UpStory path="/embassies"><UpWordsProvider value={UP_LONGEST_WORDS}><UpEmbassies /></UpWordsProvider></UpStory>,
  },
  "up-passport-longest-words": {
    title: "United Planet: a passport, with every piece as long as it can be",
    setup: () => { upSignedIn(); upOverview(); upRecord(); mockData["bioregions.list"] = UP_BIOREGIONS; mockData["upCouncil.games.list"] = UP_PAST_GAMES; },
    render: () => <UpStory path="/passport"><UpWordsProvider value={UP_LONGEST_WORDS}><UpPassport /></UpWordsProvider></UpStory>,
  },
  "up-edit-offered": {
    title: "United Planet: a page an editor can edit, before they start",
    setup: () => upEditing(),
    render: () => <UpEditStory path="/embassies"><UpEmbassies /></UpEditStory>,
  },
  "up-edit-page": {
    title: "United Planet: an admin editing a page, with every piece outlined",
    setup: () => upEditing({ on: true, isAdmin: true }),
    render: () => <UpEditStory path="/how-it-works"><UpHowItWorks /></UpEditStory>,
  },
  "up-edit-quest": {
    title: "United Planet: an editor editing a Quest's page",
    setup: () => { upEditing({ on: true }); upNoCouncil(); },
    render: () => <UpEditStory path="/quests/nutritious-food"><UpQuest slug="nutritious-food" /></UpEditStory>,
  },
  "up-edit-piece": {
    title: "United Planet: one piece of a page being written, with its versions, and the page showing it",
    setup: () => { upEditing({ on: true }); upNoCouncil(); },
    render: () => <UpEditStory path="/quests/nutritious-food"><UpQuest slug="nutritious-food" /></UpEditStory>,
  },
  "up-edit-held": {
    title: "United Planet: an editor's words held back for naming Stars",
    setup: () => { upEditing({ on: true }); mockData["upWords.save.result"] = { ok: false, claim: "Stars", subject: true, canSave: false }; },
    render: () => <UpEditStory path="/embassies"><UpEmbassies /></UpEditStory>,
  },
  "up-edit-list": {
    title: "United Planet: every piece of a page in a list, for a keyboard",
    setup: () => upEditing({ on: true }),
    render: () => <UpEditStory path="/games"><UpGames /></UpEditStory>,
  },
  "up-edit-latest": {
    title: "United Planet: the latest changes, over a page, as an admin",
    setup: () => upEditing({ on: true, isAdmin: true }),
    render: () => <UpEditStory path="/embassies"><UpEmbassies /></UpEditStory>,
  },
  "up-words-pages": {
    title: "United Planet: the Words tab, the pages",
    setup: () => { upSignedIn(); upWordsEditing(); },
    render: () => <UpStory path="/curate"><section className="up-hero"><div className="up-wrap"><UpCurateWords /></div></section></UpStory>,
  },
  "up-council": {
    title: "United Planet: a Quest's Council, signed out",
    setup: () => { upSignedOut(); upCouncil(null); },
    render: () => <UpStory path="/quests/nutritious-food/council"><UpCouncil slug="nutritious-food" /></UpStory>,
  },
  "up-council-empty": {
    title: "United Planet: a Quest's Council before anyone has said yes",
    setup: () => {
      upSignedOut();
      upNoCouncil();
    },
    render: () => <UpStory path="/quests/gender-harmony/council"><UpCouncil slug="gender-harmony" /></UpStory>,
  },
  "up-contributions": {
    title: "United Planet: writing down what you did, on the passport",
    setup: () => { upSignedIn(); upOverview(); upRecord(true); mockData["bioregions.list"] = UP_BIOREGIONS; },
    render: () => <UpStory path="/passport"><MyContributions joined={["nutritious-food", "water-security"]} name="Ana Ribeiro" /></UpStory>,
  },
  "up-contributions-empty": {
    title: "United Planet: a record with nothing in it yet",
    setup: () => { upSignedIn(); upOverview(); mockData["upContributions.mine"] = { entries: [], reviews: false, toConfirm: 0 }; },
    render: () => <UpStory path="/passport"><MyContributions joined={[]} name="" /></UpStory>,
  },
  "up-confirm": {
    title: "United Planet: contributions a Steward can confirm",
    setup: () => { upSignedIn(); upToConfirm("steward"); },
    render: () => <UpStory path="/contributions"><UpConfirm /></UpStory>,
  },
  "up-confirm-back": {
    title: "United Planet: a curator sending a contribution back",
    setup: () => { upSignedIn({ curator: true }); upToConfirm("curator"); },
    render: () => <UpStory path="/contributions"><UpConfirm /></UpStory>,
  },
  "up-confirm-not-yours": {
    title: "United Planet: the confirming page, for someone it isn't for",
    setup: () => { upSignedIn(); mockData["upContributions.waiting"] = null; },
    render: () => <UpStory path="/contributions"><UpConfirm /></UpStory>,
  },
  "up-council-failed": {
    title: "United Planet: a Quest's Council that didn't load",
    setup: () => { upSignedOut(); mockData["upCouncil.council.error"] = true; },
    render: () => <UpStory path="/quests/nutritious-food/council"><UpCouncil slug="nutritious-food" /></UpStory>,
  },
  "up-council-standing": {
    title: "United Planet: a Quest's Council, signed in, putting yourself forward",
    setup: () => { upSignedIn(); upCouncil({ access: null, standing: { name: "Ana Ribeiro", line: "Three days a week, and a network of village schools", status: "waiting" }, backingId: 21, memberId: null }); },
    render: () => <UpStory path="/quests/nutritious-food/council"><UpCouncil slug="nutritious-food" /></UpStory>,
  },
  "up-council-recommend": {
    title: "United Planet: a Quest's Council, signed in, recommending someone",
    setup: () => { upSignedIn(); upCouncil({ access: null, standing: null, backingId: null, memberId: 3 }); },
    render: () => <UpStory path="/quests/nutritious-food/council"><UpCouncil slug="nutritious-food" /></UpStory>,
  },
  "up-council-tools": {
    title: "United Planet: gathering a Council, as its Steward",
    setup: () => {
      upSignedIn();
      upCouncil({ access: "steward", standing: null, backingId: null, memberId: 1 });
      upCouncilManage("steward");
      mockData["upCouncil.manage.renewInvitation.result"] = { path: `/council-invitation#${"x".repeat(43)}` };
    },
    render: () => <UpStory path="/quests/nutritious-food/council"><section className="up-hero"><div className="up-wrap"><UpCouncilTools questSlug="nutritious-food" /></div></section></UpStory>,
  },
  "up-council-invitation": {
    title: "United Planet: a Council invitation, signed in",
    setup: () => {
      upSignedIn();
      upPrivateLink("council");
      mockData["upCouncil.viewInvitation.result"] = {
        questSlug: "nutritious-food", bioregionName: null, name: "Tashi Dorji", kind: "member", councilRole: "storyteller", line: "Tells the story of food in the high valleys", organisation: null,
        personalNote: "You asked the question in Bhutan that nobody has stopped answering.\nWe'd love you in this circle.", fromName: "Kenji",
      };
    },
    render: () => <UpStory path="/council-invitation"><UpCouncilInvitation /></UpStory>,
  },
  "up-council-invitation-closed": {
    title: "United Planet: a Council invitation that isn't open",
    setup: () => { upSignedOut(); sessionStorage.removeItem("up-council-link"); },
    render: () => <UpStory path="/council-invitation"><UpCouncilInvitation /></UpStory>,
  },
  "up-partner": {
    title: "United Planet: a Quest Partner's private page and letter",
    setup: () => {
      upSignedOut();
      upPrivateLink("partner");
      mockData["upCouncil.partners.view.result"] = {
        questSlug: "regenerative-living", organisation: "Example Homes", currency: "EUR",
        intro: "You build where people already belong. This Quest is looking for a partner who does.",
        lines: [{ label: "An example line", amount: 1200, note: "What it would cover, in a few words" }, { label: "Another example", amount: 34500, note: null }],
        version: "example",
      };
    },
    render: () => <UpStory path="/partner"><UpPartner /></UpStory>,
  },
  "up-curate-councils": {
    title: "United Planet: curator tools, Councils tab",
    setup: () => { upSignedIn({ curator: true }); upCouncil(null); upCouncilManage("curator"); },
    render: () => <UpStory path="/curate"><section className="up-hero"><div className="up-wrap"><CouncilsPanel /></div></section></UpStory>,
  },
  "up-curate-partners": {
    title: "United Planet: curator tools, Partners tab",
    setup: () => {
      upSignedIn({ curator: true });
      mockData["upCouncil.partners.list"] = [
        {
          id: 2, questSlug: "regenerative-living", organisation: "Example Homes", intro: null, currency: "EUR", status: "open", linkEndsAt: "2027-02-20T10:00:00Z",
          lines: [{ label: "An example line", amount: 1200, note: null }],
          letters: [{ id: 1, signerName: "Lena Vogel", signerRole: "Director", signerEmail: "lena@example.org", interests: ["council", "game"], message: "We'd like to talk in January.", createdAt: "2026-12-21T10:00:00Z" }],
        },
        { id: 1, questSlug: "nutritious-food", organisation: "Example Foods", intro: null, currency: "USD", status: "draft", linkEndsAt: null, lines: [], letters: [] },
      ];
    },
    render: () => <UpStory path="/curate"><section className="up-hero"><div className="up-wrap"><PartnersPanel /></div></section></UpStory>,
  },
  "up-curate-games": {
    title: "United Planet: curator tools, Past games tab",
    setup: () => { upSignedIn({ curator: true }); mockData["upCouncil.games.list"] = UP_PAST_GAMES; },
    render: () => <UpStory path="/curate"><section className="up-hero"><div className="up-wrap"><GamesPanel /></div></section></UpStory>,
  },
  "up-curate-archive": {
    title: "United Planet: curator tools, Archive tab, with proposals to look at",
    setup: () => {
      upSignedIn({ curator: true });
      mockData["upCouncil.games.list"] = UP_PAST_GAMES;
      mockData["upArchive.transcripts"] = {
        canRead: true,
        transcripts: [
          { id: 7, title: "Earth Day, afternoon", gameTitle: "Mindful Happiness", partCount: 6, partsLeft: 2, waiting: 1, approved: 1, createdAt: "2026-12-21T10:00:00Z" },
          { id: 6, title: "Water Day, morning", gameTitle: null, partCount: 3, partsLeft: 3, waiting: 0, approved: 0, createdAt: "2026-12-20T10:00:00Z" },
        ],
        credits: [{ id: 2, slug: UP_UPGRADES[0].slug, title: UP_UPGRADES[0].title, quote: "Nobody had to ask twice for clean water.", speaker: "Tashi Dorji", startSec: 61, clipUrl: null, showSpeaker: true, showQuote: true }],
      };
      mockData["upArchive.review"] = {
        recordingUrl: "https://share.descript.com/view/example",
        waiting: [{ id: 11, title: "School meals came from nearby farms", story: "Schools bought from farms within a day's drive, and children ate food grown nearby.", questSlugs: ["nutritious-food"], quote: "Every school in the valley bought its food from farms a day's drive away.", speaker: "Amara Okafor", startSec: 3734 }],
        approved: [{ id: 3, slug: UP_UPGRADES[1].slug, title: UP_UPGRADES[1].title, quote: "And the farmers knew every child by name.", speaker: "Kenji Sato", startSec: 134, clipUrl: null, showSpeaker: false, showQuote: true }],
      };
    },
    render: () => <UpStory path="/curate"><section className="up-hero"><div className="up-wrap"><UpCurateArchive /></div></section></UpStory>,
  },
  "up-signin-dialog": {
    title: "United Planet: the sign-in dialog, open (renders in a portal)",
    setup: () => { upSignedOut(); upOverview(); },
    render: () => <UpStory path="/"><UpOpenSignIn /><UpHome /></UpStory>,
  },

  /** /sign-in after a sign-in that didn't finish: one story per sentence. */
  "sign-in-expired": {
    title: "/sign-in: the sign-in ran out of time",
    setup: signInAt({ problem: "expired", returnTo: SIGN_IN_PLACE }),
    render: () => <SignIn />,
  },
  "sign-in-link": {
    title: "/sign-in: an email link that no longer opens, with no place to keep",
    setup: signInAt({ problem: "link" }),
    render: () => <SignIn />,
  },
  "sign-in-busy": {
    title: "/sign-in: too many tries at once",
    setup: signInAt({ problem: "busy", returnTo: SIGN_IN_PLACE }),
    render: () => <SignIn />,
  },
  "sign-in-trouble": {
    title: "/sign-in: trouble on our side, and any code the page doesn't know",
    setup: signInAt({ problem: "not-a-code", returnTo: SIGN_IN_PLACE }),
    render: () => <SignIn />,
  },
  "sign-in-cancelled": {
    title: "/sign-in: they pressed Cancel, so the choices again",
    setup: signInAt({ problem: "cancelled", returnTo: SIGN_IN_PLACE }),
    render: () => <SignIn />,
  },
  "sign-in-up": {
    title: "/sign-in: a sign-in that began on United Planet",
    setup: signInAt({ problem: "expired", returnTo: "/up/passport?for=0123456789abcdef01234567" }),
    render: () => <SignIn />,
  },
  "sign-in-closed": {
    title: "/sign-in: the words stay on the page when the dialog is closed",
    setup: signInAt({ problem: "busy", returnTo: SIGN_IN_PLACE }),
    render: () => <CloseDialogOnce><SignIn /></CloseDialogOnce>,
  },
  /** /messages: a conversation with somebody they muted, links, a deleted message and a long word. */
  "messages-thread": {
    title: "/messages: a conversation, with somebody they muted",
    theme: "dark",
    setup: () => inConversation(true),
    render: () => <div className="-m-6"><Toaster /><Messages /></div>,
  },
  // The next two are opened by a step in audit.mjs.
  "messages-search": {
    title: "/messages: words found in the messages",
    theme: "dark",
    setup: () => {
      inConversation(false);
      mockData["messages.messages.search"] = [{ messageId: 5, conversationId: 7, senderName: "Lena Brandt", snippet: "Q&A on Saturday, and love the jars <3", createdAt: new Date(Date.UTC(2026, 11, 22, 16)) }];
    },
    render: () => <div className="-m-6"><Messages /></div>,
  },
  "messages-menu": {
    title: "/messages: the menu of a conversation",
    theme: "dark",
    setup: () => inConversation(false),
    render: () => <div className="-m-6"><Messages /></div>,
  },
  "messages-not-loaded": {
    title: "/messages: neither the list nor the conversation loaded",
    theme: "dark",
    setup: () => {
      inConversation(false);
      mockData["messages.conversations.list.error"] = true;
      mockData["messages.messages.list.error"] = true;
    },
    render: () => <div className="-m-6"><Messages /></div>,
  },
  "messages-signed-out": {
    title: "/messages, signed out: the way to sign in",
    theme: "dark",
    setup: () => { mockData["auth.me"] = null; },
    render: () => <div className="-m-6"><Messages /></div>,
  },
  "apply-status-not-loaded": {
    title: "/apply/status when the application did not load",
    theme: "dark",
    setup: () => { mockData["auth.me"] = SIGNED_IN; mockData["applications.myApplications.error"] = true; },
    render: () => <div className="-m-6"><ApplyStatus /></div>,
  },
  "admin-moderation": {
    title: "Admin, Forum Moderation: reports about a thread, a reply and a person",
    theme: "light",
    setup: () => {
      mockData["auth.me"] = { id: 2, name: "Rye", email: "rye@example.org", role: "admin" };
      const report = (id: number, more: object) => ({ id, reporterId: 1, reporterName: "Ana Ribeiro", postId: null, replyId: null, reason: "other", details: null, severity: "soft", status: "pending", createdAt: new Date(Date.UTC(2026, 11, 22, 16, id)), ...more });
      mockData["moderation.reports"] = [
        report(1, { postId: 4, details: "Is this in the right topic?" }),
        report(2, { reason: "harassment", severity: "hard", details: "About Lena Brandt (user ID 9004), in private messages. They won't stop writing after I asked them to." }),
        report(3, { postId: 4, replyId: 12, reason: "misinformation", status: "dismissed" }),
      ];
      mockData["moderation.moderators.error"] = true;
    },
    render: () => <AdminModeration />,
  },
  "quest-map": {
    title: "/quest: the map of the first quests, two of them done",
    theme: "dark",
    render: () => <QuestArcMap completedQuestIds={["quest-0", "quest-1"]} onSelectQuest={() => {}} />,
  },
  "quest-window": {
    title: "/quest: the first quest's window",
    theme: "dark",
    render: () => <QuestDetailModal quest={questDetailsData["quest-0"]!} isOpen onClose={() => {}} />,
  },
  "profile-settings": {
    title: "/profile, Settings: the form and the focus areas",
    theme: "dark",
    setup: () => {
      mockData["auth.me"] = SIGNED_IN;
      mockData["userProfiles.getMe"] = { displayName: "Ana Ribeiro", bio: JSON.stringify({ role: "Seed keeper", soul: "What the soil remembers.", desires: "", gifts: "" }), location: "Coimbra, Portugal", website: "https://seedcommons.example", questInterests: "Food, beekeeping, Water Systems", path: "player" };
      mockData["playerProfiles.getFocusAreas"] = ["water-systems"];
    },
    render: () => <ProfileGround><div className="glass-panel rounded-xl p-6"><ProfileEditForm /></div><FocusAreaPicker /></ProfileGround>,
  },
  "messages-report": {
    title: "/messages: reporting the other person",
    theme: "dark",
    setup: () => { mockData["auth.me"] = SIGNED_IN; },
    render: () => <ConversationReport conversationId={7} name="Lena Brandt" onClose={() => {}} />,
  },

  // The phone's Home menu: its cross and Sign In lay under the crest (2026-12-23).
  "home-menu": {
    title: "The Home menu on a phone, for a visitor",
    theme: "dark",
    setup: () => { mockData["auth.me"] = null; },
    render: () => <AudioProvider><ReGenGuideProvider><MobileMoreMenu open onClose={() => {}} /></ReGenGuideProvider></AudioProvider>,
  },
  "home-menu-member": {
    title: "The Home menu on a phone, signed in",
    theme: "dark",
    setup: () => { mockData["auth.me"] = SIGNED_IN; },
    render: () => <AudioProvider><ReGenGuideProvider><MobileMoreMenu open onClose={() => {}} /></ReGenGuideProvider></AudioProvider>,
  },
  // auth.me gave no answer: nobody is told to sign in, and a button asks again (2027-01-01).
  "home-menu-no-answer": {
    title: "The Home menu on a phone, when nobody knows who is there",
    theme: "dark",
    setup: () => { mockData["auth.me.error"] = true; },
    render: () => <AudioProvider><ReGenGuideProvider><MobileMoreMenu open onClose={() => {}} /></ReGenGuideProvider></AudioProvider>,
  },
  "header-no-answer": {
    title: "The header, when nobody knows who is there",
    theme: "dark",
    setup: () => { mockData["auth.me.error"] = true; },
    render: () => <LanguageProvider><AudioProvider><div className="relative min-h-[420px]"><Navigation /></div></AudioProvider></LanguageProvider>,
  },
  "messages-refused": {
    title: "/messages: Message pressed beside somebody who muted them",
    theme: "dark",
    setup: () => {
      mockData["auth.me"] = SIGNED_IN;
      window.history.replaceState({}, "", `${window.location.search}&userId=9004`);
      mockData["messages.conversations.getOrCreate.refuses"] = "This person isn't taking messages from you.";
    },
    render: () => <div className="-m-6"><Messages /></div>,
  },
  // The design notes of 2026-12-23.
  "profile-character": {
    title: "/profile: no class chosen yet, so the circle holds the member's initials",
    theme: "dark",
    setup: () => { mockData["auth.me"] = SIGNED_IN; mockData["playerProfiles.me"] = { displayName: "Mara Lindqvist", avatarUrl: null, primaryArchetypeKey: null, partyArchetypeKeys: "[]", portraitPresentation: null }; },
    render: () => <ProfileGround><div className="sheet-night rounded-2xl p-4"><ProfileCharacter /></div></ProfileGround>,
  },
  "profile-character-picture": {
    title: "/profile: no class chosen yet, and the member has a picture",
    theme: "dark",
    setup: () => { mockData["auth.me"] = SIGNED_IN; mockData["playerProfiles.me"] = { displayName: "Mara Lindqvist", avatarUrl: "/images/logos/regencivics-logo-dark-transparent-rounded.webp", primaryArchetypeKey: null, partyArchetypeKeys: "[]", portraitPresentation: null }; },
    render: () => <ProfileGround><div className="sheet-night rounded-2xl p-4"><ProfileCharacter /></div></ProfileGround>,
  },
  "email-preferences-not-saved": {
    title: "/email-preferences: a switch that didn't save, back where it was with the reason under it",
    theme: "dark",
    setup: () => {
      window.history.replaceState({}, "", `${window.location.search}&token=a-token-from-a-letter`);
      mockData["newsletter.getPreferences"] = {
        email: "ana@meadow.example", isActive: true, pausedUntil: null,
        topics: { seasonal: true, open_access: true, season2: true, events: true, recordings: false },
      };
      mockData["newsletter.savePreferences.refuses"] = NO_ANSWER_MSG;
    },
    render: () => <div className="-m-6"><EmailPreferences /></div>,
  },
  "apply-not-sent": {
    title: "/apply: an application that didn't go through, with the reason above the button",
    setup: () => {
      window.history.replaceState({}, "", `${window.location.search}&id=42`);
      mockData["auth.me"] = SIGNED_IN;
      mockData["companion.flags"] = { companion: false };
      mockData["applications.myApplications"] = [{ id: 42, status: "draft", projectName: "Quinta do Vale", projectType: "early_stage", location: "Coimbra, Portugal", vision: "A farm that teaches.", updatedAt: "2026-12-22T16:00:00Z" }];
      mockData["tools.options"] = [];
      mockData["tools.projectTools"] = [];
      mockData["applications.submit.refuses"] = NO_ANSWER_MSG;
    },
    render: () => <div className="-m-6"><Apply /></div>,
  },
  "apply-came-together": {
    title: "/apply: begun on the phone too, both long texts in one box, and what became of the other answers",
    setup: () => {
      mockData["auth.me"] = SIGNED_IN;
      mockData["applications.myApplications"] = [];
      mockData["companion.flags"] = { companion: false };
      mockData["applications.create.result"] = { id: 42, status: "draft", projectName: "Quinta do Vale", projectType: "early_stage", location: "Coimbra, Portugal", vision: "A farm that teaches.", updatedAt: "2026-12-22T16:00:00Z" };
      localStorage.setItem("regen_apply_draft", JSON.stringify({ projectName: "Quinta do Vale Ecovillage", location: "Coimbra, Portugal", vision: "A village around an old mill, with a school for growing food.", _savedAt: Date.UTC(2026, 11, 21, 16) }));
    },
    render: () => <div className="-m-6"><Apply /></div>,
  },
  "apply-returning": {
    title: "/apply for a steward who comes back to a saved draft: one line, then the form",
    setup: () => {
      mockData["auth.me"] = SIGNED_IN;
      mockData["applications.myApplications"] = [];
      mockData["companion.flags"] = { companion: false };
      localStorage.setItem("regen_apply_draft", JSON.stringify({ projectName: "Quinta do Vale", location: "Coimbra, Portugal", _savedAt: Date.UTC(2026, 11, 22, 16) }));
    },
    render: () => <div className="-m-6"><Apply /></div>,
  },
  "admin-needs-you": {
    title: "Admin: Needs you today, every line it can show",
    theme: "light",
    setup: () => {
      const all = Object.fromEntries(Object.keys(emptyOperatorPulseCounts()).map((key, i) => [key, i + 1])) as ReturnType<typeof emptyOperatorPulseCounts>;
      mockData["admin.operatorPulse"] = { generatedAt: new Date().toISOString(), items: buildOperatorPulseItems(all), deferred: [] };
      mockData["admin.opsNotifyStatus"] = { emailConfigured: true, telegramConfigured: false, whatsappConfigured: false };
    },
    render: () => <AdminNeedsYou />,
  },
  "admin-voice-rules": {
    title: "Admin: voice rules, inside the admin's frame",
    theme: "light",
    setup: () => {
      mockData["auth.me"] = { id: 2, name: "Rye", email: "rye@example.org", role: "superadmin" };
      mockData["harvest.listRules"] = { rules: [{ id: 1, category: "tone", rule: "Say what the land does before what the project plans.", weight: 3, lastSeen: "2026-12-20T16:00:00.000Z" }] };
    },
    render: () => <div className="-m-6"><AdminVoiceRules /></div>,
  },
  "admin-builders-pool": {
    title: "Admin: the builders' pool before its first statement, inside the admin's frame",
    theme: "light",
    setup: () => {
      mockData["auth.me"] = { id: 2, name: "Rye", email: "rye@example.org", role: "superadmin" };
      mockData["modulePool.adminStatement"] = { statement: null, poolVariable: null };
    },
    render: () => <div className="-m-6"><AdminBuildersPool /></div>,
  },
  "admin-ship": {
    title: "Admin: ReGen Ship, inside the admin's frame",
    theme: "light",
    setup: () => {
      mockData["auth.me"] = { id: 2, name: "Rye", email: "rye@example.org", role: "superadmin" };
      mockData["ship.admin.listBookings"] = [{ id: 3, userId: 7, startDate: "2027-03-01", endDate: "2027-03-08", guests: 2, status: "requested" }];
    },
    render: () => <div className="-m-6"><ShipAdmin /></div>,
  },

  // The next four are finished by a step in audit.mjs: an email typed and sent.
  "sign-in-sent": {
    title: "/sign-in: a new link is on its way, the dialog still open",
    setup: () => { signInAt({ problem: "link", returnTo: SIGN_IN_PLACE })(); emailLinkAnswers("sent"); },
    render: () => <SignIn />,
  },
  "sign-in-on-its-way": {
    title: "/sign-in: a new link is on its way, the dialog closed, a long address",
    setup: () => { signInAt({ problem: "link", returnTo: SIGN_IN_PLACE })(); emailLinkAnswers("sent"); },
    render: () => <SignIn />,
  },
  "sign-in-email-wait": {
    title: "/sign-in: a lot of links asked for from one connection, so how long to wait",
    setup: () => { signInAt({ returnTo: SIGN_IN_PLACE })(); emailLinkAnswers("busy"); },
    render: () => <SignIn />,
  },
  "learn-words-no-scripts": {
    title: "A Learn article without JavaScript: the words the server sends, with a table",
    theme: "dark",
    render: () => <PageWords words={learnArticleWords(getLearnArticle("how-to-start-an-ecovillage")!)} />,
  },
  "up-signin-wait": {
    title: "United Planet: the same wait, in its own sign-in dialog",
    setup: () => { upSignedOut(); upOverview(); emailLinkAnswers("busy"); },
    render: () => <UpStory path="/"><UpOpenSignIn /><UpHome /></UpStory>,
  },
};

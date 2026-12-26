// server/routers.ts, thin orchestrator
// All router implementations live in server/routes/*.ts
import { systemRouter } from "./_core/systemRouter";
import { router } from "./_core/trpc";

import { globalSearchRouter, filesRouter, chatRouter, imagesRouter } from "./routes/global";
import { authRouter, statsRouter, userProfilesRouter } from "./routes/auth";
import { applicationsRouter, applicantsForCampaignRouter, reviewsRouter, orgClaimsRouter } from "./routes/applications";
import { investorInquiriesRouter, generalInquiriesRouter, loiRouter, reviewerEmailsRouter, contactNotesRouter, contactTagsRouter } from "./routes/investors";
import { coopRouter } from "./routes/coop";
import { metricsRouter } from "./routes/metrics";
import { newsletterRouter, videoSuggestionsRouter, emailRouter } from "./routes/newsletter";
import { campaignsRouter, crowdPoolingProjectsRouter, crowdPoolingProposalsRouter, savedContributionsRouter } from "./routes/campaigns";
import { forumRouter, moderationRouter, notificationsRouter, projectJoinRequestsRouter } from "./routes/forum";
import { forumFeedRouter } from "./routes/forumFeed";
import { playerProfilesRouter, playerContributionsRouter, questsRouter, questRouter } from "./routes/players";
import { questCrewsRouter } from "./routes/questCrews";
import { upGameRouter } from "./routes/upGame";
import { upCouncilRouter } from "./routes/upCouncil";
import { upContributionsRouter } from "./routes/upContributions";
import { upArchiveRouter } from "./routes/upArchive";
import { upWordsRouter } from "./routes/upWords";
import { mapLayersRouter } from "./routes/mapLayers";
import { needsOffersRouter } from "./routes/needsOffers";
import { companionMemoryRouter } from "./routes/companionMemory";
import { adminRouter, adminAIRouter, imageStudioRouter, scheduledEmailsRouter, bannersRouter, discoveryRouter } from "./routes/admin";
import { marketplaceRouter, amasRouter, projectConnectionsRouter, communityRouter } from "./routes/community";
import { glossaryRouter, knowledgeMapRouter, translateRouter, customGameInquiriesRouter, blogRouter, rssFeedRouter } from "./routes/knowledge";
import { customGameApplicationsRouter } from "./routes/customGameApplications";
import { allianceApplicationsRouter } from "./routes/allianceApplications";
import { bioregionsRouter, userBioregionsRouter, bloomsRouter } from "./routes/geo";
import { messagesRouter } from "./routes/messages";
import { recordingsRouter } from "./routes/recordings";
import { eventsRouter } from "./routes/events";
import { interopSessionsRouter } from "./routes/interopSessions";
import { interopSheetsRouter } from "./routes/interopSheets";
import { seasonScheduleRouter } from "./routes/seasonSchedule";
import { liveReturnRouter } from "./routes/liveReturn";
import { sessionBoardRouter } from "./routes/sessionBoard";
import { villageOsRouter } from "./routes/villageOs";
import { villageProfileRouter } from "./routes/villageProfile";
import { agreementsRouter } from "./routes/agreements";
import { gratitudeRouter } from "./routes/gratitude";
import { hyphaBridgeRouter } from "./routes/hyphaBridge";
import { governanceForksRouter } from "./routes/governanceForks";
import { modulePoolRouter } from "./routes/modulePool";
import { governanceRouter } from "./routes/governance";
import { assemblyRouter } from "./routes/assembly";
import { walletRouter } from "./routes/wallet";
import { govProposalsRouter } from "./routes/govProposals";
import { govBioregionRouter } from "./routes/govBioregion";
import { featuresRouter } from "./routes/features";
import { sharingRouter } from "./routes/sharing";
import { gameRouter } from "./routes/game";
import { batchJobsRouter } from "./routes/batchJobs";
import { activityFeedRouter } from "./routes/activityFeed";
import { proposalsRouter } from "./routes/proposals";
import { localFoodRouter } from "./routes/localFood";
import { economicSuggestionsRouter } from "./routes/economicSuggestions";
import { orgRatingsRouter } from "./routes/orgRatings";
import { seedsClaimsRouter } from "./routes/seedsClaims";
import { toolsRouter } from "./routes/tools";
import { playsRouter } from "./routes/plays";
import { songsRouter } from "./routes/songs";
import { claimsRouter } from "./routes/claims";
import { playerPathsRouter } from "./routes/playerPaths";
import { analyticsRouter } from "./routes/analytics";
import { adminActionsRouter } from "./routes/adminActions";
import { adminAutomationsRouter } from "./routes/adminAutomations";
import { adminFundingRouter } from "./routes/adminFunding";
import { roleHoldersRouter } from "./routes/roleHolders";
import { rolesRouter } from "./routes/roles";
import { bountiesRouter } from "./routes/bounties";
import { churchRolesRouter } from "./routes/churchRoles";
import { churchDonationsRouter } from "./routes/churchDonations";
import { elderChatRouter } from "./routes/elderChat";
import { shipRouter } from "./routes/ship";
import { companionRouter } from "./routes/companion";
import { guideRouter } from "./routes/guide";
import { quickNotesRouter } from "./routes/quick-notes";
import { harvestRouter } from "./routes/harvest";
import { outboundRouter } from "./routes/outbound";
import { projectsRouter } from "./routes/projects";
import { offerStatusRouter } from "./routes/offerStatus";
import { brainRouter } from "./routes/brain";
import { callIntelligenceRouter } from "./routes/callIntelligence";
import { videoTutorRouter } from "./routes/videoTutor";
import { metaRouter } from "./routes/meta";

export const appRouter = router({
  // if you need to use socket.io, read and register route in server/_core/index.ts, all api should start with '/api/' so that the gateway can route correctly
  system: systemRouter,
  // The hub contract version a village reads once per sync. docs/CROWDPOOL_HUB_CONTRACT.md section 10.
  meta: metaRouter,

  // Global
  globalSearch: globalSearchRouter,
  files: filesRouter,
  images: imagesRouter,
  chat: chatRouter,

  // Auth / User
  auth: authRouter,
  stats: statsRouter,
  userProfiles: userProfilesRouter,
  analytics: analyticsRouter,

  // Applications
  applications: applicationsRouter,
  applicantsForCampaign: applicantsForCampaignRouter,
  reviews: reviewsRouter,
  orgClaims: orgClaimsRouter,

  // Investors
  investorInquiries: investorInquiriesRouter,
  generalInquiries: generalInquiriesRouter,
  loi: loiRouter,
  // The member-owned cooperative treasury in formation: interest here (no amounts);
  // letters of intent with an amount go through loi.submit (ADR-78)
  coop: coopRouter,
  reviewerEmails: reviewerEmailsRouter,
  contactNotes: contactNotesRouter,
  contactTags: contactTagsRouter,

  // Newsletter
  newsletter: newsletterRouter,
  videoSuggestions: videoSuggestionsRouter,
  email: emailRouter,

  // Campaigns / Crowd Pooling
  campaigns: campaignsRouter,
  crowdPoolingProjects: crowdPoolingProjectsRouter,
  crowdPoolingProposals: crowdPoolingProposalsRouter,
  savedContributions: savedContributionsRouter,
  // The public project page (/project/:key) and its steward tools.
  projects: projectsRouter,
  // The private offer status link (/offer#<token>) for people who offered
  // without an account: public, rate-limited, token-scoped mutations.
  offerStatus: offerStatusRouter,

  // Forum / Moderation
  forum: forumRouter,
  forumFeed: forumFeedRouter,
  moderation: moderationRouter,
  notifications: notificationsRouter,
  projectJoinRequests: projectJoinRequestsRouter,

  // Players / Quests
  playerProfiles: playerProfilesRouter,
  playerContributions: playerContributionsRouter,
  playerPaths: playerPathsRouter,
  quests: questsRouter,
  quest: questRouter,
  questCrews: questCrewsRouter,
  // United Planet (UP Games) module at up.regencivics.earth (ADR-81).
  upGame: upGameRouter,
  upCouncil: upCouncilRouter,
  upContributions: upContributionsRouter,
  upArchive: upArchiveRouter,
  upWords: upWordsRouter,
  mapLayers: mapLayersRouter,
  needsOffers: needsOffersRouter,
  companionMemory: companionMemoryRouter,

  // Admin
  admin: adminRouter,
  adminAI: adminAIRouter,
  adminActions: adminActionsRouter,
  adminAutomations: adminAutomationsRouter,
  adminFunding: adminFundingRouter,
  // Canonical numbers (admin editor + the one public read), funding engine Phase 0
  metrics: metricsRouter,

  // Movement Coordination Engine + Bounty Engine
  roleHolders: roleHoldersRouter,
  roles: rolesRouter,
  bounties: bountiesRouter,
  imageStudio: imageStudioRouter,
  scheduledEmails: scheduledEmailsRouter,
  banners: bannersRouter,
  discovery: discoveryRouter,

  // Community
  marketplace: marketplaceRouter,
  amas: amasRouter,
  projectConnections: projectConnectionsRouter,
  community: communityRouter,

  // Knowledge
  glossary: glossaryRouter,
  knowledgeMap: knowledgeMapRouter,
  translate: translateRouter,
  customGameInquiries: customGameInquiriesRouter,
  customGameApplications: customGameApplicationsRouter,
  allianceApplications: allianceApplicationsRouter,
  blog: blogRouter,
  rssFeed: rssFeedRouter,

  // Geo
  bioregions: bioregionsRouter,
  userBioregions: userBioregionsRouter,
  blooms: bloomsRouter,

  // Direct Messaging
  messages: messagesRouter,

  // Recordings (Riverside.fm)
  recordings: recordingsRouter,

  // Interoperability Circle (weekly tools working group)
  interopSessions: interopSessionsRouter,
  interopSheets: interopSheetsRouter,

  // Season Schedule: the land projects' vote on each Season's weekly time
  seasonSchedule: seasonScheduleRouter,
  liveReturn: liveReturnRouter,

  // Session boards: the live board for each weekly Season episode (ADR-68)
  sessionBoard: sessionBoardRouter,

  // Get your Village OS: the offer's switches, hosting requests and the admin queue (ADR-69)
  villageOs: villageOsRouter,

  // Village profiles: each land project's Village OS 1.0, gathered from every page and board (ADR-77)
  villageProfile: villageProfileRouter,

  // Events + per-event reminders
  events: eventsRouter,

  // Community Agreements
  agreements: agreementsRouter,

  // Gratitude (forum + command palette surface)
  gratitude: gratitudeRouter,

  // Hypha Bridge (every ReGen Civics -> Hypha handoff goes through here)
  hyphaBridge: hyphaBridgeRouter,

  // Governance fork relay roster (ADR-46: the hub relays on-chain outcomes
  // to registered village-platform forks)
  governanceForks: governanceForksRouter,

  // The $ReGen builders' pool (ADR-50: free third-party modules are paid from
  // a pool each lunar cycle; the hub writes a statement, a human executes it)
  modulePool: modulePoolRouter,

  // Governance pipeline (Stage 1: forum readiness + promotion patterns)
  governance: governanceRouter,
  assembly: assemblyRouter,

  // Wallet on-chain balance reads
  wallet: walletRouter,

  // Gov App: proposal lifecycle (Sprint 2)
  govProposals: govProposalsRouter,

  // Gov App: bioregion health + doughnut economics (Sprint 3)
  govBioregion: govBioregionRouter,

  // Feature Suggestions
  features: featuresRouter,

  // Sharing + Referrals
  sharing: sharingRouter,

  // Game System
  game: gameRouter,
  batchJobs: batchJobsRouter,
  activityFeed: activityFeedRouter,
  proposals: proposalsRouter,
  localFood: localFoodRouter,
  economicSuggestions: economicSuggestionsRouter,
  orgRatings: orgRatingsRouter,

  // SEEDS Token Claims
  seedsClaims: seedsClaimsRouter,

  // Tools Library
  tools: toolsRouter,

  // Hymn Book community song submissions
  songs: songsRouter,

  // Plays (community culture franchise packages)
  plays: playsRouter,

  // Sprint 7: Historical Contributions Claims
  claims: claimsRouter,

  // Church of the Regenerative Earth (CORE): Steward roles + payment rights
  churchRoles: churchRolesRouter,
  // CORE: donations (Stripe checkout), payout ledger, reconciliation
  churchDonations: churchDonationsRouter,
  // CORE: Ask Anastasia elder chat (retrieval-grounded)
  elderChat: elderChatRouter,
  // CORE: The ReGen Ship (bookings, treasure map, quest, concierge, fleet).
  // The physical manifest (ex-shipManifest) is now merged into ship.inventory.* as a nested tree.
  ship: shipRouter,
  companion: companionRouter,
  guide: guideRouter,
  // Video Tutor: context-aware Q&A over any YouTube video on the site
  videoTutor: videoTutorRouter,

  // The Harvest (Phase 1): Rye's private capture inbox, owner-gated
  quickNotes: quickNotesRouter,
  // The Harvest (Phase 2): the feed, Develop, provenance, owner-gated
  harvest: harvestRouter,
  outbound: outboundRouter,
  brain: brainRouter,
  // Call intelligence (Stage 7): team ops suggestions from community calls
  callIntelligence: callIntelligenceRouter,
});

export type AppRouter = typeof appRouter;
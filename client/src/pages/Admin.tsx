import { useState, useEffect, lazy, Suspense } from "react";
import { PieceBoundary } from "@/components/PieceBoundary";
import SEO from "@/components/SEO";
import { AdminAIAssistant, type AdminAIAction } from "@/components/AdminAIAssistant";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { DidNotLoad, honest } from "@/components/DidNotLoad";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";
import { AdminOverviewTab } from "@/components/admin/AdminOverviewTab";
import { AdminChrome } from "@/components/admin/AdminChrome";
import { AdminApplicationsSection } from "@/components/admin/AdminApplicationsSection";
import { AdminNotificationCenter } from "@/components/admin/AdminNotificationCenter";
import { AdminCitizenshipTiers } from "@/components/admin/AdminCitizenshipTiers";
import { EmailHistoryPanel } from "@/components/admin/EmailHistoryPanel";
import { AdminInquiriesHub } from "@/components/admin/AdminInquiriesHub";
import { ContactNotesPanel, ContactTagsPanel, ReminderPanel, AssigneeSelect } from "@/components/admin/AdminContactPanels";
import { InquirySection } from "@/components/admin/AdminInquirySection";
import { AdminPlayersTab } from "@/components/admin/AdminPlayersTab";
import { AdminCustomGameWaitlist, AdminCustomGameApplications } from "@/components/admin/AdminCustomGamesPanels";
import { AdminAuthGate } from "@/components/admin/AdminAuthGate";
import { exportToCSV, getInvestorPriority } from "@/lib/adminInquiry";
import {
  buildDuplicateInvestorEmails,
  countInvestorTriage,
  filterInvestorsForTriage,
} from "@/lib/investorTriage";
import { recordAdminVisit } from "@/lib/adminUsage";
import { queueBroadcastFill } from "@/lib/broadcastFill";
import {
  isOutboundWriteComposeAction,
  queueOutboundWriteFill,
} from "@shared/outboundWriteFill";
import { isLetterLayout } from "@shared/letterLayout";
import { writeAdminContinueFromTab, canonicalizeAdminTab, parseOutboundSurface, type AdminHrefExtras, type OutboundSurface } from "@/lib/adminNav";

const AdminApplicationsTab = lazy(() => import("@/components/admin/AdminApplicationsTab").then(m => ({ default: m.AdminApplicationsTab })));
const AdminAnalyticsTab = lazy(() => import("@/components/admin/AdminAnalyticsTab").then(m => ({ default: m.AdminAnalyticsTab })));
const AdminOutboundHub = lazy(() => import("@/components/admin/AdminOutboundHub").then(m => ({ default: m.AdminOutboundHub })));
const AdminSettingsTab = lazy(() => import("@/components/admin/AdminSettingsTab").then(m => ({ default: m.AdminSettingsTab })));
const AdminInvestorsTab = lazy(() => import("@/components/admin/AdminInvestorsTab").then(m => ({ default: m.AdminInvestorsTab })));
const AdminAllianceTab = lazy(() => import("@/components/admin/AdminAllianceTab").then(m => ({ default: m.AdminAllianceTab })));
const AdminSeedsClaimsTab = lazy(() => import("@/components/admin/AdminSeedsClaimsTab").then(m => ({ default: m.AdminSeedsClaimsTab })));
const AdminCrowdpoolingTab = lazy(() => import("@/components/admin/AdminSimpleTabs").then(m => ({ default: m.AdminCrowdpoolingTab })));
const AdminLOITab = lazy(() => import("@/components/admin/AdminSimpleTabs").then(m => ({ default: m.AdminLOITab })));
const AdminBannersTab = lazy(() => import("@/components/admin/AdminSimpleTabs").then(m => ({ default: m.AdminBannersTab })));
const AdminImagesTab = lazy(() => import("@/components/admin/AdminSimpleTabs").then(m => ({ default: m.AdminImagesTab })));
const AdminCustomGamesTab = lazy(() => import("@/components/admin/AdminSimpleTabs").then(m => ({ default: m.AdminCustomGamesTab })));
const AdminWidgetsTab = lazy(() => import("@/components/admin/AdminSimpleTabs").then(m => ({ default: m.AdminWidgetsTab })));
const AdminRoleHoldersTab = lazy(() => import("@/components/admin/AdminRoleHoldersTab").then(m => ({ default: m.AdminRoleHoldersTab })));
const AdminTasksTab = lazy(() => import("@/components/admin/AdminTasksTab").then(m => ({ default: m.AdminTasksTab })));
const AdminEditsTab = lazy(() => import("@/components/admin/AdminEditsTab"));
const AdminEventsTab = lazy(() => import("@/components/admin/AdminEventsTab").then(m => ({ default: m.AdminEventsTab })));
const AdminRecordingsTab = lazy(() => import("@/components/admin/AdminRecordingsTab").then(m => ({ default: m.AdminRecordingsTab })));
const AdminAuditLogTab = lazy(() => import("@/components/admin/AdminAuditLogTab").then(m => ({ default: m.AdminAuditLogTab })));

const LEGACY_INQUIRY_TABS = new Set(["live", "create", "role", "other", "kanban"]);

function readSearch() {
  try {
    return new URLSearchParams(window.location.search);
  } catch {
    return new URLSearchParams();
  }
}

function resolveAdminTab(rawTab: string): { tab: string; surface?: OutboundSurface } {
  const canon = canonicalizeAdminTab(rawTab);
  if (LEGACY_INQUIRY_TABS.has(canon.tab)) return { tab: "inquiries" };
  return canon;
}

function AdminDashboard() {
  const params = readSearch();
  const rawTab = params.get("tab") || "overview";
  const initial = resolveAdminTab(rawTab);
  const [activeTab, setActiveTabState] = useState(initial.tab);
  const [outboundSurface, setOutboundSurface] = useState<OutboundSurface>(
    () => parseOutboundSurface(params.get("surface")) ?? initial.surface ?? "write",
  );
  const [inquiryType, setInquiryType] = useState<string | null>(() =>
    LEGACY_INQUIRY_TABS.has(rawTab) ? (rawTab === "kanban" ? "kanban" : rawTab) : params.get("type"),
  );
  const [openRecordId, setOpenRecordId] = useState<number | null>(() => {
    const open = params.get("open");
    return open ? Number(open) : null;
  });
  const [appStatus, setAppStatus] = useState<string | null>(() => params.get("status"));
  const [appView, setAppView] = useState<string | null>(() => params.get("view"));
  const [investorSearch, setInvestorSearch] = useState("");
  const [appSearch, setAppSearch] = useState("");
  const [investorStatusFilter, setInvestorStatusFilter] = useState<string>(() => {
    if (initial.tab === "investors") return params.get("filter") || "needs_action";
    return "needs_action";
  });
  const [eventsFilter, setEventsFilter] = useState<string | null>(() => {
    if (initial.tab !== "events") return null;
    const f = params.get("filter");
    return f === "past" || f === "upcoming" || f === "all" ? f : null;
  });
  const [showDrafts, setShowDrafts] = useState(false);
  const [aiSelectedContact, setAiSelectedContact] = useState<{ email?: string; name?: string } | null>(null);
  const [notifCenterOpen, setNotifCenterOpen] = useState(false);

  const setActiveTab = (tab: string, extras?: AdminHrefExtras) => {
    const resolved = resolveAdminTab(tab);
    const nextTab = resolved.tab;
    setActiveTabState(nextTab);
    if (nextTab === "outbound") {
      const fromExtras = parseOutboundSurface(extras?.surface);
      setOutboundSurface(fromExtras ?? resolved.surface ?? (activeTab === "outbound" ? outboundSurface : "write"));
    }
    if (LEGACY_INQUIRY_TABS.has(tab)) {
      setInquiryType(tab === "kanban" ? "kanban" : tab);
    } else if (extras?.type) {
      setInquiryType(extras.type);
    }
    if (extras?.open) setOpenRecordId(Number(extras.open));
    else if (nextTab !== activeTab) setOpenRecordId(null);
    if (extras?.status !== undefined) setAppStatus(extras.status || null);
    if (extras?.view !== undefined) setAppView(extras.view || null);
    if (extras?.filter !== undefined) {
      if (nextTab === "investors") setInvestorStatusFilter(extras.filter || "needs_action");
      if (nextTab === "events") setEventsFilter(extras.filter || null);
    } else if (nextTab !== "events" && nextTab !== activeTab) {
      setEventsFilter(null);
    }
    recordAdminVisit(nextTab);
    writeAdminContinueFromTab(nextTab);
  };

  useEffect(() => {
    try {
      const url = new URL(window.location.href);
      if (activeTab === "overview") url.searchParams.delete("tab");
      else url.searchParams.set("tab", activeTab);
      if (activeTab === "inquiries" && inquiryType) url.searchParams.set("type", inquiryType);
      else url.searchParams.delete("type");
      if (openRecordId) url.searchParams.set("open", String(openRecordId));
      else url.searchParams.delete("open");
      if (activeTab === "applications" && appStatus) url.searchParams.set("status", appStatus);
      else if (activeTab !== "applications") url.searchParams.delete("status");
      if (activeTab === "applications" && appView) url.searchParams.set("view", appView);
      else if (activeTab !== "applications") url.searchParams.delete("view");
      if (activeTab === "outbound") url.searchParams.set("surface", outboundSurface);
      else url.searchParams.delete("surface");
      if (activeTab === "investors" && investorStatusFilter && investorStatusFilter !== "all") {
        url.searchParams.set("filter", investorStatusFilter);
      } else if (activeTab === "events" && eventsFilter) {
        url.searchParams.set("filter", eventsFilter);
      } else if (activeTab !== "investors") {
        url.searchParams.delete("filter");
      }
      const next = url.pathname + url.search;
      if (next !== window.location.pathname + window.location.search) {
        window.history.pushState(null, "", next);
      }
    } catch { /* history unavailable */ }
  }, [activeTab, inquiryType, openRecordId, appStatus, appView, outboundSurface, investorStatusFilter, eventsFilter]);

  useEffect(() => {
    const onPop = () => {
      const p = readSearch();
      const tab = p.get("tab") || "overview";
      const resolved = resolveAdminTab(tab);
      setActiveTabState(resolved.tab);
      setOutboundSurface(parseOutboundSurface(p.get("surface")) ?? resolved.surface ?? "write");
      setInquiryType(LEGACY_INQUIRY_TABS.has(tab) ? (tab === "kanban" ? "kanban" : tab) : p.get("type"));
      const open = p.get("open");
      setOpenRecordId(open ? Number(open) : null);
      setAppStatus(p.get("status"));
      setAppView(p.get("view"));
      const filter = p.get("filter");
      if (resolved.tab === "investors" && filter) setInvestorStatusFilter(filter);
      if (resolved.tab === "events" && (filter === "past" || filter === "upcoming" || filter === "all")) {
        setEventsFilter(filter);
      } else if (resolved.tab !== "events") {
        setEventsFilter(null);
      }
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  function handleAIAction(action: AdminAIAction) {
    if (action.type === "navigate" && action.tab) {
      setActiveTab(action.tab);
    } else if (action.type === "compose" && action.tab === "broadcast") {
      const fill = action.body || action.subject;
      if (fill) {
        // queueBroadcastFill writes sessionStorage + dispatches BROADCAST_FILL_EVENT.
        queueBroadcastFill(fill);
      }
      setActiveTab("broadcast");
    } else if (isOutboundWriteComposeAction(action)) {
      queueOutboundWriteFill({
        subject: action.subject,
        body: action.body,
        layout: isLetterLayout(action.layout) ? action.layout : undefined,
      });
      setActiveTab("outbound", { surface: "write" });
    } else if (action.type === "search" && action.query) {
      setInvestorSearch(action.query);
      setActiveTab("investors");
    } else if (action.type === "compose" && action.to) {
      setInvestorSearch(action.to);
    } else if (action.type === "focus" && action.contactEmail) {
      setAiSelectedContact({ email: action.contactEmail, name: action.contactEmail });
    }
  }

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName?.toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select") return;
      if (e.key === "/") {
        e.preventDefault();
        (document.querySelector("[data-global-search]") as HTMLInputElement)?.focus();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  const applicationsQuery = honest(trpc.applications.list.useQuery(undefined, { retry: false }));
  const draftsQuery = honest(trpc.applications.listDrafts.useQuery(undefined, { retry: false }));
  const investorsQuery = honest(trpc.investorInquiries.list.useQuery(undefined, { retry: false }));
  const inquiriesQuery = honest(trpc.generalInquiries.list.useQuery(undefined, { retry: false }));
  const { data: applications } = applicationsQuery;
  const { data: draftApplications } = draftsQuery;
  const { data: investors } = investorsQuery;
  const { data: inquiries } = inquiriesQuery;
  /** "None" was all an admin read when a list failed, while people waited for an answer. */
  const notLoaded = (words: string, ...lists: Array<typeof applicationsQuery | typeof draftsQuery | typeof investorsQuery | typeof inquiriesQuery>) => {
    const missing = lists.find((list) => list.failed);
    return missing ? <DidNotLoad query={missing}>{words}</DidNotLoad> : null;
  };

  const utils = trpc.useUtils();
  const auditNote = trpc.contactNotes.create.useMutation();
  const logAudit = (contactType: string, contactId: number, message: string) => {
    auditNote.mutate({ contactType, contactId, note: `📋 ${message}`, authorName: "System" });
  };

  const updateInvestorMutation = trpc.investorInquiries.updateStatus.useMutation({
    onSuccess: (_data, variables) => {
      utils.investorInquiries.list.invalidate();
      logAudit("investor", variables.id, `Status → ${variables.status}`);
    },
    onError: (error: { message: string }) => toast.error(`Failed: ${error.message}`),
  });

  const duplicateInvestorEmails = buildDuplicateInvestorEmails(investors || []);
  const investorTriageCounts = countInvestorTriage(investors || []);
  const filteredInvestors = filterInvestorsForTriage(investors || [], {
    filter: investorStatusFilter,
    search: investorSearch,
    duplicateEmails: duplicateInvestorEmails,
  });

  const stats = {
    totalApplications: applications?.length || 0,
    totalInvestors: investors?.length || 0,
    totalInquiries: inquiries?.length || 0,
    pendingReview:
      (applications?.filter((a: { status: string }) => a.status === "pending").length || 0) +
      investorTriageCounts.pendingReview +
      (inquiries?.filter((i: { status: string }) => i.status === "pending" || i.status === "new").length || 0),
  };

  const inquiriesByPath = inquiries?.reduce((acc: Record<string, number>, inquiry: { pathType?: string }) => {
    const path = inquiry.pathType || "other";
    acc[path] = (acc[path] || 0) + 1;
    return acc;
  }, {}) || {};

  const filteredApps = (applications || []).filter((app: any) =>
    !appSearch ||
    app.projectName?.toLowerCase().includes(appSearch.toLowerCase()) ||
    app.location?.toLowerCase().includes(appSearch.toLowerCase()) ||
    app.vision?.toLowerCase().includes(appSearch.toLowerCase()),
  );

  const investorRangeCounts = (investors || []).reduce((acc: Record<string, number>, inv: any) => {
    const range = inv.investmentRange || "Not specified";
    acc[range] = (acc[range] || 0) + 1;
    return acc;
  }, {});

  return (
    <AdminChrome
      activeTab={activeTab}
      onTabChange={setActiveTab}
      pendingCount={stats.pendingReview}
      onNotif={() => setNotifCenterOpen(true)}
      hasAssistant
    >
      <AdminNotificationCenter open={notifCenterOpen} onClose={() => setNotifCenterOpen(false)} />
      <Tabs value={activeTab} onValueChange={(tab) => setActiveTab(tab)} className="space-y-6">
        {/* A tab whose file is gone after a deploy says so in its place; the
            rest of the admin page, and anything half written in it, stays. */}
        <PieceBoundary key={activeTab} label="This tab">
        <Suspense fallback={<div className="py-20 text-center text-[#1a472a]/75 text-sm">Loading section…</div>}>
          <TabsContent value="overview">
            {notLoaded("Part of this didn't load, so some numbers here are too low.", applicationsQuery, investorsQuery, inquiriesQuery)}
            <AdminOverviewTab
              stats={stats}
              applications={applications}
              investors={investors}
              inquiries={inquiries}
              inquiriesByPath={inquiriesByPath}
              setActiveTab={setActiveTab}
              setInvestorStatusFilter={setInvestorStatusFilter}
            />
          </TabsContent>

          <TabsContent value="applications">
            {notLoaded("Applications didn't load, so this list isn't complete.", applicationsQuery, draftsQuery)}
            <AdminApplicationsSection
              openId={activeTab === "applications" ? openRecordId : null}
              onOpenIdChange={setOpenRecordId}
              status={appStatus}
              onStatusChange={setAppStatus}
              view={appView}
              onViewChange={setAppView}
              list={
                <AdminApplicationsTab
                  applications={applications}
                  draftApplications={draftApplications}
                  filteredApps={filteredApps}
                  appSearch={appSearch}
                  setAppSearch={setAppSearch}
                  showDrafts={showDrafts}
                  setShowDrafts={setShowDrafts}
                  ContactNotesPanel={ContactNotesPanel}
                  ContactTagsPanel={ContactTagsPanel}
                  ReminderPanel={ReminderPanel}
                  AssigneeSelect={AssigneeSelect}
                  EmailHistoryPanelComp={EmailHistoryPanel}
                />
              }
            />
          </TabsContent>

          <TabsContent value="investors">
            {notLoaded("The investors didn't load. Some may be waiting for an answer.", investorsQuery) ?? <AdminInvestorsTab
              investors={investors}
              filteredInvestors={filteredInvestors}
              investorSearch={investorSearch}
              setInvestorSearch={setInvestorSearch}
              investorStatusFilter={investorStatusFilter}
              setInvestorStatusFilter={setInvestorStatusFilter}
              investorRangeCounts={investorRangeCounts}
              duplicateInvestorEmails={duplicateInvestorEmails}
              investorTriageCounts={investorTriageCounts}
              updateInvestorMutation={updateInvestorMutation}
              getInvestorPriority={getInvestorPriority}
              exportToCSV={exportToCSV}
              EmailHistoryPanelComp={EmailHistoryPanel}
              ContactNotesPanelComp={ContactNotesPanel}
              ContactTagsPanelComp={ContactTagsPanel}
              ReminderPanelComp={ReminderPanel}
              AssigneeSelectComp={AssigneeSelect}
              openId={activeTab === "investors" ? openRecordId : null}
              onOpenIdChange={setOpenRecordId}
            />}
          </TabsContent>

          <TabsContent value="alliance">
            {notLoaded("The inquiries didn't load, so this list isn't complete.", inquiriesQuery)}
            <AdminAllianceTab inquiries={inquiries} InquirySectionComp={InquirySection} />
          </TabsContent>

          <TabsContent value="inquiries">
            {notLoaded("Part of this didn't load. People may be waiting for an answer.", inquiriesQuery, investorsQuery, applicationsQuery)}
            {!inquiriesQuery.failed && <AdminInquiriesHub
              inquiries={inquiries}
              investors={investors}
              applications={applications}
              openId={openRecordId}
              initialType={inquiryType}
              onOpenIdChange={setOpenRecordId}
              onTypeChange={setInquiryType}
            />}
          </TabsContent>

          <TabsContent value="roles">
            <AdminPlayersTab />
          </TabsContent>

          <TabsContent value="crowdpooling"><AdminCrowdpoolingTab /></TabsContent>
          <TabsContent value="outbound">
            <AdminOutboundHub surface={outboundSurface} onSurfaceChange={setOutboundSurface} />
          </TabsContent>
          <TabsContent value="analytics"><AdminAnalyticsTab /></TabsContent>
          <TabsContent value="loi"><AdminLOITab /></TabsContent>
          <TabsContent value="banners"><AdminBannersTab /></TabsContent>
          <TabsContent value="settings"><AdminSettingsTab /></TabsContent>
          <TabsContent value="images"><AdminImagesTab /></TabsContent>
          <TabsContent value="custom-games">
            <div className="space-y-10">
              <AdminCustomGameApplications />
              <AdminCustomGamesTab AdminCustomGameWaitlistComp={AdminCustomGameWaitlist} />
            </div>
          </TabsContent>
          <TabsContent value="events"><AdminEventsTab /></TabsContent>
          <TabsContent value="recordings"><AdminRecordingsTab /></TabsContent>
          <TabsContent value="role-holders"><AdminRoleHoldersTab /></TabsContent>
          <TabsContent value="call-tasks"><AdminTasksTab /></TabsContent>
          <TabsContent value="edited-cuts"><AdminEditsTab /></TabsContent>
          <TabsContent value="widgets"><AdminWidgetsTab /></TabsContent>
          <TabsContent value="seeds-claims"><AdminSeedsClaimsTab /></TabsContent>
          <TabsContent value="audit-log"><AdminAuditLogTab /></TabsContent>
          <TabsContent value="citizenship-tiers"><AdminCitizenshipTiers /></TabsContent>
        </Suspense>
        </PieceBoundary>
      </Tabs>

      <AdminAIAssistant
        context={{
          activeTab,
          outboundSurface: activeTab === "outbound" ? outboundSurface : undefined,
          investorCount: investors?.length,
          inquiryCount: inquiries?.length,
          applicationCount: applications?.length,
          selectedContactEmail: aiSelectedContact?.email,
          selectedContactName: aiSelectedContact?.name,
        }}
        onAction={handleAIAction}
      />
    </AdminChrome>
  );
}

export default function Admin() {
  return (
    <>
      <SEO title="Admin | ReGen Civics" description="Admin dashboard" noIndex />
      <AdminAuthGate>
        <AdminDashboard />
      </AdminAuthGate>
    </>
  );
}

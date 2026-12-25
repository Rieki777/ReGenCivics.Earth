import { memo, useEffect, useRef, useState } from "react";
import { DidNotLoad, honest } from "@/components/DidNotLoad";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { trpc } from "@/lib/trpc";
import { CheckCircle2, Clock, FileText, XCircle, AlertCircle, Eye, Mail, Search } from "lucide-react";
import { TaoSpinner } from "@/components/TaoSpinner";
import { ApplicantStatusEmailDialog } from "@/components/admin/ApplicantStatusEmailDialog";
import { AdminApplicationReviewForm } from "@/components/admin/AdminApplicationReviewForm";
import { ApplicationAnswersPanel } from "@/components/admin/ApplicationAnswersPanel";
import { cn } from "@/lib/utils";
import { DebouncedSearchInput } from "@/components/DebouncedSearchInput";

const STATUS_CONFIG = {
  submitted: {
    icon: Clock,
    label: "Submitted",
    color: "text-blue-700",
    bgColor: "bg-blue-100",
    count: 0,
  },
  under_review: {
    icon: Clock,
    label: "Under Review",
    color: "text-amber-800",
    bgColor: "bg-amber-100",
    count: 0,
  },
  approved: {
    icon: CheckCircle2,
    label: "Approved",
    color: "text-green-800",
    bgColor: "bg-green-100",
    count: 0,
  },
  rejected: {
    icon: XCircle,
    label: "Rejected",
    color: "text-red-700",
    bgColor: "bg-red-100",
    count: 0,
  },
  changes_requested: {
    icon: AlertCircle,
    label: "Changes Requested",
    color: "text-orange-700",
    bgColor: "bg-orange-100",
    count: 0,
  },
};

const STATUS_KEYS = Object.keys(STATUS_CONFIG) as (keyof typeof STATUS_CONFIG)[];

function statusFromSearch(): keyof typeof STATUS_CONFIG | null {
  try {
    const raw = new URLSearchParams(window.location.search).get("status");
    if (raw && raw in STATUS_CONFIG) return raw as keyof typeof STATUS_CONFIG;
  } catch {
    /* ignore */
  }
  return null;
}

// At module scope: defined inside the review it was a new component on every
// render, so each keystroke in the search unmounted and remounted every card.
const ApplicationCard = memo(function ApplicationCard({ app, onOpen }: {
  app: { id: number; projectName: string; location: string; projectType: string; submittedAt?: string | Date | null; vision?: string | null; status: string };
  onOpen?: (id: number | null) => void;
}) {
  const statusConfig = STATUS_CONFIG[app.status as keyof typeof STATUS_CONFIG];
  if (!statusConfig) return null;

  const StatusIcon = statusConfig.icon;

  return (
    <Card
      className="p-4 md:p-6 bg-white hover:shadow-lg transition-shadow cursor-pointer"
      onClick={() => onOpen?.(app.id)}
    >
      <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2 md:gap-3 mb-2">
            <h3 className="text-lg md:text-xl font-bold text-[#1a472a]">{app.projectName}</h3>
            <span
              className={`inline-flex items-center gap-1 px-2 md:px-3 py-0.5 md:py-1 rounded-full text-xs md:text-sm font-medium ${statusConfig.bgColor} ${statusConfig.color}`}
            >
              <StatusIcon className="w-3 h-3 md:w-4 md:h-4" />
              {statusConfig.label}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 md:gap-4 text-xs md:text-sm text-[#1a472a]/75 mb-3">
            <span>{app.location}</span>
            <span className="hidden md:inline">•</span>
            <span className="capitalize">{app.projectType.replace("_", " ")}</span>
            {app.submittedAt && (
              <>
                <span className="hidden md:inline">•</span>
                <span className="text-xs">
                  Submitted {new Date(app.submittedAt).toLocaleDateString()}
                </span>
              </>
            )}
          </div>

          {app.vision && (
            <p className="text-[#1a472a]/80 line-clamp-2 text-sm md:text-base">{app.vision}</p>
          )}
        </div>

        <Button
          variant="outline"
          size="sm"
          className="border-[#7dd87d] text-[#4a7c59] w-full md:w-auto md:ml-4 min-h-11"
          onClick={(e) => {
            e.stopPropagation();
            onOpen?.(app.id);
          }}
        >
          <Eye className="w-4 h-4 mr-2" />
          Review
        </Button>
      </div>
    </Card>
  );
});

export function AdminApplicationsReview({
  openId,
  onOpenIdChange,
  status,
  onStatusChange,
}: {
  openId?: number | null;
  onOpenIdChange?: (id: number | null) => void;
  status?: string | null;
  onStatusChange?: (status: string | null) => void;
} = {}) {
  const initialStatus = (status && status in STATUS_CONFIG
    ? status
    : statusFromSearch() || "submitted") as keyof typeof STATUS_CONFIG;
  const [activeTab, setActiveTab] = useState<keyof typeof STATUS_CONFIG>(initialStatus);
  const autoPicked = useRef(Boolean(statusFromSearch()));
  const [emailOpen, setEmailOpen] = useState(false);
  const [search, setSearch] = useState("");
  const applicationsQuery = honest(trpc.applications.list.useQuery());
  const { data: applications, isLoading, failed } = applicationsQuery;

  const statusCounts =
    applications?.reduce(
      (acc, app) => {
        if (app.status !== "draft") {
          acc[app.status] = (acc[app.status] || 0) + 1;
        }
        return acc;
      },
      {} as Record<string, number>,
    ) || {};

  useEffect(() => {
    onStatusChange?.(activeTab);
  }, [activeTab, onStatusChange]);

  useEffect(() => {
    if (status && status in STATUS_CONFIG && status !== activeTab) {
      setActiveTab(status as keyof typeof STATUS_CONFIG);
    }
  }, [status]);

  useEffect(() => {
    if (autoPicked.current || !applications) return;
    const firstWithItems = STATUS_KEYS.find((key) => (statusCounts[key] || 0) > 0);
    if (firstWithItems) setActiveTab(firstWithItems);
    autoPicked.current = true;
  }, [applications, statusCounts]);

  const needle = search.trim().toLowerCase();
  const filterByStatus = (status: string) => {
    const rows = applications?.filter((app) => app.status === status) || [];
    if (!needle) return rows;
    return rows.filter((app) => {
      const hay = `${app.projectName ?? ""} ${app.location ?? ""} ${app.vision ?? ""}`.toLowerCase();
      return hay.includes(needle);
    });
  };

  if (isLoading) {
    return (
      <div className="py-16 flex justify-center">
        <TaoSpinner size={56} />
      </div>
    );
  }

  return (
    <div>
      <Tabs
        value={activeTab}
        onValueChange={(v) => setActiveTab(v as keyof typeof STATUS_CONFIG)}
        className="w-full"
      >
        <TabsList
          aria-label="Filter applications by review status"
          className="grid grid-cols-2 md:grid-cols-5 gap-2 md:gap-4 w-full h-auto bg-transparent p-0 mb-4 md:mb-6"
        >
          {STATUS_KEYS.map((status) => {
            const config = STATUS_CONFIG[status];
            // A question mark until they have loaded: a 0 would be an answer.
            const count = applications ? statusCounts[status] || 0 : "?";
            const StatusIcon = config.icon;
            return (
              <TabsTrigger
                key={status}
                value={status}
                className={cn(
                  "h-auto min-h-11 w-full flex-none p-3 md:p-4 rounded-xl border bg-white shadow-none",
                  "flex items-center justify-start gap-2 md:gap-3 text-left whitespace-normal",
                  "text-[#1a472a] hover:bg-[#f8faf8]",
                  "dark:text-[#1a472a] dark:bg-white dark:hover:bg-[#f8faf8]",
                  "data-[state=active]:bg-[#f0f7f0] data-[state=active]:text-[#1a472a]",
                  "dark:data-[state=active]:bg-[#f0f7f0] dark:data-[state=active]:text-[#1a472a]",
                  "data-[state=active]:border-[#1a472a] data-[state=active]:ring-2 data-[state=active]:ring-[#1a472a]/25",
                  "data-[state=inactive]:border-[#1a472a]/15",
                  "[&_svg]:size-4 md:[&_svg]:size-5",
                )}
              >
                <span
                  className={`w-8 h-8 md:w-10 md:h-10 rounded-full ${config.bgColor} flex items-center justify-center flex-shrink-0`}
                >
                  <StatusIcon className={`w-4 h-4 md:w-5 md:h-5 ${config.color}`} aria-hidden="true" />
                </span>
                <span className="min-w-0">
                  <span className="block text-xl md:text-2xl font-bold tabular-nums leading-none">
                    {count}
                  </span>
                  <span className="block text-[10px] md:text-xs font-medium text-[#1a472a] leading-tight mt-1">
                    {config.label}
                  </span>
                </span>
              </TabsTrigger>
            );
          })}
        </TabsList>

        <div className="relative mb-4">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#1a472a]/75 pointer-events-none" />
          <DebouncedSearchInput
            type="search"
            value={search}
            onChange={setSearch}
            placeholder="Search by project, location, or vision"
            aria-label="Search applications"
            className="w-full min-h-11 pl-9 pr-4 text-sm border border-[#1a472a]/60 rounded-lg bg-white text-[#1a472a] placeholder:text-[#1a472a]/75 focus:outline-none focus:ring-2 focus:ring-[#7dd87d]/30"
          />
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
          <p className="text-sm md:text-base text-[#1a472a] font-medium">
            {STATUS_CONFIG[activeTab].label}: {applications ? statusCounts[activeTab] || 0 : "?"}
            {needle ? ` matching "${search.trim()}"` : ""}
          </p>
          <Button
            type="button"
            variant="outline"
            className="border-[#1a472a]/30 text-[#1a472a] w-full sm:w-auto min-h-11"
            disabled={(statusCounts[activeTab] || 0) === 0}
            onClick={() => setEmailOpen(true)}
            aria-label={`Email ${STATUS_CONFIG[activeTab].label} applicants`}
          >
            <Mail className="w-4 h-4 mr-2" />
            Email these applicants ({statusCounts[activeTab] || 0})
          </Button>
        </div>

        {STATUS_KEYS.map((status) => (
          <TabsContent key={status} value={status} className="space-y-4">
            {failed ? (
              <Card className="bg-white">
                <DidNotLoad query={applicationsQuery}>The applications didn't load, so the numbers above say nothing yet.</DidNotLoad>
              </Card>
            ) : filterByStatus(status).length === 0 ? (
              <Card className="p-12 text-center bg-white">
                <FileText className="w-16 h-16 text-[#1a472a]/75 mx-auto mb-4" />
                <p className="text-[#1a472a]/75">
                  {needle ? "No applications match this search" : "No applications with this status"}
                </p>
              </Card>
            ) : (
              filterByStatus(status).map((app) => <ApplicationCard key={app.id} app={app} onOpen={onOpenIdChange} />)
            )}
          </TabsContent>
        ))}
      </Tabs>
      <ApplicantStatusEmailDialog
        open={emailOpen}
        onOpenChange={setEmailOpen}
        status={activeTab}
        statusLabel={STATUS_CONFIG[activeTab].label}
        applicationCount={statusCounts[activeTab] || 0}
      />
      <Sheet open={Boolean(openId)} onOpenChange={(open) => { if (!open) onOpenIdChange?.(null); }}>
        <SheetContent side="right" className="w-full sm:max-w-xl overflow-y-auto bg-[#f8f5f0] text-[#1a472a]">
          {(() => {
            const app = applications?.find((a) => a.id === openId);
            if (!app) {
              return <p className="p-6 text-sm text-[#1a472a]">Application not in this list.</p>;
            }
            return (
              <>
                <SheetHeader className="shrink-0 pb-0 text-left">
                  <SheetTitle className="text-[#1a472a]">{app.projectName}</SheetTitle>
                  <SheetDescription className="text-[#1a472a]/80">
                    {app.location} · {app.projectType?.replace("_", " ")}
                  </SheetDescription>
                </SheetHeader>
                <div className="shrink-0 px-4 pb-6 space-y-4">
                  <ApplicationAnswersPanel application={app} />
                  {/* It closes once saved: left open, the form read "Pending" again, as if nothing had happened. */}
                  <AdminApplicationReviewForm applicationId={app.id} onSaved={() => onOpenIdChange?.(null)} />
                </div>
              </>
            );
          })()}
        </SheetContent>
      </Sheet>
    </div>
  );
}

export default AdminApplicationsReview;

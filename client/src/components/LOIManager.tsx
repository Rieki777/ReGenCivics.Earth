import { useState } from "react";
import { DidNotLoad, honest } from "@/components/DidNotLoad";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { trpc } from "@/lib/trpc";
import { FileText, Mail, Building, TrendingUp, Calendar, DollarSign, Eye, Loader2 } from "lucide-react";
import { EmailTemplateSelector } from "@/components/EmailTemplateSelector";
import { LoiAnswersPanel } from "@/components/admin/LoiAnswersPanel";
import { toast } from "sonner";
import { LOI_INVESTOR_TYPE_LABELS } from "@shared/loiFields";

export function LOIManager() {
  const [selectedLOI, setSelectedLOI] = useState<any>(null);
  const [detailOpen, setDetailOpen] = useState(false);

  const loisQuery = honest(trpc.loi.list.useQuery());
  const { data: lois, isLoading, failed, refetch } = loisQuery;
  const { data: stats } = trpc.loi.stats.useQuery();
  const updateStatus = trpc.loi.updateStatus.useMutation({
    onSuccess: () => {
      toast.success("LOI status updated");
      refetch();
      setDetailOpen(false);
    },
    onError: (err) => {
      toast.error(err.message || "Failed to update status");
    },
  });

  // Deep enough for white words (4.5:1 or more).
  const statusColors: Record<string, string> = {
    pending: "bg-amber-700",
    confirmed: "bg-green-700",
    withdrawn: "bg-gray-600",
    converted: "bg-blue-700",
  };

  const statusLabels: Record<string, string> = {
    pending: "Pending",
    confirmed: "Confirmed",
    withdrawn: "Withdrawn",
    converted: "Converted",
  };

  // One list with the form and the server (shared/loiFields.ts), so a new
  // signer type (land_project, ADR-78) never shows up blank here.
  const investorTypeLabels = LOI_INVESTOR_TYPE_LABELS;

  const timelineLabels: Record<string, string> = {
    immediate: "Immediate",
    "3_months": "Within 3 months",
    "6_months": "Within 6 months",
    "1_year": "Within 1 year",
    flexible: "Flexible",
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="w-8 h-8 animate-spin text-[#7dd87d]" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Stats Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Card className="bg-gradient-to-br from-[#7dd87d]/10 to-[#7dd87d]/5 border-2 border-[#7dd87d]/30">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium text-[#1a472a]/75">Total intended</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex items-center gap-2">
              <DollarSign className="w-5 h-5 text-[#7dd87d]" />
              <span className="text-2xl font-bold text-[#1a472a]">
                {stats ? `$${(stats.totalAmount || 0).toLocaleString()}` : "?"}
              </span>
            </div>
          </CardContent>
        </Card>

        <Card className="bg-white border-2 border-[#1a472a]/10">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium text-[#1a472a]/75">Total LOIs</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex items-center gap-2">
              <FileText className="w-5 h-5 text-[#1a472a]" />
              <span className="text-2xl font-bold text-[#1a472a]">{stats ? stats.count || 0 : "?"}</span>
            </div>
          </CardContent>
        </Card>

        <Card className="bg-white border-2 border-[#1a472a]/10">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium text-[#1a472a]/75">Pending</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex items-center gap-2">
              <Calendar className="w-5 h-5 text-yellow-600" />
              <span className="text-2xl font-bold text-[#1a472a]">{stats ? stats.pending || 0 : "?"}</span>
            </div>
          </CardContent>
        </Card>

        <Card className="bg-white border-2 border-[#1a472a]/10">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium text-[#1a472a]/75">Confirmed</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex items-center gap-2">
              <TrendingUp className="w-5 h-5 text-green-600" />
              <span className="text-2xl font-bold text-[#1a472a]">{stats ? stats.confirmed || 0 : "?"}</span>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* What these are. Letters with amounts came back with the cooperative
          treasury on 2026-10-21 (ADR-78), and this card went on saying that
          none arrive here until 2026-12-23 (the member walk). */}
      <Card className="bg-gradient-to-r from-[#d4a574]/10 to-[#d4a574]/5 border-2 border-[#d4a574]">
        <CardHeader>
          <CardTitle className="text-[#1a472a]">New letters arrive here</CardTitle>
          <CardDescription>
            Letters signed on /loi for the cooperative treasury land in this list. Each says what somebody
            intends to put in, once the cooperative exists. No money has moved.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-[#1a472a]/75">
            Letters from before 21 October 2026 were written for the earlier fund design.
          </p>
        </CardContent>
      </Card>

      {/* LOI List */}
      <Card className="bg-white border-2 border-[#1a472a]/10">
        <CardHeader>
          <CardTitle className="text-[#1a472a]">Letters of Intent</CardTitle>
          <CardDescription>Newest first</CardDescription>
        </CardHeader>
        <CardContent>
          {failed ? (
            <DidNotLoad query={loisQuery}>The letters didn't load, so there may be some waiting.</DidNotLoad>
          ) : !lois || lois.length === 0 ? (
            <div className="text-center py-12 text-[#1a472a]/80">
              <FileText className="w-12 h-12 mx-auto mb-4 opacity-50" />
              <p>No LOIs submitted yet</p>
            </div>
          ) : (
            <div className="space-y-3">
              {lois.map((loi: any) => (
                <div
                  key={loi.id}
                  // touch-ok: the row is a mouse shortcut; its Open button does the same for Tab and screen readers
                  className="p-4 border-2 border-[#1a472a]/10 rounded-lg hover:border-[#7dd87d]/50 transition-colors cursor-pointer"
                  onClick={() => {
                    setSelectedLOI(loi);
                    setDetailOpen(true);
                  }}
                >
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-3 mb-2">
                        <h3 className="font-bold text-[#1a472a] truncate">{loi.fullName}</h3>
                        <Badge className={`${statusColors[loi.status]} text-white`}>
                          {statusLabels[loi.status]}
                        </Badge>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-sm text-[#1a472a]/75">
                        <div className="flex items-center gap-2">
                          <Mail className="w-4 h-4" />
                          <span className="truncate">{loi.email}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <DollarSign className="w-4 h-4" />
                          <span className="font-semibold text-[#2f5d3a]">
                            ${loi.pledgeAmount.toLocaleString()}
                          </span>
                        </div>
                        {loi.organization && (
                          <div className="flex items-center gap-2">
                            <Building className="w-4 h-4" />
                            <span className="truncate">{loi.organization}</span>
                          </div>
                        )}
                        <div className="flex items-center gap-2">
                          <TrendingUp className="w-4 h-4" />
                          <span>{investorTypeLabels[loi.investorType]}</span>
                        </div>
                      </div>
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      className="flex-shrink-0"
                      aria-label={`Open ${loi.fullName}'s letter`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedLOI(loi);
                        setDetailOpen(true);
                      }}
                    >
                      <Eye className="w-4 h-4" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* LOI Detail Dialog */}
      <Dialog open={detailOpen} onOpenChange={setDetailOpen}>
        <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
          {selectedLOI && (
            <>
              <DialogHeader>
                <DialogTitle className="text-2xl text-[#1a472a]">Letter of Intent Details</DialogTitle>
                <DialogDescription>
                  Submitted on {new Date(selectedLOI.submittedAt).toLocaleDateString()}
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-6">
                {/* Status Badge */}
                <div className="flex items-center gap-3">
                  <span className="text-sm font-medium text-[#1a472a]/75">Status:</span>
                  <Badge className={`${statusColors[selectedLOI.status]} text-white`}>
                    {statusLabels[selectedLOI.status]}
                  </Badge>
                </div>

                <LoiAnswersPanel loi={selectedLOI} />

                {/* Status Update Actions */}
                <div className="space-y-3 pt-4 border-t">
                  <h3 className="font-bold text-[#1a472a]">Update Status</h3>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={selectedLOI.status === "pending" || updateStatus.isPending}
                      onClick={() => updateStatus.mutate({ id: selectedLOI.id, status: "pending" })}
                    >
                      Mark as Pending
                    </Button>
                    <Button
                      size="sm"
                      className="bg-green-600 hover:bg-green-700 text-white"
                      disabled={selectedLOI.status === "confirmed" || updateStatus.isPending}
                      onClick={() => updateStatus.mutate({ id: selectedLOI.id, status: "confirmed" })}
                    >
                      Confirm LOI
                    </Button>
                    <Button
                      size="sm"
                      className="bg-blue-600 hover:bg-blue-700 text-white"
                      disabled={selectedLOI.status === "converted" || updateStatus.isPending}
                      onClick={() => updateStatus.mutate({ id: selectedLOI.id, status: "converted" })}
                    >
                      Mark as Converted
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="border-gray-400 text-gray-600"
                      disabled={selectedLOI.status === "withdrawn" || updateStatus.isPending}
                      onClick={() => updateStatus.mutate({ id: selectedLOI.id, status: "withdrawn" })}
                    >
                      Mark as Withdrawn
                    </Button>
                  </div>
                </div>

                {/* Contact Actions */}
                <div className="flex gap-2 pt-2">
                  <EmailTemplateSelector
                    recipientEmail={selectedLOI.email}
                    recipientName={selectedLOI.fullName}
                    contextSubject="Your letter of intent"
                    inquiryType="investor"
                    className="flex-1"
                  />
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

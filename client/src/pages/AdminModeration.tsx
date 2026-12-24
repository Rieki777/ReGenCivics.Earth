/**
 * Admin Moderation Panel
 * Manage moderators, review reports, ban users
 * Only accessible to admin users
 */

import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { SEO } from "@/components/SEO";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Link } from "wouter";
import { useState } from "react";
import { AdminAuthGate } from "@/components/admin/AdminAuthGate";
import { AdminChrome } from "@/components/admin/AdminChrome";
import { DidNotLoad } from "@/components/DidNotLoad";
import { isAdminRole } from "@shared/adminRole";
import {
  Shield, Flag, Ban, ArrowLeft, Plus,
  Trash2, Check, AlertTriangle, EyeOff
} from "lucide-react";

type Tab = 'reports' | 'moderators' | 'bans' | 'hidden';

function AdminModerationPanel() {
  const { user, isAuthenticated: userAuthenticated } = useAuth();
  const [activeTab, setActiveTab] = useState<Tab>('reports');
  const [reportFilter, setReportFilter] = useState<string | undefined>('pending');
  const [severityFilter, setSeverityFilter] = useState<"all" | "soft" | "hard">("all");
  const [newModUserId, setNewModUserId] = useState('');
  const [banUserId, setBanUserId] = useState('');
  const [banReason, setBanReason] = useState('');
  const [banDays, setBanDays] = useState('');

  const isAuthorized = userAuthenticated && isAdminRole(user?.role);

  const reportsQuery = trpc.moderation.reports.useQuery({ status: reportFilter }, { enabled: isAuthorized });
  const moderatorsQuery = trpc.moderation.moderators.useQuery(undefined, { enabled: isAuthorized });
  const bannedUsersQuery = trpc.moderation.bannedUsers.useQuery(undefined, { enabled: isAuthorized });
  const hiddenQuery = trpc.moderation.hidden.useQuery(undefined, { enabled: isAuthorized });

  const updateReportMutation = trpc.moderation.updateReport.useMutation({
    onSuccess: () => reportsQuery.refetch(),
  });
  const addModMutation = trpc.moderation.addModerator.useMutation({
    onSuccess: () => { moderatorsQuery.refetch(); setNewModUserId(''); },
  });
  const removeModMutation = trpc.moderation.removeModerator.useMutation({
    onSuccess: () => moderatorsQuery.refetch(),
  });
  const banMutation = trpc.moderation.banUser.useMutation({
    onSuccess: () => { bannedUsersQuery.refetch(); setBanUserId(''); setBanReason(''); setBanDays(''); },
  });
  const unbanMutation = trpc.moderation.unbanUser.useMutation({
    onSuccess: () => bannedUsersQuery.refetch(),
  });
  const unhideMutation = trpc.moderation.setHidden.useMutation({
    onSuccess: () => hiddenQuery.refetch(),
  });
  const hiddenCount = (hiddenQuery.data?.posts.length ?? 0) + (hiddenQuery.data?.replies.length ?? 0);

  const tabs: { key: Tab; label: string; icon: React.ReactNode; count?: number }[] = [
    { key: 'reports', label: 'Reports', icon: <Flag className="w-4 h-4" />, count: reportsQuery.data?.length },
    { key: 'moderators', label: 'Moderators', icon: <Shield className="w-4 h-4" />, count: moderatorsQuery.data?.length },
    { key: 'bans', label: 'Banned Users', icon: <Ban className="w-4 h-4" />, count: bannedUsersQuery.data?.length },
    { key: 'hidden', label: 'Hidden', icon: <EyeOff className="w-4 h-4" />, count: hiddenCount },
  ];

  return (
    <AdminChrome activeTab="moderation">
    <div className="rounded-2xl bg-gradient-to-b from-[#0d2818] via-[#1a472a] to-[#0d2818] -mx-4 md:-mx-6 px-4 md:px-6 py-6">
      <SEO title="Forum Moderation | Admin | ReGen Civics" description="Moderate the community forum" />

      <div className="max-w-4xl mx-auto pb-8">
        <Link href="/admin" className="inline-flex min-h-11 items-center gap-2 text-[#7dd87d] hover:text-white text-sm mb-3 transition-colors">
          <ArrowLeft className="w-4 h-4" /> Back to Admin
        </Link>

        <div className="flex items-center gap-3 mb-8">
          <Shield className="w-8 h-8 text-[#7dd87d]" />
          <div>
            <h1 className="text-2xl font-bold text-white" style={{ fontFamily: 'var(--font-display)' }}>
              Forum Moderation
            </h1>
            <p className="text-white/70 text-sm">Manage reports, moderators, bans, and hidden threads</p>
          </div>
        </div>

        {/* Tab Navigation */}
        <div className="flex gap-1 bg-white/5 rounded-xl p-1 mb-6">
          {tabs.map((tab) => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`flex-1 flex items-center justify-center gap-1.5 sm:gap-2 px-2 sm:px-4 py-2.5 min-h-[44px] rounded-lg text-xs sm:text-sm font-medium transition-all ${
                activeTab === tab.key
                  ? 'bg-[#7dd87d] text-[#1a472a]'
                  : 'text-white/60 hover:text-white hover:bg-white/5'
              }`}
            >
              {tab.icon}
              <span>{tab.label}</span>
              {tab.count !== undefined && tab.count > 0 && (
                <span className={`text-xs px-1.5 py-0.5 rounded-full ${
                  activeTab === tab.key ? 'bg-[#1a472a]/20' : 'bg-white/10'
                }`}>
                  {tab.count}
                </span>
              )}
            </button>
          ))}
        </div>

        {/* Reports Tab */}
        {activeTab === 'reports' && (
          <div>
            {/* Severity filter */}
            <div className="flex flex-wrap gap-2 mb-3">
              {(["all", "soft", "hard"] as const).map((sev) => (
                <button
                  key={sev}
                  onClick={() => setSeverityFilter(sev)}
                  className={`shrink-0 whitespace-nowrap px-4 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                    severityFilter === sev
                      ? sev === "hard"
                        ? "bg-red-700 text-white"
                        : sev === "soft"
                        ? "bg-amber-300 text-[#1a472a]"
                        : "bg-white/20 text-white"
                      : "bg-white/5 text-white/70 hover:bg-white/10"
                  }`}
                >
                  {sev === "all" ? "All" : sev === "soft" ? "🖐 Tend to" : "🚩 Hard Stop"}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap gap-2 mb-4">
              {['pending', 'reviewed', 'actioned', 'dismissed', undefined].map((status) => (
                <button
                  key={status || 'all'}
                  onClick={() => setReportFilter(status)}
                  className={`shrink-0 whitespace-nowrap px-4 py-1.5 rounded-full text-xs transition-all ${
                    reportFilter === status
                      ? 'bg-[#7dd87d] text-[#1a472a] font-semibold'
                      : 'bg-white/10 text-white/80 hover:bg-white/20'
                  }`}
                >
                  {status ? status.charAt(0).toUpperCase() + status.slice(1) : 'All'}
                </button>
              ))}
            </div>

            {(() => {
              const displayedReports = (reportsQuery.data ?? []).filter(
                (r) => severityFilter === "all" || (r as any).severity === severityFilter
              );
              return (
            <div className="space-y-3">
              {reportsQuery.isLoading ? (
                <div className="text-white/65 text-center py-8">Loading reports...</div>
              ) : reportsQuery.isError ? (
                <DidNotLoad className="text-white" onRetry={() => reportsQuery.refetch()} retrying={reportsQuery.isFetching}>The reports didn't load, so there may be some we can't see.</DidNotLoad>
              ) : displayedReports.length === 0 ? (
                <div className="text-center py-12">
                  <Check className="w-12 h-12 text-[#7dd87d]/75 mx-auto mb-3" />
                  <p className="text-white/70">No {reportFilter || ''} reports</p>
                </div>
              ) : (
                displayedReports.map((report) => (
                  <div key={report.id} className="bg-white/5 border border-white/10 rounded-xl p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1 basis-60">
                        <div className="flex flex-wrap items-center gap-2 mb-1">
                          {(report as any).severity === "hard" ? (
                            <span className="shrink-0 whitespace-nowrap text-xs font-semibold text-red-200 bg-red-400/10 px-2 py-0.5 rounded-full">🚩 Hard Stop</span>
                          ) : (
                            <span className="shrink-0 whitespace-nowrap text-xs font-semibold text-amber-200 bg-amber-400/10 px-2 py-0.5 rounded-full">🖐 Tend to</span>
                          )}
                          <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                            report.reason === 'spam' ? 'bg-yellow-500/20 text-yellow-200' :
                            report.reason === 'harassment' ? 'bg-red-500/20 text-red-200' :
                            report.reason === 'inappropriate' ? 'bg-orange-500/20 text-orange-200' :
                            'bg-blue-500/20 text-blue-200'
                          }`}>
                            {report.reason}
                          </span>
                          <span className={`text-xs px-2 py-0.5 rounded-full ${
                            report.status === 'pending' ? 'bg-yellow-500/20 text-yellow-200' :
                            report.status === 'actioned' ? 'bg-green-500/20 text-green-200' :
                            'bg-white/10 text-white/70'
                          }`}>
                            {report.status}
                          </span>
                        </div>
                        <p className="text-white/70 text-sm">
                          Reported by <span className="text-white font-medium">{report.reporterName}</span>
                          {report.postId && <span> on <Link href={`/community/post/${report.postId}`} className="font-medium text-[#7dd87d] underline underline-offset-2">post #{report.postId}</Link></span>}
                          {report.replyId && <span> on reply #{report.replyId}</span>}
                        </p>
                        {report.details && (
                          <p className="text-white/70 text-xs mt-1">{report.details}</p>
                        )}
                        <p className="text-white/70 text-xs mt-1">
                          {new Date(report.createdAt).toLocaleString()}
                        </p>
                      </div>
                      {report.status === 'pending' && (
                        <div className="flex gap-1.5 flex-shrink-0">
                          <Button
                            size="sm"
                            onClick={() => updateReportMutation.mutate({ id: report.id, status: 'actioned' })}
                            className="bg-red-500/20 text-red-200 hover:bg-red-500/30 h-8 px-2"
                          >
                            <AlertTriangle className="w-3 h-3 mr-1" /> Action
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => updateReportMutation.mutate({ id: report.id, status: 'dismissed' })}
                            className="border-white/20 text-white/75 hover:bg-white/10 h-8 px-2"
                          >
                            Dismiss
                          </Button>
                        </div>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
              );
            })()}
          </div>
        )}

        {/* Moderators Tab */}
        {activeTab === 'moderators' && (
          <div>
            {/* Add Moderator */}
            <div className="bg-white/5 border border-white/10 rounded-xl p-4 mb-6">
              <h3 className="text-white font-medium text-sm mb-3">Add Moderator</h3>
              <div className="flex gap-2">
                <input
                  type="number"
                  value={newModUserId}
                  onChange={(e) => setNewModUserId(e.target.value)}
                  placeholder="User ID"
                  className="flex-1 bg-white/10 border border-white/45 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#7dd87d]/50"
                />
                <Button
                  onClick={() => newModUserId && addModMutation.mutate({ userId: parseInt(newModUserId) })}
                  disabled={!newModUserId || addModMutation.isPending}
                  className="bg-[#7dd87d] text-[#1a472a] hover:bg-[#9de89d]"
                >
                  <Plus className="w-4 h-4 mr-1" /> Add
                </Button>
              </div>
              <p className="text-white/60 text-xs mt-2">Enter the user ID from the database to grant moderator privileges.</p>
            </div>

            {/* Moderator List */}
            <div className="space-y-2">
              {moderatorsQuery.isError ? <DidNotLoad className="text-white" onRetry={() => moderatorsQuery.refetch()} retrying={moderatorsQuery.isFetching}>The moderators didn't load, so there may be some we can't see.</DidNotLoad> : moderatorsQuery.data?.length === 0 ? (
                <div className="text-center py-8">
                  <Shield className="w-10 h-10 text-white/60 mx-auto mb-3" />
                  <p className="text-white/65 text-sm">No moderators assigned yet</p>
                </div>
              ) : (
                moderatorsQuery.data?.map((mod) => (
                  <div key={mod.id} className="bg-white/5 border border-white/10 rounded-xl p-4 flex items-center justify-between">
                    <div>
                      <p className="text-white font-medium text-sm">{mod.userName}</p>
                      <p className="text-white/65 text-xs">User ID: {mod.userId} | Added {new Date(mod.createdAt).toLocaleDateString()}</p>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => removeModMutation.mutate({ userId: mod.userId })}
                      className="border-red-500/30 text-red-200 hover:bg-red-500/10 h-8"
                    >
                      <Trash2 className="w-3 h-3 mr-1" /> Remove
                    </Button>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* Bans Tab */}
        {activeTab === 'bans' && (
          <div>
            {/* Ban User Form */}
            <div className="bg-white/5 border border-white/10 rounded-xl p-4 mb-6">
              <h3 className="text-white font-medium text-sm mb-3">Ban User</h3>
              <div className="space-y-2">
                <div className="flex gap-2">
                  <input
                    type="number"
                    value={banUserId}
                    onChange={(e) => setBanUserId(e.target.value)}
                    placeholder="User ID"
                    className="w-32 bg-white/10 border border-white/45 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#7dd87d]/50"
                  />
                  <input
                    type="number"
                    value={banDays}
                    onChange={(e) => setBanDays(e.target.value)}
                    placeholder="Days (empty = permanent)"
                    className="w-48 bg-white/10 border border-white/45 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#7dd87d]/50"
                  />
                </div>
                <input
                  type="text"
                  value={banReason}
                  onChange={(e) => setBanReason(e.target.value)}
                  placeholder="Reason for ban"
                  className="w-full bg-white/10 border border-white/45 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#7dd87d]/50"
                />
                <Button
                  onClick={() => banUserId && banMutation.mutate({
                    userId: parseInt(banUserId),
                    reason: banReason || undefined,
                    days: banDays ? parseInt(banDays) : undefined,
                  })}
                  disabled={!banUserId || banMutation.isPending}
                  className="bg-red-500/20 text-red-200 hover:bg-red-500/30"
                >
                  <Ban className="w-4 h-4 mr-1" /> Ban User
                </Button>
              </div>
            </div>

            {/* Banned Users List */}
            <div className="space-y-2">
              {bannedUsersQuery.isError ? <DidNotLoad className="text-white" onRetry={() => bannedUsersQuery.refetch()} retrying={bannedUsersQuery.isFetching}>The banned users didn't load, so there may be some we can't see.</DidNotLoad> : bannedUsersQuery.data?.length === 0 ? (
                <div className="text-center py-8">
                  <Check className="w-10 h-10 text-[#7dd87d]/75 mx-auto mb-3" />
                  <p className="text-white/65 text-sm">No banned users</p>
                </div>
              ) : (
                bannedUsersQuery.data?.map((ban) => (
                  <div key={ban.id} className="bg-white/5 border border-white/10 rounded-xl p-4 flex items-center justify-between">
                    <div>
                      <p className="text-white font-medium text-sm">{ban.userName}</p>
                      <p className="text-white/65 text-xs">
                        Banned by {ban.bannedByName} | {ban.reason || 'No reason given'}
                      </p>
                      <p className="text-white/70 text-xs">
                        {ban.expiresAt ? `Expires: ${new Date(ban.expiresAt).toLocaleDateString()}` : 'Permanent'}
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => unbanMutation.mutate({ userId: ban.userId })}
                      className="border-[#7dd87d]/30 text-[#7dd87d] hover:bg-[#7dd87d]/10 h-8"
                    >
                      Unban
                    </Button>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {activeTab === 'hidden' && (
          <div className="space-y-6">
            <p className="text-white/70 text-sm">
              Hidden threads and replies stay in the database. Unhide puts them back on the public forum.
            </p>
            <div>
              <h2 className="text-white font-semibold mb-3">Posts</h2>
              <div className="space-y-3">
                {hiddenQuery.isError ? <DidNotLoad className="text-white" onRetry={() => hiddenQuery.refetch()} retrying={hiddenQuery.isFetching}>The hidden posts didn't load, so there may be some we can't see.</DidNotLoad> : (hiddenQuery.data?.posts.length ?? 0) === 0 ? (
                  <div className="bg-white/5 border border-white/10 rounded-xl p-6 text-center">
                    <p className="text-white/65 text-sm">No hidden posts</p>
                  </div>
                ) : hiddenQuery.data?.posts.map((post) => (
                  <div key={post.id} className="bg-white/5 border border-white/10 rounded-xl p-4 flex items-center justify-between gap-3">
                    <div>
                      <p className="text-white font-medium text-sm">{post.title}</p>
                      <p className="text-white/65 text-xs">Post {post.id}</p>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => unhideMutation.mutate({ target: "post", id: post.id, hidden: false })}
                      className="border-[#7dd87d]/30 text-[#7dd87d] hover:bg-[#7dd87d]/10 h-8"
                    >
                      Unhide
                    </Button>
                  </div>
                ))}
              </div>
            </div>
            <div>
              <h2 className="text-white font-semibold mb-3">Replies</h2>
              <div className="space-y-3">
                {hiddenQuery.isError ? <DidNotLoad className="text-white" onRetry={() => hiddenQuery.refetch()} retrying={hiddenQuery.isFetching}>The hidden replies didn't load, so there may be some we can't see.</DidNotLoad> : (hiddenQuery.data?.replies.length ?? 0) === 0 ? (
                  <div className="bg-white/5 border border-white/10 rounded-xl p-6 text-center">
                    <p className="text-white/65 text-sm">No hidden replies</p>
                  </div>
                ) : hiddenQuery.data?.replies.map((reply) => (
                  <div key={reply.id} className="bg-white/5 border border-white/10 rounded-xl p-4 flex items-center justify-between gap-3">
                    <div>
                      <p className="text-white font-medium text-sm">{reply.excerpt || "Reply"}</p>
                      <p className="text-white/65 text-xs">Reply {reply.id} on post {reply.postId}</p>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => unhideMutation.mutate({ target: "reply", id: reply.id, hidden: false })}
                      className="border-[#7dd87d]/30 text-[#7dd87d] hover:bg-[#7dd87d]/10 h-8"
                    >
                      Unhide
                    </Button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
    </AdminChrome>
  );
}

export default function AdminModeration() {
  return (
    <AdminAuthGate>
      <AdminModerationPanel />
    </AdminAuthGate>
  );
}

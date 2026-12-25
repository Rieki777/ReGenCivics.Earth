/**
 * Community Proposals page.
 * Signal-based governance: submit proposals, vote, filter by category and status.
 */
import { useState, useMemo, useRef, useEffect, type MutableRefObject } from "react";
import { ChevronUp, Plus, X, Send, Filter } from "lucide-react";
import { SEO } from "@/components/SEO";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { quietly } from "@/lib/pressFailed";
import { askFirst, DidNotLoad, honest } from "@/components/DidNotLoad";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { getLoginUrl } from "@/const";
import { AnimatedSection } from "@/components/AnimatedSection";
import { PageTransition } from "@/components/PageTransition";
import { BackButton } from "@/components/BackButton";

const CATEGORIES = [
  { value: "fund_allocation", label: "Fund Allocation" },
  { value: "game_variable", label: "Game Variable Change" },
  { value: "new_quest", label: "New Quest" },
  { value: "food_economy", label: "Food Economy" },
  { value: "platform_feature", label: "Platform Feature" },
  { value: "community", label: "Community Initiative" },
  { value: "bff_initiative", label: "BFF Initiative" },
  { value: "partnership", label: "Partnership" },
  { value: "community_agreement", label: "Community Agreement" },
  { value: "other", label: "Other" },
] as const;

const TEMPLATE_TYPES = [
  { value: "fund_allocation", label: "Fund Allocation" },
  { value: "game_variable_change", label: "Game Variable Change" },
  { value: "new_quest", label: "New Quest" },
  { value: "food_economy", label: "Food Economy" },
  { value: "platform_feature", label: "Platform Feature" },
  { value: "community_initiative", label: "Community Initiative" },
  { value: "bff_initiative", label: "BFF Initiative" },
  { value: "partnership", label: "Partnership" },
] as const;

const STATUS_OPTIONS = [
  { value: "signaling", label: "Signaling", color: "bg-blue-500/10 text-blue-400 border-blue-500/20" },
  { value: "threshold_reached", label: "Threshold Reached", color: "bg-amber-500/10 text-amber-400 border-amber-500/20" },
  { value: "in_review", label: "In Review", color: "bg-purple-500/10 text-purple-400 border-purple-500/20" },
  { value: "approved", label: "Approved", color: "bg-[#7dd87d]/10 text-[#7dd87d] border-[#7dd87d]/20" },
  { value: "rejected", label: "Rejected", color: "bg-red-500/10 text-red-400 border-red-500/20" },
  { value: "implemented", label: "Implemented", color: "bg-teal-500/10 text-teal-400 border-teal-500/20" },
];

function getCategoryLabel(value: string) {
  return CATEGORIES.find(c => c.value === value)?.label ?? value;
}

function getStatusStyle(value: string) {
  return STATUS_OPTIONS.find(s => s.value === value) ?? STATUS_OPTIONS[0];
}

function formatDate(dateStr: string) {
  const d = new Date(dateStr);
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

type ProposalDraft = { title: string; description: string; category: string; templateType: string };
const EMPTY_DRAFT: ProposalDraft = { title: "", description: "", category: "", templateType: "" };

/**
 * The proposal form keeps its own text, so a keystroke re-renders the form
 * and not the page and its list of proposals behind the dialog (STEERING.md
 * section 13). The page holds the draft in a ref, so closing and reopening
 * the dialog keeps what was typed. The page owns the submit (pending, error
 * and success), so a dialog closed and reopened mid-submit still shows it.
 */
function ProposalForm({ draft, pending, errorMessage, onSubmit }: {
  draft: MutableRefObject<ProposalDraft>;
  pending: boolean;
  errorMessage: string | null;
  onSubmit: (values: { title: string; description: string; category: any; templateType?: string }) => void;
}) {
  const [title, setTitle] = useState(draft.current.title);
  const [description, setDescription] = useState(draft.current.description);
  const [category, setCategory] = useState<string>(draft.current.category);
  const [templateType, setTemplateType] = useState<string>(draft.current.templateType);
  useEffect(() => {
    draft.current = { title, description, category, templateType };
  }, [draft, title, description, category, templateType]);

  function handleSubmit() {
    if (!title.trim() || !description.trim() || !category) return;
    onSubmit({
      title: title.trim(),
      description: description.trim(),
      category: category as any,
      templateType: templateType || undefined,
    });
  }

  return (
    <div className="space-y-4 mt-2">
      <input
        value={title}
        onChange={e => setTitle(e.target.value)}
        placeholder="Proposal title"
        className="w-full bg-white/10 border border-white/45 text-white rounded-xl px-4 py-3 text-sm placeholder:text-white/70 outline-none focus:ring-1 focus:ring-[#7dd87d]/50"
        maxLength={200}
      />
      <textarea
        value={description}
        onChange={e => setDescription(e.target.value)}
        placeholder="Describe your proposal. What should change and why?"
        className="w-full bg-white/10 border border-white/45 text-white rounded-xl px-4 py-3 text-sm placeholder:text-white/70 outline-none focus:ring-1 focus:ring-[#7dd87d]/50 min-h-[120px] resize-y"
      />
      <select
        value={category}
        onChange={e => setCategory(e.target.value)}
        className="w-full bg-white/10 border border-white/45 text-white rounded-xl px-4 py-3 text-sm outline-none"
      >
        <option value="" className="bg-[#1a472a]">Select category</option>
        {CATEGORIES.map(c => (
          <option key={c.value} value={c.value} className="bg-[#1a472a]">{c.label}</option>
        ))}
      </select>
      <select
        value={templateType}
        onChange={e => setTemplateType(e.target.value)}
        className="w-full bg-white/10 border border-white/45 text-white rounded-xl px-4 py-3 text-sm outline-none"
      >
        <option value="" className="bg-[#1a472a]">Template type (optional)</option>
        {TEMPLATE_TYPES.map(t => (
          <option key={t.value} value={t.value} className="bg-[#1a472a]">{t.label}</option>
        ))}
      </select>
      <Button
        onClick={handleSubmit}
        disabled={!title.trim() || !description.trim() || !category || pending}
        className="bg-[#7dd87d] text-[#1a472a] hover:bg-[#9de89d] font-bold rounded-full px-6 w-full"
      >
        <Send className="w-4 h-4 mr-2" />
        {pending ? "Submitting..." : "Submit Proposal"}
      </Button>
      {errorMessage !== null && (
        <p className="text-red-400 text-sm">{errorMessage}</p>
      )}
    </div>
  );
}

export default function Proposals() {
  const { user, isAuthenticated } = useAuth();
  const [categoryFilter, setCategoryFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);

  const draft = useRef<ProposalDraft>(EMPTY_DRAFT);

  const proposalsQuery = honest(trpc.proposals.list.useQuery({
    category: categoryFilter || undefined,
    status: statusFilter || undefined,
    limit: 50,
  }));
  const myVotesQuery = trpc.proposals.myVotes.useQuery(undefined, { enabled: isAuthenticated });

  const createMutation = trpc.proposals.create.useMutation({
    ...quietly,
    onSuccess: () => {
      draft.current = EMPTY_DRAFT;
      setDialogOpen(false);
      proposalsQuery.refetch();
    },
  });

  // A vote shows at once; the server's answer settles it (STEERING.md section 13).
  const utils = trpc.useUtils();
  const voteLocally = async (proposalId: number, voted: boolean) => {
    const listKey = { category: categoryFilter || undefined, status: statusFilter || undefined, limit: 50 };
    await Promise.all([utils.proposals.list.cancel(listKey), utils.proposals.myVotes.cancel()]);
    const prev = { listKey, list: utils.proposals.list.getData(listKey), votes: utils.proposals.myVotes.getData() };
    // Both queries come back from raw SQL typed as any, so the shapes are spelled out here.
    utils.proposals.myVotes.setData(undefined, (old: number[] | undefined) => (voted ? [...(old ?? []), proposalId] : (old ?? []).filter((id: number) => id !== proposalId)));
    utils.proposals.list.setData(listKey, (old: Array<{ id: number; signalVoteCount?: number | null }> | undefined) =>
      old?.map((p) => (p.id === proposalId ? { ...p, signalVoteCount: Math.max(0, (p.signalVoteCount ?? 0) + (voted ? 1 : -1)) } : p)),
    );
    return prev;
  };
  // Rolled back in onSettled, not onError, so main.tsx's onError (the
  // too-many-requests toast) still runs.
  const settle = (error: unknown, ctx?: Awaited<ReturnType<typeof voteLocally>>) => {
    if (error && ctx) {
      utils.proposals.list.setData(ctx.listKey, ctx.list);
      utils.proposals.myVotes.setData(undefined, ctx.votes);
    }
    proposalsQuery.refetch();
    myVotesQuery.refetch();
  };

  const signalVoteMutation = trpc.proposals.signalVote.useMutation({
    onMutate: ({ proposalId }) => voteLocally(proposalId, true),
    onSettled: (_data, error, _vars, ctx) => settle(error, ctx),
  });

  const removeVoteMutation = trpc.proposals.removeVote.useMutation({
    onMutate: ({ proposalId }) => voteLocally(proposalId, false),
    onSettled: (_data, error, _vars, ctx) => settle(error, ctx),
  });

  const myVotes = useMemo(() => new Set(myVotesQuery.data || []), [myVotesQuery.data]);
  const proposals = proposalsQuery.data || [];

  // Co-Creator+ check: explorer is the base tier, everything else qualifies
  const isCoCreatorPlus = isAuthenticated && user && (user as any).citizenshipTier && (user as any).citizenshipTier !== "explorer";

  function handleVote(proposalId: number) {
    if (!isAuthenticated) {
      window.location.href = getLoginUrl();
      return;
    }
    if (askFirst(myVotesQuery, "Your earlier votes haven't loaded yet.")) return;
    if (myVotes.has(proposalId)) {
      removeVoteMutation.mutate({ proposalId });
    } else {
      signalVoteMutation.mutate({ proposalId });
    }
  }

  return (
    <PageTransition>
      <div className="min-h-screen bg-gradient-to-b from-[#0d2818] via-[#1a472a] to-[#0d2818]">
        <SEO
          title="Community Proposals | ReGen Civics"
          description="Shape the direction of ReGen Civics. Submit proposals, signal your support, and help the community decide what matters."
        />
        <BackButton />

        {/* Hero */}
        <section className="relative pt-24 pb-10 px-4">
          <div className="max-w-3xl mx-auto text-center">
            <AnimatedSection>
              <h1
                className="text-3xl md:text-5xl font-bold text-white mb-4"
                style={{ fontFamily: "var(--font-display)" }}
              >
                Community Proposals
              </h1>
              <p className="text-white/70 text-base max-w-xl mx-auto mb-8">
                Shape the direction of ReGen Civics. Submit proposals, signal your support, and help the community decide what matters.
              </p>
            </AnimatedSection>

            {isAuthenticated ? (
              <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
                <DialogTrigger asChild>
                  <Button className="bg-[#7dd87d] text-[#1a472a] hover:bg-[#9de89d] font-bold px-6 py-3 rounded-full min-h-[44px]">
                    <Plus className="w-4 h-4 mr-2" />
                    Submit a Proposal
                  </Button>
                </DialogTrigger>
                <DialogContent className="bg-[#1a472a] border border-white/20 text-white max-w-lg">
                  <DialogHeader>
                    <DialogTitle className="text-white text-lg font-bold">Submit a Proposal</DialogTitle>
                  </DialogHeader>
                  {!isCoCreatorPlus ? (
                    <div className="mt-2 space-y-4">
                      <p className="text-white/85 text-sm leading-relaxed">
                        Submitting a proposal is reserved for the Co-Creator citizenship tier and above. Co-Creators have completed the Welcome Aboard quests, made their first contribution claim, and stepped into shared decision-making for the movement.
                      </p>
                      <p className="text-white/85 text-sm leading-relaxed">
                        You can still vote on existing proposals and help shape the direction by signaling your support.
                      </p>
                      <div className="flex flex-col sm:flex-row gap-3 pt-2">
                        <a
                          href="/quest"
                          className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-3 rounded-full bg-[#7dd87d] text-[#1a472a] font-bold text-sm min-h-[44px]"
                        >
                          Start the Welcome Quests
                        </a>
                        <a
                          href="/profile?tab=citizenship"
                          className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-3 rounded-full border border-white/20 text-white hover:bg-white/10 font-semibold text-sm min-h-[44px]"
                        >
                          Check your tier
                        </a>
                      </div>
                    </div>
                  ) : (
                  <ProposalForm
                    draft={draft}
                    pending={createMutation.isPending}
                    errorMessage={createMutation.isError ? createMutation.error?.message || "Something went wrong." : null}
                    onSubmit={createMutation.mutate}
                  />
                  )}
                </DialogContent>
              </Dialog>
            ) : (
              <a
                href={getLoginUrl()}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-full bg-[#7dd87d] text-[#1a472a] font-bold min-h-[44px]"
              >
                Sign In to Participate
              </a>
            )}
            {isAuthenticated && !isCoCreatorPlus && (
              <p className="text-white/60 text-xs mt-3">
                Submitting needs the Co-Creator tier; voting is open to every signed-in member.
              </p>
            )}
          </div>
        </section>

        {/* Filter bar */}
        <section className="max-w-3xl mx-auto px-4 mb-6">
          <div className="flex flex-wrap items-center gap-3">
            <Filter className="w-4 h-4 text-white/60" />
            <select
              value={categoryFilter}
              onChange={e => setCategoryFilter(e.target.value)}
              className="bg-white/10 border border-white/45 text-white rounded-lg px-3 py-1.5 text-sm outline-none"
            >
              <option value="" className="bg-[#1a472a]">All Categories</option>
              {CATEGORIES.map(c => (
                <option key={c.value} value={c.value} className="bg-[#1a472a]">{c.label}</option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={e => setStatusFilter(e.target.value)}
              className="bg-white/10 border border-white/45 text-white rounded-lg px-3 py-1.5 text-sm outline-none"
            >
              <option value="" className="bg-[#1a472a]">All Statuses</option>
              {STATUS_OPTIONS.map(s => (
                <option key={s.value} value={s.value} className="bg-[#1a472a]">{s.label}</option>
              ))}
            </select>
            <span className="text-white/60 text-sm ml-auto">
              {proposals.length} proposal{proposals.length !== 1 ? "s" : ""}
            </span>
          </div>
        </section>

        {/* Proposal cards */}
        <div className="max-w-3xl mx-auto px-4 pb-20">
          {proposalsQuery.isLoading ? (
            <div className="text-center py-12 text-white/60">Loading proposals...</div>
          ) : proposalsQuery.failed ? (
            <DidNotLoad className="text-white" query={proposalsQuery}>The proposals didn't load.</DidNotLoad>
          ) : proposals.length === 0 ? (
            <div className="text-center py-12 text-white/60">
              No proposals yet. Be the first to submit one.
            </div>
          ) : (
            <div className="space-y-3">
              {proposals.map((p: any, i: number) => {
                const hasVoted = myVotes.has(p.id);
                const status = getStatusStyle(p.status);
                return (
                  <AnimatedSection key={p.id} delay={i * 0.03}>
                    <div className={`rounded-xl p-5 transition-colors border ${p.isExample ? "bg-[#7dd87d]/[0.06] border-dashed border-[#7dd87d]/30" : "bg-white/5 border-white/10 hover:border-white/20"}`}>
                      <div className="flex gap-3">
                        {/* Vote button. A demonstration proposal takes no votes,
                            so it shows the count without an action. */}
                        {p.isExample ? (
                          <div className="flex flex-col items-center gap-0.5 min-w-[44px] pt-1 text-white/40">
                            <ChevronUp className="w-5 h-5" />
                            <span className="text-sm font-bold">{p.signalVoteCount ?? 0}</span>
                          </div>
                        ) : (
                          <button
                            onClick={() => handleVote(p.id)}
                            className={`flex flex-col items-center gap-0.5 min-w-[44px] pt-1 transition-colors ${
                              hasVoted ? "text-[#7dd87d]" : "text-white/60 hover:text-[#7dd87d]"
                            }`}
                            aria-label={hasVoted ? "Remove vote" : "Signal vote"}
                          >
                            <ChevronUp className="w-5 h-5" />
                            <span className="text-sm font-bold">{p.signalVoteCount ?? 0}</span>
                          </button>
                        )}

                        {/* Content */}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 mb-1 flex-wrap">
                            {p.isExample && (
                              <span className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-[#7dd87d]/15 border border-[#7dd87d]/40 text-[#7dd87d] text-[10px] font-bold uppercase tracking-wide">
                                Example
                              </span>
                            )}
                            <h3 className="font-bold text-white text-sm">{p.title}</h3>
                            <Badge variant="outline" className={`text-[10px] px-2 py-0.5 rounded-full border ${status.color}`}>
                              {status.label}
                            </Badge>
                            <Badge variant="outline" className="text-[10px] px-2 py-0.5 rounded-full bg-white/10 text-white/60 border border-white/10">
                              {getCategoryLabel(p.category)}
                            </Badge>
                          </div>
                          <p className="text-white/60 text-sm mb-2 line-clamp-2">{p.description}</p>
                          <div className="flex items-center gap-3 text-white/70 text-xs">
                            <span>{p.authorName ?? `User #${p.authorId}`}</span>
                            {p.createdAt && <span>{formatDate(p.createdAt)}</span>}
                          </div>
                        </div>
                      </div>
                    </div>
                  </AnimatedSection>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </PageTransition>
  );
}

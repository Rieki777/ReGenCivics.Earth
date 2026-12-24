/**
 * /bounties: the public Bounty Board. Work the community needs, each with its
 * reward set before anyone starts. Nothing is open most days, so the empty page
 * has to stand on its own: what a bounty is, how one starts, and something to
 * do today (NoBounties, with its words in shared/bountyCopy.ts).
 */
import { useEffect, useId, useRef, useState, type MutableRefObject } from "react";
import { Link } from "wouter";
import { honest } from "@/components/DidNotLoad";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { toast } from "sonner";
import { Sparkles, Coins, Users, ArrowRight, Plus, Loader2, X } from "lucide-react";
import { BOUNTIES_META, WHAT_A_BOUNTY_IS } from "@shared/bountyCopy";
import { SEO } from "@/components/SEO";
import { BackButton } from "@/components/BackButton";
import { AnimatedSection } from "@/components/AnimatedSection";
import { TaoSpinner } from "@/components/TaoSpinner";
import {
  Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger, DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { BountyBoard, type BountySort } from "@/components/bounty/BountyBoard";
import { NoBounties } from "@/components/bounty/NoBounties";
import { RecentlyCompleted } from "@/components/bounty/RecentlyCompleted";
import { BOUNTY_FIELD, headlineReward, type BoardBounty } from "@/components/bounty/types";

type BountyDraft = { title: string; body: string; tier: "trivial" | "small" | "medium" | "large" };

const GREEN_BUTTON = "bg-[#7dd87d] text-[#1a472a] hover:bg-[#9de89d]";
/** Beside the quests on the empty page, where proposing is the second thing to do. */
const QUIET_BUTTON =
  "inline-flex min-h-11 shrink-0 items-center justify-center rounded-full border border-white/70 bg-transparent px-5 text-sm font-semibold text-white shadow-none transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white";

/**
 * The proposal form keeps its own text, so a keystroke re-renders the form
 * and not the dialog around it (STEERING.md section 13). The dialog holds the
 * draft in a ref, so closing and reopening it keeps what was typed.
 */
function ProposeBountyForm({ draft, pending, onSubmit }: {
  draft: MutableRefObject<BountyDraft>;
  pending: boolean;
  onSubmit: (values: { sourceType: "call_task"; title: string; body: string; tier: BountyDraft["tier"] }) => void;
}) {
  const id = useId();
  const [title, setTitle] = useState(draft.current.title);
  const [body, setBody] = useState(draft.current.body);
  const [tier, setTier] = useState<BountyDraft["tier"]>(draft.current.tier);
  const [tried, setTried] = useState(false);
  const titleField = useRef<HTMLInputElement>(null);
  const bodyField = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    draft.current = { title, body, tier };
  }, [draft, title, body, tier]);

  // The server's own minimums (bounties.propose), said before it has to refuse.
  const titleProblem = title.trim().length < 3 ? "Give it a title of 3 letters or more." : "";
  const bodyProblem = body.trim().length < 10 ? "Say what needs doing, in 10 letters or more." : "";
  const field = (name: "title" | "body", problem: string) => ({
    id: `${id}-${name}`,
    className: `${BOUNTY_FIELD} block w-full`,
    "aria-invalid": tried && problem ? true : undefined,
    "aria-describedby": tried && problem ? `${id}-${name}-problem` : undefined,
  });
  const problemLine = (name: "title" | "body", problem: string) =>
    tried && problem ? <p id={`${id}-${name}-problem`} className="mt-1 text-sm text-[#ffd6a0]">{problem}</p> : null;

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (pending) return;
        setTried(true);
        if (titleProblem) titleField.current?.focus();
        else if (bodyProblem) bodyField.current?.focus();
        else onSubmit({ sourceType: "call_task", title: title.trim(), body: body.trim(), tier });
      }}
    >
      <div className="space-y-4">
        <div>
          <label htmlFor={`${id}-title`} className="mb-1 block text-sm font-medium text-white">Title</label>
          <input ref={titleField} {...field("title", titleProblem)} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={255} placeholder="What needs doing?" />
          {problemLine("title", titleProblem)}
        </div>
        <div>
          <label htmlFor={`${id}-body`} className="mb-1 block text-sm font-medium text-white">Details</label>
          <textarea ref={bodyField} {...field("body", bodyProblem)} value={body} onChange={(e) => setBody(e.target.value)} rows={4} placeholder="The outcome, and why it matters." />
          {problemLine("body", bodyProblem)}
        </div>
        <div>
          <label htmlFor={`${id}-tier`} className="mb-1 block text-sm font-medium text-white">Size</label>
          <select id={`${id}-tier`} value={tier} onChange={(e) => setTier(e.target.value as typeof tier)} className={`${BOUNTY_FIELD} w-full`}>
            <option value="trivial">Trivial, a quick favor</option>
            <option value="small">Small, one clear deliverable</option>
            <option value="medium">Medium, a real piece of work</option>
            <option value="large">Large, a substantial build</option>
          </select>
        </div>
      </div>
      <DialogFooter className="mt-6">
        <Button type="submit" aria-disabled={pending || undefined} className={GREEN_BUTTON}>
          {pending ? <><Loader2 className="mr-1 h-4 w-4 animate-spin" aria-hidden="true" /> Sending</> : "Send for review"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function ProposeBountyDialog({ quiet = false }: { quiet?: boolean }) {
  const [open, setOpen] = useState(false);
  const draft = useRef<BountyDraft>({ title: "", body: "", tier: "small" });
  // The dialog owns the submit, so one reopened mid-submit still shows it sending.
  const utils = trpc.useUtils();
  const propose = trpc.bounties.propose.useMutation({
    onSuccess: () => {
      toast.success("Proposed. A maintainer will review and open it.");
      utils.bounties.listBoard.invalidate();
      setOpen(false);
      // A proposal clears the title and details and keeps the chosen size.
      draft.current = { ...draft.current, title: "", body: "" };
    },
    onError: (e) => toast.error(e.message),
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button className={quiet ? QUIET_BUTTON : GREEN_BUTTON}><Plus className="w-4 h-4 mr-1" aria-hidden="true" /> Propose a bounty</Button>
      </DialogTrigger>
      <DialogContent showCloseButton={false} className="bg-[#0d2818] border-[#7dd87d]/25 text-white md:max-w-lg">
        <DialogHeader>
          <DialogTitle style={{ fontFamily: "var(--font-display)" }}>Propose a bounty</DialogTitle>
          <DialogDescription className="text-white/85">A maintainer reads it, confirms the size and sets the reward before it opens for claiming.</DialogDescription>
        </DialogHeader>
        <ProposeBountyForm draft={draft} pending={propose.isPending} onSubmit={propose.mutate} />
        {/* no-touch-extend keeps it in the corner on phones, where the hub's
            touch rule drops the dialog's own close button to the foot. */}
        <DialogClose className="no-touch-extend absolute top-2 right-2 inline-flex size-9 items-center justify-center rounded-md text-white/80 hover:text-white pointer-coarse:size-11">
          <X className="h-4 w-4" aria-hidden="true" />
          <span className="sr-only">Close</span>
        </DialogClose>
      </DialogContent>
    </Dialog>
  );
}

export default function Bounties() {
  const { isAuthenticated } = useAuth();
  const [sort, setSort] = useState<BountySort>("newest");
  const board = honest(trpc.bounties.listBoard.useQuery({ sort, limit: 100 }, { staleTime: 30_000, placeholderData: (prev) => prev }));
  const bounties = board.data as unknown as BoardBounty[] | undefined;
  const mine = trpc.bounties.listMine.useQuery({}, { enabled: isAuthenticated, staleTime: 60_000 });
  const activeMine = (mine.data ?? []).filter((r: any) => ["filled", "payable", "held"].includes(r.payStatus)).length;

  // Open means someone can claim it. The board also returns claimed work that isn't finished.
  const open = bounties?.filter((b) => b.openRoles.length > 0) ?? [];
  const claimed = bounties?.filter((b) => b.openRoles.length === 0) ?? [];
  const reward = open.reduce((sum, b) => sum + headlineReward(b), 0);
  const circles = new Set(open.map((b) => b.roleCircle).filter(Boolean)).size;

  return (
    <div className="min-h-screen bg-gradient-to-b from-[#0d2818] via-[#1a472a] to-[#0d2818]">
      <SEO title={BOUNTIES_META.title} description={BOUNTIES_META.description} url="/bounties" />
      <BackButton />

      <section className="relative pt-24 pb-8 px-4">
        <AnimatedSection>
          <div className="max-w-4xl mx-auto text-center">
            <Sparkles className="w-10 h-10 text-[#7dd87d] mx-auto mb-4" aria-hidden="true" />
            <h1 className="text-3xl md:text-5xl font-bold text-white mb-3" style={{ fontFamily: "var(--font-display)" }}>Bounties</h1>
            <p className="text-white/90 text-lg max-w-2xl mx-auto text-balance">{WHAT_A_BOUNTY_IS}</p>
            {open.length > 0 && (
              <div className="mt-6 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-sm text-white/90">
                <span className="inline-flex items-center gap-1.5"><Sparkles className="w-4 h-4 text-[#7dd87d]" aria-hidden="true" /> {open.length} open</span>
                {reward > 0 ? <span className="inline-flex items-center gap-1.5"><Coins className="w-4 h-4 text-[#7dd87d]" aria-hidden="true" /> {reward.toLocaleString()} $ReGen available</span> : null}
                {circles > 0 ? <span className="inline-flex items-center gap-1.5"><Users className="w-4 h-4 text-[#7dd87d]" aria-hidden="true" /> {circles} {circles === 1 ? "circle needs" : "circles need"} help</span> : null}
              </div>
            )}
          </div>
        </AnimatedSection>
      </section>

      {/* My work rail */}
      {isAuthenticated && activeMine > 0 ? (
        <section className="max-w-6xl mx-auto px-4 mb-8">
          <Link href="/profile?tab=tasks" className="flex min-h-11 items-center justify-between gap-3 rounded-xl border border-[#7dd87d]/50 bg-[#0d2818] px-4 py-3 text-sm hover:bg-[#1a472a]">
            <span className="text-white">You are working on {activeMine} {activeMine === 1 ? "bounty" : "bounties"}</span>
            <span className="inline-flex shrink-0 items-center gap-1 text-[#7dd87d]">Go to your Tasks <ArrowRight className="w-4 h-4" aria-hidden="true" /></span>
          </Link>
        </section>
      ) : null}

      <div className="max-w-6xl mx-auto px-4 pb-12">
        {!bounties ? (
          board.failed ? (
            <div className="mx-auto max-w-xl rounded-2xl bg-[#f8f5f0] px-5 py-8 text-center text-[#1a472a]">
              <p role="alert">The board didn't load. Check your connection, then try again.</p>
              <Button type="button" onClick={() => board.refetch()} className="mt-4 bg-[#1a472a] text-white hover:bg-[#2d5a3d]">Try again</Button>
            </div>
          ) : (
            <div className="flex justify-center py-20"><TaoSpinner size={48} /><span role="status" className="sr-only">Loading the board</span></div>
          )
        ) : (
          <>
            {open.length === 0 ? (
              <NoBounties
                propose={isAuthenticated
                  ? <ProposeBountyDialog quiet />
                  : <Link href="/sign-in?returnTo=%2Fbounties" className={QUIET_BUTTON}>Sign in to propose one</Link>}
              />
            ) : isAuthenticated ? (
              <div className="mb-4 flex justify-end"><ProposeBountyDialog /></div>
            ) : null}
            <BountyBoard open={open} claimed={claimed} sort={sort} onSort={setSort} />
          </>
        )}
      </div>

      <section className="max-w-6xl mx-auto px-4 pb-24">
        <RecentlyCompleted />
      </section>
    </div>
  );
}

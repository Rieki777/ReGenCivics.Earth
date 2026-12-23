import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { getUpQuest } from "@shared/upGame";
import { takePending, UP_TICKET_PARAM } from "./upPending";
import { missionJoinedWords } from "./upUi";
import { joinedQuestWords } from "./useJoinQuest";

/**
 * Once someone is signed in, do what they signed in for: join the mission or
 * the Quest they picked, or accept the invitation they opened (upPending.ts). The ticket
 * in the address says this page load is that sign-in coming back.
 */
export function usePendingAfterSignIn() {
  const [ticket] = useState(() => new URLSearchParams(window.location.search).get(UP_TICKET_PARAM));
  const { isAuthenticated } = useAuth();
  const utils = trpc.useUtils();
  const signal = trpc.upGame.signal.useMutation({
    onSuccess: (r, sent) => {
      toast.success(missionJoinedWords(r.joinedQuest ? sent.questSlug : undefined));
      utils.upGame.overview.invalidate();
      utils.upGame.me.invalidate();
      utils.upGame.upgrade.invalidate();
    },
    onError: (e) => toast.error(e.message),
  });
  const joinQuest = trpc.upGame.joinQuest.useMutation({
    onSuccess: (_r, sent) => {
      toast.success(joinedQuestWords(getUpQuest(sent.questSlug)?.name ?? ""));
      utils.upGame.overview.invalidate();
      utils.upGame.me.invalidate();
    },
    onError: (e) => toast.error(e.message),
  });
  const accept = trpc.upGame.acceptInvitation.useMutation({
    onSuccess: () => {
      toast.success("Welcome. Your passport is ready to finish.");
      utils.upGame.me.invalidate();
    },
    onError: (e) => toast.error(e.message),
  });
  // Read once, then out of the address, so nobody copies it with the link.
  useEffect(() => {
    if (!ticket) return;
    const url = new URL(window.location.href);
    url.searchParams.delete(UP_TICKET_PARAM);
    // The whole address: a path alone could start with "//", which names another site.
    window.history.replaceState(window.history.state, "", url);
  }, [ticket]);
  useEffect(() => {
    if (!isAuthenticated) return;
    const pending = takePending(ticket);
    if (pending?.kind === "mission") signal.mutate({ upgradeSlug: pending.slug, ...(pending.quest ? { questSlug: pending.quest } : {}) });
    if (pending?.kind === "quest") joinQuest.mutate({ questSlug: pending.slug });
    if (pending?.kind === "invitation") accept.mutate({ token: pending.token });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated]);
}

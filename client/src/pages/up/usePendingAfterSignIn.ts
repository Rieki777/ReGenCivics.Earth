import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { takePending, UP_TICKET_PARAM } from "./upPending";

/**
 * Once someone is signed in, do what they signed in for: signal the mission
 * they picked, or accept the invitation they opened (upPending.ts). The ticket
 * in the address says this page load is that sign-in coming back.
 */
export function usePendingAfterSignIn() {
  const [ticket] = useState(() => new URLSearchParams(window.location.search).get(UP_TICKET_PARAM));
  const { isAuthenticated } = useAuth();
  const utils = trpc.useUtils();
  const signal = trpc.upGame.signal.useMutation({
    onSuccess: () => {
      toast.success("You're a Mission Player now. A curator forms teams from each mission's players.");
      utils.upGame.overview.invalidate();
      utils.upGame.me.invalidate();
      utils.upGame.upgrade.invalidate();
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
    if (pending?.kind === "mission") signal.mutate({ upgradeSlug: pending.slug });
    if (pending?.kind === "invitation") accept.mutate({ token: pending.token });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated]);
}

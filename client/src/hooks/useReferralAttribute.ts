/**
 * useReferralAttribute - Tells the server whose invite a signed-in visitor
 * came through, so a new member shows up on the inviter's profile.
 *
 * It runs for anyone who signs in holding an invite. The server decides whether
 * they count: a member who was already here does not (sharing.attributeSignup).
 * Once it has answered, the invite is used up. Asked to wait, or without an
 * answer, it asks again while the page is open (askAgainLater). An error keeps
 * the invite for the next visit.
 */
import { useEffect, useRef } from "react";
import { useAuth } from "@/_core/hooks/useAuth";
import { askAgainLater } from "@/lib/requestErrors";
import { unpressed } from "@/lib/pressFailed";
import { trpc } from "@/lib/trpc";
import { forgetInvite, recallInvite } from "./useReferralCapture";

export function useReferralAttribute() {
  const { user } = useAuth();
  const attribute = trpc.sharing.attributeSignup.useMutation({ ...unpressed, ...askAgainLater, onSuccess: forgetInvite });
  const asked = useRef(false);

  useEffect(() => {
    if (!user || asked.current) return;
    const ref = recallInvite();
    if (!ref) return;
    asked.current = true;
    attribute.mutate({ ref });
    // attribute is a stable mutation reference; including it in deps
    // would re-fire on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);
}

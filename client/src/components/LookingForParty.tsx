/**
 * LookingForParty — toggle + party matching UI for a single quest.
 * Shown inside the expanded Tier 2 card once the player has started the quest.
 * Displays who else is looking for a party and lets the player toggle their own
 * lookingForParty flag.
 */

import { Link } from "wouter";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { Users, Sparkles, MessageCircle } from "lucide-react";
import { resolveAssetUrl } from "@/lib/utils";

interface LookingForPartyProps {
  questId: string;
  /** True when the player has an active quest signal for this quest */
  isActive: boolean;
}

export function LookingForParty({ questId, isActive }: LookingForPartyProps) {
  const { isAuthenticated } = useAuth();
  const partyMembers = trpc.quest.getPartyMembers.useQuery(
    { questId },
    { staleTime: 60 * 1000 }
  );
  const myActive = trpc.quest.myActiveQuests.useQuery(undefined, {
    enabled: isAuthenticated,
    staleTime: 60 * 1000,
  });

  const toggleMutation = trpc.quest.toggleLookingForParty.useMutation({
    onSettled: () => {
      partyMembers.refetch();
    },
  });

  const members = partyMembers.data ?? [];
  const amLooking = false; // Server returns public list. Unknown local flag, rely on button state.

  if (!isActive) {
    // Before starting, just show how many are partying up.
    if (members.length === 0) return null;
    return (
      <div
        // touch-ok: not a control: stops a click here from opening the quest card around it
        className="mb-3 flex items-center gap-2 text-xs text-[#4a7c59]" onClick={(e) => e.stopPropagation()}>
        <Users className="w-3.5 h-3.5" />
        <span>
          <strong>{members.length}</strong> looking for party on this quest
        </span>
      </div>
    );
  }

  return (
    <div
      // touch-ok: not a control: stops a click here from opening the quest card around it
      className="mb-3 space-y-2" onClick={(e) => e.stopPropagation()}>
      {isAuthenticated && (
        <button
          onClick={(e) => {
            e.stopPropagation();
            toggleMutation.mutate({ questId });
          }}
          disabled={toggleMutation.isPending}
          className="w-full inline-flex items-center justify-center gap-1.5 text-xs px-3 py-1.5 rounded-full border border-amber-400 bg-amber-50 text-amber-800 font-semibold hover:bg-amber-100 transition-colors"
        >
          <Sparkles className="w-3 h-3" />
          {toggleMutation.isPending ? "Updating..." : "Toggle Looking for Party"}
        </button>
      )}
      {members.length > 0 && (
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-xs text-[#1a472a]/75">
            {/* Overlapping 28px faces for a mouse; on touch, 44px faces side by side so each is its own target. */}
            <div className="flex -space-x-2 pointer-coarse:space-x-1">
              {members.slice(0, 5).map((m) => (
                <Link
                  key={m.userId}
                  href={`/messages?userId=${m.userId}`}
                  aria-label={`Message ${m.displayName ?? "player"}`}
                  className="w-7 h-7 pointer-coarse:w-11 pointer-coarse:h-11 rounded-full border-2 border-white bg-[#4a7c59] text-white flex items-center justify-center text-[10px] font-bold overflow-hidden hover:scale-110 hover:z-10 transition-transform relative"
                  title={`Message ${m.displayName ?? "player"}`}
                  onClick={(e) => e.stopPropagation()}
                >
                  {m.avatarUrl ? (
                    <img
                      src={resolveAssetUrl(m.avatarUrl, 128)}
                      alt={m.displayName ?? "Player avatar"}
                      width={28}
                      height={28}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    (m.displayName ?? "?").charAt(0).toUpperCase()
                  )}
                </Link>
              ))}
            </div>
            <span>{members.length} looking for party</span>
          </div>
          <p className="text-[10px] text-[#1a472a]/75 italic flex items-center gap-1">
            <MessageCircle className="w-3 h-3" /> Tap an avatar to message them.
          </p>
        </div>
      )}
      {members.length === 0 && amLooking && (
        <p className="text-xs italic text-[#1a472a]/75">Waiting for other players to join up.</p>
      )}
    </div>
  );
}

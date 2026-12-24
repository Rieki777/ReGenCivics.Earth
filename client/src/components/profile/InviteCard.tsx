/**
 * Your invite link and what came of it, on your own profile.
 *
 * It says only what sharing.ts does: count visits and new members. No code pays
 * $ReGen for an invite. If that changes, change these words in the same commit.
 */
import { useEffect, useState } from "react";
import { CheckCircle2, ClipboardCopy, Share2 } from "lucide-react";
import { useAuth } from "@/_core/hooks/useAuth";
import { unpressed } from "@/lib/pressFailed";
import { honest } from "@/components/DidNotLoad";
import { trpc } from "@/lib/trpc";
import { encodeInviteCode } from "@shared/inviteCode";

export function InviteCard() {
  const { user } = useAuth();
  const utils = trpc.useUtils();
  const { data: stats, failed } = honest(trpc.sharing.myStats.useQuery(undefined, { enabled: !!user, staleTime: 5 * 60_000 }));
  const trackShare = trpc.sharing.trackShare.useMutation({
    ...unpressed, // the link is already copied, and a share we failed to count is no news to them
    onSuccess: () => { void utils.sharing.myStats.invalidate(); },
  });
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1800);
    return () => clearTimeout(timer);
  }, [copied]);

  const shareUrl = user?.id ? `https://regencivics.earth/?ref=${encodeInviteCode(user.id)}` : "";
  const noNumbers = failed || stats?.available === false;

  const handleCopy = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      trackShare.mutate({ contentType: "referral_link", platform: "clipboard" });
    } catch {
      // Clipboard not available; fall back to a manual copy hint.
      window.prompt("Copy this link:", shareUrl);
    }
  };

  const handleNativeShare = async () => {
    if (!shareUrl || typeof navigator === "undefined" || !navigator.share) {
      handleCopy();
      return;
    }
    try {
      await navigator.share({
        title: "ReGen Civics",
        text: "Join me building the regenerative game.",
        url: shareUrl,
      });
      trackShare.mutate({ contentType: "referral_link", platform: "native_share" });
    } catch {
      // User cancelled or share unavailable: silent.
    }
  };

  return (
    <div className="bg-purple-500/5 border border-purple-500/20 rounded-xl p-4 space-y-4">
      <div>
        <h3 className="text-white/70 text-xs mb-2 font-semibold uppercase tracking-wider">Your Mycelium</h3>
        <p className="text-white/80 text-sm leading-relaxed">
          Invite people into the game. When someone opens your link and creates an account within 30 days, they count as
          someone you brought in.
        </p>
        <p className="text-white/70 text-xs leading-relaxed mt-2">
          They need to do both in the same browser, or we can't tell it was you. Invites don't pay $ReGen today.
        </p>
      </div>

      {/* Share link + copy/share buttons */}
      {shareUrl ? (
        <div className="bg-black/30 border border-white/10 rounded-lg p-2 flex items-center gap-2">
          <span className="flex-1 min-w-0 text-white/80 text-xs font-mono truncate" title={shareUrl}>
            {shareUrl}
          </span>
          <button
            type="button"
            onClick={handleCopy}
            className="flex-shrink-0 inline-flex items-center gap-1 px-2.5 py-1 pointer-coarse:min-h-11 rounded-md bg-[#7dd87d] hover:bg-[#9de89d] text-[#0d2818] text-xs font-bold transition-colors"
            aria-label={copied ? "Invite link copied" : "Copy invite link"}
          >
            {copied ? <CheckCircle2 className="w-3 h-3" /> : <ClipboardCopy className="w-3 h-3" />}
            {copied ? "Copied" : "Copy"}
          </button>
          <button
            type="button"
            onClick={handleNativeShare}
            className="flex-shrink-0 inline-flex items-center gap-1 px-2.5 py-1 pointer-coarse:min-h-11 rounded-md bg-white/10 hover:bg-white/15 text-white text-xs font-semibold transition-colors"
            aria-label="Share invite link"
          >
            <Share2 className="w-3 h-3" />
            Share
          </button>
        </div>
      ) : (
        <p className="text-white/70 text-xs italic">Sign in to get a personal invite link.</p>
      )}

      {noNumbers ? (
        <p className="text-white/70 text-xs">Your invite numbers aren't available right now.</p>
      ) : (
        <dl className="grid grid-cols-3 gap-3 text-center">
          <Count label="People joined" value={stats?.joined} color="text-purple-300" />
          <Count label="Link visits" value={stats?.visits} color="text-[#7dd87d]" />
          <Count label="Times shared" value={stats?.shares} color="text-white/80" />
        </dl>
      )}
    </div>
  );
}

/** A zero is a real answer, so a number that hasn't arrived shows as "--". */
function Count({ label, value, color }: { label: string; value: number | undefined; color: string }) {
  return (
    <div className="flex flex-col-reverse justify-end">
      <dt className="text-white/70 text-xs">{label}</dt>
      <dd className={`text-lg font-bold ${color}`}>{value ?? "--"}</dd>
    </div>
  );
}

import { Link, useLocation } from "wouter";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { getUpLeague } from "@shared/upGame";
import { ElementLabel, useUpSignIn } from "./upUi";

export default function UpInvite({ token }: { token: string }) {
  const valid = /^[A-Za-z0-9_-]{16,64}$/.test(token);
  const query = trpc.upGame.invitation.useQuery({ token }, { enabled: valid });
  const { isAuthenticated } = useAuth();
  const signIn = useUpSignIn();
  const [, navigate] = useLocation();
  const utils = trpc.useUtils();
  const accept = trpc.upGame.acceptInvitation.useMutation({
    onSuccess: () => {
      toast.success("Welcome. Your passport is ready to finish.");
      utils.upGame.me.invalidate();
      navigate("/passport");
    },
    onError: (e) => toast.error(e.message),
  });

  if (valid && query.isLoading) {
    return (
      <section className="up-hero">
        <div className="up-wrap"><p className="up-muted">Opening your invitation.</p></div>
      </section>
    );
  }
  const inv = valid ? query.data : null;
  if (!inv) {
    return (
      <section className="up-hero">
        <div className="up-wrap">
          <p className="up-eyebrow">An invitation</p>
          <h1 className="up-h1">This invitation isn't open</h1>
          <p className="up-lead">It may have been withdrawn, or the link may be incomplete. You're welcome to look around and make a passport anyway.</p>
          <Link href="/" className="up-btn">Go to the start</Link>
        </div>
      </section>
    );
  }
  const league = getUpLeague(inv.league);

  return (
    <section className="up-hero">
      <div className="up-wrap" style={{ maxWidth: 820 }}>
        <p className="up-eyebrow">An invitation from {inv.fromName}</p>
        <h1 className="up-h1">Welcome, {inv.name}</h1>
        {inv.personalNote && <p className="up-lead" style={{ whiteSpace: "pre-line" }}>{inv.personalNote}</p>}
        <div className="up-card" style={{ marginBottom: 20 }}>
          {league && <p className="up-p"><ElementLabel league={league.key}>{league.name}</ElementLabel></p>}
          {inv.gamesPlayed && <p className="up-p" style={{ margin: 0 }}>Games played: {inv.gamesPlayed}</p>}
          {!league && !inv.gamesPlayed && (
            <p className="up-p" style={{ margin: 0 }}>Your passport holds your League, your character, the Upgrades you choose and your Stars.</p>
          )}
        </div>
        {inv.accepted ? (
          <Link href="/passport" className="up-btn">Open your passport</Link>
        ) : isAuthenticated ? (
          <button type="button" className="up-btn" disabled={accept.isPending} onClick={() => accept.mutate({ token })}>
            Accept and open my passport
          </button>
        ) : (
          <button
            type="button"
            className="up-btn"
            onClick={() =>
              // The return path is the passport, never this page: the token
              // stays out of Google's address and the email-link row.
              signIn.open(
                "Sign in on this device to accept your invitation. If you open the emailed link on another one, open your invitation there again.",
                "/passport",
                { kind: "invitation", token },
              )
            }
          >
            Sign in to accept
          </button>
        )}
      </div>
    </section>
  );
}

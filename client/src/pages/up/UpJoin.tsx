import { useEffect } from "react";
import { Link, useLocation } from "wouter";
import { quietly } from "@/lib/pressFailed";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { isJoinCode, rememberJoinCode, takeJoinCode } from "./upJoinKey";
import { useUpSignIn } from "./upUi";

/** A passport holder's personal link. The code is kept for an hour, until the visitor is signed in, then recorded once. */
export default function UpJoin({ code }: { code: string }) {
  const { isAuthenticated } = useAuth();
  const signIn = useUpSignIn();
  const [, navigate] = useLocation();
  const utils = trpc.useUtils();
  const record = trpc.upGame.recordJoinCode.useMutation({
    ...quietly,
    onSettled: () => {
      utils.upGame.me.invalidate();
      navigate("/passport");
    },
  });

  useEffect(() => {
    if (!isJoinCode(code)) return;
    if (!isAuthenticated) {
      rememberJoinCode(code);
      return;
    }
    // Signed in on this page: this records it, so UpApp's own recording finds nothing waiting.
    takeJoinCode();
    if (!record.isPending && !record.isSuccess) record.mutate({ code });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, isAuthenticated]);

  return (
    <section className="up-hero">
      <div className="up-wrap">
        <p className="up-eyebrow">An invitation</p>
        <h1 className="up-h1">A Gaian sent you here</h1>
        <p className="up-lead">
          United Planet is a planetary community redesigning our world so that it works for all life. Make your passport, choose the Upgrades you
          want to work on, and meet the people who chose them too.
        </p>
        <div className="up-row">
          {isAuthenticated ? (
            <Link href="/passport" className="up-btn">Open your passport</Link>
          ) : (
            <button type="button" className="up-btn" onClick={() => signIn.open("Sign in to make your passport. Your invitation comes with you.")}>
              Make your passport
            </button>
          )}
          <Link href="/" className="up-btn up-btn-ghost">Look around first</Link>
        </div>
      </div>
    </section>
  );
}

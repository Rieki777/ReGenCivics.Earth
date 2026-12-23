import { useEffect, useLayoutEffect, useState } from "react";
import { toast } from "sonner";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { clearEarlyPress, hasEarlyPress } from "@shared/upEarlyPress";
import { getUpQuest, type UpQuest } from "@shared/upGame";
import { upQuestIsTold } from "@shared/upQuestFuture";
import type { JoinQuest } from "./UpJoinQuestView";
import { useUpSignIn } from "./upUi";

/** What someone sees once they are in a Quest, on its page: where they are, and what comes next. */
export const joinedQuestWords = (slug: string) =>
  `You've joined the ${getUpQuest(slug)?.name} Quest.${upQuestIsTold(slug) ? " Its missions are just below." : ""}`;

/** Joining and leaving one Quest: who is looking, how many are in, and the two acts. */
export function useJoinQuest(quest: UpQuest | null | undefined): JoinQuest {
  const { isAuthenticated, loading } = useAuth();
  const signIn = useUpSignIn();
  const utils = trpc.useUtils();
  const slug = quest?.slug ?? "";
  const overview = trpc.upGame.overview.useQuery(undefined, { staleTime: 30_000 });
  const me = trpc.upGame.me.useQuery(undefined, { enabled: isAuthenticated, staleTime: 30_000 });
  const mine = isAuthenticated ? (me.data?.quests ?? []) : [];

  // Both sides at once, from the answer, so the button and the count agree.
  const settle = (isIn: boolean, joined: number) => {
    utils.upGame.overview.setData(undefined, (o) => o && { ...o, questJoins: { ...o.questJoins, [slug]: joined } });
    utils.upGame.me.setData(undefined, (m) => m && { ...m, quests: [...(isIn ? [{ slug, joinedAt: new Date() }] : []), ...m.quests.filter((q) => q.slug !== slug)] });
    void utils.upGame.me.invalidate();
  };
  const join = trpc.upGame.joinQuest.useMutation({
    onSuccess: (r) => {
      settle(true, r.joined);
      toast.success(joinedQuestWords(slug));
    },
    onError: (e) => toast.error(e.message),
  });
  const leave = trpc.upGame.leaveQuest.useMutation({
    onSuccess: (r) => {
      settle(false, r.joined);
      const kept = (overview.data?.upgrades ?? []).filter((u) => u.questSlugs.includes(slug) && me.data?.signals.some((s) => s.slug === u.slug)).length;
      toast.success(`You've left the ${quest?.name} Quest.${kept === 0 ? "" : ` You're still in the ${kept === 1 ? "mission" : `${kept} missions`} you joined.`}`);
    },
    onError: (e) => toast.error(e.message),
  });

  const onJoin = () => {
    if (!isAuthenticated) {
      signIn.open(`Sign in to join the ${quest?.name} Quest. You're in as soon as you've signed in.`, `/quests/${slug}`, { kind: "quest", slug });
      return;
    }
    join.mutate({ questSlug: slug });
  };

  // Pressed on the server's drawing, which had nobody to answer it.
  const [early, setEarly] = useState(() => hasEarlyPress("join"));
  // A slow phone takes taps between the steps of the app's first drawing, after
  // the line above has run. This runs as that drawing replaces the server's.
  useLayoutEffect(() => {
    if (hasEarlyPress("join")) setEarly(true);
  }, []);
  useEffect(() => {
    if (!early || loading) return;
    clearEarlyPress();
    setEarly(false);
    // The pressed button left with the drawing, so the keyboard goes to this one.
    document.querySelector<HTMLElement>("#root .up-join-slot button")?.focus({ preventScroll: true });
    onJoin();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [early, loading]);

  return {
    joined: mine.some((q) => q.slug === slug),
    count: overview.data ? (overview.data.questJoins?.[slug] ?? 0) : null,
    busy: early || join.isPending || leave.isPending,
    onJoin,
    onLeave: () => leave.mutate({ questSlug: slug }),
  };
}

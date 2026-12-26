import { useEffect, useLayoutEffect, useState } from "react";
import { toast } from "sonner";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { clearEarlyPress, hasEarlyPress } from "@shared/upEarlyPress";
import { afterThe, getUpQuest, type UpQuest } from "@shared/upGame";
import { upQuestIsTold } from "@shared/upQuestFuture";
import type { JoinQuest } from "./UpJoinQuestView";
import { useUpSignIn } from "./upUi";

const nameOf = (slug: string) => afterThe(getUpQuest(slug)?.name ?? "");

/** What someone sees once they are in a Quest, on its page: where they are, and what comes next. */
export const joinedQuestWords = (slug: string) =>
  `You've joined the ${nameOf(slug)} Quest.${upQuestIsTold(slug) ? " Its missions are just below." : ""}`;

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
  // For the Quest that was pressed: by the time it comes, another may be open.
  const settle = (which: string, isIn: boolean, joined: number) => {
    utils.upGame.overview.setData(undefined, (o) => o && { ...o, questJoins: { ...o.questJoins, [which]: joined } });
    utils.upGame.me.setData(undefined, (m) => m && { ...m, quests: [...(isIn ? [{ slug: which, joinedAt: new Date() }] : []), ...m.quests.filter((q) => q.slug !== which)] });
    void utils.upGame.me.invalidate();
  };
  const join = trpc.upGame.joinQuest.useMutation({
    onSuccess: (r, sent) => {
      settle(sent.questSlug, true, r.joined);
      toast.success(joinedQuestWords(sent.questSlug));
    },
    onError: (e) => toast.error(e.message),
  });
  const leave = trpc.upGame.leaveQuest.useMutation({
    onSuccess: (r, sent) => {
      settle(sent.questSlug, false, r.joined);
      const kept = (overview.data?.upgrades ?? []).filter((u) => u.questSlugs.includes(sent.questSlug) && me.data?.signals.some((s) => s.slug === u.slug)).length;
      toast.success(`You've left the ${nameOf(sent.questSlug)} Quest.${kept === 0 ? "" : ` You're still in the ${kept === 1 ? "mission" : `${kept} missions`} you joined.`}`);
    },
    onError: (e) => toast.error(e.message),
  });

  const onJoin = () => {
    if (!isAuthenticated) {
      signIn.open(`Sign in to join the ${nameOf(slug)} Quest. You're in as soon as you've signed in.`, `/quests/${slug}`, { kind: "quest", slug });
      return;
    }
    join.mutate({ questSlug: slug });
  };

  // Pressed on the server's drawing, which had nobody to answer it.
  const pressedHere = `join:${slug}`;
  const [early, setEarly] = useState(() => hasEarlyPress(pressedHere));
  // A slow phone takes taps between the steps of the app's first drawing, after
  // the line above has run. This runs as that drawing replaces the server's.
  useLayoutEffect(() => {
    if (hasEarlyPress(pressedHere)) setEarly(true);
    // Leaving the page before it could be answered takes it back.
    return clearEarlyPress;
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
    slug,
    joined: mine.some((q) => q.slug === slug),
    count: overview.data ? (overview.data.questJoins?.[slug] ?? 0) : null,
    busy: early || join.isPending || leave.isPending,
    onJoin,
    onLeave: () => leave.mutate({ questSlug: slug }),
  };
}

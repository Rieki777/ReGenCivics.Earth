/**
 * /ship/crew-list/confirm and /ship/crew-list/unsubscribe — the double-opt-in
 * landing pages for the crew list (SHIP_V5_FLYWHEEL §4). Reads ?token and calls
 * the matching mutation once, then shows a friendly in-world message.
 */
import { useEffect, useRef, useState } from "react";
import { Link } from "wouter";
import { SEO } from "@/components/SEO";
import { PageWrapper } from "@/components/PageWrapper";
import { quietly } from "@/lib/pressFailed";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { ShipSection, ShipEyebrow, BookNowButton } from "./shipShared";

export default function ShipCrewListAction({ mode }: { mode: "confirm" | "unsubscribe" }) {
  const confirm = trpc.ship.crewList.confirm.useMutation(quietly);
  const unsubscribe = trpc.ship.crewList.unsubscribe.useMutation(quietly);
  const [state, setState] = useState<"working" | "done" | "error" | "trouble" | "noAnswer">("working");
  const ran = useRef(false);

  useEffect(() => {
    if (ran.current) return;
    ran.current = true;
    const token = new URLSearchParams(window.location.search).get("token") ?? "";
    if (!token) { setState("error"); return; }
    const run = mode === "confirm" ? confirm.mutateAsync({ token }) : unsubscribe.mutateAsync({ token });
    run.then(() => setState("done")).catch((failure) => setState(!failure?.data ? "noAnswer" : failure.data.code === "BAD_REQUEST" ? "error" : "trouble"));
  }, [mode]);

  // Only a BAD_REQUEST is about the link. A lost connection or trouble of our
  // own says nothing about it, and nobody is off the list for it.
  const noAnswer = { title: "That didn't go through.", body: "No answer came back. Check your connection, then open the link in your email again." };
  const copy = {
    confirm: {
      noAnswer,
      trouble: { title: "That didn't go through.", body: "Your spot isn't confirmed yet. Please open the link again in a few minutes." },
      working: "Confirming your spot…",
      done: { title: "You're on the crew list.", body: "We'll send word the moment a matching week opens. Fair winds." },
      error: { title: "That link didn't work.", body: "It may have expired. Join again from the booking page and we'll send a fresh one." },
    },
    unsubscribe: {
      noAnswer,
      trouble: { title: "That didn't go through.", body: "You're still on the list. Please open the link again in a few minutes." },
      working: "Taking you off the list…",
      done: { title: "You're off the crew list.", body: "No more crew-list notes. You're always welcome back aboard." },
      error: { title: "That link isn't on the list.", body: "You may be off it already. If our letters still come, press the link in the newest one, or write to us at regencivics.earth/connect." },
    },
  }[mode];

  return (
    <PageWrapper className="ship-page">
      <SEO
        title={mode === "confirm" ? "Confirm your crew list spot" : "Leave the ReGen Ship crew list"}
        description={mode === "confirm" ? "Where the link that confirms a place on the ReGen Ship crew list leads." : "Where the link that ends ReGen Ship crew list emails leads."}
        url={`/ship/crew-list/${mode}`}
      />
      <ShipSection>
        <ShipEyebrow>The crew list</ShipEyebrow>
        {state === "working" ? (
          <p className="text-foreground/80">{copy.working}</p>
        ) : (
          <div className="max-w-xl">
            <h1 className="text-2xl font-bold mb-2">{copy[state].title}</h1>
            <p className="text-foreground/80 mb-4">{copy[state].body}</p>
            <div className="flex flex-wrap gap-3">
              <Link href="/ship"><Button className="bg-[#2f5d3a] text-white hover:bg-[#264a2f]">Back to the ship</Button></Link>
              <BookNowButton size="default" />
            </div>
          </div>
        )}
      </ShipSection>
    </PageWrapper>
  );
}

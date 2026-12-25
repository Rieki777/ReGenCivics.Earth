/**
 * /ship/concierge - The First Mate, the ship's voyage-planning companion. Two
 * modes:
 *  - default: intake (~10 questions) -> generates a 7-day itinerary from
 *    verified map locations -> refine by chat. The planner is shared with the
 *    compact drawer on the treasure map (ShipFirstMate.tsx).
 *  - ?mode=log: the seed-chest QR flow. Log a planting (species, a named place,
 *    photo). No GPS: since 15 Nov 2026 regencivics.earth never records where a
 *    seed went (unify plan section 3.8); only the count is public.
 *
 * The route path and the ship.concierge tRPC namespace are unchanged; only the
 * persona name changed to the First Mate (2026-07-10).
 */
import { useMemo, useState } from "react";
import { SEO } from "@/components/SEO";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { PageWrapper } from "@/components/PageWrapper";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";
import { ShipSection, ShipEyebrow, ShipNavRow, ShipImage, useShipFlags } from "./shipShared";
import { FirstMatePlanner, FIRST_MATE_INTRO } from "./ShipFirstMate";
import { LiveText, useTextStore } from "@/components/ship/ShipFields";

const SPECIES = ["Chestnut", "Oak / acorn", "Apple", "Pear", "Plum", "Walnut", "Hazelnut", "Elderberry", "Other saved fruit seed"];
// Named places only, never coordinates. The healing hole at the home anchorage
// is where most crews plant their harvest.
const PLACES = ["The healing hole at The Sanctuary", "A land project we visited", "Somewhere along the voyage"];

function SeedLogMode() {
  const log = trpc.ship.seeds.log.useMutation();
  const [species, setSpecies] = useState(SPECIES[0]);
  // Typed text kept out of state, so a keystroke re-renders only its field.
  const notes = useTextStore();
  const [place, setPlace] = useState(PLACES[0]);
  const photoUrl = useTextStore();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    try {
      await log.mutateAsync({
        species,
        photoUrl: photoUrl.get() || undefined,
        notes: [`Where: ${place}`, notes.get()].filter(Boolean).join("\n"),
      });
      toast.success("Planting logged. It counts once a crew member verifies it.");
      notes.set(""); photoUrl.set("");
    } catch (err: any) {
      toast.error(err?.message ?? "Please sign in to log a planting.");
    }
  }

  return (
    <ShipSection>
      <ShipEyebrow>Log a planting</ShipEyebrow>
      <h1 className="text-3xl font-bold mb-3">You planted something. Tell the ship.</h1>
      <p className="text-foreground/80 mb-5">One card, one log. Every verified planting adds to the count of seeds the crews have planted.</p>
      <form onSubmit={submit} className="space-y-4 max-w-lg">
        <div>
          <Label htmlFor="species">What did you plant?</Label>
          <select id="species" value={species} onChange={(e) => setSpecies(e.target.value)} className="w-full h-10 rounded-md border bg-background px-3">
            {SPECIES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
        <div>
          <Label htmlFor="place">Where?</Label>
          <select id="place" value={place} onChange={(e) => setPlace(e.target.value)} className="w-full h-10 rounded-md border bg-background px-3">
            {PLACES.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
        </div>
        <div>
          <Label htmlFor="photo">Photo URL (optional)</Label>
          <LiveText store={photoUrl}>
            {(text) => <Input id="photo" value={text} onChange={(e) => photoUrl.set(e.target.value)} placeholder="https://…" />}
          </LiveText>
        </div>
        <div>
          <Label htmlFor="pnotes">Notes (optional)</Label>
          <LiveText store={notes}>
            {(text) => <Textarea id="pnotes" value={text} onChange={(e) => notes.set(e.target.value)} rows={2} maxLength={1000} />}
          </LiveText>
        </div>
        <Button type="submit" disabled={log.isPending} className="bg-[#2f5d3a] text-white hover:bg-[#264a2f]">{log.isPending ? "Logging…" : "Log this planting"}</Button>
      </form>
    </ShipSection>
  );
}

export default function ShipConcierge() {
  const mode = useMemo(() => new URLSearchParams(window.location.search).get("mode"), []);
  const flags = useShipFlags();

  if (mode === "log") {
    return (
      <PageWrapper className="ship-page">
        <SEO title="Log a Planting" description="Log a seed planting aboard the ReGen Ship." url="/ship/concierge" />
        <ShipNavRow />
        <SeedLogMode />
      </PageWrapper>
    );
  }

  return (
    <PageWrapper className="ship-page">
      <SEO title="The First Mate" description="Ahoy. Let the First Mate chart your voyage through Cascadia." url="/ship/concierge" />
      <ShipNavRow />
      <ShipSection>
        <div className="grid md:grid-cols-[1fr_2fr] gap-6 items-start mb-6">
          <div className="aspect-square max-w-[220px]"><ShipImage name="ship-concierge-captain.jpg" alt="The ship's First Mate." className="h-full" /></div>
          <div>
            <ShipEyebrow>The First Mate</ShipEyebrow>
            <h1 className="text-3xl font-bold mb-2">Ahoy. I'm your First Mate.</h1>
            <p className="text-foreground/80">{FIRST_MATE_INTRO}</p>
            {!flags.concierge && <p className="text-sm text-amber-700 dark:text-amber-400 mt-2">The First Mate is not aboard yet. Check back soon, or explore the <a href="/ship/map" className="underline">Sea Chart</a>.</p>}
          </div>
        </div>

        <div className="max-w-2xl">
          <FirstMatePlanner conciergeAboard={flags.concierge} />
        </div>
      </ShipSection>
    </PageWrapper>
  );
}

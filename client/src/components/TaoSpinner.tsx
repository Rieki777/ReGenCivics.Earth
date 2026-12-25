/**
 * TaoSpinner - Seed of Life spinner over a quote, a new one for each wait
 * Used as the global loading/transition state across all pages
 */
import { useState, useEffect } from "react";
import { SeedOfLifeSpinner } from "./SeedOfLifeSpinner";

/**
 * What people read while they wait. Every line was looked up on 2026-12-25,
 * in the book it comes from where that could be found, and the note beside it
 * says where. Of the seventy that stood here, seventeen carried a wrong name or
 * chapter ("We are the ones we have been waiting for" is June Jordan's), and
 * six had lost their author's own wording. Seventeen are gone: twelve nobody
 * could be shown to have said, and five that were by somebody else entirely.
 * A new one goes in with the place where it stands, and never from a page of
 * collected quotes: those copy each other's mistakes.
 */
export const taoQuotes = [
  // Tao Te Ching, in the words of a published translation
  { text: "Nature does not hurry, yet everything is accomplished.", attribution: "Tao Te Ching, ch. 73" }, // Bahm
  { text: "A journey of a thousand miles begins with a single step.", attribution: "Tao Te Ching, ch. 64" }, // Cleary
  { text: "The soft overcomes the hard. The slow overcomes the fast.", attribution: "Tao Te Ching, ch. 36" }, // Mitchell
  { text: "Be content with what you have; rejoice in the way things are.", attribution: "Tao Te Ching, ch. 44" }, // Mitchell
  { text: "The wise person acts without effort and teaches without words.", attribution: "Tao Te Ching, ch. 2" }, // Walker, and many
  { text: "To lead people, walk behind them.", attribution: "Tao Te Ching, ch. 66" }, // MacHovec
  { text: "In dwelling, live close to the ground. In thinking, keep to the simple.", attribution: "Tao Te Ching, ch. 8" }, // Mitchell
  { text: "Knowing others is intelligence; knowing yourself is true wisdom.", attribution: "Tao Te Ching, ch. 33" }, // Mitchell
  { text: "Those who flow as life flows know they need no other force.", attribution: "Tao Te Ching, ch. 15" }, // Bynner
  { text: "Simplicity, patience, compassion. These three are your greatest treasures.", attribution: "Tao Te Ching, ch. 67" }, // Mitchell
  { text: "Give evil nothing to oppose and it will disappear by itself.", attribution: "Tao Te Ching, ch. 60" }, // Mitchell
  { text: "If you realize that all things change, there is nothing you will try to hold on to.", attribution: "Tao Te Ching, ch. 74" }, // Mitchell
  { text: "The earth is a vessel so sacred that it cannot be improved.", attribution: "Tao Te Ching, ch. 29" }, // Bynner, MacHovec
  { text: "All streams flow to the sea because it is lower than they are.", attribution: "Tao Te Ching, ch. 66" }, // Mitchell
  { text: "Care about people's approval and you will be their prisoner.", attribution: "Tao Te Ching, ch. 9" }, // Mitchell
  { text: "The master observes the world but trusts their inner vision.", attribution: "Tao Te Ching, ch. 12" }, // Mitchell
  { text: "The Tao that can be told is not the eternal Tao.", attribution: "Tao Te Ching, ch. 1" }, // Feng and English
  { text: "Returning is the motion of the Tao. Yielding is the way of the Tao.", attribution: "Tao Te Ching, ch. 40" }, // Feng and English
  { text: "He who knows that enough is enough will always have enough.", attribution: "Tao Te Ching, ch. 46" }, // Feng and English
  { text: "From caring comes courage.", attribution: "Tao Te Ching, ch. 67" }, // Hoff, The Tao of Pooh
  { text: "The usefulness of a pot comes from its emptiness.", attribution: "Tao Te Ching, ch. 11" }, // McDonald
  { text: "Respond intelligently even to unintelligent treatment.", attribution: "Tao Te Ching, ch. 63" }, // Bahm
  { text: "Do the difficult things while they are easy. Do the great things while they are small.", attribution: "Tao Te Ching, ch. 63" }, // Legge, McDonald
  // Often given to Lao Tzu, and somebody else's
  { text: "When I let go of what I am, I become what I might be.", attribution: "John Heider, The Tao of Leadership" }, // ch. 22
  { text: "To the mind that is still, the whole universe surrenders.", attribution: "Zhuangzi, ch. 13" }, // in Waley's introduction to the Tao Te Ching, 1934
  { text: "Health is the greatest possession. Contentment is the greatest treasure. Confidence is the greatest friend.", attribution: "Dhammapada, 204" }, // Mascaró
  { text: "The whole world is a series of miracles, but we are so used to them we call them ordinary things.", attribution: "Hans Christian Andersen" }, // The Puppet-Show Man
  { text: "What the caterpillar calls the end of the world, the master calls a butterfly.", attribution: "Richard Bach" }, // Illusions
  // Rumi, in Coleman Barks's words but for the last, which shortens a sentence of the talks (Fihi ma Fihi, 44)
  { text: "Out beyond ideas of wrongdoing and rightdoing, there is a field. I'll meet you there.", attribution: "Rumi" }, // Open Secret
  { text: "Don't turn your head. Keep looking at the bandaged place. That's where the light enters you.", attribution: "Rumi" }, // Childhood Friends
  { text: "Let the beauty we love be what we do.", attribution: "Rumi" }, // Open Secret
  { text: "Wherever you are, and whatever you do, be in love.", attribution: "Rumi" },
  // Teachers of the living earth and of attention
  { text: "All flourishing is mutual.", attribution: "Robin Wall Kimmerer" }, // The Serviceberry; Braiding Sweetgrass
  { text: "We are showered every day with gifts, but they are not meant for us to keep.", attribution: "Robin Wall Kimmerer" }, // Braiding Sweetgrass, p. 104
  { text: "The quieter you become, the more you can hear.", attribution: "Ram Dass" }, // Be Here Now
  { text: "We are here to awaken from the illusion of separateness.", attribution: "Ram Dass and Paul Gorman" }, // How Can I Help?, 1985; often given to Thich Nhat Hanh, whose books don't have it
  { text: "The present moment is the only moment available to us, and it is the door to all moments.", attribution: "Thich Nhat Hanh" }, // Cultivating the Mind of Love
  { text: "The most precious gift we can offer anyone is our attention.", attribution: "Thich Nhat Hanh" }, // Parallax Press; Living Buddha, Living Christ, ch. 2
  { text: "When you plant lettuce, if it does not grow well, you do not blame the lettuce. You look for the reason.", attribution: "Thich Nhat Hanh" }, // Peace Is Every Step
  { text: "The most radical thing any of us can do at this time in history is to be fully present to what is happening in the world.", attribution: "Joanna Macy" }, // to Dahr Jamail, 2006
  { text: "In every walk with nature, one receives far more than they seek.", attribution: "John Muir" }, // Steep Trails; he wrote "he seeks"
  { text: "What we are doing to the forests of the world is but a mirror reflection of what we are doing to ourselves.", attribution: "Chris Maser" }, // Forest Primeval, p. 230
  { text: "The earth does not belong to us. We belong to the earth.", attribution: "Ted Perry" }, // the film Home, 1971, where it says "man"; later passed off as Chief Seattle's
  // Sayings, and how they are known to have come about
  { text: "A person is a person through other persons.", attribution: "Zulu proverb" }, // umuntu ngumuntu ngabantu
  { text: "If you want to go fast, go alone. If you want to go far, go together.", attribution: "Proverb" }, // English, 20th century; "African" is spurious
  { text: "We do not inherit the earth from our ancestors; we borrow it from our children.", attribution: "Proverb" }, // grew out of a line of Wendell Berry's
  { text: "The best time to plant a tree was twenty years ago. The second best time is now.", attribution: "Proverb" }, // Cleveland, 1967
  { text: "It always seems impossible until it's done.", attribution: "Proverb" }, // older than Nelson Mandela
  // Other voices
  { text: "We are the ones we have been waiting for.", attribution: "June Jordan" }, // Poem for South African Women, 1978
  { text: "We do not walk alone. Great Being walks beside us.", attribution: "Sevenka Qoyawayma, Hopi" }, // her daughter Polingaysi wrote it down in No Turning Back, 1964
  { text: "The real voyage of discovery consists not in seeking new landscapes, but in having new eyes.", attribution: "Marcel Proust" }, // La Prisonnière, shortened
  { text: "In the sweetness of friendship let there be laughter and sharing of pleasures.", attribution: "Kahlil Gibran" }, // The Prophet
  { text: "There is a vitality, a life force, an energy, a quickening that is translated through you into action.", attribution: "Martha Graham" }, // to Agnes de Mille
];

type TaoQuote = (typeof taoQuotes)[number];

function getRandomQuote() {
  return taoQuotes[Math.floor(Math.random() * taoQuotes.length)];
}

/**
 * The quote on screen, and since when. One spinner often hands over to the
 * next: a page's code arrives, and its painting or its data is still on the
 * way. Each drew a quote of its own, so the first one was gone before anybody
 * could read it (2026-12-25).
 */
const onScreen = { quote: null as TaoQuote | null, since: 0, gone: 0, spinners: 0 };
const HANDOVER_MS = 400;

/** The very first one came with the page (server/_core/first-sign.tsx). The app's first drawing takes its place. */
export const FIRST_QUOTE_ID = "first-quote";
const first = typeof document === "undefined" ? null : document.getElementById(FIRST_QUOTE_ID);
if (first) {
  onScreen.quote = taoQuotes[Number(first.dataset.quote)] ?? null;
  onScreen.since = performance.getEntriesByType?.("paint")[0]?.startTime ?? 0;
}

function stillOnScreen(): boolean {
  return onScreen.quote !== null && (onScreen.spinners > 0 || !!first?.isConnected || performance.now() - onScreen.gone < HANDOVER_MS);
}

function quoteToShow() {
  if (!stillOnScreen()) {
    onScreen.quote = getRandomQuote();
    onScreen.since = performance.now();
  }
  return onScreen.quote!;
}

/** How long the quote on screen has been there, through however many spinners. 0 when there is none. */
export function quoteShownFor(): number {
  return stillOnScreen() ? performance.now() - onScreen.since : 0;
}

/**
 * What a wait looks like: the turning seed over a quote. The server draws the
 * first one before any stylesheet has come, so all of its look is written on
 * the elements, and its letters are ones every device has: a quote in a font
 * that is still on its way would change its shape under the reader's eyes. In
 * rem, so they grow with the text size somebody has set for themselves.
 */
const SERIF = 'Georgia, "Iowan Old Style", "Times New Roman", serif';
/** Heard, not seen: a quote out of nowhere tells a screen reader user nothing about the wait. */
const HEARD = { position: "absolute", width: 1, height: 1, overflow: "hidden", clipPath: "inset(50%)" } as const;
export function SeedAndQuote({ size, quote, showQuote = true, faded = false, onFaded }: {
  size: number;
  quote: TaoQuote;
  showQuote?: boolean;
  faded?: boolean;
  onFaded?: () => void;
}) {
  const fade = { opacity: faded ? 0 : 1, transition: "opacity 300ms" };
  return (
    <>
      <span style={HEARD}>Loading. </span>
      <div style={{ color: "#7dd87d", margin: "0 auto 20px" }}><SeedOfLifeSpinner size={size} /></div>
      {showQuote && (
        // One width and no padding: the stylesheet measures boxes the other way, and the lines would break anew as it arrives.
        <div style={{ width: "min(22rem, calc(100vw - 48px))", margin: "0 auto" }}>
          <p
            style={{ ...fade, margin: 0, color: "rgba(255,255,255,0.88)", font: `italic 400 1.0625rem/1.6 ${SERIF}` }}
            onTransitionEnd={onFaded}
          >
            "{quote.text}"
          </p>
          <p style={{ ...fade, margin: "10px 0 0", color: "#9de89d", font: `400 0.8125rem/1.4 ${SERIF}`, letterSpacing: "0.04em" }}>
            {quote.attribution}
          </p>
        </div>
      )}
    </>
  );
}

interface TaoSpinnerProps {
  size?: number;
  className?: string;
  showQuote?: boolean;
  fullPage?: boolean;
}

export function TaoSpinner({
  size = 64,
  className = "",
  showQuote = true,
  fullPage = true
}: TaoSpinnerProps) {
  const [quote, setQuote] = useState(() => (showQuote ? quoteToShow() : getRandomQuote()));
  const [nextQuote, setNextQuote] = useState<typeof quote | null>(null);
  const [phase, setPhase] = useState<"visible" | "fading-out" | "fading-in">("visible");

  useEffect(() => {
    if (!showQuote) return;
    onScreen.spinners += 1;
    return () => {
      onScreen.spinners -= 1;
      onScreen.gone = performance.now();
    };
  }, [showQuote]);

  // Rotate quotes every 5 seconds with clean phase-based transitions.
  // Uses a single interval with phase tracking instead of nested setTimeout,
  // which caused render thrashing on mobile Safari.
  useEffect(() => {
    if (!showQuote) return;
    let cancelled = false;

    const interval = setInterval(() => {
      if (cancelled) return;
      setNextQuote(getRandomQuote());
      setPhase("fading-out");
    }, 6000);

    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [showQuote]);

  // Handle phase transitions via transitionend instead of setTimeout
  const handleTransitionEnd = () => {
    if (phase === "fading-out" && nextQuote) {
      setQuote(nextQuote);
      onScreen.quote = nextQuote;
      onScreen.since = performance.now();
      setNextQuote(null);
      setPhase("fading-in");
    } else if (phase === "fading-in") {
      setPhase("visible");
    }
  };

  // data-loading lets harness/perf-live.mjs tell a page that is still loading
  // from one that is ready.
  const content = (
    <div className={`text-center ${className}`} data-loading="">
      <SeedAndQuote size={size} quote={quote} showQuote={showQuote} faded={phase === "fading-out"} onFaded={handleTransitionEnd} />
    </div>
  );

  if (fullPage) {
    return (
      // The whole row it sits in, or its shading ends beside the quote. On a phone
      // held sideways as tall as the room between the header and the bar at the
      // foot: three places draw this wait (the server's in client/index.html,
      // HeroPageLoader), and all three put the quote on the same spot.
      <div className="w-full min-h-screen [@media(max-height:460px)]:min-h-[calc(100vh-8rem-1px)] flex items-center justify-center bg-gradient-to-b from-[#0d2818] to-[#1a472a]">
        {content}
      </div>
    );
  }

  return content;
}
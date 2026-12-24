/**
 * A soft shade in a page's own blend colour behind words that sit straight on
 * its painting. It is even behind the words and fades out before its edges,
 * so no edge of it shows across the picture: words at most 56rem wide, then a
 * 16rem fade toward each side, and on a narrower screen it runs to the
 * screen's edge. Its top and bottom 5rem fade too, so place it 5rem beyond
 * the words (`-inset-y-20`).
 *
 * Put it first inside a `relative isolate` box around the words, and let it
 * span the screen's width: in a narrower column its sides show as straight
 * lines (`inset-x-[calc(50%-50vw)]` reaches out from a centred one). The same
 * shade as /fund's hero (Fund.tsx, Shade), made shared when /ally's headings
 * measured 1.45 to 3.3:1 on its painting once the stories loaded pictures
 * (UI audit, 2026-12-23).
 */
const FADE = "linear-gradient(to bottom, transparent, #000 5rem, #000 calc(100% - 5rem), transparent)";

/** Out to the screen's edges from a centred column, and 5rem past the words above and below. */
export const SHADE_TO_EDGES = "inset-x-[calc(50%-50vw)] -inset-y-20";

export function WordShade({ rgb, alpha = 0.66, className = "" }: { rgb: string; alpha?: number; className?: string }) {
  const c = (a: number) => `rgba(${rgb}, ${a})`;
  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none absolute -z-10 ${className}`}
      style={{
        background: `linear-gradient(to right, ${c(0)} calc(50% - 44rem), ${c(alpha)} calc(50% - 28rem), ${c(alpha)} calc(50% + 28rem), ${c(0)} calc(50% + 44rem))`,
        maskImage: FADE,
        // Chromium before 120 knows only this name.
        WebkitMaskImage: FADE,
      }}
    />
  );
}

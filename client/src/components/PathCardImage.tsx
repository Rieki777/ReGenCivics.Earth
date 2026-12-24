/**
 * PathCardImage - Cross-fade illustrations for the 4 Paths to Play cards
 * Each card cross-fades between a default and activated illustration on hover/tap.
 * Additional CSS overlay effects enhance the transition.
 * 
 * Desktop: CSS group-hover from parent card
 * Mobile: tap-to-toggle via React state
 * All animations reverse smoothly (1s blend)
 */
import { useState, useCallback, useMemo } from "react";
import { originalOfPicture } from "@shared/pictureAddress";
import { cdnImg } from "@/lib/utils";
import { useServerFirstPaint } from "@/lib/firstPaint";
import { places } from "@/lib/scatter";

// Where each card's sparks sit.
const LAND_SPARKS = places(11, 6);
const ALLY_PARTICLES = places(12, 8);
const PLAY_SPARKLES = places(13, 6);

type CardType = "fund" | "land" | "ally" | "play";

interface PathCardImageProps {
  /** When true, forces the activated image visible regardless of tap state.
   *  Used by ProgressiveOnboarding to flip the image when "More" expands. */
  forceActivated?: boolean;
  cardId: CardType;
  image: string;
  activatedImage: string;
  title: string;
  accentColor: string;
}

const WIDTHS = [240, 480, 720];

/** The same picture at each width, for srcSet. Undefined when it isn't one of ours. */
function buildSrcSet(address: string): string | undefined {
  const original = originalOfPicture(address);
  return original ? WIDTHS.map((w) => `${cdnImg(original, w)} ${w}w`).join(", ") : undefined;
}

/**
 * The picture's address, or the untouched file once that one has failed. The
 * srcSet goes with it, or the browser would keep choosing from the failed ones.
 * Until then the picture opts out of the site's broken-image guard (main.tsx),
 * which would empty it before the second try.
 */
function pictureProps(address: string, failed: boolean) {
  const original = originalOfPicture(address);
  if (failed && original) return { src: original };
  return { src: address, srcSet: buildSrcSet(address), "data-no-img-fallback": original ? true : undefined };
}

export function PathCardImage({ cardId, image, activatedImage, title, accentColor, forceActivated = false }: PathCardImageProps) {
  const serverDraw = useServerFirstPaint();
  const [tapped, setTapped] = useState(false);
  const [imgError, setImgError] = useState(false);
  const [activatedError, setActivatedError] = useState(false);

  const defaultPicture = useMemo(() => pictureProps(image, imgError), [image, imgError]);
  const activatedPicture = useMemo(() => pictureProps(activatedImage, activatedError), [activatedImage, activatedError]);

  // Mobile tap toggle (only for touch devices)
  const handleTouchEnd = useCallback((e: React.TouchEvent) => {
    e.preventDefault();
    setTapped(prev => !prev);
  }, []);

  return (
    <div
      className={`path-card-image path-card-${cardId} ${(tapped || forceActivated) ? "is-tapped" : ""}`}
      onTouchEnd={handleTouchEnd}
    >
      {/* Default illustration (visible by default, fades out on hover) */}
      <img
        {...defaultPicture}
        sizes="(max-width: 768px) 168px, 237px"
        alt={title}
        className="path-card-img path-card-img-default"
        width="237"
        height="237"
        loading="eager"
        decoding="async"
        // In the server's first paint (ADR-89) the fonts and the painting go
        // first; these follow. The app's own render keeps them high.
        fetchPriority={serverDraw ? "low" : "high"}
        draggable={false}
        onError={() => setImgError(true)}
      />

      {/* Activated illustration (hidden by default, fades in on hover) */}
      <img
        {...activatedPicture}
        sizes="(max-width: 768px) 168px, 237px"
        alt={`${title} - activated`}
        className="path-card-img path-card-img-activated"
        width="237"
        height="237"
        loading="lazy"
        decoding="async"
        fetchPriority="low"
        draggable={false}
        onError={() => setActivatedError(true)}
      />

      {/* Per-card overlay effects (enhance the cross-fade) */}
      {cardId === "fund" && (
        <div className="path-fx path-fx-fund">
          <div className="fund-glow" />
          <div className="fund-rays" />
        </div>
      )}

      {cardId === "land" && (
        <div className="path-fx path-fx-land">
          <div className="land-grow" />
          <div className="land-sparkles">
            {LAND_SPARKS.map(({ x, y }, i) => (
              <span key={i} className="land-spark" style={{ 
                '--spark-delay': `${i * 0.15}s`,
                '--spark-x': `${30 + x * 40}%`,
                '--spark-y': `${15 + y * 50}%`,
              } as React.CSSProperties} />
            ))}
          </div>
        </div>
      )}

      {cardId === "ally" && (
        <div className="path-fx path-fx-ally">
          <div className="ally-orb-glow" />
          <div className="ally-beam" />
          <div className="ally-beam-wide" />
          <div className="ally-particles">
            {ALLY_PARTICLES.map(({ x }, i) => (
              <span key={i} className="ally-particle" style={{
                '--particle-delay': `${i * 0.1}s`,
                '--particle-x': `${30 + x * 40}%`,
              } as React.CSSProperties} />
            ))}
          </div>
        </div>
      )}

      {cardId === "play" && (
        <div className="path-fx path-fx-play">
          <div className="play-trail">
            {PLAY_SPARKLES.map(({ x, y }, i) => (
              <span key={i} className="play-sparkle" style={{
                '--sparkle-delay': `${i * 0.15}s`,
                '--sparkle-y': `${30 + y * 40}%`,
                '--sparkle-x': `${40 + x * 35}%`,
              } as React.CSSProperties} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default PathCardImage;

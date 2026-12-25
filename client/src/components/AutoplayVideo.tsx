/**
 * One of our films: its picture with a play mark, its length and a few words.
 * Somebody presses it, and YouTube's player takes the picture's place and
 * starts. Until then YouTube is asked for nothing (FilmButton.tsx).
 *
 * `length` is written where the film is used, looked up once on the film's
 * page on YouTube. If you can't confirm it, leave it out.
 */
import { useState } from "react";
import { Clock } from "lucide-react";
import { FilmButton } from "@/components/FilmButton";
import { PlayerFrame } from "@/components/PlayerFrame";
import { lengthInWords } from "@/lib/filmLength";
import { pictureSet } from "@/lib/utils";
import { onYouTube, youtubePlayerUrl } from "@/lib/youtube";

interface AutoplayVideoProps {
  /** YouTube video ID (e.g. "_LO2sItSofo") */
  videoId: string;
  /** What the film is called, for the button's name and the player's. */
  title: string;
  /** URL or path to the still picture */
  thumbnailUrl: string;
  /** Alt text for the still picture */
  thumbnailAlt?: string;
  /** Optional CSS class for the container */
  className?: string;
  /** How long it runs, "3:24" or "1:11:11". Shown with a clock. */
  length?: string;
  /** Optional words shown below the length */
  playLabel?: string;
  /** If true, says "Video Coming Soon" and there is nothing to press */
  comingSoon?: boolean;
}

const accent = { fontFamily: "var(--font-accent)" } as const;

export default function AutoplayVideo(props: AutoplayVideoProps) {
  // Another film in the same place waits for its own press.
  return <Film key={props.videoId} {...props} />;
}

function Film({
  videoId,
  title,
  thumbnailUrl,
  thumbnailAlt = "",
  className = "",
  length,
  playLabel,
  comingSoon = false,
}: AutoplayVideoProps) {
  const [playing, setPlaying] = useState(false);
  // The words people see are part of the button's name, so somebody who works
  // by voice can say them.
  const film =
    !playLabel || title.includes(playLabel) ? `Play video: ${title}` : playLabel.includes(title) ? playLabel : `${playLabel}: ${title}`;

  return (
    <div className={`relative w-full overflow-hidden rounded-xl ${className}`} style={{ aspectRatio: "16/9" }}>
      {comingSoon ? (
        <>
          <img {...pictureSet(thumbnailUrl, { phone: "100vw", computer: "800px" })} alt={thumbnailAlt} width="1280" height="720" className="h-full w-full object-cover" loading="lazy" decoding="async" />
          <div className="absolute inset-0 flex items-center justify-center bg-black/40">
            {/* Solid amber, so the dark green words read at full contrast
                whatever is in the picture (audit 2026-05-29). */}
            <p className="rounded-full bg-amber-400 px-5 py-2.5 text-sm font-bold text-[#1a472a] shadow-lg md:text-base" style={accent}>
              Video Coming Soon<span className="sr-only">: {title}</span>
            </p>
          </div>
        </>
      ) : playing ? (
        <PlayerFrame
          src={youtubePlayerUrl(videoId, { iv_load_policy: "3" })}
          title={title}
          picture={thumbnailUrl}
          elsewhere={onYouTube(videoId)}
        />
      ) : (
        <FilmButton
          name={length ? `${film}, ${lengthInWords(length)}` : film}
          picture={thumbnailUrl}
          pictureAlt={thumbnailAlt}
          onPress={() => setPlaying(true)}
        >
          {length && (
            // Dark behind these: stills are bright, and some have words of their own there.
            <span className="mt-3 flex items-center justify-center gap-1.5 rounded-full bg-[#0d2818]/85 px-2.5 py-0.5 text-sm font-semibold text-white md:text-base">
              <Clock className="h-4 w-4" aria-hidden="true" />
              <span style={accent}>{length}</span>
            </span>
          )}
          {playLabel && (
            <span className="mt-2 rounded-full bg-[#0d2818]/85 px-3 py-0.5 text-sm font-semibold text-white md:text-base" style={accent}>
              {playLabel}
            </span>
          )}
        </FilmButton>
      )}
    </div>
  );
}

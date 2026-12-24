/**
 * QuestTier3Media: renders the hero media for tier 3 quest detail.
 * Three paths: a YouTube film that waits for a press, direct video, or
 * "coming soon" placeholder.
 */
import { useState } from 'react';
import { Play } from 'lucide-react';
import AutoplayVideo from '@/components/AutoplayVideo';
import { youtubeStill } from '@/lib/youtube';
import { extractYoutubeVideoId } from '@shared/youtubeVideoId';
import { pictureSet } from "@/lib/utils";

// Reuse the existing quest image helpers
function questImageUrl(id: number, slug: string) {
  return `https://assets.regencivics.earth/quests/quest-${String(id).padStart(2, '0')}-${slug}.webp`;
}

function questImageFallback(id: number, slug: string) {
  return `/images/quests/quest-${String(id).padStart(2, '0')}-${slug}.webp`;
}

interface Props {
  questId: number;
  slug: string;
  videoUrl?: string;
  /** How long the film runs, "6:26". */
  videoLength?: string;
  /** The quest's own art, shown until the film is pressed. */
  picture?: string;
  title: string;
}

export function QuestTier3Media({ questId, slug, videoUrl, videoLength, picture, title }: Props) {
  const [imgError, setImgError] = useState(false);

  if (videoUrl) {
    const ytId = extractYoutubeVideoId(videoUrl);
    if (ytId) {
      return (
        <AutoplayVideo
          videoId={ytId}
          title={`${title} walkthrough`}
          thumbnailUrl={picture ?? youtubeStill(ytId)}
          length={videoLength}
        />
      );
    }
    // Direct video file
    return (
      <video
        src={videoUrl}
        controls
        playsInline
        preload="metadata"
        poster={imgError ? questImageFallback(questId, slug) : questImageUrl(questId, slug)}
        className="w-full aspect-video rounded-xl bg-black"
        aria-label={`${title} walkthrough video`}
      />
    );
  }

  // No video: placeholder with quest image
  return (
    <div className="relative w-full aspect-video rounded-xl overflow-hidden bg-[#1a472a]/10">
      <img
        {...pictureSet(imgError ? questImageFallback(questId, slug) : questImageUrl(questId, slug), { phone: "100vw", computer: "900px" })}
        alt={title}
        className="w-full h-full object-cover opacity-70"
        loading="lazy"
        onError={() => setImgError(true)}
      />
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/30">
        <Play className="w-12 h-12 text-white/70" aria-hidden="true" />
        <span className="text-white text-sm font-semibold tracking-wide">
          Video walkthrough coming soon
        </span>
      </div>
    </div>
  );
}

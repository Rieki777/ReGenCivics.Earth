/**
 * VideoEmbed - Multi-platform video embed component
 * Supports: YouTube, Vimeo, Dailymotion, Wistia, Loom, and direct .mp4 links
 *
 * The link is a member's, so its host can be anybody. Nothing is asked of it
 * until someone presses play (FilmButton.tsx). A Loom link in a forum post used
 * to ask nine hosts for things as soon as anyone opened the thread.
 */

import { Play, ExternalLink } from 'lucide-react';
import { useState } from 'react';
import { FilmButton } from '@/components/FilmButton';
import { PlayerFrame } from '@/components/PlayerFrame';
import { youtubePlayerUrl, youtubeStill } from '@/lib/youtube';

interface VideoEmbedProps {
  url: string;
  title?: string;
  className?: string;
}

type VideoSource = {
  type: 'youtube' | 'vimeo' | 'dailymotion' | 'wistia' | 'loom' | 'mp4' | 'unknown';
  /** The film itself, set to start as soon as it is on the page. */
  embedUrl: string | null;
  /** A still picture we can show without telling the service who is looking. */
  thumbnailUrl: string | null;
};

function parseVideoUrl(url: string): VideoSource {
  if (!url) return { type: 'unknown', embedUrl: null, thumbnailUrl: null };

  const trimmed = url.trim();

  // YouTube: youtube.com/watch?v=ID, youtu.be/ID, youtube.com/embed/ID, youtube.com/shorts/ID
  const ytMatch = trimmed.match(
    /(?:youtube\.com\/(?:watch\?.*v=|embed\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/
  );
  if (ytMatch) {
    const id = ytMatch[1];
    return {
      type: 'youtube',
      embedUrl: youtubePlayerUrl(id),
      thumbnailUrl: youtubeStill(id),
    };
  }

  // Vimeo: vimeo.com/ID, player.vimeo.com/video/ID
  const vimeoMatch = trimmed.match(/vimeo\.com\/(?:video\/)?(\d+)/);
  if (vimeoMatch) {
    const id = vimeoMatch[1];
    return {
      type: 'vimeo',
      embedUrl: `https://player.vimeo.com/video/${id}?byline=0&portrait=0&autoplay=1`,
      thumbnailUrl: null, // Vimeo thumbnails require API call
    };
  }

  // Dailymotion: dailymotion.com/video/ID
  const dmMatch = trimmed.match(/dailymotion\.com\/video\/([a-zA-Z0-9]+)/);
  if (dmMatch) {
    const id = dmMatch[1];
    return {
      type: 'dailymotion',
      embedUrl: `https://www.dailymotion.com/embed/video/${id}?autoplay=1`,
      thumbnailUrl: null, // its pictures come from the host that plays the film
    };
  }

  // Wistia: *.wistia.com/medias/ID or fast.wistia.net/embed/iframe/ID
  const wistiaMatch = trimmed.match(/wistia\.(?:com|net)\/(?:medias|embed\/iframe)\/([a-zA-Z0-9]+)/);
  if (wistiaMatch) {
    const id = wistiaMatch[1];
    return {
      type: 'wistia',
      embedUrl: `https://fast.wistia.net/embed/iframe/${id}?autoPlay=true`,
      thumbnailUrl: null,
    };
  }

  // Loom: loom.com/share/ID or loom.com/embed/ID
  const loomMatch = trimmed.match(/loom\.com\/(?:share|embed)\/([a-zA-Z0-9]+)/);
  if (loomMatch) {
    const id = loomMatch[1];
    return {
      type: 'loom',
      embedUrl: `https://www.loom.com/embed/${id}?autoplay=1`,
      thumbnailUrl: null,
    };
  }

  // Direct .mp4 link
  if (trimmed.match(/\.(mp4|webm|ogg)(\?.*)?$/i)) {
    return {
      type: 'mp4',
      embedUrl: trimmed,
      thumbnailUrl: null,
    };
  }

  return { type: 'unknown', embedUrl: null, thumbnailUrl: null };
}

/** Who a press asks for the film. A file on somebody's own server has no name to give. */
const platformLabels: Partial<Record<VideoSource['type'], string>> = {
  youtube: 'YouTube',
  vimeo: 'Vimeo',
  dailymotion: 'Dailymotion',
  wistia: 'Wistia',
  loom: 'Loom',
};

/** A file of ours, which can show its first frame at once: nobody else hears of it. */
const isOurs = (src: string) => /^(\/(?!\/)|https:\/\/([\w-]+\.)*regencivics\.earth\/)/i.test(src);

/** For the <video> a press put there: the button that had the focus is gone. */
const takeFocus = (el: HTMLVideoElement | null) => el?.focus({ preventScroll: true });

export default function VideoEmbed({ url, title, className = '' }: VideoEmbedProps) {
  const [isPlaying, setIsPlaying] = useState(false);
  const video = parseVideoUrl(url);

  // If we can't parse the URL, show a link-out button
  if (video.type === 'unknown' || !video.embedUrl) {
    return (
      <a
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        className={`block rounded-xl overflow-hidden bg-[#1a472a] ${className}`}
      >
        <div className="flex items-center justify-center gap-3 py-12 px-6 text-white">
          <Play className="w-8 h-8 text-[#7dd87d]" />
          <span className="text-lg font-medium">Watch Video</span>
          <ExternalLink className="w-4 h-4 text-white/60" />
        </div>
      </a>
    );
  }

  const platform = platformLabels[video.type];

  if (video.type === 'mp4' && (isPlaying || isOurs(video.embedUrl))) {
    return (
      <div className={`rounded-xl overflow-hidden bg-black ${className}`}>
        <video
          ref={isPlaying ? takeFocus : undefined}
          tabIndex={0}
          src={video.embedUrl}
          controls
          autoPlay={isPlaying}
          playsInline
          preload="metadata"
          className="w-full aspect-video"
          title={title || 'Video'}
        >
          Your browser does not support the video tag.
        </video>
      </div>
    );
  }

  return (
    <div className={`aspect-video overflow-hidden rounded-xl bg-black ${className}`}>
      {isPlaying ? (
        <PlayerFrame src={video.embedUrl} title={title || 'Video'} />
      ) : (
        <FilmButton
          name={`Play ${title || 'video'}${platform ? ` on ${platform}` : ''}`}
          picture={video.thumbnailUrl}
          onPress={() => setIsPlaying(true)}
        >
          <span className="absolute bottom-3 left-3 rounded bg-black/60 px-2 py-1 text-xs text-white">{platform ?? 'Video'}</span>
        </FilmButton>
      )}
    </div>
  );
}

export { parseVideoUrl, type VideoSource };

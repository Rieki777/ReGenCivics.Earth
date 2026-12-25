/**
 * LinkPreviewCard - renders an Open Graph preview card for a URL
 * Shows OG image, site name, title, and description in a compact card.
 *
 * For white: threads, replies and both composers. It was drawn for a dark page
 * once, so the site's name stood on white at 1.5:1 and the card had no edge to
 * see (2026-12-25).
 */

import { decodeEntities } from '@/utils/sanitize';

interface LinkPreviewCardProps {
  url: string;
  title?: string | null;
  description?: string | null;
  image?: string | null;
  siteName?: string | null;
  loading?: boolean;
}

/** "example.org", for a page that doesn't name its site: where the link goes. */
function hostOf(url: string): string {
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return ""; }
}

export function LinkPreviewCard({ url, title, description, image, siteName, loading }: LinkPreviewCardProps) {
  if (loading) {
    return (
      <div aria-hidden="true" className="flex bg-[#f4f8f4] border border-[#1a472a]/20 rounded-lg overflow-hidden motion-safe:animate-pulse mt-3">
        <div className="w-[120px] min-h-[80px] bg-[#1a472a]/10 flex-shrink-0" />
        <div className="flex-1 p-3 space-y-2">
          <div className="h-3 bg-[#1a472a]/10 rounded w-1/4" />
          <div className="h-4 bg-[#1a472a]/10 rounded w-3/4" />
          <div className="h-3 bg-[#1a472a]/10 rounded w-full" />
        </div>
      </div>
    );
  }

  if (!title) return null;
  const from = siteName || hostOf(url);

  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="flex bg-[#f4f8f4] border border-[#1a472a]/25 rounded-lg overflow-hidden hover:border-[#1a472a]/60 transition-colors cursor-pointer mt-3 outline-none focus-visible:ring-2 focus-visible:ring-[#1a472a] focus-visible:ring-offset-2 focus-visible:ring-offset-white"
    >
      {image && (
        <div className="w-[120px] min-h-[80px] flex-shrink-0 bg-[#1a472a]/10">
          <img
            src={image}
            alt=""
            className="w-full h-full object-cover"
            loading="lazy"
          />
        </div>
      )}
      <div className="flex-1 p-3 min-w-0">
        {from && (
          <p className="text-xs text-[#1a472a]/80 mb-0.5 truncate">{decodeEntities(from)}</p>
        )}
        <p className="text-sm font-bold text-[#1a472a] line-clamp-2 leading-snug">
          {decodeEntities(title)}
        </p>
        {description && (
          <p className="text-sm text-gray-600 mt-0.5 line-clamp-2 leading-snug">
            {decodeEntities(description)}
          </p>
        )}
      </div>
    </a>
  );
}

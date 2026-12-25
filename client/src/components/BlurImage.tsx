// A simple blur-up image that shows a tiny placeholder until the full image loads
import React, { useState } from 'react';
import { cn, pictureSet, type Drawn } from "@/lib/utils";

interface BlurImageProps {
  src: string;
  /** How wide it is drawn, so each screen gets the size that fits. */
  drawn?: Drawn;
  alt: string;
  className?: string;
  placeholderColor?: string; // fallback color while loading
  width?: number;
  height?: number;
  loading?: 'lazy' | 'eager';
  fetchPriority?: 'high' | 'low' | 'auto';
  decoding?: 'async' | 'sync' | 'auto';
  style?: React.CSSProperties;
}

export function BlurImage({
  src,
  drawn,
  alt,
  className = '',
  placeholderColor = '#1c1917',
  width,
  height,
  loading = 'lazy',
  fetchPriority,
  decoding,
  style,
}: BlurImageProps) {
  const [loaded, setLoaded] = useState(false);
  return (
    <div
      // cn, so a caller's `absolute inset-0` wins: Tailwind writes .relative after
      // .absolute, so the wrapper stayed in the flow at the picture's own height
      // and a tall picture ran under the words below it (blog related posts).
      className={cn("relative overflow-hidden", className)}
      style={{ backgroundColor: placeholderColor, ...style }}
    >
      <img
        {...(drawn ? pictureSet(src, drawn) : { src })}
        alt={alt}
        loading={loading}
        {...(fetchPriority ? { fetchPriority } : {})}
        {...(decoding ? { decoding } : {})}
        {...(width ? { width } : {})}
        {...(height ? { height } : {})}
        onLoad={() => setLoaded(true)}
        className={`w-full h-full object-cover transition-opacity duration-500 ${loaded ? 'opacity-100' : 'opacity-0'}`}
      />
    </div>
  );
}

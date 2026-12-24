/**
 * An outside company's player, shown where the button that asked for it was.
 * Render it only after that press: as soon as it is on the page, the company
 * knows who is watching. Keyboard focus comes along, or it would drop to the
 * top of the page with the button that just went away.
 */
import { useEffect, useRef } from "react";
import { focusFrame } from "@/lib/focusFrame";

export function PlayerFrame({ src, title }: { src: string; title: string }) {
  const frame = useRef<HTMLIFrameElement>(null);
  useEffect(() => focusFrame(frame.current!), []);
  return (
    <iframe
      ref={frame}
      src={src}
      title={title}
      className="h-full w-full border-0"
      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
      allowFullScreen
    />
  );
}

import { Clock } from "lucide-react";
export function ReadingTime({ words }: { words: number }) {
  const mins = Math.max(1, Math.ceil(words / 250));
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#0d2818]/60 px-2.5 py-0.5 text-white/90 text-sm">
      <Clock className="w-3.5 h-3.5" />
      {mins} min read
    </span>
  );
}

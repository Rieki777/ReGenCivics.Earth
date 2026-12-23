import { Badge } from "@/components/ui/badge";

/**
 * The role and circle a bounty is for. The words are white and the circle's own
 * colour sits beside them as a dot. The colour used to be the text: Projects
 * Circle's #4a7c59 on the dark card measured 2.53:1 (2026-12-23), and the
 * colours come from the roles table, so any of them could be too dark to read.
 */
export function RoleBadge({ name, circle, color }: { name: string | null; circle: string | null; color: string | null }) {
  if (!name) return null;
  return (
    <Badge className="max-w-full whitespace-normal border-white/35 bg-white/10 text-xs text-white">
      <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full ring-1 ring-white/70" style={{ backgroundColor: color ?? "#7dd87d" }} />
      <span>{circle ? `${name} · ${circle}` : name}</span>
    </Badge>
  );
}

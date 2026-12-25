import { useEffect, useState } from "react";
import { Plus, X, Sparkles } from "lucide-react";
import { recordAdminVisit, topAdminDestinations } from "@/lib/adminUsage";
import { writeAdminContinue, type NavItem } from "@/lib/adminNav";
import { useReadingDown } from "@/hooks/useReadingDown";

export function AdminSpeedDial({
  onAsk,
  onNavigate,
}: {
  /** None where the assistant isn't. */
  onAsk?: (() => void) | undefined;
  onNavigate: (item: NavItem) => void;
}) {
  const [open, setOpen] = useState(false);
  const [destinations, setDestinations] = useState<NavItem[]>([]);
  // It steps aside as soon as someone reads down, and comes back at the top
  // and on the way up: closed, it sat over the last rows' words and buttons
  // on short admin tabs (signed-in walk, 2026-12-25). It fades where it stands.
  const away = useReadingDown(0) && !open;

  useEffect(() => {
    setDestinations(topAdminDestinations(4));
  }, [open]);

  const run = (item: NavItem) => {
    recordAdminVisit(item.id);
    writeAdminContinue(item);
    onNavigate(item);
    setOpen(false);
  };

  return (
    <>
      {open && (
        <button
          type="button"
          className="md:hidden fixed inset-0 z-40 bg-black/20"
          aria-label="Close quick access"
          onClick={() => setOpen(false)}
        />
      )}
    <div className={`md:hidden fixed z-50 right-4 bottom-[max(1.25rem,env(safe-area-inset-bottom))] flex flex-col items-end gap-2 transition-[opacity,visibility] duration-200 motion-reduce:transition-none ${away ? "opacity-0 invisible" : "opacity-100"}`}>
      {open && (
        <div className="flex flex-col items-end gap-2 mb-1">
          {onAsk && (
            <button
              type="button"
              onClick={() => { onAsk(); setOpen(false); }}
              className="min-h-11 pl-4 pr-3 rounded-full bg-white border border-[#1a472a]/20 shadow-lg text-[#1a472a] text-sm font-semibold inline-flex items-center gap-2"
            >
              <Sparkles className="w-4 h-4 text-[#4a7c59]" />
              Ask
            </button>
          )}
          {destinations.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => run(item)}
                className="min-h-11 pl-4 pr-3 rounded-full bg-white border border-[#1a472a]/20 shadow-lg text-[#1a472a] text-sm font-semibold inline-flex items-center gap-2"
              >
                <Icon className="w-4 h-4 text-[#4a7c59]" />
                {item.label}
              </button>
            );
          })}
        </div>
      )}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-14 h-14 rounded-full bg-[#1a472a] text-[#7dd87d] shadow-lg inline-flex items-center justify-center"
        aria-label={open ? "Close quick access" : "Open quick access"}
        aria-expanded={open}
        data-testid="admin-speed-dial"
      >
        {open ? <X className="w-6 h-6" /> : <Plus className="w-6 h-6" />}
      </button>
    </div>
    </>
  );
}

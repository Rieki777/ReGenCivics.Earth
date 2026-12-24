/**
 * A button that asks once more before it does something people will notice:
 * sending a letter, pausing the sessions. The focus lands on the way out, so
 * holding Enter on the first button never answers yes. Give it a `key` that
 * changes with the numbers in the question, and a new number asks again.
 */
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";

export const OUTLINE_ON_DARK = "min-h-11 border-white/45 bg-transparent text-white hover:bg-white/10 hover:text-white";

export function AskFirst({ label, icon, question, yes, no = "Not yet", pending, onYes, className, yesClassName = className }: {
  label: string;
  icon?: ReactNode;
  question: string;
  yes: string;
  no?: string;
  pending: boolean;
  onYes: () => void;
  className: string;
  yesClassName?: string;
}) {
  const id = useId();
  const [asking, setAsking] = useState(false);
  const first = useRef<HTMLButtonElement>(null);
  const wayOut = useRef<HTMLButtonElement>(null);
  const asked = useRef(false);
  useEffect(() => {
    if (asking) wayOut.current?.focus();
    else if (asked.current) first.current?.focus();
    asked.current = asking;
  }, [asking]);

  if (!asking) {
    return (
      <Button ref={first} type="button" className={className} disabled={pending} onClick={() => setAsking(true)}>
        {pending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : icon}
        {label}
      </Button>
    );
  }
  return (
    <div role="group" aria-labelledby={id} className="flex flex-wrap items-center gap-3">
      <p id={id} className="text-white">{question}</p>
      <Button type="button" className={yesClassName} aria-describedby={id} onClick={() => { setAsking(false); onYes(); }}>
        {icon}
        {yes}
      </Button>
      <Button ref={wayOut} type="button" variant="outline" className={OUTLINE_ON_DARK} onClick={() => setAsking(false)}>
        {no}
      </Button>
    </div>
  );
}

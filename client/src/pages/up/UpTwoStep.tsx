import { useState } from "react";

/** A button that asks twice. Moving away puts it back. */
export function TwoStep({ label, sure, name, pending, onDo }: { label: string; sure: string; name: string; pending: boolean; onDo: () => void }) {
  const [armed, setArmed] = useState(false);
  return (
    <button
      type="button"
      className={`up-btn up-btn-small ${armed ? "up-btn-danger" : "up-btn-ghost"}`}
      disabled={pending}
      aria-label={`${armed ? sure : label}: ${name}`}
      onBlur={() => setArmed(false)}
      onClick={() => {
        if (armed) onDo();
        setArmed(!armed);
      }}
    >
      {armed ? sure : label}
    </button>
  );
}

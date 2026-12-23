/**
 * The hub's bioregions as one native select, grouped by realm. The hub's own
 * picker (components/BioregionSelect) is a popover drawn with the hub's
 * stylesheet, which United Planet's pages don't wait for (ADR-84). A native
 * select needs none of it, costs nothing to open, and is the phone's own list.
 */
import { useMemo } from "react";
import { trpc } from "@/lib/trpc";

export function UpBioregionField({
  id,
  label,
  hint,
  value,
  onChange,
  none = "Not said",
}: {
  id: string;
  label: string;
  hint?: string;
  value: number | null;
  onChange: (id: number | null) => void;
  none?: string;
}) {
  const list = trpc.bioregions.list.useQuery(undefined, { staleTime: 60 * 60_000 });
  const groups = useMemo(() => {
    const by = new Map<string, { id: number; name: string }[]>();
    for (const b of list.data ?? []) {
      const realm = b.realm?.trim() || "Other places";
      if (!by.has(realm)) by.set(realm, []);
      by.get(realm)!.push({ id: b.id, name: b.name });
    }
    return [...by].sort(([a], [b]) => a.localeCompare(b));
  }, [list.data]);

  return (
    <div className="up-field">
      <label className="up-label" htmlFor={id}>{label}</label>
      {hint && <span className="up-hint" id={`${id}-hint`}>{hint}</span>}
      <select
        id={id}
        className="up-select"
        value={value ?? ""}
        aria-describedby={hint ? `${id}-hint` : undefined}
        onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)}
      >
        <option value="">{list.isLoading ? "Loading the list" : none}</option>
        {groups.map(([realm, items]) => (
          <optgroup key={realm} label={realm}>
            {items.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </optgroup>
        ))}
      </select>
    </div>
  );
}

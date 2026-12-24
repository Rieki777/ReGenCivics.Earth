import { useState, type ReactNode } from "react";

export type NamedPerson = { userId: number; name: string; email: string };

/** A list an admin keeps of who holds a role, added by the email they sign in with. */
export function UpPeopleByEmail({
  id,
  title,
  about,
  emailLabel,
  none,
  people,
  adding,
  onAdd,
  onRemove,
}: {
  id: string;
  title: string;
  about: ReactNode;
  emailLabel: string;
  none: string;
  people: NamedPerson[];
  adding: boolean;
  /** Resolves true once they are added, so the field empties only then. */
  onAdd: (email: string) => Promise<boolean>;
  onRemove: (userId: number) => void;
}) {
  const [email, setEmail] = useState("");
  return (
    <div className="up-card">
      <h2 className="up-h2">{title}</h2>
      <p className="up-p up-muted">{about}</p>
      <form
        className="up-copy"
        style={{ marginBottom: 16 }}
        onSubmit={async (e) => {
          e.preventDefault();
          if (email.trim() && (await onAdd(email.trim()))) setEmail("");
        }}
      >
        <label className="sr-only" htmlFor={id}>{emailLabel}</label>
        <input id={id} className="up-input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Their sign-in email" />
        <button type="submit" className="up-btn" disabled={adding}>Add</button>
      </form>
      {people.length === 0 ? (
        <p className="up-muted">{none}</p>
      ) : (
        <ul className="up-list">
          {people.map((p) => (
            <li key={p.userId} className="up-row" style={{ justifyContent: "space-between" }}>
              <span>
                {p.name || "No name yet"} <span className="up-small up-muted up-break">{p.email}</span>
              </span>
              <button type="button" className="up-btn up-btn-small up-btn-ghost" onClick={() => onRemove(p.userId)} aria-label={`Remove ${p.name || p.email}`}>
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * The Words tab: where United Planet's editors change what the site says
 * (ADR-93). What can be changed is shared/upWordFields.ts and nothing else.
 * Every save is a new version, and any version can be put back. The forms are in
 * UpWordForms.tsx, which editing on the page itself uses too.
 */
import { useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "wouter";
import { toast } from "sonner";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { StatusBadge } from "./upUi";
import { UpPeopleByEmail } from "./UpPeopleByEmail";
import { allPieces, Latest, unsavedOf, WordPiece, type Editing, type Group } from "./UpWordForms";
import { useUpEditing } from "./UpWordsFromPage";

const PARTS = [
  { key: "openings", label: "Quest openings" },
  { key: "lines", label: "Quest lines" },
  { key: "leagues", label: "Leagues" },
  { key: "pages", label: "Pages" },
  { key: "upgrades", label: "Upgrades" },
  { key: "latest", label: "Latest changes" },
] as const;
type Part = (typeof PARTS)[number]["key"];

export default function UpCurateWords() {
  const { isAuthenticated, user } = useAuth();
  useEffect(() => unsavedOf(user?.id).dropOthers(), [user?.id]);
  const editing = trpc.upWords.editing.useQuery(undefined, { enabled: isAuthenticated });
  const [part, setPart] = useState<Part>("openings");
  const [find, setFind] = useState("");
  const pieces = useMemo(() => (editing.data ? allPieces(editing.data) : null), [editing.data]);
  if (editing.isLoading) return <p className="up-muted">Opening the site's words.</p>;
  if (!editing.data || !pieces) {
    return <p className="up-p">That didn't load. <button type="button" className="up-btn up-btn-small up-btn-ghost" onClick={() => editing.refetch()}>Try again</button></p>;
  }
  const openings = pieces.openings.map((g) => g.pieces[0]!);
  const own = openings.filter((p) => p.changed?.words != null).length;
  const unwritten = openings.filter((p) => p.showing === null).length;
  const examples = openings.length - own - unwritten;
  const wanted = find.trim().toLowerCase();
  const has = (s: string | null) => (s ?? "").toLowerCase().includes(wanted);
  const groups =
    part === "latest"
      ? []
      : part === "pages"
        ? // A page has dozens of pieces, so a search shows only the ones that hold the words.
          pieces.pages.map((g) => ({ ...g, pieces: wanted ? g.pieces.filter((p) => has(p.showing) || has(p.label)) : g.pieces })).filter((g) => g.pieces.length > 0)
        : pieces[part].filter((g) => !wanted || has(g.title) || g.pieces.some((p) => has(p.showing)));
  return (
    <div className="up-stack up-tools">
      <div className="up-card up-council-form">
        <h2 className="up-h2">The site's words</h2>
        <p className="up-p">
          Change what people read. Your words are on the site as soon as you save them, and any earlier version can be put back.
        </p>
        <p className="up-council-count up-words-count">
          {own === openings.length ? `All ${own} Quests open on United Planet's own words.` : `${own} of ${openings.length} Quests open on United Planet's own words.`}
          {examples > 0 && ` ${examples} ${examples === 1 ? "opens" : "open"} on an example.`}
          {unwritten > 0 && ` ${unwritten} ${unwritten === 1 ? "is" : "are"} still to be written.`}
        </p>
        <div className="up-choices" role="group" aria-label="Which words">
          {PARTS.map((p) => (
            <button key={p.key} type="button" className="up-choice" aria-pressed={part === p.key} onClick={() => setPart(p.key)}>
              {p.label}
            </button>
          ))}
        </div>
        {part !== "latest" && (
          <div className="up-field up-words-find">
            <label className="up-label" htmlFor="up-w-find">Find words</label>
            <input id="up-w-find" className="up-input" type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder="A name, or a few words" />
          </div>
        )}
      </div>
      {part === "latest" ? (
        <Latest data={editing.data} pieces={pieces} />
      ) : groups.length === 0 ? (
        <p className="up-muted" role="status">Nothing here has those words.</p>
      ) : part === "pages" && !wanted ? (
        groups.map((g) => <PageCard key={g.id} page={g} />)
      ) : (
        groups.map((g) => (
          <section key={g.id} className="up-card up-council-form" aria-labelledby={`up-w-${part}-${g.id}`}>
            <div className="up-row up-row-between">
              <h3 className="up-h3" id={`up-w-${part}-${g.id}`}>{g.title}</h3>
              {g.status && <StatusBadge status={g.status} />}
            </div>
            {g.status === "retired" ? (
              <p className="up-small up-muted">Off the site. Change its words on the Upgrades tab, then erase any version here.</p>
            ) : (
              <p className="up-small up-words-see"><Link href={g.path}>See its page</Link></p>
            )}
            {g.pieces.map((p) => <WordPiece key={p.key} piece={p} alone={g.pieces.length === 1 && part !== "pages"} isAdmin={editing.data.isAdmin} />)}
          </section>
        ))
      )}
      {editing.data.isAdmin && <div className="up-words-people"><Editors people={editing.data.editors} /></div>}
    </div>
  );
}

/** One page of the site. Its words are changed on the page, where they can be seen in place. */
function PageCard({ page }: { page: Group }) {
  const { setOn } = useUpEditing();
  const [, go] = useLocation();
  const changed = page.pieces.filter((p) => p.changed?.words != null).length;
  return (
    <section className="up-card up-council-form" aria-labelledby={`up-w-page-${page.id}`}>
      <h3 className="up-h3" id={`up-w-page-${page.id}`}>{page.title}</h3>
      <p className="up-small up-muted">
        {page.pieces.length} pieces, {changed === 0 ? "none changed yet" : `${changed} changed`}.
      </p>
      <div className="up-row up-words-page">
        <button
          type="button"
          className="up-btn up-btn-small"
          aria-label={`Edit on the page: ${page.title}`}
          onClick={() => {
            setOn(true);
            go(page.path);
          }}
        >
          Edit on the page
        </button>
      </div>
    </section>
  );
}

function Editors({ people }: { people: Editing["editors"] }) {
  const utils = trpc.useUtils();
  const refresh = () => utils.upWords.editing.invalidate();
  const add = trpc.upWords.addEditor.useMutation({ onError: (e) => toast.error(e.message) });
  const remove = trpc.upWords.removeEditor.useMutation({ onSuccess: refresh, onError: (e) => toast.error(e.message) });
  return (
    <UpPeopleByEmail
      id="up-w-email"
      title="Who can change words"
      about="Editors change words and nothing else. Admins of ReGen Civics can already. Add an editor by the email they sign in with. They need to have signed in once."
      emailLabel="Editor's email"
      none="No editors added yet."
      people={people}
      adding={add.isPending}
      onAdd={async (email) => {
        const added = await add.mutateAsync({ email }).catch(() => null);
        if (!added) return false;
        toast.success("Editor added.");
        await refresh();
        return true;
      }}
      onRemove={(userId) => remove.mutate({ userId })}
    />
  );
}

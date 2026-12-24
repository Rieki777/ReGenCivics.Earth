/**
 * The Words tab: where United Planet's editors change what the site says
 * (ADR-93). What can be changed is shared/upWordFields.ts and nothing else.
 * Every save is a new version, and any version can be put back.
 */
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Link } from "wouter";
import { toast } from "sonner";
import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "../../../../server/routers";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { UP_LEAGUES, upQuestsInLeague, type UpUpgradeStatus } from "@shared/upGame";
import { checkUpWords, UP_UPGRADE_FIELDS, UP_WORD_FIELDS, upgradeWordKey, type UpWordField } from "@shared/upWordFields";
import { questLineKey, questOpeningKey } from "@shared/upWords";
import { StatusBadge } from "./upUi";
import { UpPeopleByEmail } from "./UpPeopleByEmail";
import { useWordsSaved } from "./UpWordsFromPage";

type Editing = inferRouterOutputs<AppRouter>["upWords"]["editing"];
type Changed = Editing["current"][number];

/** One piece of the site, ready to show and change. */
type Piece = Pick<UpWordField, "key" | "label" | "hint" | "limit" | "easy" | "noStop" | "lines" | "path"> & {
  /** Whose words they are: "Nutritious Food". */
  of: string;
  /** What the site shows now. Null where nobody has written any. */
  showing: string | null;
  /** The words in the code. An Upgrade has none: its own are all there is. */
  draft: string | null;
  onSite: boolean;
  /** A retired Upgrade: an admin sees its history, to erase from, and changes nothing here. */
  retired?: boolean;
  changed: Changed | null;
};
type Group = { id: string; title: string; path: string; status?: UpUpgradeStatus; pieces: Piece[] };

const PARTS = [
  { key: "openings", label: "Quest openings" },
  { key: "lines", label: "Quest lines" },
  { key: "leagues", label: "Leagues" },
  { key: "upgrades", label: "Upgrades" },
  { key: "latest", label: "Latest changes" },
] as const;
type Part = (typeof PARTS)[number]["key"];

function when(at: Date | string): string {
  return new Date(at).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}
const byWhom = (v: { by: string | null; at: Date | string }) => `${v.by ?? "Someone"}, ${when(v.at)}`;

/** Every piece of the site an editor can change, in the order the site shows them. */
function allPieces(data: Editing): Record<Exclude<Part, "latest">, Group[]> {
  const changed = new Map(data.current.map((c) => [c.key, c]));
  const site = (of: string, wanted: (key: string) => boolean): Piece[] =>
    UP_WORD_FIELDS.filter((f) => wanted(f.key)).map((f) => ({
      ...f,
      of,
      onSite: true,
      showing: changed.get(f.key)?.words ?? f.draft,
      changed: changed.get(f.key) ?? null,
    }));
  // One piece of every Quest at a time: both together made a page 19 phone screens long.
  const eachQuest = (key: (slug: string) => string): Group[] =>
    UP_LEAGUES.flatMap((l) => upQuestsInLeague(l.key)).map((q) => ({ id: q.slug, title: q.name, path: `/quests/${q.slug}`, pieces: site(q.name, (k) => k === key(q.slug)) }));
  return {
    openings: eachQuest(questOpeningKey),
    lines: eachQuest(questLineKey),
    leagues: UP_LEAGUES.map((l) => ({ id: l.key, title: l.name, path: `/leagues/${l.key}`, pieces: site(l.name, (k) => k.startsWith(`league.${l.key}.`)) })),
    upgrades: data.upgrades.map((u) => ({
      id: String(u.id),
      title: u.title,
      path: `/upgrades/${u.slug}`,
      status: u.status,
      pieces: (["title", "story"] as const).map((part) => {
        const key = upgradeWordKey(u.id, part);
        return { ...UP_UPGRADE_FIELDS[part], key, path: `/upgrades/${u.slug}`, of: u.title, onSite: false, retired: u.status === "retired", draft: null, showing: u[part], changed: changed.get(key) ?? null };
      }),
    })),
  };
}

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
  const groups =
    part === "latest"
      ? []
      : pieces[part].filter((g) => !wanted || [g.title, ...g.pieces.map((p) => p.showing ?? "")].some((s) => s.toLowerCase().includes(wanted)));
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
            {g.pieces.map((p) => <WordPiece key={p.key} piece={p} alone={g.pieces.length === 1} isAdmin={editing.data.isAdmin} />)}
          </section>
        ))
      )}
      {editing.data.isAdmin && <div className="up-words-people"><Editors people={editing.data.editors} /></div>}
    </div>
  );
}

/** What every change on this tab does once the server has it: the site, this tab and the versions all read the new words. */
function useAfterChange() {
  const utils = trpc.useUtils();
  const saved = useWordsSaved();
  return async (piece: Pick<Piece, "key" | "onSite">, words: string | null) => {
    if (piece.onSite) {
      await saved(piece.key, words);
    } else {
      utils.upGame.overview.invalidate();
      utils.upGame.upgrade.invalidate();
      utils.upGame.curate.dashboard.invalidate();
    }
    utils.upWords.versions.invalidate({ key: piece.key });
    await utils.upWords.editing.invalidate();
  };
}

/**
 * Words being written, and the ones they replace, kept through a reload: a new
 * release of the site reloads open pages. They belong to whoever wrote them, so
 * the next person on a shared computer never finds them, or saves them as theirs.
 */
type Unsaved = { words: string; was: string | null };
const UNSAVED = "up-words:";
function unsavedOf(userId: number | string | undefined) {
  const id = (key: string) => `${UNSAVED}${userId ?? "nobody"}:${key}`;
  return {
    read(key: string): Unsaved | null {
      try {
        const kept = JSON.parse(sessionStorage.getItem(id(key)) ?? "null") as Partial<Unsaved> | null;
        return typeof kept?.words === "string" ? { words: kept.words, was: typeof kept.was === "string" ? kept.was : null } : null;
      } catch {
        return null;
      }
    },
    keep(key: string, kept: Unsaved) {
      try { sessionStorage.setItem(id(key), JSON.stringify(kept)); } catch { /* a private window: nothing kept */ }
    },
    drop(key: string) {
      try { sessionStorage.removeItem(id(key)); } catch { /* nothing was kept */ }
    },
    /** Forgets what anyone else left in this tab. */
    dropOthers() {
      try {
        const names = Array.from({ length: sessionStorage.length }, (_, i) => sessionStorage.key(i) ?? "");
        for (const name of names) if (name.startsWith(UNSAVED) && !name.startsWith(id(""))) sessionStorage.removeItem(name);
      } catch { /* nothing was kept */ }
    },
  };
}

/** `alone` when it is the only piece under its heading, which then names it well enough by sight. */
function WordPiece({ piece, alone, isAdmin }: { piece: Piece; alone: boolean; isAdmin: boolean }) {
  const unsaved = unsavedOf(useAuth().user?.id);
  const [open, setOpen] = useState<"change" | "versions" | null>(() => (unsaved.read(piece.key) !== null ? "change" : null));
  const changeButton = useRef<HTMLButtonElement>(null);
  const goBack = useRef(false);
  /** Whether the form was opened by a press. One opened with kept words never takes the focus as the page loads. */
  const pressed = useRef(false);
  const headingId = useId();
  const example = piece.draft !== null && piece.changed?.words == null && piece.key.endsWith(".opening");
  useEffect(() => {
    if (open === null && goBack.current) {
      goBack.current = false;
      changeButton.current?.focus();
    }
  }, [open]);
  const close = () => {
    goBack.current = true;
    setOpen(null);
  };
  return (
    <div className={`up-word${alone ? " up-word-alone" : ""}`} role="group" aria-labelledby={headingId}>
      <h4 className={alone ? "sr-only" : "up-word-label"} id={headingId}>{piece.label}</h4>
      {example && <p className="up-word-example"><span className="up-badge up-badge-later">Shown as an example</span></p>}
      {open === "change" ? (
        <ChangeForm piece={piece} takeFocus={pressed.current} onDone={close} />
      ) : (
        <>
          <p className={`up-p up-pre up-word-now${piece.showing ? "" : " up-muted"}`}>{piece.showing ?? "Nobody has written this yet."}</p>
          {piece.changed?.by && <p className="up-small up-muted up-word-who">Changed by {byWhom(piece.changed)}</p>}
          <div className="up-row">
            {!piece.retired && <button ref={changeButton} type="button" className="up-btn up-btn-small" aria-label={`${piece.showing ? "Change" : "Write"} ${piece.of}: ${piece.label}`} onClick={() => {
                pressed.current = true;
                setOpen("change");
              }}>
              {piece.showing ? "Change" : "Write"}
            </button>}
            {piece.changed && (
              <button
                type="button"
                className="up-btn up-btn-small up-btn-ghost"
                aria-expanded={open === "versions"}
                aria-label={`Earlier versions of ${piece.of}: ${piece.label}`}
                onClick={() => setOpen(open === "versions" ? null : "versions")}
              >
                Earlier versions
              </button>
            )}
          </div>
          {open === "versions" && <Versions piece={piece} canErase={isAdmin} onPutBack={close} />}
        </>
      )}
    </div>
  );
}

function ChangeForm({ piece, takeFocus, onDone }: { piece: Piece; takeFocus: boolean; onDone: () => void }) {
  const id = useId();
  const unsaved = unsavedOf(useAuth().user?.id);
  const field = useRef<HTMLTextAreaElement>(null);
  const [kept] = useState(() => unsaved.read(piece.key));
  const [words, setWords] = useState(kept?.words ?? piece.showing ?? "");
  /** What these words replace: the ones showing when the form opened, until the editor has seen newer ones. */
  const [was, setWas] = useState(kept ? kept.was : piece.showing);
  const [problem, setProblem] = useState<string | null>(null);
  const [theirs, setTheirs] = useState<{ words: string | null; by: string | null } | null>(null);
  /** The phrase that reads as a promise about money, while the words still have it. */
  const [claim, setClaim] = useState<{ phrase: string; canSave: boolean } | null>(null);
  const afterChange = useAfterChange();
  const save = trpc.upWords.save.useMutation({ onError: (e) => setProblem(e.message) });
  useEffect(() => {
    if (takeFocus) field.current?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const over = words.trim().length > piece.limit;
  const submit = async (replacing: string | null) => {
    const checked = checkUpWords(piece, words);
    setProblem(checked.problem ?? null);
    if (checked.words === undefined) {
      field.current?.focus();
      return;
    }
    const answer = await save.mutateAsync({ key: piece.key, words: checked.words, was: replacing, sure: Boolean(claim?.canSave) }).catch(() => null);
    if (!answer) return;
    if ("claim" in answer) {
      setClaim({ phrase: answer.claim, canSave: answer.canSave });
      return;
    }
    if (!answer.ok) {
      setTheirs(answer.now);
      setWas(answer.now.words);
      unsaved.keep(piece.key, { words, was: answer.now.words });
      return;
    }
    unsaved.drop(piece.key);
    await afterChange(piece, answer.words);
    toast.success("Saved. It's on the site now.");
    onDone();
  };
  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (!save.isPending) submit(was);
      }}
    >
      <div className="up-field">
        <label className="sr-only" htmlFor={id}>{piece.of}: {piece.label}</label>
        <span className="up-hint" id={`${id}-hint`}>{piece.hint}{kept !== null && " We kept what you'd started."}</span>
        <textarea
          ref={field}
          id={id}
          className="up-textarea"
          rows={piece.lines ? 10 : piece.limit > 200 ? 6 : 2}
          value={words}
          aria-invalid={Boolean(problem) || undefined}
          aria-describedby={`${id}-hint ${id}-count${problem ? ` ${id}-problem` : ""}`}
          onChange={(e) => {
            setWords(e.target.value);
            setClaim(null);
            unsaved.keep(piece.key, { words: e.target.value, was });
          }}
        />
        <span className={`up-small ${over ? "up-word-over" : "up-muted"}`} id={`${id}-count`}>
          {words.trim().length} of {piece.limit} characters.
          {!over && piece.easy !== undefined && words.trim().length > piece.easy && ` Past ${piece.easy}, people on a small phone have to scroll to reach the page's button.`}
        </span>
        <span className="up-small up-muted">Writing about money or partners? Ask Rye first.</span>
      </div>
      {theirs && (
        <div className="up-callout up-word-theirs" role="alert">
          <p className="up-p">{theirs.by ?? "Someone"} changed these words while you were writing. The site now says:</p>
          <p className="up-p up-pre up-word-quote">{theirs.words ?? "Nothing."}</p>
          <p className="up-p">Save again to put yours in their place.</p>
        </div>
      )}
      {claim && (
        <div className="up-callout up-word-theirs" role="alert">
          <p className="up-p">This reads as a promise about money: "{claim.phrase}". Rye checks sentences like this first.</p>
          <p className="up-p">
            {claim.canSave ? "Save again if it should be on the site." : "It isn't saved, and your words are still in the box."}
          </p>
        </div>
      )}
      {problem && <p className="up-error" role="alert" id={`${id}-problem`}>{problem}</p>}
      <div className="up-row">
        <button type="submit" className="up-btn up-btn-small" disabled={save.isPending}>{save.isPending ? "Saving" : "Save"}</button>
        <button
          type="button"
          className="up-btn up-btn-small up-btn-ghost"
          onClick={() => {
            unsaved.drop(piece.key);
            onDone();
          }}
        >
          {theirs ? "Keep theirs" : "Cancel"}
        </button>
      </div>
    </form>
  );
}

function usePutBack() {
  const afterChange = useAfterChange();
  const utils = trpc.useUtils();
  const put = trpc.upWords.putBack.useMutation({ onError: (e) => toast.error(e.message) });
  return {
    busy: put.isPending,
    /** True once those words are on the site. */
    async run(piece: Piece, version: number): Promise<boolean> {
      const answer = await put.mutateAsync({ key: piece.key, version, was: piece.showing }).catch(() => null);
      if (!answer) return false;
      if (!answer.ok) {
        toast.error(`${answer.now.by ?? "Someone"} changed these words a moment ago. Look again before you put any back.`);
        await utils.upWords.editing.invalidate();
        return false;
      }
      await afterChange(piece, answer.words);
      toast.success("Put back. It's on the site now.");
      return true;
    },
  };
}

/** `canErase` for an admin, who can take an old version's words away for good when someone they name withdraws. */
function Versions({ piece, canErase, onPutBack }: { piece: Piece; canErase: boolean; onPutBack: () => void }) {
  const { isAuthenticated } = useAuth();
  const utils = trpc.useUtils();
  const list = useRef<HTMLOListElement>(null);
  /** The version an admin has asked to erase, waiting for a second press. */
  const [erasing, setErasing] = useState<number | null>(null);
  const erase = trpc.upWords.erase.useMutation({
    onSuccess: async () => {
      await Promise.all([utils.upWords.versions.invalidate({ key: piece.key }), utils.upWords.editing.invalidate()]);
      setErasing(null);
      toast.success("Erased.");
      // The button that was pressed has gone with the words.
      list.current?.focus();
    },
    onError: (e) => toast.error(e.message),
  });
  const query = trpc.upWords.versions.useQuery({ key: piece.key }, { enabled: isAuthenticated });
  const putBack = usePutBack();
  if (query.isLoading) return <p className="up-muted">Opening the versions.</p>;
  if (!query.data) return <p className="up-p">They didn't load. <button type="button" className="up-btn up-btn-small up-btn-ghost" onClick={() => query.refetch()}>Try again</button></p>;
  const rows = query.data.map((v, i) => ({ ...v, now: i === 0 }));
  const button = (version: number, name: string) => (
    <button
      type="button"
      className="up-btn up-btn-small up-btn-ghost"
      disabled={putBack.busy}
      aria-label={`Put ${name} back`}
      onClick={async () => {
        if (await putBack.run(piece, version)) onPutBack();
      }}
    >
      Put this back
    </button>
  );
  return (
    <ol className="up-list up-word-versions" aria-label="Versions, newest first" ref={list} tabIndex={-1}>
      {rows.map((v) => (
        <li key={v.version}>
          <p className="up-small up-muted">{v.by ? byWhom({ by: v.by, at: v.at }) : piece.onSite ? when(v.at) : "Before anyone changed it"}</p>
          {v.words === "" ? (
            <p className="up-p up-muted">An admin erased these words.</p>
          ) : (
            <>
              <p className="up-p up-pre">{v.words ?? piece.draft ?? "Nothing."}</p>
              {v.now ? (
                <p className="up-small up-word-is-now">{piece.retired ? "Its words now" : "On the site now"}</p>
              ) : (
                <div className="up-row">
                  {!piece.retired && button(v.version, `the version from ${when(v.at)}`)}
                  {canErase && v.words !== null && (
                    <button
                      type="button"
                      className="up-btn up-btn-small up-btn-ghost"
                      disabled={erase.isPending}
                      aria-label={`${erasing === v.version ? "Erase for good" : "Erase"} the version from ${when(v.at)}`}
                      onClick={() => (erasing === v.version ? erase.mutate({ key: piece.key, version: v.version }) : setErasing(v.version))}
                    >
                      {erasing === v.version ? "Erase for good" : "Erase"}
                    </button>
                  )}
                </div>
              )}
            </>
          )}
        </li>
      ))}
      {piece.onSite && rows[0]?.words !== null && (
        <li>
          <p className="up-small up-muted">{piece.draft ? "What the site started with" : "How it started: empty"}</p>
          {piece.draft && <p className="up-p up-pre">{piece.draft}</p>}
          {button(0, "the first words")}
        </li>
      )}
    </ol>
  );
}

function Latest({ data, pieces }: { data: Editing; pieces: ReturnType<typeof allPieces> }) {
  const putBack = usePutBack();
  const known = useMemo(() => new Map([...pieces.openings, ...pieces.lines, ...pieces.leagues, ...pieces.upgrades].flatMap((g) => g.pieces.map((p) => [p.key, p] as const))), [pieces]);
  const rows = data.recent.flatMap((change) => {
    const piece = known.get(change.key);
    return piece && !piece.retired ? [{ change, piece, latest: piece.changed?.id === change.id }] : [];
  });
  const heading = useRef<HTMLHeadingElement>(null);
  return (
    <section className="up-card up-council-form" aria-labelledby="up-w-latest">
      <h3 className="up-h3" id="up-w-latest" ref={heading} tabIndex={-1}>Latest changes</h3>
      {rows.length === 0 ? (
        <p className="up-muted">Nobody has changed any words yet.</p>
      ) : (
        <ol className="up-list">
          {rows.map(({ change, piece, latest }) => (
            <li key={change.id}>
              <p className="up-p up-word-of"><Link href={piece.path}>{piece.of}</Link>: {piece.label.toLowerCase()}</p>
              <p className="up-small up-muted">{byWhom(change)}</p>
              <p className="up-p up-pre">{change.words === "" ? "An admin erased these words." : change.words ?? (piece.draft ? "The site's first words, put back." : "Emptied.")}</p>
              {latest ? (
                <button
                  type="button"
                  className="up-btn up-btn-small up-btn-ghost"
                  disabled={putBack.busy}
                  aria-label={`Undo the change to ${piece.of}: ${piece.label}`}
                  onClick={async () => {
                    if (await putBack.run(piece, change.version - 1)) heading.current?.focus();
                  }}
                >
                  Undo
                </button>
              ) : (
                <p className="up-small up-muted">Changed again since.</p>
              )}
            </li>
          ))}
        </ol>
      )}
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

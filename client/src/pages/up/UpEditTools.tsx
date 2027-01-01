/**
 * Editing on the page itself (ADR-93, part two). An editor presses "Edit this
 * page", or Ctrl+Shift+E, and every piece of wording they may change gets an
 * outline: a press on one opens it, and the page shows the words as they are
 * written. Nothing is saved until they press Save.
 *
 * Only an editor's app loads this file (UpApp.tsx). An outline is for a mouse
 * or a finger; "Words here" lists the same pieces for a keyboard or a
 * screen reader, with the ones that don't show just now.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useLocation } from "wouter";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { isAdminRole } from "@shared/adminRole";
import { UP_PAGES, type UpPageKey } from "@shared/upPageWords";
import { getUpWordField, UP_WORD_FIELDS } from "@shared/upWordFields";
import { allPieces, ChangeForm, Latest, unsavedOf, Versions, type Piece } from "./UpWordForms";
import { useUpEditing } from "./UpWordsFromPage";

/** Pages for one person's business, with no wording an editor looks after. */
const NOT_HERE = /^\/(?:curate|partner|council-invitation|contributions|invite|join)(?:\/|$)/;

/** The page whose own wording shows at this address. */
function pageAt(path: string): UpPageKey | null {
  if (path === "/") return "home";
  if (/^\/quests\/[^/]+$/.test(path)) return "quest";
  if (/^\/quests\/[^/]+\/council$/.test(path)) return "council";
  if (/^\/leagues\/[^/]+$/.test(path)) return "league";
  return (Object.keys(UP_PAGES) as UpPageKey[]).find((key) => key !== "footer" && UP_PAGES[key].path === path) ?? null;
}

/** The marks on the page now, each piece once, in the order they are read. */
function keysOnPage(): string[] {
  const marks = Array.from(document.querySelectorAll<HTMLElement>("[data-up-word]"));
  return [...new Set(marks.filter((m) => m.getClientRects().length > 0).map((m) => m.dataset.upWord!))];
}

type Panel = { view: "list" } | { view: "latest" } | { view: "piece"; key: string; from: "page" | "list" };

export default function UpEditTools() {
  const { on, setOn, setMayEdit } = useUpEditing();
  const { user } = useAuth();
  const isAdmin = isAdminRole(user?.role ?? null);
  const [location] = useLocation();
  const [panel, setPanel] = useState<Panel | null>(null);
  const startButton = useRef<HTMLButtonElement>(null);
  const listButton = useRef<HTMLButtonElement>(null);
  /** Someone pressed something that takes itself away, so the focus has to go on to what replaces it. */
  const moveFocus = useRef(false);
  const here = !NOT_HERE.test(location);

  useEffect(() => setMayEdit((key) => isAdmin || !getUpWordField(key)?.admin), [isAdmin, setMayEdit]);
  useEffect(() => setPanel(null), [location]);

  const turn = useCallback((next: boolean) => {
    moveFocus.current = true;
    setPanel(null);
    setOn(next);
  }, [setOn]);
  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    (on ? listButton : startButton).current?.focus();
  }, [on]);

  // Sent here to edit from the Words tab, whose button has gone with its page.
  const arrived = useRef(false);
  useEffect(() => {
    if (arrived.current && here && on && document.activeElement === document.body) listButton.current?.focus();
    arrived.current = true;
  }, [here, on]);

  useEffect(() => {
    if (!here) return;
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || !e.shiftKey || e.altKey || e.key.toLowerCase() !== "e") return;
      e.preventDefault();
      turn(!on);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [here, on, turn]);

  // Before the page's own links and buttons hear it: a mark can sit inside one.
  // A link's own Enter lands on the link, so a keyboard still follows it.
  useEffect(() => {
    if (!on || !here) return;
    const onClick = (e: MouseEvent) => {
      const mark = e.target instanceof Element ? e.target.closest<HTMLElement>("[data-up-word]") : null;
      if (!mark) return;
      e.preventDefault();
      e.stopPropagation();
      setPanel({ view: "piece", key: mark.dataset.upWord!, from: "page" });
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [on, here]);

  if (!here) return null;
  if (!on) {
    return (
      <button ref={startButton} type="button" className="up-btn up-btn-small up-edit-start no-touch-extend" aria-keyshortcuts="Control+Shift+E Meta+Shift+E" onClick={() => turn(true)}>
        Edit this page
      </button>
    );
  }
  const close = () => {
    setPanel(null);
    // The bar is out of the way of the panel on a phone, and back once it has gone.
    requestAnimationFrame(() => listButton.current?.focus());
  };
  return (
    <>
      <section className={`up-edit-bar${panel ? " up-edit-bar-behind" : ""}`} aria-label="Editing this page">
        <p className="up-small">
          Press any outlined words to change them.<span className="up-edit-keys"> Ctrl+Shift+E starts and stops.</span>
        </p>
        <div className="up-row">
          <button ref={listButton} type="button" className="up-btn up-btn-small up-btn-ghost" onClick={() => setPanel({ view: "list" })}>Words here</button>
          <button type="button" className="up-btn up-btn-small up-btn-ghost" onClick={() => setPanel({ view: "latest" })}>Latest changes</button>
          <button type="button" className="up-btn up-btn-small" onClick={() => turn(false)}>Done</button>
        </div>
      </section>
      {panel && <EditPanel panel={panel} setPanel={setPanel} location={location} isAdmin={isAdmin} onClose={close} />}
    </>
  );
}

function EditPanel({ panel, setPanel, location, isAdmin, onClose }: { panel: Panel; setPanel: (p: Panel | null) => void; location: string; isAdmin: boolean; onClose: () => void }) {
  const { isAuthenticated } = useAuth();
  const editing = trpc.upWords.editing.useQuery(undefined, { enabled: isAuthenticated });
  const lists = useMemo(() => (editing.data ? allPieces(editing.data) : null), [editing.data]);
  const known = useMemo(() => new Map(lists ? Object.values(lists).flat().flatMap((g) => g.pieces.map((p) => [p.key, p] as const)) : []), [lists]);
  const heading = useRef<HTMLHeadingElement>(null);
  const piece = panel.view === "piece" ? known.get(panel.key) ?? null : null;
  const name = panel.view === "list" ? "Words on this page" : panel.view === "latest" ? "Latest changes" : piece ? `${piece.of}: ${piece.label}` : "These words";

  // A piece puts the focus in its own box (ChangeForm). The lists say where they are first.
  const key = panel.view === "piece" ? panel.key : panel.view;
  useEffect(() => {
    if (panel.view !== "piece") heading.current?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  let body: ReactNode;
  if (editing.isLoading) body = <p className="up-muted" role="status">Opening the site's words.</p>;
  else if (!editing.data || !lists) {
    body = <p className="up-p" role="alert">That didn't load. <button type="button" className="up-btn up-btn-small up-btn-ghost" onClick={() => editing.refetch()}>Try again</button></p>;
  } else if (panel.view === "latest") body = <Latest data={editing.data} pieces={lists} titled={false} />;
  else if (panel.view === "list") body = <PageList known={known} location={location} onOpen={(k) => setPanel({ view: "piece", key: k, from: "list" })} />;
  else if (!piece || piece.retired) body = <p className="up-p">These words can't be changed here.</p>;
  else {
    body = <PieceForm key={piece.key} piece={piece} isAdmin={isAdmin} onDone={() => (panel.view === "piece" && panel.from === "list" ? setPanel({ view: "list" }) : onClose())} />;
  }
  return (
    <section
      className="up-edit-panel"
      role="dialog"
      aria-labelledby="up-edit-h"
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.stopPropagation();
        onClose();
      }}
    >
      <div className="up-row up-row-between up-edit-head">
        <h2 className="up-h3" id="up-edit-h" ref={heading} tabIndex={-1}>{name}</h2>
        <button type="button" className="up-btn up-btn-small up-btn-ghost" onClick={onClose}>Close</button>
      </div>
      {body}
    </section>
  );
}

/** One piece, open to change, with the page showing it as it is written. */
function PieceForm({ piece, isAdmin, onDone }: { piece: Piece; isAdmin: boolean; onDone: () => void }) {
  const { setTrying } = useUpEditing();
  const [versions, setVersions] = useState(false);
  // Its place on the page stays marked and in view while it is open.
  useEffect(() => {
    const marks = Array.from(document.querySelectorAll<HTMLElement>("[data-up-word]")).filter((m) => m.dataset.upWord === piece.key);
    marks.forEach((m) => m.classList.add("up-editable-now"));
    const box = marks[0]?.getBoundingClientRect();
    if (box && (box.top < 90 || box.bottom > window.innerHeight * 0.45)) marks[0]!.scrollIntoView({ block: "start", behavior: "auto" });
    return () => marks.forEach((m) => m.classList.remove("up-editable-now"));
  }, [piece.key]);
  return (
    <>
      <ChangeForm piece={piece} takeFocus onTry={(words) => setTrying(words === null || !piece.onSite ? null : { key: piece.key, words })} onDone={onDone} />
      {piece.changed && (
        <div className="up-edit-versions">
          <button type="button" className="up-btn up-btn-small up-btn-ghost" aria-expanded={versions} onClick={() => setVersions((v) => !v)}>Earlier versions</button>
          {versions && <Versions piece={piece} canErase={isAdmin} onPutBack={onDone} />}
        </div>
      )}
    </>
  );
}

/** Every piece this page shows, in reading order, then the ones that belong to it and don't show now. */
function PageList({ known, location, onOpen }: { known: ReadonlyMap<string, Piece>; location: string; onOpen: (key: string) => void }) {
  const unsaved = unsavedOf(useAuth().user?.id);
  // Read before the first draw: a row that changed lists just after it took the focus with it (2026-12-31).
  const [shown, setShown] = useState(keysOnPage);
  useLayoutEffect(() => setShown(keysOnPage()), [location, known]);
  const page = pageAt(location);
  const others = UP_WORD_FIELDS.filter((f) => (f.page ? f.page === page : f.path === location) && !shown.includes(f.key)).map((f) => f.key);
  const rows = (keys: string[]) =>
    keys.flatMap((k) => {
      const piece = known.get(k);
      return piece
        ? [
            <li key={k}>
              <button type="button" className="up-edit-row" onClick={() => onOpen(k)}>
                <span className="up-edit-row-label">{piece.of}: {piece.label}</span>
                <span className="up-edit-row-words">{piece.showing ?? "Nobody has written this yet."}</span>
                {unsaved.read(k) && <span className="up-badge up-badge-later">Not saved yet</span>}
              </button>
            </li>,
          ]
        : [];
    });
  const [now, later] = [rows(shown), rows(others)];
  return (
    <>
      {now.length === 0 ? <p className="up-p">This page has no words you can change.</p> : <ul className="up-list up-edit-list" aria-label="On the page now">{now}</ul>}
      {later.length > 0 && (
        <>
          <h3 className="up-h3 up-edit-later">Not showing here just now</h3>
          <ul className="up-list up-edit-list">{later}</ul>
        </>
      )}
      <p className="up-small up-words-see"><Link href="/curate">Every word of the site</Link></p>
    </>
  );
}

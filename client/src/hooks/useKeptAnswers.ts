/**
 * What a form that saves by itself has to know: which answers the server has,
 * and which were changed here since.
 *
 * Only what was changed is sent, a cleared field included. The two application
 * forms used to send every field that held something. So a phone number somebody
 * deleted stayed for the reviewers to read, and a tab open since the morning
 * wrote its old words over the ones from noon (2026-12-24).
 *
 *   const kept = useKeptAnswers(form, setForm);
 *   kept.start(rowAsForm, updatedAt)     the page has read the saved row
 *   kept.unsaved()                       what to send, and {} when it is all there
 *   kept.saved(sent, updatedAt)          the server has it
 *   kept.another(rowAsForm, updatedAt)   a newer row: every field not touched here follows it
 */
import { useReducer, useRef, useState, type Dispatch, type SetStateAction } from "react";

const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const keys = <F extends object>(form: F) => Object.keys(form) as Array<keyof F>;

/** The fields of `here` that differ from `base`. */
export function changed<F extends object>(here: F, base: F): Partial<F> {
  const out: Partial<F> = {};
  for (const key of keys(here)) if (!same(here[key], base[key])) out[key] = here[key];
  return out;
}

type Listed = { url: string };
const isListed = (v: unknown): v is Listed[] => Array.isArray(v) && v.every((one) => typeof one?.url === "string");

/**
 * The form once the server has a newer row. A field nobody touched here takes
 * the new answer. One that was touched keeps its own, except a list of files:
 * what was added or taken out here is added to, or taken out of, the new list.
 */
export function follow<F extends object>(here: F, base: F, row: F): F {
  const out = { ...row };
  for (const key of keys(here)) {
    if (same(here[key], base[key])) continue;
    const [mine, before, now] = [here[key], base[key], row[key]];
    if (isListed(mine) && isListed(before) && isListed(now) && mine.length + now.length > 0) {
      const has = (list: Listed[], one: Listed) => list.some((other) => other.url === one.url);
      out[key] = [...now.filter((one) => has(mine, one) || !has(before, one)), ...mine.filter((one) => !has(before, one) && !has(now, one))] as F[keyof F];
    } else {
      out[key] = mine;
    }
  }
  return out;
}

export function useKeptAnswers<F extends object>(form: F, setForm: Dispatch<SetStateAction<F>>) {
  const latest = useRef(form);
  latest.current = form;
  const kept = useRef<{ fields: F; at: number } | null>(null);
  const [, redraw] = useReducer((times: number) => times + 1, 0);
  const [answers] = useState(() => ({
    /** The answers on the page now, also for code that has been waiting. */
    now: () => latest.current,
    /** When the row the page knows was written. */
    at: () => kept.current?.at ?? null,
    start(fields: F, at: number) {
      kept.current = { fields, at };
      redraw();
    },
    unsaved: (): Partial<F> => (kept.current ? changed(latest.current, kept.current.fields) : {}),
    saved(sent: Partial<F>, at?: number) {
      if (!kept.current) return;
      kept.current = { fields: { ...kept.current.fields, ...sent }, at: Math.max(kept.current.at, at || 0) };
      redraw();
    },
    /** False when it is a row the page knows already, its own saves included. */
    another(row: F, at: number): boolean {
      if (!kept.current || at <= kept.current.at) return false;
      const base = kept.current.fields;
      kept.current = { fields: row, at };
      setForm((here) => follow(here, base, row));
      return true;
    },
  }));
  return answers;
}

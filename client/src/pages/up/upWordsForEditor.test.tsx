/**
 * The live site is more than one server, and a save reaches one of them. A
 * page can therefore arrive with words older than the ones its reader has just
 * saved, so the app asks again for someone who may change them (ADR-93).
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider, useQuery, useQueryClient, type UseQueryOptions } from "@tanstack/react-query";

const state = vi.hoisted(() => ({ signedIn: false, asked: 0, newest: null as { words: Record<string, string> } | null, answer: Promise.resolve() }));
vi.mock("@/_core/hooks/useAuth", () => ({ useAuth: () => ({ isAuthenticated: state.signedIn }) }));
// The real cache behind the two questions, so an answer that comes late is as late as in the app.
vi.mock("@/lib/trpc", () => {
  type Words = { words: Record<string, string> };
  const question = (name: string, ask: () => Promise<Words | null>) => ({
    useQuery: (_input: undefined, opts: Partial<UseQueryOptions<Words | null>>) => useQuery({ ...opts, queryKey: [name], queryFn: ask } as UseQueryOptions<Words | null>),
  });
  const cache = (client: QueryClient, name: string) => ({
    cancel: () => client.cancelQueries({ queryKey: [name] }),
    getData: () => client.getQueryData<Words>([name]),
    setData: (_input: undefined, data: Words) => client.setQueryData([name], data),
  });
  return {
    trpc: {
      upWords: {
        current: question("current", async () => ({ words: {} })),
        newestForEditor: question("newest", async () => {
          state.asked += 1;
          const answer = state.newest;
          await state.answer;
          return answer;
        }),
      },
      useUtils: () => {
        const client = useQueryClient();
        return { upWords: { current: cache(client, "current"), newestForEditor: cache(client, "newest") } };
      },
    },
  };
});

import { useUpWords } from "./UpWords";
import { UpWordsFromPage, useWordsSaved } from "./UpWordsFromPage";

const KEY = "quest.ocean-stewardship.line";
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
let box: HTMLDivElement;
function Page() {
  const saved = useWordsSaved();
  return <button onClick={() => void saved(KEY, "Just saved.")}>{useUpWords()[KEY] ?? "The words in the code."}</button>;
}
const open = () =>
  act(async () => root.render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><UpWordsFromPage><Page /></UpWordsFromPage></QueryClientProvider>));
const settle = () => act(async () => { await new Promise((done) => setTimeout(done, 20)); });
const reads = () => box.textContent;

describe("a page from a server that hasn't seen the last save", () => {
  beforeEach(() => {
    Object.assign(state, { signedIn: false, asked: 0, newest: null, answer: Promise.resolve() });
    document.body.innerHTML = `<script type="application/json" id="up-words">{"${KEY}":"Older words."}</script><div></div>`;
    box = document.body.querySelector("div")!;
    root = createRoot(box);
  });
  afterEach(() => act(async () => root.unmount()));

  it("shows a visitor the words it was drawn with, and asks nothing", async () => {
    await open();
    await settle();
    expect(reads()).toBe("Older words.");
    expect(state.asked).toBe(0);
  });

  it("shows an editor the newest", async () => {
    Object.assign(state, { signedIn: true, newest: { words: { [KEY]: "Saved on the other server." } } });
    await open();
    await settle();
    expect(reads()).toBe("Saved on the other server.");
  });

  it("changes nothing for someone signed in who isn't an editor", async () => {
    state.signedIn = true;
    await open();
    await settle();
    expect([state.asked, reads()]).toEqual([1, "Older words."]);
  });

  it("keeps a save made while that answer was still on its way", async () => {
    let arrive = () => {};
    Object.assign(state, { signedIn: true, newest: { words: { [KEY]: "Read before the save." } }, answer: new Promise<void>((done) => (arrive = done)) });
    await open();
    await act(async () => box.querySelector("button")!.click());
    await settle();
    arrive();
    await settle();
    expect(reads()).toBe("Just saved.");
  });
});

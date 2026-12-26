/**
 * Real pages with the real query library and the site's own settings
 * (lib/queryDefaults.ts). Only the server is played: `answers` by procedure,
 * NETWORK for a lost connection, HANG for one that never comes, Refused for a
 * no. A page's own mocks can't show what happens between two answers: a page
 * somebody read was hidden when a refetch failed behind it, and every test
 * passed (review of PR 311, 2026-12-23; the reader wrote the first version).
 */
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { httpBatchLink } from "@trpc/client";
import superjson from "superjson";
import { vi } from "vitest";
import { Toaster } from "@/components/ui/sonner";
import { LanguageProvider } from "@/contexts/LanguageContext";
import { askServer } from "@/lib/askServer";
import { sayWhenHeld } from "@/lib/pressFailed";
import { queryDefaults } from "@/lib/queryDefaults";
import { trpc } from "@/lib/trpc";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

export const NETWORK = Symbol("network");
export const HANG = Symbol("hang");
export class Refused { constructor(public code: string, public message: string) {} }
export const answers: Record<string, (input: unknown) => unknown> = {};
/** Every procedure asked for, in order. */
export const asked: string[] = [];
export const ME = { id: 7, name: "Mara", email: "mara@meadow.example", role: "user", createdAt: new Date("2025-01-01") };

let noSignal = false;
window.addEventListener("offline", () => { noSignal = true; });
window.addEventListener("online", () => { noSignal = false; });

const json = (body: unknown) => new Response(typeof body === "string" ? body : JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
globalThis.fetch = play as never;
async function play(url: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const at = new URL(String(url), "http://localhost");
  if (!at.pathname.startsWith("/api/trpc/")) return json("{}");
  const paths = decodeURIComponent(at.pathname.slice("/api/trpc/".length)).split(",");
  asked.push(...paths);
  if (noSignal) throw new TypeError("Failed to fetch");
  const raw = init?.method === "POST" ? String(init.body) : at.searchParams.get("input");
  const inputs = raw ? JSON.parse(raw) as Record<number, never> : {};
  const out: unknown[] = [];
  for (const [i, path] of paths.entries()) {
    const given = answers[path] ? answers[path]!(inputs[i] ? superjson.deserialize(inputs[i]!) : undefined) : null;
    if (given === NETWORK) throw new TypeError("Failed to fetch");
    if (given === HANG) {
      paths.forEach((asking) => hung.add(asking));
      return new Promise(() => {});
    }
    out.push(given instanceof Refused
      ? { error: superjson.serialize({ message: given.message, code: -32000, data: { code: given.code, httpStatus: 400, path } }) }
      : { result: { data: superjson.serialize(await given) } });
  }
  return json(out);
}

let root: Root | null = null;
let client: QueryClient;
/** Questions that will never be answered in this test, so nobody waits for them. */
const hung = new Set<string>();
const underWay = () => client?.isFetching({ predicate: ({ queryKey }) => !hung.has((queryKey[0] as string[]).join(".")) }) ?? 0;
/**
 * At least `ms`, and then until the questions have their answers. A fixed time
 * was enough on a quiet computer and too short on a busy one.
 */
export const settle = (ms = 60) => act(async () => {
  await new Promise((ok) => setTimeout(ok, ms));
  for (let i = 0; i < 40 && underWay(); i++) await new Promise((ok) => setTimeout(ok, 20));
});
/** Draws a page. `fresh: false` goes on in the same app, with what it has loaded. */
export async function show(page: ReactNode, { fresh = true } = {}) {
  if (fresh) {
    if (root) await act(async () => root!.unmount());
    hung.clear();
    document.body.innerHTML = '<main id="main-content"></main>';
    client = new QueryClient({ defaultOptions: { ...queryDefaults, queries: { ...queryDefaults.queries, retryDelay: 1 } } });
    sayWhenHeld(client.getMutationCache());
    root = createRoot(document.getElementById("main-content")!);
  }
  const link = trpc.createClient({ links: [httpBatchLink({ url: "http://localhost/api/trpc", transformer: superjson, fetch: askServer })] });
  await act(async () => root!.render(
    <trpc.Provider client={link} queryClient={client}>
      <QueryClientProvider client={client}>
        <LanguageProvider>{page}<Toaster /></LanguageProvider>
      </QueryClientProvider>
    </trpc.Provider>,
  ));
  await settle();
  // A page asks for its own things once it knows who is there.
  await settle(20);
}

export const text = () => (document.getElementById("main-content")?.textContent ?? "").replace(/\s+/g, " ");
export const button = (name: RegExp) => [...document.querySelectorAll("button")].find((b) => name.test(b.textContent ?? "") || name.test(b.getAttribute("aria-label") ?? ""));
export async function press(el: HTMLElement | undefined | null) {
  if (!el) throw new Error(`nothing to press; the page says: ${text().slice(0, 300)}`);
  await act(async () => { el.focus(); el.click(); });
}
export const type = (el: HTMLInputElement | HTMLTextAreaElement, words: string) => act(async () => {
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value")!.set!.call(el, words);
  el.dispatchEvent(new Event("input", { bubbles: true }));
});
export const signal = (on: boolean) => act(async () => { window.dispatchEvent(new Event(on ? "online" : "offline")); });
/** Somebody comes back to the tab after a minute, and the page reads everything again. */
export async function comeBack() {
  const now = Date.now;
  const later = vi.spyOn(Date, "now").mockImplementation(() => now.call(Date) + 61_000);
  await act(async () => { window.dispatchEvent(new Event("visibilitychange")); });
  await settle(150);
  later.mockRestore();
}

window.matchMedia ??= ((media: string) => ({ matches: false, media, onchange: null, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false })) as never;
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as never;
globalThis.IntersectionObserver ??= class { constructor(private tell: (entries: unknown[], me: unknown) => void) {} observe(target: Element) { this.tell([{ isIntersecting: true, target, intersectionRatio: 1 }], this); } unobserve() {} disconnect() {} takeRecords() { return []; } } as never;
window.scrollTo = (() => {}) as never;

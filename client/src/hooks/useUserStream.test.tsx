/**
 * A push from the server refreshes the questions it names. tRPC keeps them
 * under [["messages", "unreadCount"], ...]; the push was compared with the
 * path itself, so for as long as it existed it refreshed nothing (2026-12-23).
 */
import { renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { getQueryKey } from "@trpc/react-query";
import type { ReactNode } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { trpc } from "@/lib/trpc";
import { useUserStream } from "./useUserStream";

afterEach(() => vi.unstubAllGlobals());

it("refreshes every question of the router a push names, and no other", () => {
  let stream: { onmessage?: (event: { data: string }) => void } = {};
  vi.stubGlobal("EventSource", class { constructor() { stream = this as typeof stream; } close() {} });
  const client = new QueryClient();
  const unread = getQueryKey(trpc.messages.unreadCount, undefined, "query");
  const bell = getQueryKey(trpc.notifications.unreadCount, undefined, "query");
  for (const key of [unread, bell]) client.setQueryData(key, 1);
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  renderHook(() => useUserStream(true), { wrapper });

  stream.onmessage?.({ data: JSON.stringify({ type: "invalidate", keys: ["messages"] }) });
  expect(client.getQueryState(unread)?.isInvalidated).toBe(true);
  expect(client.getQueryState(bell)?.isInvalidated).toBe(false);
});

/**
 * Tests only: the site's own tRPC and React Query setup, with the test playing
 * the server. `answer` returns what a procedure returns, or throws `refused()`
 * or `noAnswer()`.
 */
import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { TRPCClientError } from "@trpc/client";
import { observable } from "@trpc/server/observable";
import { NO_ANSWER_MSG } from "@/lib/askServer";
import { trpc } from "@/lib/trpc";

/** The server answered with an error, as the page receives it. */
export const refused = (code: string, message: string) =>
  TRPCClientError.from({ error: { code: -32000, message, data: { code } } } as never);

/** Nothing came back: the connection dropped, or the site was restarting. */
export const noAnswer = () => TRPCClientError.from(new Error(NO_ANSWER_MSG));

type Call = { path: string; input: any };

export function siteAnswering(answer: (path: string, input: any) => unknown) {
  const calls: Call[] = [];
  const queryClient = new QueryClient();
  const client = trpc.createClient({
    links: [
      () => ({ op }) =>
        observable((observer) => {
          calls.push({ path: op.path, input: op.input });
          Promise.resolve()
            .then(() => answer(op.path, op.input))
            .then(
              (data) => {
                observer.next({ result: { type: "data", data } });
                observer.complete();
              },
              (error) => observer.error(error),
            );
        }),
    ],
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <trpc.Provider client={client} queryClient={queryClient}>
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </trpc.Provider>
  );
  return { calls, to: (path: string) => calls.filter((c) => c.path === path).map((c) => c.input), wrapper };
}

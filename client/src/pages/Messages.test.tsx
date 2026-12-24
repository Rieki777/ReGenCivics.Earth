/**
 * The messages page, for the things a person loses when it goes wrong: words
 * typed while the last message was on its way, a message sent twice because
 * only its answer was lost, a badge that went on counting what they had read,
 * their place in a long conversation, or the truth about a list that did not
 * load (the two reviews of the member walk's fixes, 2026-12-23).
 */
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as React from "react";

type Opts = { onSuccess?: (answer: unknown, input: unknown) => void; onError?: (error: { message: string; data?: { code: string } }, input: unknown) => void };
const h = vi.hoisted(() => ({
  sends: [] as Array<{ input: { content: string }; arrive: () => void; pause: () => void; fail: (error: { message: string; data?: { code: string } }) => void }>,
  setPages: (_pages: unknown[] | ((now: unknown[]) => unknown[])) => {},
  read: 0, told: [] as string[], said: [] as string[], muted: false, down: false, asked: 0, opening: false, mutes: [] as unknown[], reports: [] as unknown[],
}));
const message = (id: number, senderId: number, content: string, more = {}) => ({ id, conversationId: 7, senderId, senderName: senderId === 1 ? "Ana" : "Ben", content, createdAt: new Date(2026, 11, 23, 10, id), deletedAt: null, ...more });

vi.mock("sonner", () => { const say = (m: string) => { h.said.push(m); }; return { toast: Object.assign(say, { error: say, success: say }) }; });
vi.mock("@/components/SEO", () => ({ SEO: () => null, pageSEO: { messages: {} } }));
vi.mock("@/_core/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: 1, name: "Ana" }, loading: false }) }));
vi.mock("@/lib/trpc", () => {
  const told = (name: string) => ({ invalidate: () => { h.told.push(name); return Promise.resolve(); }, cancel: () => Promise.resolve() });
  const utils = {
    messages: { messages: { list: { ...told("messages"), setInfiniteData: (_input: unknown, change: (old: unknown) => { pages: unknown[] }) => h.setPages((pages: unknown[]) => change({ pages, pageParams: [] }).pages) } }, conversations: { list: told("conversations") }, unreadCount: told("unreadCount") },
    notifications: { ...told("notifications"), mutes: { listMine: told("mutes") } },
  };
  const does = (act: (input: unknown) => unknown) => (o: Opts = {}) => ({ isPending: false, mutate: (input: unknown) => o.onSuccess?.(act(input), input) });
  return { trpc: {
    useUtils: () => utils,
    userProfiles: { list: { useQuery: () => ({ data: undefined }) } },
    moderation: { submitReport: { useMutation: does((input) => { h.reports.push(input); }) } },
    notifications: { mutes: { set: { useMutation: does((input) => { h.mutes.push(input); }) }, remove: { useMutation: does((input) => { h.mutes.push(input); }) } } },
    messages: {
      conversations: {
        list: { useQuery: () => h.down ? ({ data: undefined, isLoading: false, isError: true, isFetching: false, refetch: () => { h.asked++; } }) : ({ data: [{ id: 7, otherUser: { id: 2, name: "Ben", avatarUrl: null, muted: h.muted }, lastMessage: null, unreadCount: 0, updatedAt: new Date() }], isLoading: false }) },
        getOrCreate: { useMutation: () => ({ isPending: h.opening, mutate: () => {} }) },
        markRead: { useMutation: does(() => { h.read++; return { success: true, bellCleared: true }; }) },
      },
      messages: {
        list: { useInfiniteQuery: () => {
          const [pages, setPages] = React.useState<unknown[]>([{ messages: [message(1, 2, "Hello Ana")], nextCursor: null }]);
          h.setPages = setPages;
          if (h.down) return { data: undefined, isLoading: false, isError: true, isFetching: false, refetch: () => { h.asked++; } };
          return { data: { pages }, isLoading: false, isError: false, hasNextPage: false, fetchNextPage: () => {} };
        } },
        delete: { useMutation: does(() => {}) },
        search: { useQuery: () => ({ data: [], isLoading: false }) },
        send: { useMutation: (o: Opts) => {
          const [isPending, setPending] = React.useState(false);
          const [isPaused, setPaused] = React.useState(false);
          return { isPending, isPaused, mutate: (input: { content: string }) => {
            (o as { onMutate?: () => void }).onMutate?.();
            setPending(true);
            h.sends.push({ input, pause: () => setPaused(true), arrive: () => { setPending(false); o.onSuccess?.(message(100 + h.sends.length, 1, input.content), input); }, fail: (error) => { setPending(false); o.onError?.(error, input); } });
          } };
        } },
      },
    },
  } };
});

import Messages from "./Messages";
import { drafts } from "@/lib/sending";

const box = () => screen.getByPlaceholderText(/Write a message/) as HTMLTextAreaElement;
const write = (words: string) => fireEvent.change(box(), { target: { value: words } });
const send = (words: string) => { write(words); fireEvent.keyDown(box(), { key: "Enter" }); return h.sends.at(-1)!; };
const status = () => document.getElementById(box().getAttribute("aria-describedby")!)!.textContent;
/** A list 1000 tall in a window of 400, which jsdom would call 0 by 0. */
const tall = (list: HTMLElement, height = 1000) => {
  Object.defineProperty(list, "scrollHeight", { configurable: true, value: height });
  Object.defineProperty(list, "clientHeight", { configurable: true, value: 400 });
};

describe("the messages page", () => {
  beforeEach(() => {
    Object.assign(h, { sends: [], read: 0, told: [], said: [], muted: false, mutes: [], reports: [], down: false, asked: 0, opening: false });
    window.innerWidth = 1280;
    window.history.replaceState({}, "", "/messages?conversation=7");
    drafts.set("1:7", { text: "", onItsWay: false, outcome: null });
    render(<Messages />);
  });

  it("opens the conversation the bell links to, and leaves a clean address", () => {
    expect(screen.getByText("Hello Ana")).toBeTruthy();
    expect(window.location.search).toBe("");
  });

  it("keeps what was typed while a message was on its way", async () => {
    const first = send("Hi Ben");
    write("Hi Ben\nAre you home on Saturday?");
    expect(status()).toBe("Sending…");
    await act(async () => first.arrive());
    expect(box().value).toBe("Are you home on Saturday?");
    expect(screen.getByText("Hi Ben")).toBeTruthy();
    expect(status()).toBe("Sent.");
  });

  it("empties the box when there was nothing more", async () => {
    const first = send("Hi Ben");
    await act(async () => first.arrive());
    expect(box().value).toBe("");
  });

  it("looks whether a message arrived when only its answer was lost", async () => {
    const first = send("See you at nine");
    h.told = [];
    await act(async () => first.fail({ message: "Failed to fetch" }));
    expect(h.told).toContain("messages");
    expect(status()).toMatch(/If your message isn't above/);
    expect(box().value).toBe("See you at nine");
  });

  it("says it in the server's words when they can't be reached", async () => {
    const first = send("Hello?");
    await act(async () => first.fail({ message: "This person isn't taking messages from you.", data: { code: "FORBIDDEN" } }));
    expect(status()).toBe("This person isn't taking messages from you.");
  });

  it("counts a message as read when it comes in while they look, badge and bell included", async () => {
    const before = h.read;
    h.told = [];
    await act(async () => h.setPages([{ messages: [message(3, 2, "third"), message(2, 2, "second")], nextCursor: null }]));
    expect(h.read).toBe(before + 1);
    expect(h.told).toEqual(expect.arrayContaining(["unreadCount", "conversations", "notifications"]));
  });

  it("says that there is no signal while a message waits for it", async () => {
    const first = send("Hello");
    await act(async () => first.pause());
    expect(status()).toBe("No signal. Keep this page open, and it goes when you're back online.");
  });

  it("keeps the focus in the box after pressing Send", () => {
    write("Hello");
    const button = screen.getByRole("button", { name: "Send" });
    button.focus();
    fireEvent.click(button);
    expect(document.activeElement).toBe(box());
  });

  it("leaves somebody who reads further up where they are, and says there is something new", async () => {
    const list = screen.getByRole("log");
    tall(list);
    list.scrollTop = 100;
    fireEvent.scroll(list);
    const before = h.read;
    await act(async () => h.setPages([{ messages: [message(4, 2, "fourth")], nextCursor: null }]));
    expect(list.scrollTop).toBe(100);
    expect(h.read).toBe(before);
    fireEvent.click(screen.getByRole("button", { name: "New message below" }));
    expect(list.scrollTop).toBe(1000);
    expect(h.read).toBe(before + 1);
    expect(screen.queryByRole("button", { name: "New message below" })).toBeNull();
  });

  it("keeps what somebody is reading, when a message that comes pushes the oldest out of the first page", async () => {
    const thirty = (from: number) => ({ messages: Array.from({ length: 30 }, (_, i) => message(from + 29 - i, 2, `number ${from + 29 - i}`)), nextCursor: 1 });
    await act(async () => h.setPages([thirty(1)]));
    await act(async () => h.setPages([thirty(4)]));
    expect(screen.getByText("number 1")).toBeTruthy();
    expect(screen.getAllByText("number 20")).toHaveLength(1);
    // After a long gap the two don't join, and half a talk would be worse.
    await act(async () => h.setPages([thirty(60)]));
    expect(screen.queryByText("number 1")).toBeNull();
  });

  it("can be read with the keyboard, and says which words are one's own", async () => {
    expect(screen.getByRole("log").tabIndex).toBe(0);
    const first = send("Mine");
    await act(async () => first.arrive());
    expect(screen.getByText("Mine").closest(".group")!.textContent).toMatch(/^You/);
  });

  it("leaves a full stop after a link to the sentence", async () => {
    await act(async () => h.setPages([{ messages: [message(5, 2, "Map: https://maps.example.org/?lat=1&z=9.")], nextCursor: null }]));
    expect(screen.getByRole("link", { name: /maps\.example\.org/ }).getAttribute("href")).toBe("https://maps.example.org/?lat=1&z=9");
  });

  it("brings their own message into view wherever they were reading", async () => {
    const list = screen.getByRole("log");
    tall(list);
    list.scrollTop = 100;
    fireEvent.scroll(list);
    const first = send("Here I am");
    await act(async () => first.arrive());
    expect(list.scrollTop).toBe(1000);
  });

  it("mutes from the menu, and reports without the messages", async () => {
    const menu = () => fireEvent.keyDown(screen.getByRole("button", { name: /More about your conversation with Ben/ }), { key: "Enter" });
    menu();
    fireEvent.click(await screen.findByRole("menuitem", { name: "Mute this person" }));
    expect(h.mutes).toEqual([{ mutedUserId: 2, scope: "both" }]);

    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    menu();
    fireEvent.click(await screen.findByRole("menuitem", { name: "Report" }));
    // Nobody is reported for harassment by a single press.
    fireEvent.change(await screen.findByLabelText(/What happened/), { target: { value: "He won't stop." } });
    expect((screen.getByRole("button", { name: "Send report" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect((screen.getByLabelText(/What happened/) as HTMLTextAreaElement).value).toBe("He won't stop.");
    fireEvent.click(screen.getByLabelText(/They are unkind/));
    fireEvent.click(screen.getByRole("button", { name: "Send report" }));
    expect(h.reports).toEqual([{ conversationId: 7, reason: "harassment", details: "He won't stop.", severity: "hard" }]);
  });
});

describe("the messages page when things don't go well", () => {
  beforeEach(() => {
    Object.assign(h, { sends: [], read: 0, told: [], said: [], muted: false, down: false, asked: 0, opening: false });
    window.innerWidth = 1280;
    window.history.replaceState({}, "", "/messages");
  });

  it("never calls a failed load an empty inbox", () => {
    h.down = true;
    render(<Messages />);
    expect(screen.getByText("Your messages didn't load.")).toBeTruthy();
    expect(screen.queryByText(/No messages yet/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(h.asked).toBe(1);
  });

  it("never calls a conversation that didn't load the beginning of one", () => {
    h.down = true;
    window.history.replaceState({}, "", "/messages?conversation=7");
    render(<Messages />);
    expect(screen.getByText("This conversation didn't load.")).toBeTruthy();
    expect(screen.queryByText(/beginning of your conversation/)).toBeNull();
  });

  it("says that a conversation is opening", () => {
    h.opening = true;
    render(<Messages />);
    expect(screen.getByText("Opening your conversation…")).toBeTruthy();
    expect(screen.queryByText("Select a conversation")).toBeNull();
  });

  it("makes a new line with Return on a phone, and sends with the button", () => {
    window.innerWidth = 390;
    window.history.replaceState({}, "", "/messages?conversation=7");
    render(<Messages />);
    write("Dear Lena,");
    expect(fireEvent.keyDown(box(), { key: "Enter" })).toBe(true);
    expect(h.sends).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(h.sends).toHaveLength(1);
  });

  it("doesn't send while a word is being chosen in Japanese or Chinese", () => {
    window.history.replaceState({}, "", "/messages?conversation=7");
    render(<Messages />);
    write("こんに");
    fireEvent.keyDown(box(), { key: "Enter", isComposing: true });
    expect(h.sends).toHaveLength(0);
  });
});

describe("what somebody is writing outlives the box", () => {
  const turn = (width: number) => act(async () => { window.innerWidth = width; window.dispatchEvent(new Event("resize")); });
  const back = () => fireEvent.click(screen.getByRole("button", { name: "Back to inbox" }));
  const open = () => fireEvent.click(screen.getByText("Ben"));
  beforeEach(() => {
    Object.assign(h, { sends: [], said: [], down: false, opening: false });
    drafts.set("1:7", { text: "", onItsWay: false, outcome: null });
    window.innerWidth = 390;
    window.history.replaceState({}, "", "/messages?conversation=7");
    render(<Messages />);
  });

  it("when they turn the phone, and when they step back to the inbox", async () => {
    write("Dear Ben, I have been thinking");
    await turn(844);
    expect(box().value).toBe("Dear Ben, I have been thinking");
    await turn(390);
    expect(box().value).toBe("Dear Ben, I have been thinking");
    back();
    open();
    expect(box().value).toBe("Dear Ben, I have been thinking");
  });

  it("and a waiting message is still in the box, can't go twice, and leaves it once it has gone", async () => {
    write("From the train");
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await act(async () => h.sends[0]!.pause());
    expect(status()).toMatch(/Keep this page open/);
    back();
    open();
    expect(box().value).toBe("From the train");
    expect((screen.getByRole("button", { name: "Send" }) as HTMLButtonElement).disabled).toBe(true);
    await act(async () => h.sends[0]!.arrive());
    expect(box().value).toBe("");
    expect(h.sends).toHaveLength(1);
  });

  it("and says so when a message fails after they have left", async () => {
    write("See you at nine");
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    back();
    await act(async () => h.sends[0]!.fail({ message: "Failed to fetch" }));
    expect(h.said).toEqual(["Your message to Ben didn't go through. It is still in its box."]);
    open();
    expect(box().value).toBe("See you at nine");
    expect(status()).toMatch(/If your message isn't above/);
  });

  it("and the keyboard goes on from the talk, and back on its row", () => {
    expect(document.activeElement).toBe(screen.getByRole("log"));
    back();
    expect(document.activeElement?.textContent).toMatch(/Ben/);
  });
});

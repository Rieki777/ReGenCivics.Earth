/**
 * Messages - Direct messaging page
 * Split-panel inbox + thread view with enchanted forest aesthetic
 */
import {
  MessageCircle,
  Send,
  Pencil,
  User,
  X,
  ChevronLeft,
  ArrowDown,
  Search,
  Link2,
  Ellipsis,
  Flag,
  Volume2,
  VolumeX,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConversationReport } from "@/components/ConversationReport";
import { DidNotLoad } from "@/components/DidNotLoad";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/_core/hooks/useAuth";
import { SEO, pageSEO } from "@/components/SEO";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { drafts, leftToSend, sendTrouble } from "@/lib/sending";
import { trpc } from "@/lib/trpc";
import { quietly } from "@/lib/pressFailed";
import { resolveAssetUrl } from "@/lib/utils";
import React, {
  useState,
  useEffect,
  useLayoutEffect,
  useRef,
  useCallback,
  useMemo,
  useId,
  useSyncExternalStore,
  KeyboardEvent,
} from "react";
import { onlineManager } from "@tanstack/react-query";
import { Link, useSearch } from "wouter";
import { toast } from "sonner";

// ─── Time helpers ────────────────────────────────────────────────────────────

function timeAgo(date: Date | string): string {
  const now = new Date();
  const d = new Date(date);
  const seconds = Math.floor((now.getTime() - d.getTime()) / 1000);
  if (seconds < 60) return "just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  const months = Math.floor(days / 30);
  return `${months}mo ago`;
}

function formatTime(date: Date | string): string {
  const d = new Date(date);
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function formatDayLabel(date: Date | string): string {
  const d = new Date(date);
  const now = new Date();
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);

  if (d.toDateString() === now.toDateString()) return "Today";
  if (d.toDateString() === yesterday.toDateString()) return "Yesterday";
  return d.toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" });
}

function dayKey(date: Date | string): string {
  return new Date(date).toDateString();
}

// ─── Avatar helper ────────────────────────────────────────────────────────────

function initials(name: string): string {
  return name
    .split(" ")
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");
}

interface AvatarProps {
  name: string;
  avatarUrl?: string | null;
  size?: "sm" | "md" | "lg";
}

function Avatar({ name, avatarUrl, size = "md" }: AvatarProps) {
  const sizeClass = size === "sm" ? "w-8 h-8 text-xs" : size === "lg" ? "w-12 h-12 text-base" : "w-10 h-10 text-sm";
  if (avatarUrl) {
    return (
      <img
        src={resolveAssetUrl(avatarUrl, 128)}
        alt={name}
        className={`${sizeClass} rounded-full object-cover flex-shrink-0`}
      />
    );
  }
  return (
    <div
      className={`${sizeClass} rounded-full bg-[#1a472a] text-[#7dd87d] font-semibold flex items-center justify-center flex-shrink-0`}
    >
      {initials(name) || <User className="w-4 h-4" />}
    </div>
  );
}

// ─── Compose modal ────────────────────────────────────────────────────────────

/** A conversation that may be new, and who is in it: the inbox may not know it yet. */
interface Opened {
  conversationId: number;
  otherUser: { id: number; name: string; avatarUrl: string | null; muted: boolean };
}

interface ComposeModalProps {
  onClose: () => void;
  onConversationCreated: (opened: Opened) => void;
}

function ComposeModal({ onClose, onConversationCreated }: ComposeModalProps) {
  const [nameInput, setNameInput] = useState("");
  const [selectedUserId, setSelectedUserId] = useState<number | null>(null);
  const [selectedUserName, setSelectedUserName] = useState<string>("");
  const [error, setError] = useState<string | null>(null);

  // Search once typing pauses rather than on every key, and keep the last
  // results up while the next ones load.
  const debouncedName = useDebouncedValue(nameInput, 250);
  const { data: searchResults, isPlaceholderData } = trpc.userProfiles.list.useQuery(
    { search: debouncedName, limit: 5 },
    { enabled: debouncedName.length >= 2, placeholderData: (prev) => prev }
  );

  const getOrCreate = trpc.messages.conversations.getOrCreate.useMutation({
    onSuccess: (data) => {
      onConversationCreated(data);
      onClose();
    },
    onError: (err) => {
      setError(err.message || "Could not find that user. Check the name and try again.");
    },
  });

  function handleSelectUser(userId: number, displayName: string) {
    setSelectedUserId(userId);
    setSelectedUserName(displayName);
    setNameInput(displayName);
    setError(null);
  }

  function handleSubmit() {
    if (!selectedUserId) {
      setError("Please select a user from the search results.");
      return;
    }
    setError(null);
    getOrCreate.mutate({ userId: selectedUserId });
  }

  function handleKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter") handleSubmit();
    if (e.key === "Escape") onClose();
  }

  const nobody = debouncedName.trim().length >= 2 && debouncedName === nameInput && !selectedUserId && !isPlaceholderData && searchResults?.members.length === 0;
  const showDropdown =
    nameInput.length >= 2 &&
    !selectedUserId &&
    searchResults &&
    searchResults.members.length > 0;

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="light-form-island bg-[#f0ebe3] text-[#1a472a] border-[#1a472a]/20 md:max-w-md md:rounded-2xl">
        <DialogHeader>
          <DialogTitle className="text-lg font-semibold text-[#1a472a]">
            New conversation
          </DialogTitle>
          <DialogDescription className="text-sm text-[#1a472a]/75">
            Search by display name to find someone to message.
          </DialogDescription>
        </DialogHeader>

        <div className="relative">
          <Input
            autoFocus
            placeholder="Search by display name…"
            value={nameInput}
            onChange={(e) => {
              setNameInput(e.target.value);
              setSelectedUserId(null);
              setSelectedUserName("");
            }}
            onKeyDown={handleKeyDown}
            className="border-[#1a472a]/60 focus:border-[#7dd87d] focus:ring-[#7dd87d]/30 bg-white text-[#1a472a] placeholder:text-[#1a472a]/75"
          />

          {showDropdown && (
            <ul className="absolute z-10 w-full bg-white border border-[#1a472a]/20 rounded-xl shadow-lg mt-1 overflow-hidden">
              {searchResults.members.map((member) => (
                <li key={member.userId}>
                  <button
                    type="button"
                    className="w-full text-left px-4 py-2.5 text-sm text-[#1a472a] hover:bg-[#1a472a]/5 transition-colors"
                    onClick={() =>
                      handleSelectUser(
                        member.userId,
                        member.displayName ?? `User #${member.userId}`
                      )
                    }
                  >
                    {member.displayName ?? `User #${member.userId}`}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Always there, so that a screen reader hears it. */}
        <p role="status" className={nobody ? "mt-2 text-sm text-[#1a472a]/80" : "sr-only"}>{nobody ? "Nobody by that name yet." : ""}</p>

        {selectedUserName && selectedUserId && (
          <p className="mt-2 text-sm text-[#1a472a]/75">
            Starting conversation with <strong>{selectedUserName}</strong>.
          </p>
        )}

        {error && (
          <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>
        )}

        <div className="flex gap-3 mt-5 justify-end">
          <Button
            variant="ghost"
            onClick={onClose}
            className="text-[#1a472a]/75 hover:text-[#1a472a]"
          >
            Cancel
          </Button>
          <Button
            onClick={handleSubmit}
            disabled={getOrCreate.isPending || !selectedUserId}
            className="bg-[#1a472a] hover:bg-[#1a472a]/90 text-white"
          >
            {getOrCreate.isPending ? "Opening…" : "Start conversation"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ─── Conversation row ─────────────────────────────────────────────────────────

interface ConversationRowProps {
  id: number;
  otherUser: { id: number; name: string; avatarUrl?: string | null };
  lastMessage: { content: string; senderId: number; createdAt: string | Date } | null;
  unreadCount: number;
  updatedAt: string | Date;
  isSelected: boolean;
  /** They come back from this one: the focus goes on from its row. */
  takesFocus: boolean;
  currentUserId: number;
  onClick: () => void;
}

function ConversationRow({
  otherUser,
  lastMessage,
  unreadCount,
  updatedAt,
  isSelected,
  takesFocus,
  currentUserId,
  onClick,
}: ConversationRowProps) {
  const row = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (takesFocus) row.current?.focus(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const preview = lastMessage
    ? (lastMessage.senderId === currentUserId ? "You: " : "") + lastMessage.content
    : "No messages yet";

  return (
    <button
      ref={row}
      onClick={onClick}
      className={`w-full flex items-center gap-3 px-4 py-3 text-left transition-colors ${
        isSelected
          ? "bg-[#1a472a]/10 border-l-4 border-[#7dd87d]"
          : "hover:bg-[#1a472a]/5 border-l-4 border-transparent"
      }`}
    >
      <Avatar name={otherUser.name} avatarUrl={otherUser.avatarUrl} size="md" />

      <div className="flex-1 min-w-0 safe-prose">
        <div className="flex items-center justify-between gap-2">
          <span className={`font-medium text-sm truncate ${unreadCount > 0 ? "text-[#1a472a]" : "text-[#1a472a]/80"}`}>
            {otherUser.name}
          </span>
          <span className="text-xs text-[#1a472a]/80 flex-shrink-0">{timeAgo(updatedAt)}</span>
        </div>
        <div className="flex items-center justify-between gap-2 mt-0.5">
          <p className={`text-xs truncate ${unreadCount > 0 ? "text-[#1a472a]/80 font-medium" : "text-[#1a472a]/80"}`}>
            {preview}
          </p>
          {unreadCount > 0 && (
            <span className="flex-shrink-0 bg-[#7dd87d] text-[#1a472a] text-xs font-bold rounded-full min-w-[20px] h-5 flex items-center justify-center px-1.5">
              {unreadCount > 99 ? "99+" : unreadCount}
            </span>
          )}
        </div>
      </div>
    </button>
  );
}

// ─── Inbox panel ─────────────────────────────────────────────────────────────

interface InboxPanelProps {
  selectedId: number | null;
  currentUserId: number;
  onSelect: (id: number) => void;
  onCompose: () => void;
  /** The conversation they come back from, on a phone. */
  cameFrom?: number | null;
}

function InboxPanel({ selectedId, currentUserId, onSelect, onCompose, cameFrom = null }: InboxPanelProps) {
  const { data: conversations, isLoading, isError, isFetching, refetch } = trpc.messages.conversations.list.useQuery(undefined, {
    refetchInterval: 10_000,
  });

  // Search across all conversations the caller participates in.
  const [rawQuery, setRawQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(rawQuery), 300);
    return () => clearTimeout(t);
  }, [rawQuery]);
  const searchResultsQuery = trpc.messages.messages.search.useQuery(
    { query: debouncedQuery },
    { enabled: debouncedQuery.trim().length >= 2 }
  );
  const isSearching = debouncedQuery.trim().length >= 2;

  function highlightMatch(text: string, needle: string): React.ReactElement {
    if (!needle) return <>{text}</>;
    const lower = text.toLowerCase();
    const target = needle.toLowerCase();
    const idx = lower.indexOf(target);
    if (idx === -1) return <>{text}</>;
    return (
      <>
        {text.slice(0, idx)}
        <strong className="text-[#1a472a]">{text.slice(idx, idx + needle.length)}</strong>
        {text.slice(idx + needle.length)}
      </>
    );
  }

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-4 border-b border-[#1a472a]/10 flex-shrink-0">
        <h1 className="text-xl font-semibold text-[#1a472a] flex items-center gap-2">
          <MessageCircle className="w-5 h-5 text-[#7dd87d]" />
          Messages
        </h1>
        <button
          onClick={onCompose}
          className="p-2 rounded-full hover:bg-[#1a472a]/10 text-[#1a472a] transition-colors"
          aria-label="New conversation"
        >
          <Pencil className="w-4 h-4" />
        </button>
      </div>

      {/* Search */}
      <div className="light-form-island px-3 py-2 border-b border-[#1a472a]/10 flex-shrink-0">
        <div className="relative">
          <Search className="w-4 h-4 text-[#1a472a]/80 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <Input
            value={rawQuery}
            onChange={(e) => setRawQuery(e.target.value)}
            placeholder="Search messages"
            className="pl-9 pr-9 pointer-coarse:pr-12 bg-[#f0ebe3] border-[#1a472a]/60 text-[#1a472a] placeholder:text-[#1a472a]/80"
          />
          {rawQuery && (
            <button
              onClick={() => setRawQuery("")}
              className="absolute right-1 top-1/2 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center text-[#1a472a]/80 hover:text-[#1a472a] pointer-coarse:h-11 pointer-coarse:w-11"
              aria-label="Clear search"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* List or Search Results */}
      <div className="flex-1 overflow-y-auto">
        {/* Search results mode */}
        {isSearching && (
          <>
            {searchResultsQuery.isLoading && (
              <div className="p-4 text-center text-[#1a472a]/80 text-sm">Searching…</div>
            )}
            {searchResultsQuery.isError && (
              <DidNotLoad onRetry={() => searchResultsQuery.refetch()} retrying={searchResultsQuery.isFetching}>The search didn't go through.</DidNotLoad>
            )}
            {searchResultsQuery.data?.length === 0 && (
              <div className="p-6 text-center text-[#1a472a]/80 text-sm">
                No messages match "{debouncedQuery}".
              </div>
            )}
            {(searchResultsQuery.data ?? []).map((r) => (
              <button
                key={r.messageId}
                onClick={() => {
                  onSelect(r.conversationId);
                  setRawQuery("");
                }}
                className="w-full text-left px-4 py-3 border-b border-[#1a472a]/5 hover:bg-[#1a472a]/5 transition-colors"
              >
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="text-sm font-medium text-[#1a472a] truncate">
                    {r.senderName || "Unknown"}
                  </span>
                  <span className="text-xs text-[#1a472a]/80 flex-shrink-0">{timeAgo(r.createdAt)}</span>
                </div>
                <p className="text-xs text-[#1a472a]/75 line-clamp-2">
                  {highlightMatch(r.snippet, debouncedQuery)}
                </p>
              </button>
            ))}
          </>
        )}

        {/* Normal conversation list */}
        {!isSearching && (
          <>
            {isLoading && (
              <div className="flex flex-col gap-3 p-4">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="flex items-center gap-3 animate-pulse">
                    <div className="w-10 h-10 rounded-full bg-[#1a472a]/10" />
                    <div className="flex-1 space-y-2">
                      <div className="h-3 bg-[#1a472a]/10 rounded w-1/2" />
                      <div className="h-3 bg-[#1a472a]/10 rounded w-3/4" />
                    </div>
                  </div>
                ))}
              </div>
            )}

            {isError && !conversations && (
              <DidNotLoad onRetry={() => refetch()} retrying={isFetching}>Your messages didn't load.</DidNotLoad>
            )}

            {conversations?.length === 0 && (
              <div className="flex flex-col items-center justify-center h-full px-6 py-16 text-center">
                <MessageCircle className="w-12 h-12 text-[#7dd87d]/80 mb-4" />
                <p className="text-[#1a472a]/75 text-sm leading-relaxed">
                  No messages yet. Connect with a fellow regenerator to get started.
                </p>
                <Button
                  onClick={onCompose}
                  className="mt-5 bg-[#1a472a] hover:bg-[#1a472a]/90 text-white text-sm"
                >
                  Start a conversation
                </Button>
              </div>
            )}

            {conversations?.map((conv) => (
              <ConversationRow
                key={conv.id}
                id={conv.id}
                otherUser={conv.otherUser}
                lastMessage={
                  conv.lastMessage
                    ? {
                        content: conv.lastMessage.content,
                        senderId: conv.lastMessage.senderId,
                        createdAt: conv.lastMessage.createdAt,
                      }
                    : null
                }
                unreadCount={conv.unreadCount}
                updatedAt={conv.updatedAt}
                isSelected={selectedId === conv.id}
                takesFocus={cameFrom === conv.id}
                currentUserId={currentUserId}
                onClick={() => onSelect(conv.id)}
              />
            ))}
          </>
        )}
      </div>
    </div>
  );
}

// ─── Thread panel ─────────────────────────────────────────────────────────────

interface ThreadPanelProps {
  conversationId: number;
  currentUserId: number;
  otherUser: { id: number; name: string; avatarUrl?: string | null; muted: boolean } | null;
  onBack: () => void;
  isMobile: boolean;
}

interface MessageItem {
  id: number;
  conversationId: number;
  senderId: number;
  senderName: string;
  content: string;
  createdAt: string | Date;
  deletedAt?: string | Date | null;
}

// Client-side link extraction. No server unfurling.
const URL_REGEX = /https?:\/\/[^\s<>"]+/g;
function extractLinks(content: string, max = 3): string[] {
  const matches = content.match(URL_REGEX);
  if (!matches) return [];
  // A full stop after a link belongs to the sentence.
  return matches.slice(0, max).map((url) => url.replace(/[.,;:!?)\]]+$/, ""));
}

function linkHostname(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return url; // malformed URL: fall back to the raw string
  }
}

function ThreadPanel({ conversationId, currentUserId, otherUser, onBack, isMobile }: ThreadPanelProps) {
  const listRef = useRef<HTMLDivElement>(null);
  const utils = trpc.useUtils();

  const { data, isLoading, isError, isFetching, refetch, fetchNextPage, hasNextPage, isFetchingNextPage, isFetchNextPageError } =
    trpc.messages.messages.list.useInfiniteQuery(
      { conversationId },
      {
        getNextPageParam: (lastPage: { messages: MessageItem[]; nextCursor?: number | null }) => lastPage.nextCursor ?? undefined,
        refetchInterval: 5_000,
      }
    );

  const deleteMessage = trpc.messages.messages.delete.useMutation({
    onSuccess: (_answer, { messageId }) => {
      // One above the first page isn't read again.
      seen.current = seen.current.map((m) => (m.id === messageId ? { ...m, content: "", deletedAt: new Date() } : m));
      utils.messages.messages.list.invalidate({ conversationId });
      utils.messages.conversations.list.invalidate();
    },
    onError: () => { toast.error("That message couldn't be deleted. Please try again."); },
  });

  const markRead = trpc.messages.conversations.markRead.useMutation({
    ...quietly,
    onSuccess: ({ bellCleared }) => {
      utils.messages.unreadCount.invalidate();
      utils.messages.conversations.list.invalidate();
      if (bellCleared) utils.notifications.invalidate();
    },
  });
  const [reporting, setReporting] = useState(false);
  const [unmuted, setUnmuted] = useState(false);
  const mutesChanged = () => {
    utils.messages.conversations.list.invalidate();
    utils.notifications.mutes.listMine.invalidate();
  };
  const mute = trpc.notifications.mutes.set.useMutation({
    // The line above the box says it, and stays.
    onSuccess: () => { mutesChanged(); setUnmuted(false); },
    onError: () => { toast.error("That didn't work. Please try again."); },
  });
  const unmute = trpc.notifications.mutes.remove.useMutation({
    onSuccess: () => {
      mutesChanged();
      setUnmuted(true);
    },
    onError: () => { toast.error("That didn't work. Please try again."); },
  });

  // Flatten pages into chronological order (oldest first). This, the day
  // grouping and the links below are memoized on the query data, so a
  // re-render that leaves the messages alone does none of it again.
  //
  // The first page holds the newest thirty, so each message that comes pushes
  // the oldest out of it, and moved whoever was reading there on by one. What
  // has been on the page stays, as long as it joins on to what came.
  const seen = useRef<MessageItem[]>([]);
  const messages = useMemo<MessageItem[]>(() => {
    const now = (data?.pages ?? [])
      .slice()
      .reverse()
      // Each page comes newest first as well. Left that way, today's message
      // sat above last week's.
      .flatMap((page: { messages: MessageItem[]; nextCursor?: number | null }) => page.messages.slice().reverse());
    const first = now[0]?.id;
    const joins = first !== undefined && (seen.current.at(-1)?.id ?? 0) >= first;
    return (seen.current = joins ? [...seen.current.filter((m) => m.id < first), ...now] : now);
  }, [data]);

  // What is on the screen has been read: on opening, when a message comes in
  // while they are at the foot with the page in front of them, and when they
  // come back to it.
  const atFoot = useRef(true);
  const fireMarkRead = useCallback(() => {
    if (atFoot.current && document.visibilityState === "visible") markRead.mutate({ conversationId });
  }, [conversationId]); // eslint-disable-line react-hooks/exhaustive-deps

  // The newest message comes into view when it is their own, or when they are at
  // the foot already. Somebody reading further up keeps their place and hears of
  // it below. Only this list scrolls: scrollIntoView moved the whole page as
  // well, and left people who had just sent something looking at the site's
  // footer (the member walk, 2026-12-23).
  const [newBelow, setNewBelow] = useState(false);
  const toFoot = useCallback(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
    atFoot.current = true;
    setNewBelow(false);
  }, []);
  const newest = messages.at(-1);
  useLayoutEffect(() => {
    if (!newest) return;
    if (atFoot.current || newest.senderId === currentUserId) {
      toFoot();
      fireMarkRead();
    } else setNewBelow(true);
  }, [newest?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  function handleScroll(e: React.UIEvent<HTMLDivElement>) {
    const list = e.currentTarget;
    atFoot.current = list.scrollHeight - list.scrollTop - list.clientHeight < 80;
    if (atFoot.current && newBelow) {
      setNewBelow(false);
      fireMarkRead();
    }
  }

  // A phone's keyboard, or a box that grows with the words in it, takes room
  // from the list. Whoever was at the foot stays there.
  useEffect(() => {
    const list = listRef.current;
    if (!list || typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(() => { if (atFoot.current) list.scrollTop = list.scrollHeight; });
    watch.observe(list);
    return () => watch.disconnect();
  }, []);

  // On a phone the talk takes the inbox's place, and the row they pressed went
  // with it. The keyboard and a screen reader go on from here.
  useEffect(() => {
    if (isMobile && (!document.activeElement || document.activeElement === document.body)) listRef.current?.focus({ preventScroll: true });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Earlier messages arrive above the reader, who keeps the line they were on.
  const placeKept = useRef<{ top: number; height: number } | null>(null);
  function loadEarlier() {
    const list = listRef.current;
    if (!list || isFetchingNextPage) return;
    placeKept.current = { top: list.scrollTop, height: list.scrollHeight };
    void fetchNextPage();
  }
  const pagesIn = data?.pages.length;
  useLayoutEffect(() => {
    const list = listRef.current;
    const kept = placeKept.current;
    if (!list || !kept) return;
    placeKept.current = null;
    list.scrollTop = kept.top + list.scrollHeight - kept.height;
    // With the last page in, the button they pressed is gone and focus with it.
    if (!hasNextPage) list.focus({ preventScroll: true });
  }, [pagesIn]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    window.addEventListener("focus", fireMarkRead);
    return () => window.removeEventListener("focus", fireMarkRead);
  }, [fireMarkRead]);

  // Group messages by day
  const groupedMessages = useMemo(() => {
    const groups: Array<{ dayLabel: string; key: string; msgs: MessageItem[] }> = [];
    for (const msg of messages) {
      const key = dayKey(msg.createdAt);
      const last = groups[groups.length - 1];
      if (last && last.key === key) {
        last.msgs.push(msg);
      } else {
        groups.push({ dayLabel: formatDayLabel(msg.createdAt), key, msgs: [msg] });
      }
    }
    return groups;
  }, [messages]);

  // Link cards under each message, by message id
  const linksById = useMemo(() => {
    const byId = new Map<number, Array<{ url: string; hostname: string }>>();
    for (const msg of messages) {
      if (msg.deletedAt) continue;
      const links = extractLinks(msg.content);
      if (links.length > 0) {
        byId.set(msg.id, links.map((url) => ({ url, hostname: linkHostname(url) })));
      }
    }
    return byId;
  }, [messages]);

  const displayName = otherUser?.name ?? "Conversation";

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="flex items-center gap-3 px-4 py-3 border-b border-[#1a472a]/10 flex-shrink-0 bg-[#f0ebe3]">
        {isMobile && (
          <button
            onClick={onBack}
            className="p-1.5 min-h-11 min-w-11 inline-flex items-center justify-center rounded-full hover:bg-[#1a472a]/10 text-[#1a472a] transition-colors"
            aria-label="Back to inbox"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
        )}
        {otherUser && (
          <Avatar name={otherUser.name} avatarUrl={otherUser.avatarUrl} size="sm" />
        )}
        <span className="min-w-0 flex-1 truncate font-semibold text-[#1a472a] text-base">{displayName}</span>
        {otherUser && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                className="inline-flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full text-[#1a472a] transition-colors hover:bg-[#1a472a]/10"
                aria-label={`More about your conversation with ${displayName}`}
              >
                <Ellipsis className="w-5 h-5" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="border-[#1a472a]/20 bg-white text-[#1a472a]">
              <DropdownMenuItem
                className="focus:bg-[#1a472a]/10 focus:text-[#1a472a]"
                onSelect={() => (otherUser.muted ? unmute.mutate({ mutedUserId: otherUser.id }) : mute.mutate({ mutedUserId: otherUser.id, scope: "both" }))}
              >
                {otherUser.muted ? <Volume2 className="text-[#1a472a]" /> : <VolumeX className="text-[#1a472a]" />}
                {otherUser.muted ? "Unmute this person" : "Mute this person"}
              </DropdownMenuItem>
              <DropdownMenuItem className="focus:bg-[#1a472a]/10 focus:text-[#1a472a]" onSelect={() => setReporting(true)}>
                <Flag className="text-[#1a472a]" />
                Report
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
      {reporting && otherUser && (
        <ConversationReport conversationId={conversationId} name={displayName} onClose={() => setReporting(false)} />
      )}

      {/* Messages area */}
      <div
        ref={listRef}
        onScroll={handleScroll}
        role="log"
        aria-label={`Messages with ${displayName}`}
        // A long letter is read with the arrows and Page Up.
        tabIndex={0}
        className="min-h-0 flex-1 space-y-1 overflow-y-auto px-4 py-4 [overflow-anchor:none] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#1a472a]"
      >
        {/* Load more */}
        {hasNextPage && (
          <div className="flex justify-center pb-2">
            <button
              onClick={loadEarlier}
              className="min-h-6 text-xs text-[#1a472a]/80 hover:text-[#1a472a] underline"
            >
              {isFetchingNextPage ? "Loading…" : isFetchNextPageError ? "Earlier messages didn't load. Try again" : "Load earlier messages"}
            </button>
          </div>
        )}

        {isLoading && (
          <div className="flex flex-col gap-3 animate-pulse pt-4">
            {[1, 2, 3].map((i) => (
              <div key={i} className={`flex ${i % 2 === 0 ? "justify-end" : "justify-start"}`}>
                <div className="h-8 bg-[#1a472a]/10 rounded-2xl w-40" />
              </div>
            ))}
          </div>
        )}

        {isError && !data && (
          <DidNotLoad onRetry={() => refetch()} retrying={isFetching}>This conversation didn't load.</DidNotLoad>
        )}

        {data && messages.length === 0 && otherUser && (
          <div className="flex items-center justify-center h-full py-12">
            <p className="text-sm text-[#1a472a]/80 text-center px-6">
              This is the beginning of your conversation with {displayName}.
            </p>
          </div>
        )}

        {groupedMessages.map((group) => (
          <div key={group.key}>
            {/* Day separator */}
            <div className="flex items-center gap-3 my-4">
              <div className="flex-1 h-px bg-[#1a472a]/10" />
              <span className="text-xs text-[#1a472a]/80 font-medium px-2">{group.dayLabel}</span>
              <div className="flex-1 h-px bg-[#1a472a]/10" />
            </div>

            {group.msgs.map((msg) => {
              const isSelf = msg.senderId === currentUserId;
              const isDeleted = !!msg.deletedAt;
              const links = linksById.get(msg.id) ?? [];
              return (
                <div
                  key={msg.id}
                  className={`flex items-end gap-2 mb-2 ${isSelf ? "flex-row-reverse" : "flex-row"}`}
                >
                  {!isSelf && (
                    <Avatar
                      name={msg.senderName}
                      avatarUrl={otherUser?.id === msg.senderId ? otherUser?.avatarUrl : null}
                      size="sm"
                    />
                  )}

                  <div className={`group flex flex-col max-w-[70%] min-w-0 ${isSelf ? "items-end" : "items-start"}`}>
                    {isSelf
                      ? <span className="sr-only">You</span>
                      : <span className="text-xs text-[#1a472a]/80 mb-1 ml-1">{msg.senderName}</span>}
                    <div
                      className={`max-w-full px-4 py-2 rounded-2xl text-sm leading-relaxed break-words whitespace-pre-wrap safe-prose ${
                        isSelf
                          ? "bg-[#1a472a] text-white rounded-br-sm"
                          : "bg-white text-[#1a472a] border border-[#1a472a]/10 rounded-bl-sm"
                      }`}
                    >
                      {isDeleted ? (
                        <span className={`italic text-sm ${isSelf ? "text-white/70" : "text-[#1a472a]/80"}`}>
                          [Message deleted]
                        </span>
                      ) : (
                        msg.content
                      )}
                    </div>
                    {links.length > 0 && (
                      <div className={`flex flex-col gap-1.5 mt-2 w-full ${isSelf ? "items-end" : "items-start"}`}>
                        {links.map(({ url, hostname }, i) => {
                          return (
                            <a
                              key={`${msg.id}-link-${i}`}
                              href={url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="block px-3 py-2 rounded-lg bg-white/60 border border-[#1a472a]/10 hover:bg-white transition-colors max-w-full"
                            >
                              <span className="flex items-center gap-1.5 text-[10px] text-[#1a472a]/80 uppercase tracking-wider">
                                <Link2 className="w-3 h-3" /> {hostname}
                              </span>
                              <span className="block text-xs text-[#4a7c59] truncate">{url}</span>
                            </a>
                          );
                        })}
                      </div>
                    )}
                    <div className="mt-1 mx-1 flex items-center gap-2 text-xs text-[#1a472a]/80">
                      {isSelf && !isDeleted && (
                        // Quiet, beside the time. A round button on the bubble's
                        // corner hung off it on a phone, with its icon askew.
                        <button
                          onClick={() => {
                            if (window.confirm("Delete this message?")) {
                              deleteMessage.mutate({ messageId: msg.id });
                            }
                          }}
                          disabled={deleteMessage.isPending}
                          className="inline-flex min-h-6 items-center justify-center rounded px-1 hover:text-red-700 hover:underline pointer-coarse:-my-2.5 md:opacity-0 md:transition-opacity md:group-hover:opacity-100 md:focus-visible:opacity-100"
                          aria-label="Delete message"
                        >
                          Delete
                        </button>
                      )}
                      <span>{formatTime(msg.createdAt)}</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ))}
      </div>

      {newBelow && (
        <button
          onClick={() => { toFoot(); fireMarkRead(); }}
          className="flex min-h-9 flex-shrink-0 items-center justify-center gap-2 border-t border-[#1a472a]/10 bg-[#1a472a] px-4 text-sm font-medium text-white hover:underline"
        >
          <ArrowDown className="h-4 w-4" /> New message below
        </button>
      )}
      {/* Always there, so that a screen reader hears it change. */}
      <div role="status" className="flex-shrink-0">
        {otherUser?.muted ? (
          <p className="border-t border-[#1a472a]/10 bg-white/60 px-4 py-2 text-sm text-[#1a472a]">
            You muted {displayName}, so they can't answer. You can undo that in the menu above.
          </p>
        ) : unmuted && <p className="sr-only">{displayName} can write to you again.</p>}
      </div>
      <ThreadComposer draftKey={`${currentUserId}:${conversationId}`} conversationId={conversationId} name={otherUser?.name ?? null} isMobile={isMobile} />
    </div>
  );
}

// ─── Thread composer ──────────────────────────────────────────────────────────

// The composer owns the draft text, so a keystroke re-renders this box and
// not the whole thread above it.
function ThreadComposer({ draftKey, conversationId, name, isMobile }: { draftKey: string; conversationId: number; name: string | null; isMobile: boolean }) {
  const { text: inputText, onItsWay, outcome } = useSyncExternalStore(
    useCallback((tell: () => void) => drafts.subscribe(draftKey, tell), [draftKey]),
    () => drafts.of(draftKey),
  );
  const online = useSyncExternalStore(onlineManager.subscribe, () => onlineManager.isOnline());
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const statusId = useId();
  const utils = trpc.useUtils();

  const sendMessage = trpc.messages.messages.send.useMutation({
    onMutate: () => drafts.set(draftKey, { onItsWay: true, outcome: null }),
    onSuccess: (message, sent) => {
      // In the conversation before it leaves the box, so that the words are
      // never in neither place. The list is read again behind it.
      utils.messages.messages.list.setInfiniteData({ conversationId }, (old) => old && {
        ...old,
        pages: old.pages.map((page, i) => (i === 0 && !page.messages.some((m) => m.id === message.id)
          ? { ...page, messages: [{ ...message, senderName: "" }, ...page.messages] }
          : page)),
      });
      utils.messages.messages.list.invalidate({ conversationId });
      utils.messages.conversations.list.invalidate();
      drafts.set(draftKey, {
        text: leftToSend(drafts.of(draftKey).text, sent.content),
        onItsWay: false,
        outcome: drafts.isOpen(draftKey) ? { words: "Sent.", failed: false } : null,
      });
    },
    // The words stay in the box, so sending again is one press. The list is
    // read again either way: a message can arrive and only its answer be lost.
    onError: (error) => {
      utils.messages.messages.list.invalidate({ conversationId });
      const words = sendTrouble(error.data?.code, error.message);
      drafts.set(draftKey, { onItsWay: false, outcome: { words, failed: true } });
      // They have gone on to something else, so the box can't tell them.
      if (!drafts.isOpen(draftKey)) toast.error(`Your message${name ? ` to ${name}` : ""} didn't go through. It is still in its box.`);
    },
  });
  // Said here, above the box. A notice in the corner lay over Send on a phone.
  const sending = onItsWay || sendMessage.isPending;
  const status = sendMessage.isPaused || (sending && !online)
    ? "No signal. Keep this page open, and it goes when you're back online."
    : sending ? "Sending…" : outcome?.words ?? "";

  // "Sent." is for whoever was there to see it. What failed waits for them.
  useEffect(() => () => { if (drafts.of(draftKey).outcome?.failed === false) drafts.set(draftKey, { outcome: null }); }, [draftKey]);

  // The box is as tall as its words when it comes back with some in it, and
  // small again once they have gone.
  useLayoutEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    if (el.value) el.style.height = Math.min(el.scrollHeight, 120) + "px";
  }, [inputText === ""]);

  // Auto-resize textarea. Measuring at height "auto" forces a reflow, so it
  // only runs when text was removed or has outgrown the box: text that only
  // grew can never need a shorter one.
  function handleTextareaChange(e: React.ChangeEvent<HTMLTextAreaElement>) {
    const el = e.target;
    const lineHeight = 24;
    const maxHeight = lineHeight * 5;
    if (el.value.length < inputText.length || Math.min(el.scrollHeight, maxHeight) > el.offsetHeight) {
      el.style.height = "auto";
      el.style.height = Math.min(el.scrollHeight, maxHeight) + "px";
    }
    drafts.set(draftKey, { text: el.value, ...(outcome?.failed ? {} : { outcome: null }) });
  }

  // Return sends where there is a keyboard with a Shift key. A phone's makes a
  // new line, as nothing else there does, and one that is choosing a word in
  // Japanese or Chinese only confirms it.
  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey && !isMobile && !e.nativeEvent.isComposing) {
      e.preventDefault();
      handleSend();
    }
  }

  function handleSend() {
    const trimmed = inputText.trim();
    if (!trimmed || sending) return;
    if (trimmed.length > 5000) return;
    sendMessage.mutate({ conversationId, content: trimmed });
    // Send turns grey while it works, and took the focus away with it.
    textareaRef.current?.focus();
  }

  const charCount = inputText.length;
  const showCharCount = charCount > 4000;
  const charOver = charCount > 5000;

  // Input area. text-base on mobile: fonts under 16px make iOS Safari zoom
  // the whole page on focus. Bottom padding respects the iPhone home
  // indicator.
  return (
    <div className="flex-shrink-0 border-t border-[#1a472a]/10 bg-[#f0ebe3] px-4 pt-1 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      {/* Its room is always there, so that the box never moves under a thumb. */}
      <div className="flex min-h-6 items-center justify-between gap-3 py-0.5 text-xs">
        <p id={statusId} role="status" className={outcome?.failed && !sending ? "text-sm font-medium text-red-800" : "text-[#1a472a]/80"}>{status}</p>
        {showCharCount && (
          <span className={`flex-shrink-0 ${charOver ? "text-red-700 font-semibold" : "text-[#1a472a]/80"}`}>
            {charCount} / 5000
          </span>
        )}
      </div>
      <div className="flex items-end gap-2">
        <textarea
          ref={textareaRef}
          value={inputText}
          onChange={handleTextareaChange}
          onKeyDown={handleKeyDown}
          aria-label={name ? `Message to ${name}` : "Your message"}
          aria-describedby={statusId}
          enterKeyHint={isMobile ? "enter" : "send"}
          placeholder={isMobile ? "Write a message…" : "Write a message… (Shift+Enter for new line)"}
          rows={1}
          className="flex-1 resize-none rounded-xl border border-[#1a472a]/60 bg-white px-3 py-2 text-base md:text-sm text-[#1a472a] placeholder:text-[#1a472a]/75 focus:outline-none focus:border-[#7dd87d] focus:ring-2 focus:ring-[#7dd87d]/20 transition-colors"
          style={{ minHeight: "44px", maxHeight: "120px" }}
        />
        <Button
          onClick={handleSend}
          disabled={!inputText.trim() || sending || charOver}
          className="bg-[#1a472a] hover:bg-[#1a472a]/90 text-white rounded-xl p-2 h-11 w-11 flex-shrink-0"
          aria-label="Send"
        >
          <Send className="w-5 h-5" />
        </Button>
      </div>
    </div>
  );
}

// ─── Empty thread placeholder ─────────────────────────────────────────────────

function EmptyThread() {
  return (
    <div className="flex flex-col items-center justify-center h-full text-center px-8">
      <div className="w-16 h-16 rounded-full bg-[#1a472a]/8 flex items-center justify-center mb-4">
        <MessageCircle className="w-8 h-8 text-[#7dd87d]/70" />
      </div>
      <h2 className="text-base font-medium text-[#1a472a]/80">Select a conversation</h2>
      <p className="text-sm text-[#1a472a]/80 mt-1">
        Choose a conversation from the list or start a new one.
      </p>
    </div>
  );
}

function Opening() {
  return (
    <p role="status" className="flex h-full flex-1 items-center justify-center px-8 text-center text-[#1a472a]/80">
      Opening your conversation…
    </p>
  );
}

/** They pressed Message beside somebody, and it can't be opened. */
function Refused({ children, onClose }: { children: string; onClose: () => void }) {
  return (
    <div role="alert" className="flex h-full flex-1 flex-col items-center justify-center gap-4 px-8 text-center text-[#1a472a]">
      <p>{children}</p>
      <Button onClick={onClose} className="min-h-11 bg-[#1a472a] text-white hover:bg-[#1a472a]/90">Go to your messages</Button>
    </div>
  );
}

// ─── Main page ─────────────────────────────────────────────────────────────────

/**
 * The screen's height less the site's header and the bar at its foot, 4rem
 * each. At the full height the box to write in sat below the screen.
 */
const ROOM = "h-[calc(100dvh-8rem-env(safe-area-inset-bottom))]";

export default function Messages() {
  const { user, loading } = useAuth();
  const [selectedConversationId, setSelectedConversationId] = useState<number | null>(null);
  const [showCompose, setShowCompose] = useState(false);
  const [cameFrom, setCameFrom] = useState<number | null>(null);

  // Detect mobile (simple breakpoint check; re-evaluates on resize)
  const [isMobile, setIsMobile] = useState(() => window.innerWidth < 768);
  useEffect(() => {
    const handler = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener("resize", handler);
    return () => window.removeEventListener("resize", handler);
  }, []);

  // Deep-link support: /messages?userId=123 auto-opens or creates a thread
  // with that user. Used by LookingForParty avatars and MemberDirectory links.
  // /messages?conversation=123 opens one that exists: the bell links there.
  const searchString = useSearch();
  const numberIn = (name: string) => {
    const n = parseInt(new URLSearchParams(searchString).get(name) ?? "", 10);
    return Number.isFinite(n) ? n : null;
  };
  const targetUserId = numberIn("userId");
  const linkedConversation = numberIn("conversation");
  useEffect(() => {
    if (linkedConversation === null) return;
    setSelectedConversationId(linkedConversation);
    // Gone from the address, so that going back to the inbox and pressing the
    // same entry again opens it again.
    window.history.replaceState({}, "", window.location.pathname);
  }, [linkedConversation]);
  const utils = trpc.useUtils();
  const [justOpened, setJustOpened] = useState<Opened | null>(null);
  /** Opens a conversation that may be new, and asks for the list that will have it. */
  function handleConversationCreated(opened: Opened) {
    setJustOpened(opened);
    setRefused(null);
    setSelectedConversationId(opened.conversationId);
    // Coming from the directory, the page's first list is still on its way and
    // left before this conversation existed. React Query would take that answer
    // for the new one, and the name waited for the ten-second poll.
    const list = utils.messages.conversations.list;
    void list.cancel().then(() => list.invalidate());
  }
  const openFromParam = trpc.messages.conversations.getOrCreate.useMutation({
    onSuccess: handleConversationCreated,
    // It stays on the page. As a passing notice it lay over their inbox.
    onError: (error) => setRefused(error.message),
  });
  const [refused, setRefused] = useState<string | null>(null);
  const openedForUserIdRef = useRef<number | null>(null);
  useEffect(() => {
    if (!user || targetUserId === null) return;
    if (openedForUserIdRef.current === targetUserId) return;
    if (targetUserId === user.id) return; // can't DM yourself
    openedForUserIdRef.current = targetUserId;
    setRefused(null);
    openFromParam.mutate({ userId: targetUserId });
    // clean the query param so refresh doesn't re-trigger
    const url = new URL(window.location.href);
    url.searchParams.delete("userId");
    window.history.replaceState({}, "", url.toString());
  }, [user, targetUserId, openFromParam]);

  // Get conversation list to resolve otherUser details for the thread header
  const { data: conversations } = trpc.messages.conversations.list.useQuery(undefined, {
    refetchInterval: 10_000,
    enabled: Boolean(user),
  });

  const selectedConversation = conversations?.find((c) => c.id === selectedConversationId) ?? null;
  // Until the list has it, the answer that opened it says who this is.
  const talkingTo = selectedConversation?.otherUser
    ?? (justOpened?.conversationId === selectedConversationId ? justOpened?.otherUser : null)
    ?? null;
  // Somebody pressed Message beside a name. Saying "No messages yet" or "Select
  // a conversation" while that opens is not true.
  const opening = openFromParam.isPending || (targetUserId !== null && targetUserId !== user?.id);

  function handleSelectConversation(id: number) {
    setRefused(null);
    setSelectedConversationId(id);
  }

  function handleCompose() {
    setShowCompose(true);
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-[#f0ebe3] flex items-center justify-center">
        <div className="w-8 h-8 rounded-full border-2 border-[#1a472a]/20 border-t-[#7dd87d] animate-spin" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-[#f0ebe3] flex flex-col items-center justify-center px-6 text-center">
        <MessageCircle className="w-12 h-12 text-[#7dd87d]/80 mb-4" />
        <h1 className="text-2xl font-semibold text-[#1a472a] mb-2">Messages</h1>
        <p className="text-[#1a472a]/80">Sign in to send and receive messages.</p>
        <Link
          href={`/sign-in?returnTo=${encodeURIComponent(targetUserId === null ? "/messages" : `/messages?userId=${targetUserId}`)}`}
          className="mt-5 inline-flex min-h-11 items-center justify-center rounded-full bg-[#1a472a] px-6 font-semibold text-white hover:bg-[#1a472a]/90"
        >
          Sign in
        </Link>
      </div>
    );
  }

  // ── Mobile layout ──────────────────────────────────────────────────────────
  if (isMobile) {
    const showThread = selectedConversationId !== null;

    return (
      <div className={`${ROOM} bg-[#f0ebe3] flex flex-col overflow-hidden`}>
        <SEO {...pageSEO.messages} />
        {showCompose && (
          <ComposeModal
            onClose={() => setShowCompose(false)}
            onConversationCreated={handleConversationCreated}
          />
        )}

        {opening ? (
          <Opening />
        ) : refused ? (
          <Refused onClose={() => setRefused(null)}>{refused}</Refused>
        ) : !showThread ? (
          <InboxPanel
            selectedId={selectedConversationId}
            currentUserId={user.id}
            onSelect={handleSelectConversation}
            onCompose={handleCompose}
            cameFrom={cameFrom}
          />
        ) : (
          <ThreadPanel
            key={selectedConversationId}
            conversationId={selectedConversationId!}
            currentUserId={user.id}
            otherUser={talkingTo}
            onBack={() => { setCameFrom(selectedConversationId); setSelectedConversationId(null); }}
            isMobile
          />
        )}
      </div>
    );
  }

  // ── Desktop split layout ───────────────────────────────────────────────────
  return (
    <div className={`${ROOM} bg-[#f0ebe3] flex overflow-hidden`}>
      {showCompose && (
        <ComposeModal
          onClose={() => setShowCompose(false)}
          onConversationCreated={handleConversationCreated}
        />
      )}

      {/* Left panel - inbox */}
      <div className="w-[300px] flex-shrink-0 border-r border-[#1a472a]/10 bg-[#f0ebe3] overflow-hidden">
        <InboxPanel
          selectedId={selectedConversationId}
          currentUserId={user.id}
          onSelect={handleSelectConversation}
          onCompose={handleCompose}
        />
      </div>

      {/* Right panel, thread */}
      <div className="flex-1 overflow-hidden">
        {opening ? (
          <Opening />
        ) : refused ? (
          <Refused onClose={() => setRefused(null)}>{refused}</Refused>
        ) : selectedConversationId ? (
          <ThreadPanel
            key={selectedConversationId}
            conversationId={selectedConversationId}
            currentUserId={user.id}
            otherUser={talkingTo}
            onBack={() => setSelectedConversationId(null)}
            isMobile={false}
          />
        ) : (
          <EmptyThread />
        )}
      </div>
    </div>
  );
}

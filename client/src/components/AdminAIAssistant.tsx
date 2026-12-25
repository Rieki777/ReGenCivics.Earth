/**
 * AdminAIAssistant
 * Floating Claude-powered AI chat panel for the /admin dashboard.
 * Lives in the bottom-right corner, expands to a chat panel.
 *
 * Features:
 * - Receives live admin context (active tab, counts, selected contact)
 * - Renders AI action buttons inline when the AI returns <action> blocks
 * - Persists conversation in memory for the session
 */

import { useState, useRef, useEffect, useCallback } from "react";
import { quietly } from "@/lib/pressFailed";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Bot, X, Send, Sparkles, Loader2,
  Navigation, Mail, Search, User, Minimize2, Maximize2, StickyNote
} from "lucide-react";
import { HarvestNoteComposer } from "./HarvestNoteComposer";
import { DictationButton } from "@/components/admin/dictation";
import { isAdminRole } from "@shared/adminRole";
import { isBroadcastComposeSurface } from "@shared/broadcastChannels";
import { isOutboundWriteComposeAction, isOutboundWriteSurface } from "@shared/outboundWriteFill";

export interface AdminAIContext {
  activeTab?: string;
  outboundSurface?: string;
  investorCount?: number;
  inquiryCount?: number;
  applicationCount?: number;
  selectedContactEmail?: string;
  selectedContactName?: string;
}

export interface AdminAIAction {
  type: "navigate" | "compose" | "search" | "focus" | "execute" | "execute-confirm" | "undo";
  label: string;
  tab?: string;
  surface?: string;
  to?: string;
  subject?: string;
  body?: string;
  layout?: string;
  query?: string;
  contactEmail?: string;
  /** For execute/undo: the registry action id + its input. */
  actionId?: string;
  input?: Record<string, unknown>;
}

interface AdminAIAssistantProps {
  context?: AdminAIContext;
  onAction?: (action: AdminAIAction) => void;
}

interface Message {
  role: "user" | "assistant";
  content: string;
  actions?: AdminAIAction[];
}

// Parse <action>{...}</action> blocks from AI response
function parseActions(text: string): { clean: string; actions: AdminAIAction[] } {
  const actions: AdminAIAction[] = [];
  const clean = text.replace(/<action>([\s\S]*?)<\/action>/g, (_, json) => {
    try {
      const parsed = JSON.parse(json.trim());
      actions.push(parsed as AdminAIAction);
    } catch {}
    return "";
  }).trim();
  return { clean, actions };
}

function ActionIcon({ type }: { type: string }) {
  if (type === "navigate") return <Navigation className="w-3 h-3" />;
  if (type === "compose") return <Mail className="w-3 h-3" />;
  if (type === "search") return <Search className="w-3 h-3" />;
  if (type === "focus") return <User className="w-3 h-3" />;
  return <Sparkles className="w-3 h-3" />;
}

const STARTERS = [
  "Who needs follow-up today?",
  "Summarize the investor pipeline",
  "Draft a welcome email for new inquiries",
  "Which applications are overdue for review?",
];

const BROADCAST_STARTERS = [
  "Draft a post from the ripest Harvest idea",
  "Write a short X post in my voice",
  "Make a LinkedIn version of this",
];

const WRITE_STARTERS = [
  "Draft a letter into Write about this week's Harvest.",
  "Fill the Write composer with a short announcement.",
  "Add a CTA to the live stream in the letter.",
];

function startersFor(tab?: string, surface?: string): string[] {
  if (isBroadcastComposeSurface(tab, surface)) return BROADCAST_STARTERS;
  if (isOutboundWriteSurface(tab, surface)) return WRITE_STARTERS;
  return STARTERS;
}

function viewingLabel(tab?: string, surface?: string): string | undefined {
  if (!tab) return undefined;
  if (isBroadcastComposeSurface(tab, surface)) return "outbound / social";
  if (tab === "outbound" && surface) return `outbound / ${surface}`;
  return tab;
}

export function AdminAIAssistant({ context, onAction }: AdminAIAssistantProps) {
  const [open, setOpen] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const chatMutation = trpc.adminAI.chat.useMutation(quietly);
  const executeMutation = trpc.adminActions.execute.useMutation(quietly);
  const undoMutation = trpc.adminActions.undo.useMutation(quietly);

  // Harvest capture (Phase 1). Capture now lives as a dedicated "Add note" item
  // in the mobile radial menu (WizardRadialMenu → HarvestCaptureModal), because
  // no FAB gesture survived iOS Safari — double-tap zoomed, long-press selected
  // text. The FAB is back to a plain single tap that opens the assistant. On the
  // admin page desktop, the in-panel StickyNote toggle still switches to note
  // mode. canCapture gates only that toggle. Save stays owner-only server-side.
  const [mode, setMode] = useState<"assistant" | "note">("assistant");
  const { user } = useAuth();
  const canCapture = isAdminRole(user?.role);

  const harvestStatus = trpc.quickNotes.status.useQuery(undefined, {
    retry: false,
    refetchOnWindowFocus: false,
    staleTime: 5 * 60 * 1000,
    enabled: canCapture,
  });

  const openAssistant = useCallback(() => {
    setMode("assistant");
    setMinimized(false);
    setOpen(true);
  }, []);

  const scrollToBottom = useCallback(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, []);

  useEffect(() => {
    if (open) {
      scrollToBottom();
      setTimeout(() => inputRef.current?.focus(), 100);
    }
  }, [open, messages, scrollToBottom]);

  // Open and run a task when a briefing action chip (or anything) dispatches
  // an "admin-ea-prompt" event. This is the seam between the C-suite Overview's
  // recommended actions and the executive assistant that carries them out.
  const [pendingPrompt, setPendingPrompt] = useState<string | null>(null);
  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent).detail as { prompt?: string } | undefined;
      if (!detail?.prompt) return;
      setOpen(true);
      setMinimized(false);
      setPendingPrompt(detail.prompt);
    };
    window.addEventListener("admin-ea-prompt", handler);
    window.addEventListener("admin-ea-open", openAssistant as EventListener);
    return () => {
      window.removeEventListener("admin-ea-prompt", handler);
      window.removeEventListener("admin-ea-open", openAssistant as EventListener);
    };
  }, []);
  useEffect(() => {
    if (pendingPrompt && open) {
      const p = pendingPrompt;
      setPendingPrompt(null);
      // sendMessage is a hoisted function declaration, safe to call here.
      sendMessage(p);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingPrompt, open]);

  async function sendMessage(text?: string) {
    const userText = (text ?? input).trim();
    if (!userText || isLoading) return;

    const userMsg: Message = { role: "user", content: userText };
    const newMessages = [...messages, userMsg];
    setMessages(newMessages);
    setInput("");
    setIsLoading(true);

    try {
      const response = await chatMutation.mutateAsync({
        messages: newMessages.map(m => ({ role: m.role, content: m.content })),
        context,
      });
      const { clean, actions } = parseActions(response.content);
      setMessages(prev => [...prev, { role: "assistant", content: clean, actions }]);
      const writeFill = actions.find((a) => isOutboundWriteComposeAction(a));
      if (writeFill) onAction?.(writeFill);
    } catch {
      setMessages(prev => [...prev, {
        role: "assistant",
        content: "Sorry, I had trouble connecting. Please try again.",
      }]);
    } finally {
      setIsLoading(false);
    }
  }

  function handleKey(e: React.KeyboardEvent) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  }

  async function runExecute(actionId: string, input: Record<string, unknown>, confirmed: boolean) {
    setMessages(prev => [...prev, { role: "user", content: `[${confirmed ? "Confirmed" : "Run"}: ${actionId}]` }]);
    try {
      const res = await executeMutation.mutateAsync({ actionId, input, confirmed });
      if ("needsConfirm" in res && res.needsConfirm) {
        setMessages(prev => [...prev, {
          role: "assistant",
          content: `This one needs your sign-off: ${res.label}. ${res.description ?? ""}`,
          actions: [{ type: "execute-confirm", actionId, input, label: `Confirm: ${res.label}` }],
        }]);
        return;
      }
      const undo = (res as { undo?: { actionId: string; input: Record<string, unknown> } | null }).undo;
      setMessages(prev => [...prev, {
        role: "assistant",
        content: `Done. ${(res as { summary?: string }).summary ?? ""}`,
        actions: undo ? [{ type: "undo", actionId: undo.actionId, input: undo.input, label: "Undo that" }] : undefined,
      }]);
    } catch (e) {
      setMessages(prev => [...prev, { role: "assistant", content: `That action could not run. ${(e as Error)?.message ?? ""}` }]);
    }
  }

  async function handleAction(action: AdminAIAction) {
    // Registry-backed actions execute directly with the server safety floor.
    if (action.type === "execute") {
      await runExecute(action.actionId ?? "", action.input ?? {}, false);
      return;
    }
    if (action.type === "execute-confirm") {
      await runExecute(action.actionId ?? "", action.input ?? {}, true);
      return;
    }
    if (action.type === "undo") {
      setMessages(prev => [...prev, { role: "user", content: "[Undo]" }]);
      try {
        const res = await undoMutation.mutateAsync({ actionId: action.actionId ?? "", input: action.input ?? {} });
        setMessages(prev => [...prev, { role: "assistant", content: `Reverted. ${res.summary}` }]);
      } catch (e) {
        setMessages(prev => [...prev, { role: "assistant", content: `Could not undo. ${(e as Error)?.message ?? ""}` }]);
      }
      return;
    }
    // UI actions (navigate / compose / search / focus) are handled by the page.
    onAction?.(action);
    setMessages(prev => [...prev, { role: "user", content: `[${action.label}]` }]);
  }

  // Floating button when closed
  if (!open) {
    return (
      <button
        onClick={openAssistant}
        data-testid="admin-fab"
        style={{ touchAction: "manipulation" }}
        className="hidden md:flex fixed z-50 w-14 h-14 rounded-full bg-gradient-to-br from-[#1a472a] to-[#4a7c59] shadow-lg hover:shadow-xl hover:scale-105 transition-all duration-200 items-center justify-center group right-4 md:right-6 bottom-[max(1.25rem,env(safe-area-inset-bottom))]"
        title="Open AI Assistant"
        aria-label="Open AI assistant"
      >
        <Bot className="w-6 h-6 text-[#7dd87d] group-hover:scale-110 transition-transform" />
        <span className="absolute -top-1 -right-1 w-3 h-3 bg-[#7dd87d] rounded-full animate-pulse" />
      </button>
    );
  }

  const panelHeight = minimized || mode === "note" ? "auto" : "min(520px, calc(100vh - 120px))";

  return (
    <div
      className="fixed z-50 w-full max-w-[380px] rounded-2xl shadow-2xl border border-[#4a7c59]/30 bg-white flex flex-col overflow-hidden right-4 md:right-6 bottom-[max(1.25rem,env(safe-area-inset-bottom))]"
      style={{ height: panelHeight, maxWidth: "min(380px, calc(100vw - 2rem))" }}
    >
      {/* Header */}
      <div className="flex items-center gap-2 px-4 py-3 bg-gradient-to-r from-[#1a472a] to-[#2d5a3d] flex-shrink-0">
        <div className="relative">
          <Bot className="w-5 h-5 text-[#7dd87d]" />
          <span className="absolute -top-0.5 -right-0.5 w-2 h-2 bg-[#7dd87d] rounded-full" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-white font-semibold text-sm leading-none">
            {mode === "note" ? "Add note" : "ReGen AI Assistant"}
          </p>
          <p className="text-[#7dd87d]/70 text-xs mt-0.5 truncate">
            {mode === "note"
              ? "Voice or text, straight to your inbox"
              : viewingLabel(context?.activeTab, context?.outboundSurface)
                ? `Viewing: ${viewingLabel(context?.activeTab, context?.outboundSurface)}`
                : "Ready to help"}
          </p>
        </div>
        {canCapture && (
          /* touch-ok: compact admin-only header, the ::after expander gives the 44px hit area */
          <button
            onClick={() => { setMode(m => (m === "note" ? "assistant" : "note")); setMinimized(false); }}
            aria-label={mode === "note" ? "Switch to assistant" : "Add a note"}
            title={mode === "note" ? "Switch to assistant" : "Add a note"}
            className={`p-1 rounded transition-colors ${mode === "note" ? "text-[#7dd87d]" : "text-white/60 hover:text-white"}`}
          >
            {mode === "note" ? <Bot className="w-4 h-4" /> : <StickyNote className="w-4 h-4" />}
          </button>
        )}
        {/* touch-ok: compact admin-only header, the ::after expander gives the 44px hit area */}
        <button
          onClick={() => setMinimized(m => !m)}
          className="text-white/60 hover:text-white p-1 rounded transition-colors"
        >
          {minimized ? <Maximize2 className="w-4 h-4" /> : <Minimize2 className="w-4 h-4" />}
        </button>
        {/* touch-ok: compact admin-only header, the ::after expander gives the 44px hit area */}
        <button
          onClick={() => setOpen(false)}
          aria-label="Close AI assistant"
          className="text-white/60 hover:text-white p-1 rounded transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {!minimized && mode === "note" && (
        <HarvestNoteComposer voiceEnabled={Boolean(harvestStatus.data?.voice)} />
      )}

      {!minimized && mode === "assistant" && (
        <>
          {/* Messages area */}
          <ScrollArea className="flex-1 overflow-auto">
            <div className="p-3 space-y-3">
              {messages.length === 0 && (
                <div className="space-y-3">
                  <div className="flex items-start gap-2">
                    <div className="w-7 h-7 rounded-full bg-gradient-to-br from-[#1a472a] to-[#4a7c59] flex items-center justify-center flex-shrink-0">
                      <Bot className="w-4 h-4 text-[#7dd87d]" />
                    </div>
                    <div className="bg-[#f0ebe3] rounded-2xl rounded-tl-sm px-3 py-2 text-sm text-[#1a472a] max-w-[280px]">
                      {isBroadcastComposeSurface(context?.activeTab, context?.outboundSurface)
                        ? "You're on Social. I can draft social copy from The Harvest in Rye's voice. Ask for a post, or tap Draft with Harvest on the compose form."
                        : isOutboundWriteSurface(context?.activeTab, context?.outboundSurface)
                          ? "You're on Write. I can put a letter in the composer. Send stays on Preview send, then Confirm, or Apply to draft on Write with me."
                          : "Hi! I'm your ReGen admin assistant. I can help you find things in the dashboard, draft emails, prioritize contacts, and more. What do you need?"}
                    </div>
                  </div>
                  <div className="pl-9 flex flex-wrap gap-1.5">
                    {startersFor(context?.activeTab, context?.outboundSurface).map(s => (
                      <button
                        key={s}
                        onClick={() => sendMessage(s)}
                        className="text-xs px-2.5 py-1 rounded-full bg-[#1a472a]/8 border border-[#1a472a]/20 text-[#1a472a]/75 hover:bg-[#7dd87d]/20 hover:text-[#1a472a] hover:border-[#7dd87d]/50 transition-colors"
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {messages.map((msg, i) => (
                <div key={i}>
                  {msg.role === "user" ? (
                    <div className="flex justify-end">
                      <div className="bg-[#1a472a] text-white rounded-2xl rounded-tr-sm px-3 py-2 text-sm max-w-[280px] whitespace-pre-wrap">
                        {msg.content}
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-start gap-2">
                      <div className="w-7 h-7 rounded-full bg-gradient-to-br from-[#1a472a] to-[#4a7c59] flex items-center justify-center flex-shrink-0 mt-0.5">
                        <Bot className="w-4 h-4 text-[#7dd87d]" />
                      </div>
                      <div className="space-y-2 max-w-[280px]">
                        <div className="bg-[#f0ebe3] rounded-2xl rounded-tl-sm px-3 py-2 text-sm text-[#1a472a] whitespace-pre-wrap">
                          {msg.content}
                        </div>
                        {msg.actions && msg.actions.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 pl-0">
                            {msg.actions.map((action, ai) => (
                              <button
                                key={ai}
                                onClick={() => handleAction(action)}
                                className="flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-lg bg-[#1a472a] text-white hover:bg-[#2d5a3d] transition-colors shadow-sm"
                              >
                                <ActionIcon type={action.type} />
                                {action.label}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              ))}

              {isLoading && (
                <div className="flex items-start gap-2">
                  <div className="w-7 h-7 rounded-full bg-gradient-to-br from-[#1a472a] to-[#4a7c59] flex items-center justify-center flex-shrink-0">
                    <Bot className="w-4 h-4 text-[#7dd87d]" />
                  </div>
                  <div className="bg-[#f0ebe3] rounded-2xl rounded-tl-sm px-3 py-2">
                    <div className="flex gap-1 items-center">
                      <div className="w-2 h-2 bg-[#4a7c59] rounded-full animate-bounce" style={{ animationDelay: "0ms" }} />
                      <div className="w-2 h-2 bg-[#4a7c59] rounded-full animate-bounce" style={{ animationDelay: "150ms" }} />
                      <div className="w-2 h-2 bg-[#4a7c59] rounded-full animate-bounce" style={{ animationDelay: "300ms" }} />
                    </div>
                  </div>
                </div>
              )}

              <div ref={bottomRef} />
            </div>
          </ScrollArea>

          {/* Context badge strip */}
          {context && (context.activeTab || context.selectedContactName) && (
            <div className="px-3 py-1.5 border-t border-[#1a472a]/10 flex gap-1.5 flex-wrap bg-[#f8f5f0]">
              {context.activeTab && (
                <Badge variant="outline" className="text-xs border-[#4a7c59]/30 text-[#4a7c59] py-0 h-5">
                  Tab: {viewingLabel(context.activeTab, context.outboundSurface) ?? context.activeTab}
                </Badge>
              )}
              {context.selectedContactName && (
                <Badge variant="outline" className="text-xs border-[#4a7c59]/30 text-[#4a7c59] py-0 h-5">
                  {context.selectedContactName}
                </Badge>
              )}
            </div>
          )}

          {/* Input area */}
          <div className="p-2 border-t border-[#1a472a]/10 flex gap-2 items-end bg-white flex-shrink-0">
            <Textarea
              ref={inputRef}
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={handleKey}
              placeholder="Ask anything about your admin data..."
              className="min-h-[40px] max-h-[100px] resize-none text-sm border-[#4a7c59]/30 focus-visible:ring-[#7dd87d] rounded-xl py-2"
              rows={1}
            />
            <DictationButton
              value={input}
              onChange={setInput}
              targetRef={inputRef}
              label="Dictate message"
              className="h-10 w-10"
              errorAlign="end"
            />
            <Button
              onClick={() => sendMessage()}
              disabled={!input.trim() || isLoading}
              size="icon"
              className="h-10 w-10 rounded-xl bg-[#1a472a] text-white hover:bg-[#2d5a3d] flex-shrink-0"
              aria-label="Send message"
            >
              {isLoading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )}
            </Button>
          </div>
        </>
      )}
    </div>
  );
}

export default AdminAIAssistant;

/**
 * VideoWithTutor: the video tutor module, meant to sit at the heart of every
 * video on the site. A YouTube player wired to the IFrame API (so we know the
 * current playback second) plus an ask-the-Guide panel whose answers are
 * grounded in the transcript around the moment being watched. The player waits
 * for a press like every film here; a question asked before it is about the
 * film's first moment. When YouTube's script is blocked the film still plays,
 * and the Guide goes by the time somebody writes in the question.
 *
 * Drop-in: give it any YouTube URL (same parsing as VideoEmbed). Non-YouTube
 * URLs render a plain VideoEmbed with no tutor, so it is always safe to use.
 */
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Loader2, MessageCircleQuestion, Send, Sparkles } from "lucide-react";
import { quietly } from "@/lib/pressFailed";
import { trpc } from "@/lib/trpc";
import { FilmButton } from "@/components/FilmButton";
import { ScriptedPlayer } from "@/components/ScriptedPlayer";
import VideoEmbed from "@/components/VideoEmbed";
import { youtubeStill } from "@/lib/youtube";
import type { YouTubePlayer } from "@/lib/youtubePlayer";
import { extractYoutubeVideoId } from "@shared/youtubeVideoId";

type ChatMessage = { role: "you" | "guide"; text: string; atTime?: string };

const ABOUT_NOW = ["Explain this part", "What am I looking at?"];
const SUGGESTED = [...ABOUT_NOW, "What should I do next?"];

/** The first "7:32" or "1:02:09" in somebody's own words, in seconds. The server takes up to 12 hours. */
function timeIn(words: string): number | null {
  const m = words.match(/\b(?:(\d{1,2}):)?(\d{1,2}):(\d{2})\b/);
  return m && Math.min(Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3]), 12 * 3600);
}

interface VideoWithTutorProps {
  url: string;
  title?: string;
  className?: string;
}

export default function VideoWithTutor({ url, title, className = "" }: VideoWithTutorProps) {
  const videoId = extractYoutubeVideoId(url);
  // Non-YouTube (or unparseable): plain embed, no tutor. Always safe.
  if (!videoId) return <VideoEmbed url={url} title={title} className={className} />;
  // Another film in the same place waits for its own press, and its own questions.
  return <FilmWithGuide key={videoId} videoId={videoId} title={title} className={className} />;
}

function FilmWithGuide({ videoId, title, className }: { videoId: string; title?: string; className: string }) {
  const playerRef = useRef<YouTubePlayer | null>(null);
  const [pressed, setPressed] = useState(false);
  const [noScript, setNoScript] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const noteId = useId();

  const statusQuery = trpc.videoTutor.status.useQuery({ videoId }, { staleTime: 10 * 60 * 1000 });
  const askMutation = trpc.videoTutor.ask.useMutation(quietly);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [messages]);

  const ask = useCallback(
    (question: string) => {
      const q = question.trim();
      if (!q || askMutation.isPending) return;
      let t: number | null = 0;
      if (noScript) t = timeIn(q);
      else {
        try {
          t = Math.max(0, Math.floor(playerRef.current?.getCurrentTime() ?? 0));
        } catch {
          /* the player is there and not ready yet: the film's first moment */
        }
      }
      const atTime = t === null ? undefined : `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
      setMessages((prev) => [...prev, { role: "you", text: q, atTime }]);
      setInput("");
      askMutation.mutate(
        { videoId, currentTimeSec: t ?? 0, question: q },
        {
          onSuccess: (res) => {
            setMessages((prev) => [
              ...prev,
              { role: "guide", text: res.ok ? res.answer : res.reason },
            ]);
          },
          onError: () => {
            setMessages((prev) => [
              ...prev,
              { role: "guide", text: "The tutor hit a snag. Give it a moment and ask again." },
            ]);
          },
        }
      );
    },
    [videoId, askMutation, noScript]
  );

  const tutorAvailable = statusQuery.data?.configured !== false;

  return (
    <div className={className}>
      <div className="rounded-xl overflow-hidden bg-black">
        <div className="w-full aspect-video">
          {pressed ? (
            <ScriptedPlayer
              videoId={videoId}
              title={title || "Video"}
              picture={youtubeStill(videoId)}
              onPlayer={(player) => { playerRef.current = player; }}
              onNoScript={() => setNoScript(true)}
            />
          ) : (
            <FilmButton name={title ? `Play video: ${title}` : "Play video"} picture={youtubeStill(videoId)} onPress={() => setPressed(true)} />
          )}
        </div>
      </div>

      {tutorAvailable && (
        <div className="mt-3 rounded-xl border border-[#1a472a]/30 bg-white/60 dark:bg-black/30 backdrop-blur p-3">
          <div className="flex items-center gap-2 text-sm font-medium text-[#1a472a] dark:text-[#7dd87d]">
            <Sparkles className="w-4 h-4" />
            Ask the Guide about this video
            {statusQuery.data && !statusQuery.data.hasTranscript && (
              <span className="text-xs font-normal opacity-60">
                (no captions found; answers use ReGen context only)
              </span>
            )}
          </div>

          {messages.length > 0 && (
            <div className="mt-3 max-h-72 overflow-y-auto space-y-2 pr-1">
              {messages.map((m, i) => (
                <div
                  key={i}
                  className={
                    m.role === "you"
                      ? "ml-8 rounded-lg bg-[#1a472a] text-white px-3 py-2 text-sm"
                      : "mr-8 rounded-lg bg-[#7dd87d]/15 px-3 py-2 text-sm"
                  }
                >
                  {m.role === "you" && m.atTime && (
                    <span className="block text-[10px] opacity-60">at {m.atTime}</span>
                  )}
                  <span className="whitespace-pre-wrap">{m.text}</span>
                </div>
              ))}
              {askMutation.isPending && (
                <div className="mr-8 rounded-lg bg-[#7dd87d]/15 px-3 py-2 text-sm flex items-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  thinking with the transcript...
                </div>
              )}
              <div ref={chatEndRef} />
            </div>
          )}

          {messages.length === 0 && (
            <div className="mt-2 flex flex-wrap gap-2">
              {SUGGESTED.filter((s) => !noScript || !ABOUT_NOW.includes(s)).map((s) => (
                <button
                  key={s}
                  onClick={() => ask(s)}
                  disabled={askMutation.isPending}
                  className="text-xs rounded-full border border-[#1a472a]/30 px-3 py-1.5 hover:bg-[#7dd87d]/20 transition-colors disabled:opacity-50"
                >
                  {s}
                </button>
              ))}
            </div>
          )}

          {noScript && (
            <p id={noteId} className="mt-3 text-sm text-[#1a472a] dark:text-white/85">
              The Guide can't see where you are in the film. Say the time in your question, like 7:32.
            </p>
          )}

          <form
            className="mt-3 flex items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              ask(input);
            }}
          >
            <MessageCircleQuestion className="w-4 h-4 shrink-0 opacity-50" />
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              aria-label={noScript ? "Ask about this film" : "Ask about the moment you're watching"}
              aria-describedby={noScript ? noteId : undefined}
              placeholder={noScript ? "Ask about this film" : "Ask about this moment"}
              maxLength={1000}
              className="min-h-9 min-w-0 flex-1 border-b border-[#1a472a]/60 bg-transparent py-1 text-sm outline-none focus:border-[#1a472a] pointer-coarse:min-h-11 dark:border-white/60 dark:focus:border-white"
            />
            <button
              type="submit"
              disabled={!input.trim() || askMutation.isPending}
              aria-label="Ask"
              className="rounded-full bg-[#1a472a] text-white p-2 disabled:opacity-40 hover:scale-105 transition-transform"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>
      )}
    </div>
  );
}

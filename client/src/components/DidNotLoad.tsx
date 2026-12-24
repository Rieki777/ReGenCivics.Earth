/**
 * A list or a page that could not load says so, and offers to try again. The
 * empty words ("No messages yet") belong to an answer that came back empty:
 * shown for a failure, they told people with conversations that they had none.
 */
export function DidNotLoad({ children, onRetry, retrying = false, className = "text-[#1a472a]" }: {
  /** The sentence, such as "Your messages didn't load." */
  children: React.ReactNode;
  onRetry: () => void;
  retrying?: boolean;
  /** The colour of the words, for the ground they stand on. */
  className?: string;
}) {
  return (
    <div role="alert" className={`flex flex-col items-center gap-3 px-6 py-10 text-center text-sm ${className}`}>
      <p>{children}</p>
      <button
        type="button"
        onClick={onRetry}
        disabled={retrying}
        className="min-h-11 rounded-full border border-current px-5 font-semibold hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current disabled:cursor-wait"
      >
        {retrying ? "Trying again…" : "Try again"}
      </button>
    </div>
  );
}

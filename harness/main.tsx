/**
 * Harness entry. Picks a story from ?story=<key> and renders it against the
 * app's real stylesheet, so what you see is what the app renders.
 */
import { Component, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import "./harness.css";
import { STORIES } from "./stories";

/** One broken story must not take the whole harness down with it. The audit fails on data-harness-crash. */
class Boundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    if (this.state.error) {
      return (
        <pre data-harness-crash className="whitespace-pre-wrap rounded-lg border border-red-300 bg-red-50 p-4 text-xs text-red-900">
          {this.state.error.stack ?? String(this.state.error)}
        </pre>
      );
    }
    return this.props.children;
  }
}

const keys = Object.keys(STORIES);
const params = new URLSearchParams(location.search);
const requested = params.get("story");
const active = requested && STORIES[requested] ? requested : keys[0];
const story = STORIES[active];
story?.setup?.();
const bare = params.get("bare") === "1";
/**
 * The theme the app really shows the story in (Story.theme). The audit reads
 * data-harness-theme and measures in it. Miss that taught this: the audit
 * chose the theme from the story's name, so the harvest, broadcast, analytics
 * and dictation stories, all admin-only, were measured in the dark theme and
 * failed on shadcn's dark: field fills the admin never shows (2026-12-17).
 */
const theme = story?.theme ?? (/^(admin|alliance-admin|alliance-inquiry)/.test(active) ? "light" : "dark");
document.documentElement.classList.toggle("dark", theme === "dark");

/**
 * Behind a dark story, the page the app really paints: body is
 * bg-background text-foreground (index.css). Miss that taught this: the
 * harness put its parchment behind every story, so the /ship pages, which
 * lean on the body's dark green for their text-foreground words, measured
 * white on parchment, about 1:1, on 60 lines that read fine live, and every
 * story of a page that leans on the body was measured against the wrong
 * colour (2026-12-17). Light stories keep the parchment the admin sits on.
 */
const PAGE = theme === "dark" ? "bg-background text-foreground" : "bg-[#f0ebe3]";

function Shell() {
  return (
    <div className={`min-h-screen p-6 ${PAGE}`}>
      <nav className="mb-5 flex flex-wrap gap-2">
        {keys.map((k) => (
          <a
            key={k}
            href={`?story=${k}`}
            className={`rounded-lg px-3 py-1 text-xs ${
              k === active ? "bg-[#1a472a] text-white" : "bg-white text-[#1a472a] border border-[#1a472a]/20"
            }`}
          >
            {k}
          </a>
        ))}
      </nav>
      <h1 className={`mb-4 text-sm font-semibold ${theme === "dark" ? "" : "text-[#1a472a]"}`}>{story?.title ?? "No stories"}</h1>
      <div data-harness-story={active} data-harness-theme={theme}>
        <Boundary>{story?.render() ?? null}</Boundary>
      </div>
    </div>
  );
}

if (bare) {
  document.documentElement.style.background = "#0d2818";
  document.body.style.margin = "0";
  document.body.style.background = "#0d2818";
  createRoot(document.getElementById("root")!).render(
    <div data-harness-story={active} data-harness-theme={theme}>
      <Boundary>{story?.render() ?? null}</Boundary>
    </div>,
  );
} else {
  createRoot(document.getElementById("root")!).render(<Shell />);
}

/**
 * The older way to say something in a corner of the screen, for the admin
 * panels that call it. It hands over to sonner, the one the app draws
 * (App.tsx). It had its own drawer, components/ui/toaster.tsx, which nothing
 * mounted, so "Review saved" and "Comments required" were never seen (found by
 * the member walk, 2026-12-23). New code calls sonner's toast itself.
 */
import { toast as say } from "sonner";

type Toast = { title?: string; description?: string; variant?: "default" | "destructive" };

function toast({ title, description, variant }: Toast) {
  const words = title ?? description ?? "";
  const more = title ? { description } : undefined;
  if (variant === "destructive") say.error(words, more);
  else say(words, more);
}

function useToast() {
  return { toast };
}

export { useToast, toast };

/**
 * Reporting the other person in a private conversation. It goes where reports
 * on forum posts go (Admin, Forum Moderation), with who it is about and what
 * the reporter says. The messages themselves are never sent along.
 */
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { quietly } from "@/lib/pressFailed";
import { trpc } from "@/lib/trpc";

const REASONS = [
  ["harassment", "They are unkind, threatening or won't stop"],
  ["spam", "They are selling something or sending the same thing to many"],
  ["inappropriate", "What they send doesn't belong here"],
  ["other", "Something else"],
] as const;

export function ConversationReport({ conversationId, name, onClose }: { conversationId: number; name: string; onClose: () => void }) {
  const [reason, setReason] = useState<(typeof REASONS)[number][0] | null>(null);
  const [details, setDetails] = useState("");
  // A thumb above the window, or Escape, took their words with it.
  const holdWords = (e: { preventDefault: () => void }) => { if (details.trim()) e.preventDefault(); };
  const report = trpc.moderation.submitReport.useMutation({
    ...quietly, // said inside the window
    onSuccess: () => {
      toast.success("Thank you. Your report is with the people who look after the community.");
      onClose();
    },
  });

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent onInteractOutside={holdWords} onEscapeKeyDown={holdWords} className="light-form-island bg-[#f0ebe3] text-[#1a472a] border-[#1a472a]/20 md:max-w-md md:rounded-2xl">
        <DialogHeader>
          <DialogTitle className="text-lg font-semibold text-[#1a472a]">Report {name}</DialogTitle>
          <DialogDescription className="text-sm text-[#1a472a]/80">
            The people who look after the community read this. They see what you write here, and none of your messages. {name} isn't told.
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (reason) report.mutate({ conversationId, reason, details: details.trim() || undefined, severity: "hard" });
          }}
        >
          <fieldset>
            <legend className="mb-1 text-sm font-semibold">What is wrong? Choose one.</legend>
            {REASONS.map(([value, words]) => (
              <label key={value} className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
                <input
                  type="radio"
                  name="reason"
                  value={value}
                  checked={reason === value}
                  onChange={() => setReason(value)}
                  className="h-5 w-5 flex-shrink-0 accent-[#1a472a]"
                />
                {words}
              </label>
            ))}
          </fieldset>
          <Label htmlFor="report-details" className="mt-3 mb-1 text-sm font-semibold text-[#1a472a]">What happened? (optional)</Label>
          <Textarea
            id="report-details"
            value={details}
            onChange={(e) => setDetails(e.target.value)}
            maxLength={500}
            rows={3}
            className="border-[#1a472a]/60 bg-white text-base text-[#1a472a] md:text-sm"
          />
          {report.isError && (
            <p role="alert" className="mt-3 text-sm font-medium text-red-800">Your report didn't go through. Your words are still here, so please try again.</p>
          )}
          <div className="mt-5 flex justify-end gap-3">
            <Button type="button" variant="ghost" onClick={onClose} className="text-[#1a472a]/80 hover:text-[#1a472a]">Cancel</Button>
            <Button type="submit" disabled={report.isPending || !reason} className="bg-[#1a472a] text-white hover:bg-[#1a472a]/90">
              {report.isPending ? "Sending…" : "Send report"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

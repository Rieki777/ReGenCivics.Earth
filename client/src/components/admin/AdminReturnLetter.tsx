/**
 * The letter that says live sessions are back, on the card of the series it is
 * about (Season 2, the Interoperability Circle). It shows the letter as people
 * will read it, who gets it and why, and sends it on an admin's press. The site
 * then writes to one person a second and carries on without this page
 * (server/lib/returnLetter.ts), until everyone has it or an admin presses Stop.
 * Nothing here until the sessions are back.
 *
 * Whoever had a letter about earlier dates gets one that says these replace
 * them: after another return, and after a week was moved or cancelled by hand.
 * Both versions are shown when both will go out.
 */
import { forwardRef, useEffect, useId, useImperativeHandle, useRef, useState } from "react";
import { CheckCircle2, Loader2, Mail, Send, Square } from "lucide-react";
import { AskFirst, OUTLINE_ON_DARK } from "@/components/admin/AskFirst";
import { Button } from "@/components/ui/button";
import { quietly } from "@/lib/pressFailed";
import { DidNotLoad, honest } from "@/components/DidNotLoad";
import { trpc } from "@/lib/trpc";
import { RETURN_REASONS, type ReturnReason, type ReturnSeries } from "@shared/returnLetter";
import { countWord, sessionDay, weekList } from "@shared/seasonProgress";
import { SESSION_TIME_ZONE } from "@shared/sessionClock";

const people = (n: number) => `${n} ${n === 1 ? "person" : "people"}`;
const FATE = { sent: "sent", failed: "could not be delivered" } as const;
const SEND = "min-h-11 bg-[#7dd87d] font-semibold text-[#0a1f14] hover:bg-[#9de89d]";
const dayName = (d: Date | string) =>
  new Date(d).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: SESSION_TIME_ZONE });

export type ReturnLetterHandle = { focus: () => void };

/** The finished letter in a frame of its own. Its links open beside this page: inside the frame they replaced the letter. */
function LetterPreview({ title, subject, html }: { title: string; subject: string; html: string }) {
  return (
    <div>
      <p className="mb-2 text-white/85"><span className="text-white/75">Subject:</span> {subject}</p>
      <iframe
        title={title}
        sandbox="allow-popups allow-popups-to-escape-sandbox"
        referrerPolicy="no-referrer"
        srcDoc={html.replace("<head>", '<head><base target="_blank">')}
        className="h-[32rem] w-full rounded-lg bg-white"
      />
    </div>
  );
}

export const AdminReturnLetter = forwardRef<ReturnLetterHandle, { series: ReturnSeries }>(function AdminReturnLetter({ series }, ref) {
  const ids = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const wanted = useRef(false);
  /** What is unfolded. Until someone chooses: the letter, while there is still a letter to decide on. */
  const [chosen, setOpen] = useState<"letter" | "people" | null | undefined>(undefined);
  /** The tick beside the people who may have asked; until it is touched, whatever was sent off last. */
  const [ticked, setTicked] = useState<boolean | null>(null);
  const letter = honest(trpc.liveReturn.adminLetter.useQuery(
    { series },
    { refetchInterval: (q) => (q.state.data?.ready && q.state.data.sending ? 5_000 : false) },
  ));
  // The button that was pressed leaves, so the focus goes to the heading above what replaced it.
  const onSettled = () => {
    heading.current?.focus();
    void letter.refetch();
  };
  const send = trpc.liveReturn.adminSendLetter.useMutation({ ...quietly, onSettled });
  const stop = trpc.liveReturn.adminStopLetter.useMutation({ ...quietly, onSettled });
  const data = letter.data?.ready ? letter.data : null;

  // The dates form leaves once it has saved them; this is the next step, and it
  // may still be loading when it is asked to take the focus.
  useImperativeHandle(ref, () => ({
    focus: () => {
      wanted.current = true;
      heading.current?.focus();
    },
  }), []);
  useEffect(() => {
    if (!data || !wanted.current) return;
    wanted.current = false;
    heading.current?.focus();
  }, [data]);

  if (letter.failed) return <DidNotLoad className="text-white" query={letter}>The letter didn't load.</DidNotLoad>;
  if (!data) return null;

  const pressed = data.pressedAt != null;
  // While it goes out the tick is what was sent off, not what is on screen.
  const maybe = data.sending ? data.maybeIncluded : ticked ?? data.maybeIncluded;
  const list = maybe ? [...data.people, ...data.maybe] : data.people;
  const left = data.left + (maybe ? data.maybeLeft : 0);
  /** Had the letter, and an admin has moved or cancelled a week in it since. */
  const outdated = data.sending ? 0 : list.filter((p) => p.outdated).length;
  const unheard = left - outdated - data.cameBack;
  const holders = data.sent + outdated;
  const open = chosen === undefined ? (pressed && !outdated ? null : "letter") : chosen;
  // Afterwards, the letters shown are for the people still to be written to.
  const readers = pressed && left > 0 ? list.filter((p) => !p.fate) : list;
  const again = readers.filter((p) => p.earlier != null);
  const days = [...new Set(again.map((p) => sessionDay(new Date(p.earlier!))))];
  const earlierLetter = days.length === 1 ? `a letter on ${days[0]}` : "a letter about earlier dates";
  const counts = (Object.keys(RETURN_REASONS) as ReturnReason[])
    .map((reason) => ({ reason, n: data.people.filter((p) => p.reason === reason).length }))
    .filter((c) => c.n > 0);

  return (
    <section aria-labelledby={`${ids}-title`} className="-mx-3 rounded-xl border border-[#7dd87d]/50 p-3 sm:mx-0 sm:p-4">
      <h3 ref={heading} tabIndex={-1} id={`${ids}-title`} className="flex items-center gap-2 text-base font-semibold text-white focus:outline-none">
        <Mail className="h-4 w-4 text-[#7dd87d]" aria-hidden="true" />
        Tell people the dates are set
      </h3>

      <div role="status" className="mt-1 text-white/85">
        {data.sending ? (
          <p className="flex items-start gap-2">
            <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-[#7dd87d]" aria-hidden="true" />
            Sending. {data.sent} of {people(list.length)} {data.sent === 1 ? "has" : "have"} it. The site carries on if you leave this page, and tries for a day if the mail service is down.
          </p>
        ) : pressed ? (
          <p className="flex items-start gap-2">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#7dd87d]" aria-hidden="true" />
            Sent to {people(holders)}.
            {unheard > 0 ? ` ${unheard === 1 ? "One person" : `${countWord(unheard)} people`} on the list ${unheard === 1 ? "has" : "have"} not had it yet.` : ""}
          </p>
        ) : (
          <p>Nobody has been told about these dates yet. This letter goes to {people(list.length)}, once each, when you send it.</p>
        )}
      </div>
      {/* Right under the count: on a phone it sat below the screen, with the
          button that pauses every session still on it. */}
      {data.sending && (
        <div className="mt-3">
          <Button type="button" size="sm" variant="outline" className={OUTLINE_ON_DARK} disabled={stop.isPending} onClick={() => stop.mutate({ series })}>
            <Square className="mr-2 h-3.5 w-3.5 fill-current" aria-hidden="true" />
            {stop.isPending ? "Stopping" : "Stop sending"}
          </Button>
          <p className="mt-2 text-white/75">The sessions stay as they are. You can send it to the rest later.</p>
        </div>
      )}
      {outdated > 0 && (
        <p className="mt-2 text-amber-300">
          {outdated === 1 ? "One of them holds an old date" : `${countWord(outdated)} of them hold an old date`}: {weekList(data.outdatedWeeks)}{" "}
          {data.outdatedWeeks.length === 1 ? "has" : "have"} changed since. Sending now writes to {outdated === 1 ? "them" : "those people"} again, and says
          these dates replace the ones they have.
        </p>
      )}
      {!data.sending && data.cameBack > 0 && (
        <p className="mt-2 text-amber-300">
          The mail service took the letter for {people(data.cameBack)} and then reported that it never went out, often because its limit for the
          day was reached. The site tries again every hour, for a day after you pressed Send.
        </p>
      )}
      {!pressed && again.length > 0 && (
        <p className="mt-2 text-amber-300">
          {again.length === readers.length ? (again.length === 1 ? "They" : "All of them") : `${countWord(again.length)} of them`} had {earlierLetter}.
          Sending this writes to them again, and says these dates replace the ones they have.
        </p>
      )}
      {!pressed && (
        <p className="mt-2 text-white/85">
          {series === "season2" && "Wrong date? Pause Season 2 and pick again; that writes to nobody. "}
          {data.reminders.next && `The ${data.reminders.started ? "next" : "first"} reminder goes out ${dayName(data.reminders.next)}, so send this before then.`}
        </p>
      )}
      {pressed && !data.sending && series === "season2" && holders > 0 && (
        <p className="mt-2 text-white/85">
          Wrong date? Pause Season 2 and pick again. {holders === 1 ? "The one person who has this letter then gets" : `The ${holders} who have this letter then get`}{" "}
          one that says the new dates replace it. For a single week, change that session in the events list: this card then offers them its new date.
        </p>
      )}
      {data.failed.length > 0 && <p className="mt-2 text-amber-300">The mail service would not deliver to {data.failed.join(", ")}.</p>}

      {counts.length > 0 && (
        <ul className="mt-3 space-y-1">
          {counts.map(({ reason, n }) => (
            <li key={reason} className="flex gap-2 text-white/85">
              <span className="w-8 shrink-0 text-right font-semibold tabular-nums text-white">{n}</span>
              {RETURN_REASONS[reason].admin}
            </li>
          ))}
        </ul>
      )}
      {data.leftOut.length > 0 && (
        <p className="mt-2 text-amber-300">
          Not on the list, because {data.leftOut.length === 1 ? "its application carries" : "their applications carry"} another Season's number:{" "}
          {data.leftOut.map((a) => `${a.project} (${a.season == null ? "no Season" : `Season ${a.season}`})`).join(", ")}. They get no reminders
          either. If that is a mistake, have the number corrected before you send.
        </p>
      )}
      {data.maybe.length > 0 && (
        <label className="mt-3 flex min-h-11 cursor-pointer items-start gap-3 text-white/85">
          <input
            type="checkbox"
            checked={maybe}
            disabled={data.sending || send.isPending}
            onChange={(e) => setTicked(e.target.checked)}
            className="mt-0.5 h-5 w-5 shrink-0 accent-[#7dd87d]"
          />
          <span>
            Also send it to {data.maybe.length === 1 ? "one person who" : `${data.maybe.length} people who`} may have asked.{" "}
            <span className="text-white/75">
              They used our newsletter form after December 23, 2026, and the site did not note whether it was on the schedule page.
            </span>
          </span>
        </label>
      )}
      {data.unconfirmed > 0 && (
        <p className="mt-2 text-white/75">
          {data.unconfirmed === 1 ? "One more person" : `${countWord(data.unconfirmed)} more people`} asked on the schedule page and never
          pressed the link that confirms their address, so we can't write to them.
        </p>
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        <Button type="button" size="sm" variant="outline" className={OUTLINE_ON_DARK} aria-expanded={open === "letter"} aria-controls={`${ids}-letter`} onClick={() => setOpen(open === "letter" ? null : "letter")}>
          {open === "letter" ? "Hide the letter" : "Read the letter"}
        </Button>
        <Button type="button" size="sm" variant="outline" className={OUTLINE_ON_DARK} aria-expanded={open === "people"} aria-controls={`${ids}-people`} onClick={() => setOpen(open === "people" ? null : "people")}>
          {open === "people" ? "Hide the list" : "See who gets it"}
        </Button>
      </div>
      <div id={`${ids}-letter`} hidden={open !== "letter"} className="mt-3 space-y-5">
        {again.length > 0 && data.replacing && (
          <div>
            {again.length < readers.length && <p className="mb-1 font-semibold text-white">For the {people(again.length)} who had {earlierLetter}</p>}
            <LetterPreview title="The letter for people who had an earlier one" subject={data.replacing.subject} html={data.replacing.html} />
          </div>
        )}
        {again.length < readers.length && (
          <div>
            {again.length > 0 && <p className="mb-1 font-semibold text-white">For {people(readers.length - again.length)} hearing for the first time</p>}
            <LetterPreview title="The letter as people will read it" subject={data.letter.subject} html={data.letter.html} />
          </div>
        )}
      </div>
      <ul id={`${ids}-people`} hidden={open !== "people"} tabIndex={0} aria-label="Who gets the letter" className="mt-3 max-h-80 space-y-1 overflow-y-auto rounded-lg border border-white/20 p-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7dd87d]">
        {list.map((p) => (
          <li key={p.email} className="break-words text-white/85">
            {p.name ? `${p.name}, ` : ""}{p.email}
            {p.fate && <span className="text-white/70"> · {FATE[p.fate]}</span>}
            {!p.fate && p.earlier && <span className="text-white/70"> · {p.outdated ? "holds an old date from the" : "had a"} letter on {sessionDay(new Date(p.earlier))}</span>}
          </li>
        ))}
      </ul>

      {!data.sending && left > 0 && (
        <div className="mt-4">
          <AskFirst
            key={left}
            label={`Send to ${people(left)}`}
            icon={<Send className="mr-2 h-4 w-4" aria-hidden="true" />}
            question={`Send it to ${people(left)} now? A letter can't be unsent.`}
            yes="Yes, send it"
            pending={send.isPending}
            onYes={() => send.mutate({ series, returnId: data.returnId, facts: data.facts, maybe })}
            className={SEND}
          />
        </div>
      )}
      {(send.error ?? stop.error) && <p className="mt-2 text-red-300" role="alert">{(send.error ?? stop.error)!.message}</p>}
    </section>
  );
});

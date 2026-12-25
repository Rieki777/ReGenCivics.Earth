/**
 * The archive desk: a recording's transcript in, proposed Upgrades out, and a
 * curator decides every one. Rules and consent: server/routes/upArchive.ts.
 */
import { useRef, useState } from "react";
import { Link } from "wouter";
import { toast } from "sonner";
import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "../../../../server/routers";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { getUpQuest, UP_LEAGUES, upQuestsInLeague } from "@shared/upGame";
import { formatTimecode } from "@shared/upTranscript";
import { DidNotLoad, didNotLoad } from "./UpDidNotLoad";
import { TwoStep } from "./UpCouncilTools";

type Outputs = inferRouterOutputs<AppRouter>["upArchive"];
type Transcript = Outputs["transcripts"]["transcripts"][number];
type Candidate = Outputs["review"]["waiting"][number];
type Approved = Outputs["review"]["approved"][number];

export default function UpCurateArchive() {
  const { isAuthenticated } = useAuth();
  const list = trpc.upArchive.transcripts.useQuery(undefined, { enabled: isAuthenticated });
  const [openId, setOpenId] = useState<number | null>(null);
  return (
    <div className="up-stack up-tools">
      <AddTranscript onAdded={setOpenId} />
      <div className="up-card">
        <h2 className="up-h2">Transcripts</h2>
        {list.data && !list.data.canRead && <p className="up-error" role="status">The reader isn't connected on this server, so transcripts can be added and not yet read.</p>}
        {list.isLoading && !didNotLoad(list) ? (
          <p className="up-muted">Loading.</p>
        ) : didNotLoad(list) ? (
          <DidNotLoad query={list}>The transcripts didn't load.</DidNotLoad>
        ) : !list.data?.transcripts.length ? (
          <p className="up-muted">None yet. Add the first above.</p>
        ) : (
          <ul className="up-list">
            {list.data.transcripts.map((t) => (
              <TranscriptRow key={t.id} transcript={t} canRead={list.data.canRead} open={openId === t.id} onToggle={() => setOpenId(openId === t.id ? null : t.id)} />
            ))}
          </ul>
        )}
      </div>
      {Boolean(list.data?.credits.length) && (
        <div className="up-stack up-review">
          <h2 className="up-h2">Credits from removed transcripts</h2>
          <p className="up-p up-muted">These still show on their Upgrades. Hide anything here the moment someone asks.</p>
          {list.data!.credits.map((s) => <SourceCard key={`${s.id}-${s.showSpeaker}-${s.showQuote}-${s.clipUrl}`} source={s} transcriptId={null} />)}
        </div>
      )}
    </div>
  );
}

function AddTranscript({ onAdded }: { onAdded: (id: number) => void }) {
  const utils = trpc.useUtils();
  const games = trpc.upCouncil.games.list.useQuery();
  const [title, setTitle] = useState("");
  const [gameId, setGameId] = useState("");
  const [recordingUrl, setRecordingUrl] = useState("");
  const [transcript, setTranscript] = useState("");
  const [leaveOut, setLeaveOut] = useState("");
  const [consent, setConsent] = useState(false);
  const [tried, setTried] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const add = trpc.upArchive.addTranscript.useMutation({
    onSuccess: (r) => {
      toast.success(r.leftOut > 0 ? `Added. ${r.leftOut} lines were left out and not kept.` : "Added. Press Read to look for Upgrades.");
      setTitle("");
      setGameId("");
      setRecordingUrl("");
      setTranscript("");
      setLeaveOut("");
      setConsent(false);
      setTried(false);
      if (fileRef.current) fileRef.current.value = "";
      utils.upArchive.transcripts.invalidate();
      onAdded(r.id);
    },
    onError: (e) => toast.error(e.message),
  });
  const missing = !title.trim() ? "Name the recording." : transcript.trim().length < 40 ? "Paste the transcript, or choose its file." : !consent ? "Confirm that the people in it agreed." : null;

  return (
    <form
      className="up-card"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        setTried(true);
        if (missing) return;
        add.mutate({ title: title.trim(), pastGameId: gameId ? Number(gameId) : null, recordingUrl: recordingUrl.trim() || null, transcript, leaveOut, consentConfirmed: true });
      }}
    >
      <h2 className="up-h2">From the archive to Upgrades</h2>
      <p className="up-p up-muted">
        Add one recording's transcript. It's read in parts, and each Upgrade someone described comes back with their exact words and when they said
        them. Nothing is public until you approve it.
      </p>
      <div className="up-grid up-grid-2">
        <div className="up-field">
          <label className="up-label" htmlFor="up-ar-title">The recording</label>
          <input id="up-ar-title" className="up-input" maxLength={200} value={title} aria-invalid={(tried && !title.trim()) || undefined} onChange={(e) => setTitle(e.target.value)} placeholder="Earth Day, afternoon" />
        </div>
        <div className="up-field">
          <label className="up-label" htmlFor="up-ar-game">Which game</label>
          <select id="up-ar-game" className="up-select" value={gameId} onChange={(e) => setGameId(e.target.value)}>
            <option value="">Not on the list</option>
            {(games.data ?? []).map((g) => <option key={g.id} value={g.id}>{g.title}, {g.place}, {g.startsOn.slice(0, 4)}</option>)}
          </select>
        </div>
      </div>
      <div className="up-field">
        <label className="up-label" htmlFor="up-ar-url">Its link in Descript</label>
        <span className="up-hint" id="up-ar-url-hint">Optional, and only curators see it.</span>
        <input id="up-ar-url" className="up-input" type="url" maxLength={500} value={recordingUrl} aria-describedby="up-ar-url-hint" onChange={(e) => setRecordingUrl(e.target.value)} />
      </div>
      <div className="up-field">
        <label className="up-label" htmlFor="up-ar-file">The transcript's file</label>
        <span className="up-hint" id="up-ar-file-hint">In Descript: Export, Transcript, with timecodes and speaker labels on. Text, Markdown, SRT or VTT.</span>
        <input
          id="up-ar-file"
          ref={fileRef}
          className="up-input"
          type="file"
          accept=".txt,.md,.srt,.vtt,text/plain,text/markdown"
          aria-describedby="up-ar-file-hint"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            if (file.size > 1_500_000) {
              toast.error("That file is too large. Add one recording at a time.");
              e.target.value = "";
              return;
            }
            setTranscript(await file.text());
            if (!title.trim()) setTitle(file.name.replace(/\.[a-z]+$/i, "").slice(0, 200));
          }}
        />
      </div>
      <div className="up-field">
        <label className="up-label" htmlFor="up-ar-text">Or paste it</label>
        <textarea id="up-ar-text" className="up-textarea up-transcript" maxLength={1_000_000} value={transcript} aria-invalid={(tried && transcript.trim().length < 40) || undefined} onChange={(e) => setTranscript(e.target.value)} />
      </div>
      <div className="up-field">
        <label className="up-label" htmlFor="up-ar-out">Passages to leave out</label>
        <span className="up-hint" id="up-ar-out-hint">Living ceremony, or anything someone asked to keep back. One to a line, like 0:10:00 to 0:25:00. They're dropped before anything is kept or read.</span>
        <textarea id="up-ar-out" className="up-textarea" maxLength={4000} value={leaveOut} aria-describedby="up-ar-out-hint" onChange={(e) => setLeaveOut(e.target.value)} />
      </div>
      <label className="up-switch">
        <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
        <span>
          The people in this recording agreed to be recorded, and to their words being read for United Planet's archive.
          <span className="up-choice-sub">An AI model reads the words, and each part it reads is paid for. Speakers' names aren't sent to it.</span>
        </span>
      </label>
      {tried && missing && <p className="up-error" role="alert">{missing}</p>}
      <button type="submit" className="up-btn" disabled={add.isPending}>{add.isPending ? "Adding" : "Add the transcript"}</button>
    </form>
  );
}

function TranscriptRow({ transcript: t, canRead, open, onToggle }: { transcript: Transcript; canRead: boolean; open: boolean; onToggle: () => void }) {
  const utils = trpc.useUtils();
  const [reading, setReading] = useState(false);
  const stop = useRef(false);
  const readNext = trpc.upArchive.readNext.useMutation();
  const remove = trpc.upArchive.removeTranscript.useMutation({
    onSuccess: () => {
      toast.success("Removed.");
      utils.upArchive.transcripts.invalidate();
    },
    onError: (e) => toast.error(e.message),
  });

  const read = async () => {
    stop.current = false;
    setReading(true);
    let found = 0;
    try {
      while (!stop.current) {
        const res = await readNext.mutateAsync({ transcriptId: t.id });
        if (res.done) break;
        found += res.found;
        await utils.upArchive.transcripts.invalidate();
        if (res.found > 0) utils.upArchive.review.invalidate({ transcriptId: t.id });
      }
      toast.success(found === 0 ? "Read. No Upgrades in that part." : `${found} ${found === 1 ? "Upgrade" : "Upgrades"} found.`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "The reading stopped.");
    } finally {
      setReading(false);
      utils.upArchive.transcripts.invalidate();
      utils.upArchive.review.invalidate({ transcriptId: t.id });
    }
  };

  const read_ = t.partCount - t.partsLeft;
  return (
    <li>
      <div className="up-row up-row-between">
        <span><strong>{t.title}</strong> {t.gameTitle && <span className="up-muted">{t.gameTitle}</span>}</span>
        <span className="up-small up-muted" role="status">
          {read_} of {t.partCount} {t.partCount === 1 ? "part" : "parts"} read, {t.waiting} to look at, {t.approved} approved
        </span>
      </div>
      <div className="up-row up-pack-acts">
        {t.partsLeft > 0 && (
          <button type="button" className="up-btn up-btn-small" disabled={!canRead} aria-label={`${reading ? "Stop reading" : "Read"} ${t.title}`} onClick={() => (reading ? (stop.current = true) : void read())}>
            {reading ? "Stop after this part" : read_ > 0 ? "Read on" : "Read"}
          </button>
        )}
        <button type="button" className="up-btn up-btn-small up-btn-ghost" aria-expanded={open} aria-label={`${open ? "Close" : "Look at"} ${t.title}`} onClick={onToggle}>
          {open ? "Close" : "Look at what it found"}
        </button>
        <TwoStep label="Remove" sure="Press again to remove" name={t.title} pending={remove.isPending || reading} onDo={() => remove.mutate({ transcriptId: t.id, withSources: false })} />
        {t.approved > 0 && (
          <TwoStep label="Remove, with every credit" sure="Press again: names, words and clips go too" name={t.title} pending={remove.isPending || reading} onDo={() => remove.mutate({ transcriptId: t.id, withSources: true })} />
        )}
      </div>
      {open && <Review transcriptId={t.id} />}
    </li>
  );
}

function Review({ transcriptId }: { transcriptId: number }) {
  const { isAuthenticated } = useAuth();
  const query = trpc.upArchive.review.useQuery({ transcriptId }, { enabled: isAuthenticated });
  if (query.isLoading) return <p className="up-muted">Loading.</p>;
  if (!query.data) return <p className="up-p">That didn't load. <button type="button" className="up-btn up-btn-small up-btn-ghost" onClick={() => query.refetch()}>Try again</button></p>;
  const { waiting, approved, recordingUrl } = query.data;
  return (
    <div className="up-stack up-review">
      {waiting.length === 0 && approved.length === 0 && <p className="up-p up-muted">Nothing here yet.</p>}
      {waiting.map((c) => <CandidateCard key={c.id} candidate={c} transcriptId={transcriptId} recordingUrl={recordingUrl} />)}
      {approved.length > 0 && (
        <>
          <h3 className="up-h3">Approved</h3>
          {approved.map((s) => <SourceCard key={`${s.id}-${s.showSpeaker}-${s.showQuote}-${s.clipUrl}`} source={s} transcriptId={transcriptId} />)}
        </>
      )}
    </div>
  );
}

function Said({ quote, speaker, startSec, recordingUrl }: { quote: string; speaker: string | null; startSec: number; recordingUrl?: string | null }) {
  return (
    <blockquote className="up-said">
      <p className="up-p">{quote}</p>
      <footer className="up-small up-muted">
        {speaker ?? "Speaker not marked"}, {formatTimecode(startSec)} into the recording
        {recordingUrl ? <>. <a href={recordingUrl} target="_blank" rel="noopener noreferrer">Open the recording</a></> : ""}
      </footer>
    </blockquote>
  );
}

function ShowSwitches({ showSpeaker, showQuote, onChange }: { showSpeaker: boolean; showQuote: boolean; onChange: (next: { showSpeaker: boolean; showQuote: boolean }) => void }) {
  return (
    <>
      <label className="up-switch">
        <input type="checkbox" checked={showQuote} onChange={(e) => onChange({ showQuote: e.target.checked, showSpeaker })} />
        <span>Show their words on the Upgrade</span>
      </label>
      <label className="up-switch">
        <input type="checkbox" checked={showSpeaker} onChange={(e) => onChange({ showSpeaker: e.target.checked, showQuote })} />
        <span>Show their name. They've agreed to be named</span>
      </label>
    </>
  );
}

function CandidateCard({ candidate: c, transcriptId, recordingUrl }: { candidate: Candidate; transcriptId: number; recordingUrl: string | null }) {
  const utils = trpc.useUtils();
  const [title, setTitle] = useState(c.title);
  const [story, setStory] = useState(c.story);
  const [quests, setQuests] = useState<string[]>(c.questSlugs);
  const [clipUrl, setClipUrl] = useState("");
  const [show, setShow] = useState({ showSpeaker: false, showQuote: false });
  const refresh = () => {
    utils.upArchive.review.invalidate({ transcriptId });
    utils.upArchive.transcripts.invalidate();
    utils.upGame.overview.invalidate();
    utils.upGame.curate.dashboard.invalidate();
  };
  const onError = (e: { message: string }) => toast.error(e.message);
  const approve = trpc.upArchive.approve.useMutation({
    onSuccess: () => {
      toast.success("It's an Upgrade now, open to signals.");
      refresh();
    },
    onError,
  });
  const aside = trpc.upArchive.setAside.useMutation({ onSuccess: refresh, onError });
  const id = `up-ca-${c.id}`;
  const ready = title.trim().length >= 3 && story.trim().length >= 10 && quests.length > 0;
  return (
    <form
      className="up-card"
      onSubmit={(e) => {
        e.preventDefault();
        if (ready) approve.mutate({ candidateId: c.id, title: title.trim(), story: story.trim(), questSlugs: quests, clipUrl: clipUrl.trim() || null, ...show });
      }}
    >
      <Said quote={c.quote} speaker={c.speaker} startSec={c.startSec} recordingUrl={recordingUrl} />
      <div className="up-field">
        <label className="up-label" htmlFor={`${id}-t`}>The Upgrade</label>
        <input id={`${id}-t`} className="up-input" maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} />
      </div>
      <div className="up-field">
        <label className="up-label" htmlFor={`${id}-s`}>Its story</label>
        <textarea id={`${id}-s`} className="up-textarea" maxLength={2000} value={story} onChange={(e) => setStory(e.target.value)} />
      </div>
      <div className="up-field">
        <label className="up-label" htmlFor={`${id}-q`}>Add a Quest</label>
        <select id={`${id}-q`} className="up-select" value="" disabled={quests.length >= 4} onChange={(e) => e.target.value && setQuests((l) => [...new Set([...l, e.target.value])])}>
          <option value="">{quests.length >= 4 ? "Four is the most" : "Choose"}</option>
          {UP_LEAGUES.map((l) => (
            <optgroup key={l.key} label={l.name}>
              {upQuestsInLeague(l.key).filter((q) => !quests.includes(q.slug)).map((q) => <option key={q.slug} value={q.slug}>{q.name}</option>)}
            </optgroup>
          ))}
        </select>
        <div className="up-choices">
          {quests.map((s) => (
            <button key={s} type="button" className="up-choice" aria-label={`Take ${getUpQuest(s)?.name} off`} onClick={() => setQuests((l) => l.filter((x) => x !== s))}>
              {getUpQuest(s)?.name} <span aria-hidden="true">✕</span>
            </button>
          ))}
        </div>
      </div>
      <div className="up-field">
        <label className="up-label" htmlFor={`${id}-c`}>A link to the moment</label>
        <span className="up-hint" id={`${id}-ch`}>Optional, and public. On Descript's share page, choose "Start at" and copy that link.</span>
        <input id={`${id}-c`} className="up-input" type="url" maxLength={500} value={clipUrl} aria-describedby={`${id}-ch`} onChange={(e) => setClipUrl(e.target.value)} />
      </div>
      <ShowSwitches {...show} onChange={setShow} />
      <div className="up-row up-pack-acts">
        <button type="submit" className="up-btn" disabled={!ready || approve.isPending}>Approve it</button>
        <button type="button" className="up-btn up-btn-ghost" disabled={aside.isPending} onClick={() => aside.mutate({ candidateId: c.id })}>Set aside</button>
        {!ready && <span className="up-small up-muted">It needs a title, a story and a Quest.</span>}
      </div>
    </form>
  );
}

function SourceCard({ source: s, transcriptId }: { source: Approved; transcriptId: number | null }) {
  const utils = trpc.useUtils();
  const [show, setShow] = useState({ showSpeaker: s.showSpeaker, showQuote: s.showQuote });
  const [clipUrl, setClipUrl] = useState(s.clipUrl ?? "");
  // Under "Approved" (h3) inside a transcript; straight under an h2 on its own.
  const Heading = transcriptId ? "h4" : "h3";
  const save = trpc.upArchive.setSource.useMutation({
    onSuccess: () => {
      toast.success("Saved.");
      if (transcriptId) utils.upArchive.review.invalidate({ transcriptId });
      else utils.upArchive.transcripts.invalidate();
      utils.upGame.upgrade.invalidate();
    },
    onError: (e) => toast.error(e.message),
  });
  return (
    <form
      className="up-card"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate({ sourceId: s.id, clipUrl: clipUrl.trim() || null, ...show });
      }}
    >
      <Heading className="up-h3"><Link href={`/upgrades/${s.slug}`}>{s.title}</Link></Heading>
      <Said quote={s.quote} speaker={s.speaker} startSec={s.startSec} />
      <ShowSwitches {...show} onChange={setShow} />
      <div className="up-field">
        <label className="up-label" htmlFor={`up-so-${s.id}`}>A link to the moment</label>
        <input id={`up-so-${s.id}`} className="up-input" type="url" maxLength={500} value={clipUrl} onChange={(e) => setClipUrl(e.target.value)} />
      </div>
      <button type="submit" className="up-btn up-btn-small" disabled={save.isPending}>Save what it shows</button>
    </form>
  );
}

/**
 * Transcripts of UP Games, read into segments (United Planet's archive).
 *
 * The archive sits in Descript. Its text and Markdown exports carry timecodes
 * and speaker labels, and its subtitle exports are SRT or VTT. This reads all
 * of them, plus the "Speaker  00:01:02" layout other tools write.
 *
 * Everything that credits a person is decided here by code: the words, the
 * speaker and the timecode of an Upgrade come from findQuote(), which has to
 * find the words in the transcript. A model proposes; it never gets to say who
 * said something or when.
 */

export type TranscriptSegment = {
  /** Seconds from the start of the recording. */
  start: number;
  speaker: string | null;
  text: string;
};

/** "01:02:03", "1:02:03.4", "02:03" or "00:02:03,400" in seconds, or null. */
export function parseTimecode(raw: string): number | null {
  const m = raw.trim().match(/^(?:(\d{1,3}):)?([0-5]?\d):([0-5]\d)(?:[.,:;]\d{1,3})?$/);
  if (!m) return null;
  return Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3]);
}

/** 3734 as "1:02:14", 134 as "2:14". */
export function formatTimecode(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

const TIME = String.raw`(?:\d{1,3}:)?[0-5]?\d:[0-5]\d(?:[.,:;]\d{1,3})?`;
const CUE = new RegExp(`^(${TIME})\\s*-->\\s*(${TIME})`);
const LEADING_TIME = new RegExp(`^[\\[(]?(${TIME})[\\])]?\\s*[-–]?\\s*`);
const TRAILING_TIME = new RegExp(`\\s+[\\[(]?(${TIME})[\\])]?$`);
/** Up to five words before a colon: "Lucian Tarnowski: ...", "Speaker 2: ...". */
const SPEAKER = /^([\p{Lu}\d][\p{L}\p{M}\d.'’&-]*(?:\s+(?:\([\p{L}\s]+\)|[\p{L}\d][\p{L}\p{M}\d.'’&-]*)){0,4})\s*:\s+(?=\S)/u;

const MAX_SEGMENTS = 20_000;

function clean(text: string): string {
  return text
    .replace(/<\/?[a-z][^>]*>/gi, "") // VTT voice and style tags
    .replace(/^#{1,6}\s+/, "")
    .replace(/\*\*|__/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function takeSpeaker(text: string): { speaker: string | null; text: string } {
  const m = text.match(SPEAKER);
  if (!m || m[1].length > 60) return { speaker: null, text };
  return { speaker: m[1].trim(), text: text.slice(m[0].length).trim() };
}

function parseCues(lines: string[]): TranscriptSegment[] {
  const out: TranscriptSegment[] = [];
  let i = 0;
  while (i < lines.length && out.length < MAX_SEGMENTS) {
    const cue = lines[i].trim().match(CUE);
    if (!cue) {
      i++;
      continue;
    }
    const start = parseTimecode(cue[1]) ?? 0;
    const body: string[] = [];
    let voice: string | null = null;
    for (i++; i < lines.length && lines[i].trim() !== "" && !CUE.test(lines[i].trim()); i++) {
      // VTT names the voice in a tag: <v Lucian>.
      voice = voice ?? lines[i].match(/<v(?:\.[^\s>]*)?\s+([^>]{1,60})>/)?.[1]?.trim() ?? null;
      body.push(lines[i]);
    }
    const said = takeSpeaker(clean(body.join(" ")));
    if (said.text) out.push({ start, speaker: voice ?? said.speaker, text: said.text });
  }
  return out;
}

function parseText(lines: string[]): TranscriptSegment[] {
  const out: TranscriptSegment[] = [];
  let time = 0;
  let speaker: string | null = null;
  for (const raw of lines) {
    if (out.length >= MAX_SEGMENTS) break;
    let line = clean(raw);
    if (!line) continue;
    const lead = line.match(LEADING_TIME);
    if (lead) {
      time = parseTimecode(lead[1]) ?? time;
      line = line.slice(lead[0].length).trim();
    } else {
      // "Lucian Tarnowski  00:01:02" on a line of its own.
      const tail = line.match(TRAILING_TIME);
      if (tail && line.length <= 80) {
        const before = line.slice(0, tail.index).replace(/:$/, "").trim();
        if (/^[\p{Lu}\d]/u.test(before) && before.split(/\s+/).length <= 5) {
          time = parseTimecode(tail[1]) ?? time;
          speaker = before;
          continue;
        }
      }
    }
    // Descript can put a timecode after the speaker too: "Lucian: [00:01:02] ...".
    const said = takeSpeaker(line);
    if (said.speaker) {
      speaker = said.speaker;
      line = said.text;
      const inner = line.match(LEADING_TIME);
      if (inner) {
        time = parseTimecode(inner[1]) ?? time;
        line = line.slice(inner[0].length).trim();
      }
    }
    if (line) out.push({ start: time, speaker, text: line });
  }
  return out;
}

/** Read an exported transcript. SRT and VTT are told apart from text by their cue lines. */
export function parseTranscript(raw: string): TranscriptSegment[] {
  const lines = raw.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").split("\n");
  return lines.some((l) => CUE.test(l.trim())) ? parseCues(lines) : parseText(lines);
}

export type TimeRange = { from: number; to: number };

/**
 * Passages to leave out, one per line or comma: "0:10:00 to 0:25:00". Returns
 * null when any line can't be read, so a typo never lets a passage through.
 */
export function parseTimeRanges(raw: string): TimeRange[] | null {
  const out: TimeRange[] = [];
  for (const piece of raw.split(/[\n,]+/)) {
    const line = piece.trim();
    if (!line) continue;
    const m = line.match(new RegExp(`^(${TIME})\\s*(?:to|-|–)\\s*(${TIME})$`, "i"));
    const from = m ? parseTimecode(m[1]) : null;
    const to = m ? parseTimecode(m[2]) : null;
    if (from === null || to === null || to < from) return null;
    out.push({ from, to });
  }
  return out;
}

/**
 * Drop every segment that touches a left-out passage. A segment runs until the
 * next one starts, so one that began before the passage and runs into it goes
 * too: keeping a ceremony back matters more than keeping one line.
 */
export function leaveOut(segments: readonly TranscriptSegment[], ranges: readonly TimeRange[]): TranscriptSegment[] {
  if (ranges.length === 0) return segments.slice();
  return segments.filter((s, i) => {
    let end = Infinity;
    for (let j = i + 1; j < segments.length; j++) {
      if (segments[j].start > s.start) {
        end = segments[j].start;
        break;
      }
    }
    return !ranges.some((r) => s.start <= r.to && end > r.from);
  });
}

/** Characters in one part: small enough for one careful read, large enough to hold a whole story. */
export const TRANSCRIPT_PART_CHARS = 12_000;

/** Split a transcript into parts of whole segments: [first index, one past the last]. */
export function transcriptParts(segments: readonly TranscriptSegment[], maxChars = TRANSCRIPT_PART_CHARS): [number, number][] {
  const parts: [number, number][] = [];
  let from = 0;
  let size = 0;
  segments.forEach((s, i) => {
    const len = s.text.length + 12;
    if (i > from && size + len > maxChars) {
      parts.push([from, i]);
      from = i;
      size = 0;
    }
    size += len;
  });
  if (segments.length > from) parts.push([from, segments.length]);
  return parts;
}

/** Letters and digits only, lower case, single spaces: how two copies of a sentence are compared. */
function comparable(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

const MIN_QUOTE_WORDS = 5;
const MAX_QUOTE_CHARS = 1_200;

/** Ends a sentence, with any closing quote or bracket after it. */
const SENTENCE_END = /[.!?\u2026]["'\u201d\u2019)\]]*$/;

/**
 * The words that match, out to the ends of their sentences. A long paragraph
 * holds many sentences, and a credit is only the ones that were meant.
 */
function sentencesAround(text: string, want: string): string | null {
  const words = text.split(/\s+/).filter(Boolean);
  // Each written word can compare as none, one or several ("re-entry").
  const compared = words.flatMap((w, at) => comparable(w).split(" ").filter(Boolean).map((c) => ({ c, at })));
  const target = want.split(" ");
  const hit = compared.findIndex((_, i) => i + target.length <= compared.length && target.every((t, k) => compared[i + k].c === t));
  if (hit === -1) return null;
  const first = compared[hit].at;
  const last = compared[hit + target.length - 1].at;
  let a = first;
  let b = last;
  while (a > 0 && !SENTENCE_END.test(words[a - 1])) a--;
  while (b < words.length - 1 && !SENTENCE_END.test(words[b])) b++;
  const whole = words.slice(a, b + 1).join(" ");
  if (whole.length <= MAX_QUOTE_CHARS) return whole;
  const exact = words.slice(first, last + 1).join(" ");
  return exact.length <= MAX_QUOTE_CHARS ? exact : null;
}

/**
 * Find a proposed quote in the transcript. Returns the transcript's own words,
 * speaker and time, or null when the words aren't there, are too few to be
 * sure of, or were shared between speakers.
 */
export function findQuote(
  segments: readonly TranscriptSegment[],
  quote: string,
): { quote: string; speaker: string | null; start: number } | null {
  const want = comparable(quote);
  if (want.split(" ").length < MIN_QUOTE_WORDS) return null;
  const texts = segments.map((s) => comparable(s.text));
  // One segment holds it, or a run of segments does (subtitles cut mid-sentence).
  for (let i = 0; i < segments.length; i++) {
    let joined = "";
    for (let j = i; j < segments.length && j < i + 40; j++) {
      if (segments[j].speaker !== segments[i].speaker) break;
      joined = joined ? `${joined} ${texts[j]}` : texts[j];
      const at = ` ${joined} `.indexOf(` ${want} `);
      if (at === -1) {
        if (joined.length > want.length + texts[i].length) break;
        continue;
      }
      // Start at the segment the words start in, not one before it.
      if (at > texts[i].length) break;
      const words = segments.slice(i, j + 1).map((s) => s.text).join(" ");
      const said = sentencesAround(words, want);
      return said ? { quote: said, speaker: segments[i].speaker, start: segments[i].start } : null;
    }
  }
  return null;
}

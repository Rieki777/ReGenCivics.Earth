import { useAuth } from "@/_core/hooks/useAuth";
import { SEO, pageSEO } from "@/components/SEO";
import { JsonLD, schemas } from "@/components/JsonLD";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FileUpload } from "@/components/FileUpload";
import { DidNotLoad } from "@/components/DidNotLoad";
import { useKeptAnswers } from "@/hooks/useKeptAnswers";
import { readNow, useSavedRow } from "@/hooks/useSavedRow";
import { dropApplyCopy, readApplyCopy, writeApplyCopy, type ApplyCopy } from "@/lib/applyCopy";
import { parseCompanionTranscript } from "@shared/companionTranscript";
import { pressFailedWords, quietly } from "@/lib/pressFailed";
import { trpc } from "@/lib/trpc";
import { ProjectToolsPicker } from "@/components/ProjectToolsPicker";
import { ArrowLeft, ArrowRight, CheckCircle2, ChevronDown, Loader2, Save, MapPin, Map as MapIcon } from "lucide-react";
import { useState, useRef, useCallback, useEffect, useMemo, memo, createContext, useContext, type ChangeEvent, type ComponentProps, type ReactNode } from "react";
import { useLocation, Link } from "wouter";
import { FormCompanion } from "@/components/companion";
import { getLoginUrl } from "@/const";
import { MapView } from "@/components/Map";
import { DataProtectionBadge } from "@/components/DataProtectionBadge";
import { BackButton } from "@/components/BackButton";
import { BannerDisplay } from "@/components/BannerDisplay";
import { ApplicationsNotice } from "@/components/ApplicationsNotice";
import { ApplySignedOut, type ApplyStep } from "@/components/apply/ApplySignedOut";
import { useSeasonCalls } from "@/components/CallTimeVoteNudge";
import {
  APPLICATIONS,
  APPLICATIONS_STATUS,
  APPLICATION_TIME_LINE,
  APPLY_BUTTON_LABEL,
  applicationCopy,
  type IntakeStatus,
} from "@shared/applicationWindow";
import { LIVE_PAUSE_NOTICE } from "@shared/livePause";
import type { SeasonPhase } from "@shared/seasonProgress";
import { NeedsOffersFields } from "@/components/NeedsOffersFields";
import { PageWrapper } from "@/components/PageWrapper";
import { analytics } from "@/lib/analytics";
import { usePersistFn } from "@/hooks/usePersistFn";
import { projectPathForApplication } from "@shared/projectKey";
import { toast } from "sonner";
import { whereAmI } from "@/lib/whereAmI";

type UploadedFile = {
  name: string;
  url: string;
  size: number;
  type: string;
};

type FormData = {
  projectName: string;
  projectType: "early_stage" | "mature" | "";
  location: string;
  latitude: number | null;
  longitude: number | null;
  country: string;
  vision: string;
  landStatus: "owned" | "leased" | "committed" | "seeking" | "";
  teamSize: number;
  teamDescription: string;
  // Project Size & Community Metrics
  projectSizeHectares: number | null;
  currentPeopleCount: number | null;
  currentHouseholdCount: number | null;
  intendedPeopleCount: number | null;
  intendedHouseholdCount: number | null;
  mixedUse: string[]; // ["residential", "commercial", "industrial"]
  meetingFrequency: "everyday" | "2_3x_week" | "weekly" | "2_3x_month" | "monthly" | "2_3x_year" | "yearly_plus" | "";
  dietaryPatterns: string[];
  // Values & Alignment
  regenerativePractices: string;
  governanceApproach: string;
  communityEngagement: string;
  timeCommitment: string;
  currentFunding: string;
  fundingNeeds: string;
  websiteUrl: string;
  videoUrl: string;
  additionalNotes: string;
  needsText: string;
  offersText: string;
  documents: UploadedFile[];
};

/** This browser's copy, when there is anything in it that the server hasn't. */
function loadCopy(userId: number): ApplyCopy | null {
  const copy = readApplyCopy(userId);
  // An empty form isn't a draft. One used to be kept for everybody who only looked.
  if (!copy || (copy.unsaved ? !copy.unsaved.length : Object.values(copy.answers).every(isBlank))) return null;
  return copy;
}

/** Statuses the server refuses to change from /apply (LOCKED_APPLICATION_STATUSES). */
const LOCKED_STATUSES = ["approved", "active", "inactive"];
/** Already sent, still editable: saving keeps it in the review queue as it is. */
const SENT_STATUSES = ["submitted", "under_review"];

/** Placeholders applications.create writes before the applicant has answered. */
const CREATE_PLACEHOLDERS: Partial<Record<keyof FormData, string>> = {
  projectName: "Untitled Project",
  location: "TBD",
};

function parseJsonList<T>(raw: unknown, keep: (v: unknown) => v is T): T[] {
  if (typeof raw !== "string" || !raw) return [];
  try {
    const v = JSON.parse(raw);
    return Array.isArray(v) ? v.filter(keep) : [];
  } catch { return []; }
}

const isString = (v: unknown): v is string => typeof v === "string";
const isUploadedFile = (v: unknown): v is UploadedFile =>
  !!v && typeof v === "object" && typeof (v as UploadedFile).url === "string";

const FIELDS = () => Object.keys(INITIAL_FORM_DATA) as Array<keyof FormData>;

/** The fields as they stand in the row, without the placeholders. */
function fieldsOf(app: Record<string, any>): FormData {
  const out: FormData = { ...INITIAL_FORM_DATA };
  for (const key of FIELDS()) {
    if (key === "documents" || key === "mixedUse" || key === "dietaryPatterns") continue;
    const v = app[key];
    if (v === null || v === undefined) continue;
    if (CREATE_PLACEHOLDERS[key] === v) continue;
    (out as any)[key] = v;
  }
  out.mixedUse = parseJsonList(app.mixedUse, isString);
  out.dietaryPatterns = parseJsonList(app.dietaryPatterns, isString);
  out.documents = parseJsonList(app.documentsUrl, isUploadedFile);
  return out;
}

/**
 * A row that holds only what applications.create writes: a name, a kind and a
 * place, "seeking" and a team of 1, and nobody's answers yet. When the answer
 * to a first save is lost on the way, this is what the next one finds.
 */
export function justMade(app: Record<string, any>): boolean {
  if (app.status !== "draft" || app.companionTranscript) return false;
  const row = fieldsOf(app);
  return FIELDS().every((key) =>
    key === "projectName" || key === "projectType" || key === "location" || isBlank(row[key])
    || (key === "landStatus" && row[key] === "seeking") || (key === "teamSize" && row[key] === 1));
}

/** A saved application row from the server, as the form's state. */
export function formDataFromApplication(app: Record<string, any>): FormData {
  const row = fieldsOf(app);
  return justMade(app) ? { ...row, landStatus: "", teamSize: 0 } : row;
}

const isBlank = (v: unknown) =>
  v === null || v === undefined || v === "" || v === 0 || (Array.isArray(v) && v.length === 0);

/** The boxes with room for two answers. Needs and offers take 2,000 letters at most, so theirs aren't put together. */
const LONG = new Set<keyof FormData>([
  "vision", "teamDescription", "regenerativePractices", "governanceApproach", "communityEngagement",
  "timeCommitment", "currentFunding", "fundingNeeds", "additionalNotes",
]);
const CREATE_WRITES: Partial<FormData> = { projectType: "early_stage", landStatus: "seeking", teamSize: 1 };
/** Two answers to one question, the first on top, unless one holds the other already. */
const bothOf = (first: string, second: string) =>
  first.includes(second.trim()) ? first : second.includes(first.trim()) ? second : `${first.trimEnd()}\n\n${second.trimStart()}`;

const bothLists = (theirs: UploadedFile[], mine: UploadedFile[]) => [...theirs, ...mine.filter((one) => !theirs.some((other) => other.url === one.url))];

/**
 * The server's row is the record, and the browser's copy brings the words that
 * never reached it, a cleared answer included. When somebody has written on
 * another device since, their answer stands where both have one, and of two
 * long texts both stay.
 *
 * A copy from before copies said what was unsaved, and whose they are, is all
 * there is of some people's words, so it still counts: field by field, and not
 * for a project of another name.
 */
export function mergeDrafts(server: FormData, copy: ApplyCopy | null, serverUpdatedAt: number): FormData {
  if (!copy) return server;
  const mine = copy.answers as Partial<FormData>;
  if (!copy.unsaved && !isBlank(mine.projectName) && !isBlank(server.projectName) && mine.projectName !== server.projectName) return server;
  const newer = copy.seen === serverUpdatedAt || (copy.savedAt !== null && copy.savedAt > serverUpdatedAt);
  const out: FormData = { ...server };
  for (const key of FIELDS()) {
    if (copy.unsaved ? !copy.unsaved.includes(key) : key === "documents" || isBlank(mine[key])) continue;
    if (key === "documents") {
      const files = (Array.isArray(mine.documents) ? mine.documents : []).filter(isUploadedFile);
      out.documents = newer ? files : bothLists(server.documents, files);
    } else if (newer || (isBlank(server[key]) && !isBlank(mine[key]))) {
      (out as any)[key] = mine[key] ?? INITIAL_FORM_DATA[key];
    } else if (copy.unsaved && LONG.has(key) && typeof mine[key] === "string" && !isBlank(mine[key])) {
      (out as any)[key] = bothOf(mine[key] as string, server[key] as string);
    }
  }
  return out;
}

/**
 * An application that turns out to exist while this page is open, and what the
 * page holds. What was written here wins, everything else comes from the row,
 * and the documents of both stay. Of two long answers to one question both
 * stay, or an evening's writing on the phone was gone with one press.
 */
export function takeIn(row: FormData, here: FormData, writtenHere: ReadonlySet<string>): { form: FormData; bothTexts: boolean; mineStays: boolean } {
  const form: FormData = { ...row };
  let bothTexts = false, mineStays = false;
  for (const key of FIELDS()) {
    if (key === "documents" || isBlank(here[key])) continue;
    if (isBlank(row[key])) { (form as any)[key] = here[key]; continue; }
    if (!writtenHere.has(key) || JSON.stringify(row[key]) === JSON.stringify(here[key])) continue;
    if (LONG.has(key)) {
      const text = bothOf(here[key] as string, row[key] as string);
      (form as any)[key] = text;
      bothTexts ||= text !== here[key] && text !== row[key];
    } else {
      (form as any)[key] = here[key];
      // What applications.create puts there by itself is nobody's answer.
      mineStays ||= row[key] !== CREATE_WRITES[key];
    }
  }
  // A place keeps its own pin, or this page's town stood at the other's coordinates.
  if (form.location !== row.location) Object.assign(form, { latitude: here.latitude, longitude: here.longitude, country: here.country });
  form.documents = bothLists(row.documents, here.documents);
  return { form, bothTexts, mineStays };
}

/** What the server is told for an answer that was cleared, where a row can't be without one. */
const CLEARED: Partial<Record<keyof FormData, unknown>> = { projectName: "Untitled Project", projectType: "early_stage", location: "TBD", landStatus: "seeking" };
/** Answers with no empty text of their own. */
const NOTHING = new Set<keyof FormData>(["latitude", "longitude", "projectSizeHectares", "currentPeopleCount", "currentHouseholdCount", "intendedPeopleCount", "intendedHouseholdCount", "meetingFrequency"]);

/** Changed answers as applications.update takes them. */
function forServer(answers: Partial<FormData>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(answers) as Array<[keyof FormData, unknown]>) {
    if (key === "documents") out.documentsUrl = JSON.stringify(value);
    else if (key === "mixedUse" || key === "dietaryPatterns") out[key] = JSON.stringify(value);
    else if (isBlank(value) && key in CLEARED) out[key] = CLEARED[key];
    else out[key] = isBlank(value) && NOTHING.has(key) ? null : value;
  }
  return out;
}

const TALK_ROOM = 400_000;
/** Every conversation with the Gardener so far. If it ever fills its room, the oldest words go first. */
function talkForServer(before: CompanionTurn[], now: CompanionTurn[]): string {
  const turns = [...before, ...now];
  let text = JSON.stringify(turns);
  while (text.length > TALK_ROOM && turns.length > 1) {
    turns.splice(0, Math.ceil(turns.length / 10));
    text = JSON.stringify(turns);
  }
  return text;
}
const talkOf = (app: Record<string, any>): CompanionTurn[] =>
  (parseCompanionTranscript(app.companionTranscript) ?? []).map(({ role, content }) => ({ role, content }) as CompanionTurn);
const rowTime = (app: Record<string, any>) => new Date(app.updatedAt).getTime() || 0;

/** A save that stopped because the application was already there. Its answers are on the page now. */
class CameTogether extends Error {
  data = { code: "CONFLICT" };
  constructor(status: string, { bothTexts = false, mineStays = false } = {}) {
    super(LOCKED_STATUSES.includes(status)
      ? "This application is already accepted, so this form can't change it."
      : [
          `You also ${SENT_STATUSES.includes(status) ? "sent" : "started"} this application on another device. Its answers are here now, together with yours.`,
          bothTexts && "Where both had a longer text, both are in the box.",
          mineStays && (bothTexts ? "Of other answers, the one on this page stays." : "Where both had an answer, the one on this page stays."),
        ].filter(Boolean).join(" "));
    this.pressAgain = !LOCKED_STATUSES.includes(status);
  }
  pressAgain: boolean;
}
/** What stands above the buttons when a save that somebody pressed didn't go. */
const notSaved = (failure: any): string | null =>
  failure instanceof CameTogether && failure.pressAgain ? `${failure.message} Look them over, then press again.` : pressFailedWords(failure);

const INITIAL_FORM_DATA: FormData = {
  projectName: "",
  projectType: "",
  location: "",
  latitude: null,
  longitude: null,
  country: "",
  vision: "",
  landStatus: "",
  // 0 = not answered yet. It used to default to 2, which made every draft
  // claim a team of two before anyone said so; the Gardener flow needs to
  // know which fields were actually answered.
  teamSize: 0,
  teamDescription: "",
  // Project Size & Community Metrics
  projectSizeHectares: null,
  currentPeopleCount: null,
  currentHouseholdCount: null,
  intendedPeopleCount: null,
  intendedHouseholdCount: null,
  mixedUse: [],
  meetingFrequency: "",
  dietaryPatterns: [],
  // Values & Alignment
  regenerativePractices: "",
  governanceApproach: "",
  communityEngagement: "",
  timeCommitment: "",
  currentFunding: "",
  fundingNeeds: "",
  websiteUrl: "",
  videoUrl: "",
  additionalNotes: "",
  needsText: "",
  offersText: "",
  documents: [],
};

type CompanionTurn = { role: "user" | "assistant"; content: string };

/**
 * The fields the Gardener needs a real answer for before the application is
 * ready to review. Mirrors the required fields of the land-application form
 * spec in shared/companions.ts; used for the live progress card.
 */
const GARDENER_REQUIRED: Array<{ key: keyof FormData; label: string }> = [
  { key: "projectName", label: "Project name" },
  { key: "projectType", label: "Project type" },
  { key: "location", label: "Location" },
  { key: "vision", label: "Vision" },
  { key: "landStatus", label: "Land status" },
  { key: "teamSize", label: "Team size" },
  { key: "teamDescription", label: "Team" },
  { key: "regenerativePractices", label: "Regenerative practices" },
  { key: "governanceApproach", label: "Governance" },
  { key: "communityEngagement", label: "Community" },
  { key: "timeCommitment", label: "Time commitment" },
  { key: "fundingNeeds", label: "Funding needs" },
];

/**
 * The form's steps, and what each asks for in plain words. The titles head the
 * form; the signed-out page lists both, so keep `asks` true to the fields below.
 */
const APPLY_STEPS: readonly ApplyStep[] = [
  { title: "Basic Information", asks: "Your project's name, type, location and vision." },
  { title: "Land & Team", asks: "Where you stand with the land, and who is on your core team." },
  { title: "Values & Alignment", asks: "Your regenerative practices, how you make decisions, and how you work with the wider community." },
  { title: "Commitment & Resources", asks: "Your team's time, at least one day a week during a season, and what funding or resources you need." },
  { title: "Additional Information", asks: "All optional: your website, a video, documents and the tools you use." },
];

/** Search tags for /apply. On the signed-out page too, which is the one crawlers and newcomers get. */
function ApplyHead() {
  return (
    <>
      <SEO {...pageSEO.apply} breadcrumbs={[{ name: "Home", url: "/" }, { name: "Apply", url: "/apply" }]} />
      <JsonLD data={schemas.faqPage("/apply", [
        { question: "Who can apply to ReGen Civics?", answer: "Any regenerative land project (ecovillages, food forests, intentional communities, regenerative farms) can apply. Projects at any stage are welcome." },
        { question: "When do applications open?", answer: APPLICATIONS_STATUS },
        { question: "Is there a fee to apply?", answer: "No. There is no fee to apply to the ReGen Civics program." },
        {
          question: "How long does the application process take?",
          answer: APPLICATIONS.reviewing
            ? `${APPLICATION_TIME_LINE} We review them as they come in and email you as we go.`
            : APPLICATION_TIME_LINE,
        },
      ])} />
    </>
  );
}

/** Every field the Gardener conversation can fill (strings shown to the model). */
const GARDENER_FIELD_KEYS: Array<keyof FormData> = [
  "projectName", "projectType", "location", "vision", "landStatus",
  "projectSizeHectares", "teamSize", "teamDescription", "regenerativePractices",
  "governanceApproach", "communityEngagement", "timeCommitment",
  "currentFunding", "fundingNeeds", "additionalNotes",
];

/**
 * Trusted grounding for the Gardener so she can answer program questions. It
 * follows the intake window and where the Season's live sessions stand, like
 * the page around her. She is never given a date, so she must never name one:
 * with sessions ahead or none set, she would have made a time up.
 */
/** True because of server/lib/public-projects.ts. Change the two together. */
export const WHO_SEES_AN_APPLICATION =
  "Our team reads your application. If your project is accepted, what you wrote about the land, the people, how you work together and your funding also shows on our map, so people can decide if they want to commit to it. Your notes to us stay with our team.";

export function gardenerContext(intake: IntakeStatus, calls: SeasonPhase): string {
  const noDates = calls === "paused" ? LIVE_PAUSE_NOTICE.heading : calls === "between" ? "Season 2's next live sessions" : null;
  return [
    `This is the ReGen Civics land project application for ${intake.reviewing ? `Season ${intake.openSeason}` : "the next incubator season"}.`,
    `Facts you can share if asked: applying is free. ${applicationCopy(intake).status}`,
    ...(intake.rolling ? ["Season 2 began with Selection Day on September 26, 2026, and projects can still join it."] : []),
    ...(noDates
      ? [`${noDates}${calls === "paused" ? " and no dates are set" : " have no dates yet"}, so never give a date or time for a live call. ${LIVE_PAUSE_NOTICE.ifAccepted} The Season 2 recordings are at regencivics.earth${LIVE_PAUSE_NOTICE.recordingsHref}.`]
      : []),
    "Dates and times of the live sessions are at regencivics.earth/schedule. Send people there, and never name one yourself.",
    "If a project is picked, the team commits about one day a week during the season.",
    `Who sees the answers: ${WHO_SEES_AN_APPLICATION}`,
    "Projects at any stage are welcome: ecovillages, food forests, intentional communities, regenerative farms.",
    "After the talk, the review screen also lets them pin the land on the map, add website and video links, and attach documents.",
  ].join(" ");
}

type UpdateField = (field: keyof FormData, value: any) => void;

// The form's pieces are memoized on their own values and get a stable
// updateField, so a keystroke re-renders the field being typed in and what
// shows its value, not every Label, Select and section on the form.

const StillLabel = memo(Label);
const StillBannerDisplay = memo(BannerDisplay);
const StillApplicationsNotice = memo(ApplicationsNotice);
const StillProjectToolsPicker = memo(ProjectToolsPicker);
const StillFileUpload = memo(FileUpload);
const StillNeedsOffersFields = memo(NeedsOffersFields);

const toFloatOrNull = (raw: string) => (raw ? parseFloat(raw) : null);
const toIntOrNull = (raw: string) => (raw ? parseInt(raw) : null);
const toTeamSize = (raw: string) => parseInt(raw) || 0;
// Convert acres to hectares (1 acre = 0.4047 hectares)
const acresToHectares = (raw: string) => {
  const acres = raw ? parseFloat(raw) : null;
  return acres ? parseFloat((acres * 0.4047).toFixed(2)) : null;
};

/** An Input, or a Textarea when `multiline`, bound to one form field. */
const FieldInput = memo(function FieldInput({
  name,
  id = name,
  value,
  onField,
  parse,
  multiline = false,
  rows,
  ...props
}: Omit<ComponentProps<"input">, "id" | "name" | "value" | "onChange"> & {
  name: keyof FormData;
  id?: string;
  value: string | number;
  onField: UpdateField;
  /** Turns the typed text into the stored value; the text itself when absent. */
  parse?: (raw: string) => unknown;
  multiline?: boolean;
  rows?: number;
}) {
  const onChange = (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    onField(name, parse ? parse(e.target.value) : e.target.value);
  if (multiline) {
    return <Textarea id={id} value={value} onChange={onChange} placeholder={props.placeholder} rows={rows} className={props.className} />;
  }
  return <Input id={id} value={value} onChange={onChange} {...props} />;
});

type Choice = { value: string; label: string };

const PROJECT_TYPES: Choice[] = [
  { value: "early_stage", label: "Early Stage" },
  { value: "mature", label: "Mature" },
];
const LAND_STATUSES: Choice[] = [
  { value: "owned", label: "Owned" },
  { value: "leased", label: "Leased" },
  { value: "committed", label: "Committed" },
  { value: "seeking", label: "Seeking" },
];
const MEETING_FREQUENCIES: Choice[] = [
  { value: "everyday", label: "Everyday" },
  { value: "2_3x_week", label: "2–3× per week" },
  { value: "weekly", label: "Weekly" },
  { value: "2_3x_month", label: "2–3× per month" },
  { value: "monthly", label: "Monthly" },
  { value: "2_3x_year", label: "2–3× per year" },
  { value: "yearly_plus", label: "Yearly or less" },
];
const DIETARY_PATTERNS: Choice[] = [
  { value: "vegan", label: "Vegan" },
  { value: "vegetarian", label: "Vegetarian" },
  { value: "plant_based", label: "Plant-Based" },
  { value: "pescatarian", label: "Pescatarian" },
  { value: "omnivore", label: "Omnivore" },
  { value: "animal_based", label: "Animal-Based" },
  { value: "keto", label: "Keto" },
  { value: "no_shared_diets", label: "No Shared Diets" },
];
const MIXED_USES = ["residential", "commercial", "industrial", "agricultural", "educational", "recreational"];

const ChoiceSelect = memo(function ChoiceSelect({
  name,
  value,
  onField,
  placeholder,
  options,
  triggerId,
  triggerClassName,
}: {
  name: keyof FormData;
  value: string;
  onField: UpdateField;
  placeholder: string;
  options: Choice[];
  triggerId?: string;
  triggerClassName?: string;
}) {
  return (
    <Select value={value} onValueChange={(v) => onField(name, v)}>
      <SelectTrigger id={triggerId} className={triggerClassName}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
});

const OptionalToggle = memo(function OptionalToggle({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      className="flex items-center gap-2 text-sm text-[#4a7c59] hover:text-[#1a472a] transition-colors mt-4"
    >
      <ChevronDown className={`w-4 h-4 transition-transform ${open ? 'rotate-180' : ''}`} />
      {open ? 'Hide optional details' : 'Add optional details'}
    </button>
  );
});

const PinIntro = memo(function PinIntro() {
  return (
    <>
      <Label className="text-[#1a472a] font-semibold flex items-center gap-2 mb-2">
        <MapPin className="w-4 h-4 text-[#4a7c59]" />
        Pin Your Project on the Map
      </Label>
      <p className="text-sm text-[#1a472a]/80 mb-3">
        Click on the map to place your project's pin, or enter coordinates by hand below.
        Once you submit, our globe map shows the pin with your project's name, its place,
        your website and the first lines of your vision.
      </p>

      {/* Place search + Interactive Google Maps Picker */}
      <div className="mb-3">
        <div className="relative">
          <input
            id="place-search-input"
            type="text"
            placeholder="Search for a place name (e.g. 'Bali, Indonesia')..."
            className="w-full px-4 py-2.5 border border-[#4a7c59]/30 rounded-t-lg text-sm bg-white text-[#1a472a] placeholder:text-[#1a472a]/80 focus:outline-none focus:ring-2 focus:ring-[#7dd87d]/50"
          />
          <MapIcon className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#4a7c59]/50" />
        </div>
      </div>
    </>
  );
});

const PinMap = memo(function PinMap({
  latitude,
  longitude,
  onField,
}: {
  latitude: number | null;
  longitude: number | null;
  onField: UpdateField;
}) {
  return (
    <div className="rounded-lg overflow-hidden border border-[#4a7c59]/30 mb-3">
      <MapView
        className="h-[250px] sm:h-[300px] w-full"
        initialCenter={{
          lat: latitude || 20,
          lng: longitude || 0,
        }}
        initialZoom={latitude ? 8 : 2}
        onMapReady={(map) => {
          // Add a marker for the current position
          let marker: google.maps.marker.AdvancedMarkerElement | null = null;

          const placeMarker = (lat: number, lng: number) => {
            if (marker) marker.map = null;
            marker = new google.maps.marker.AdvancedMarkerElement({
              map,
              position: { lat, lng },
              title: "Project Location",
            });
          };

          // If we already have coords, place marker
          if (latitude && longitude) {
            placeMarker(latitude, longitude);
          }

          // Set up Places Autocomplete on the search input
          const searchInput = document.getElementById("place-search-input") as HTMLInputElement;
          if (searchInput) {
            const autocomplete = new google.maps.places.Autocomplete(searchInput, {
              types: ["geocode", "establishment"],
              fields: ["geometry", "address_components", "formatted_address", "name"],
            });
            autocomplete.bindTo("bounds", map);

            autocomplete.addListener("place_changed", () => {
              const place = autocomplete.getPlace();
              if (place.geometry?.location) {
                const lat = Math.round(place.geometry.location.lat() * 10000) / 10000;
                const lng = Math.round(place.geometry.location.lng() * 10000) / 10000;
                onField("latitude", lat);
                onField("longitude", lng);
                placeMarker(lat, lng);
                map.setCenter({ lat, lng });
                map.setZoom(12);

                // Extract country and location from address components
                if (place.address_components) {
                  const countryComp = place.address_components.find(
                    (c) => c.types.includes("country")
                  );
                  const localityComp = place.address_components.find(
                    (c) => c.types.includes("locality")
                  );
                  const adminComp = place.address_components.find(
                    (c) => c.types.includes("administrative_area_level_1")
                  );
                  if (countryComp) {
                    onField("country", countryComp.long_name);
                  }
                  if (localityComp && countryComp) {
                    onField("location", `${localityComp.long_name}, ${countryComp.long_name}`);
                  } else if (adminComp && countryComp) {
                    onField("location", `${adminComp.long_name}, ${countryComp.long_name}`);
                  } else if (place.formatted_address) {
                    onField("location", place.formatted_address);
                  }
                }
              }
            });
          }

          // Click to place marker
          map.addListener("click", (e: google.maps.MapMouseEvent) => {
            if (e.latLng) {
              const lat = Math.round(e.latLng.lat() * 10000) / 10000;
              const lng = Math.round(e.latLng.lng() * 10000) / 10000;
              onField("latitude", lat);
              onField("longitude", lng);
              placeMarker(lat, lng);

              // Reverse geocode to get country
              const geocoder = new google.maps.Geocoder();
              geocoder.geocode({ location: { lat, lng } }, (results, status) => {
                if (status === "OK" && results && results[0]) {
                  const countryComponent = results[0].address_components.find(
                    (c) => c.types.includes("country")
                  );
                  if (countryComponent) {
                    onField("country", countryComponent.long_name);
                  }
                  const locality = results[0].address_components.find(
                    (c) => c.types.includes("locality")
                  );
                  const adminArea = results[0].address_components.find(
                    (c) => c.types.includes("administrative_area_level_1")
                  );
                  if (locality && countryComponent) {
                    onField("location", `${locality.long_name}, ${countryComponent.long_name}`);
                  } else if (adminArea && countryComponent) {
                    onField("location", `${adminArea.long_name}, ${countryComponent.long_name}`);
                  }
                }
              });
            }
          });
        }}
      />
    </div>
  );
});

const UseMyLocation = memo(function UseMyLocation({ onField }: { onField: UpdateField }) {
  return (
    <div className="flex items-center gap-4">
      <button
        type="button"
        onClick={() => {
          whereAmI().then(
            (here) => { onField("latitude", here.lat); onField("longitude", here.lng); },
            (e: Error) => toast.error(`${e.message} The town and country are enough.`),
          );
        }}
        className="text-sm text-[#4a7c59] hover:text-[#1a472a] underline flex items-center gap-1"
      >
        <MapPin className="w-3 h-3" /> Use my current location
      </button>
    </div>
  );
});

const PinnedAt = memo(function PinnedAt({
  latitude,
  longitude,
  country,
}: {
  latitude: number | null;
  longitude: number | null;
  country: string;
}) {
  return (
    <>
      {latitude && longitude && (
        <p className="text-xs text-[#4a7c59] mt-2 flex items-center gap-1">
          <CheckCircle2 className="w-3 h-3" />
          Location pinned at {latitude}, {longitude}
          {country && ` (${country})`}
        </p>
      )}
    </>
  );
});

const DietaryPatterns = memo(function DietaryPatterns({
  patterns,
  onField,
}: {
  patterns: string[];
  onField: UpdateField;
}) {
  return (
    <div className="space-y-2">
      <p id="dietary-patterns" className="text-base font-semibold text-[#1a472a]">Dietary Patterns</p>
      {/* This was half behind a question mark, whose box ran off a phone's right edge. */}
      <p className="text-sm text-[#1a472a]/80">Select all that apply to your community. Meals are often shared, so this helps people see whether they would feel at home.</p>
      <div className="grid grid-cols-2 gap-2" role="group" aria-labelledby="dietary-patterns">
        {DIETARY_PATTERNS.map(({ value, label }) => (
          <label key={value} className="flex items-center gap-2 cursor-pointer p-2 rounded-lg hover:bg-[#1a472a]/5 transition-colors pointer-coarse:min-h-11">
            <input
              type="checkbox"
              checked={patterns.includes(value)}
              onChange={(e) => {
                const next = e.target.checked
                  ? [...patterns, value]
                  : patterns.filter(v => v !== value);
                onField("dietaryPatterns", next);
              }}
              className="w-4 h-4 accent-[#4a7c59]"
            />
            <span className="text-sm text-[#1a472a]">{label}</span>
          </label>
        ))}
      </div>
    </div>
  );
});

/**
 * Apply keeps its hooks above the sign-in gate, so it re-renders on every
 * keystroke. The page reaches PageWrapper through this context instead of as
 * its children, and PageWrapper renders from one constant element, so a
 * keystroke re-renders the form and not the page frame and breadcrumbs.
 */
const PageContent = createContext<ReactNode>(null);
function PageContentSlot() {
  return useContext(PageContent);
}
const PAGE_FRAME = (
  <PageWrapper>
    <PageContentSlot />
  </PageWrapper>
);

const FormNav = memo(function FormNav({
  reviewAll,
  currentStep,
  totalSteps,
  isLoading,
  isSending,
  isLocked,
  isSentEdit,
  onBack,
  onSaveDraft,
  onNext,
  onSubmit,
}: {
  reviewAll: boolean;
  currentStep: number;
  totalSteps: number;
  isLoading: boolean;
  /** The application itself is on its way. Any other save is only a draft. */
  isSending: boolean;
  isLocked: boolean;
  isSentEdit: boolean;
  onBack: () => void;
  onSaveDraft: () => void;
  onNext: () => void;
  onSubmit: () => void;
}) {
  return (
    <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4 mt-8 pt-6 border-t">
      {!reviewAll && (
      <Button
        variant="outline"
        onClick={onBack}
        disabled={currentStep === 1 || isLoading}
        className="border-[#1a472a]/40 text-[#1a472a] hover:bg-[#1a472a]/10 w-full sm:w-auto"
      >
        <ArrowLeft className="w-4 h-4 mr-2" />
        Back
      </Button>
      )}

      {/* Back, then Save and Next: page order on phones too, so Tab follows the eye. */}
      <div className="flex flex-col sm:flex-row gap-2 sm:gap-3">
        {!isSentEdit && (
        <Button
          variant="outline"
          onClick={onSaveDraft}
          disabled={isLoading || isLocked}
          className="border-[#7dd87d] text-[#4a7c59] w-full sm:w-auto"
        >
          <Save className="w-4 h-4 mr-2" />
          Save Draft
        </Button>
        )}

        {!reviewAll && currentStep < totalSteps ? (
          <Button
            onClick={onNext}
            disabled={isLoading}
            className="bg-[#7dd87d] hover:bg-[#9de89d] text-[#1a472a] w-full sm:w-auto"
          >
            {isLoading ? (
              <>
                <Loader2 className="w-4 h-4 mr-2 animate-spin" aria-hidden="true" />
                Saving
              </>
            ) : (
              <>
                Next
                <ArrowRight className="w-4 h-4 ml-2" />
              </>
            )}
          </Button>
        ) : (
          <Button
            onClick={onSubmit}
            disabled={isLoading || isLocked}
            className="bg-gradient-to-r from-[#ffd700] to-[#7dd87d] hover:from-[#ffed4e] hover:to-[#9de89d] text-[#1a472a] w-full sm:w-auto"
          >
            {isLoading ? (
              <>
                <Loader2 className="w-4 h-4 mr-2 animate-spin" aria-hidden="true" />
                {isSending ? "Sending" : "Saving"}
              </>
            ) : (
              <>
                {isSentEdit ? "Save changes" : "Submit Application"}
                <CheckCircle2 className="w-4 h-4 ml-2" />
              </>
            )}
          </Button>
        )}
      </div>
      <DataProtectionBadge compact className="mt-3 justify-center text-[#1a472a]/80" />
    </div>
  );
});

export default function Apply() {
  const { user, loading: authLoading } = useAuth();
  const calls = useSeasonCalls();
  const [, navigate] = useLocation();
  const [currentStep, setCurrentStep] = useState(1);
  const [formData, setFormData] = useState<FormData>(INITIAL_FORM_DATA);
  /** What the server has of it, and what was changed here since. */
  const kept = useKeptAnswers(formData, setFormData);
  /** What was written or chosen here. What the profile fills in is no draft, and no answer. */
  const typed = useRef(new Set<string>());
  /** This browser's copy, as the page found it: words from an earlier visit. */
  const restored = useRef<ApplyCopy | null>(null);
  const [draftRestored, setDraftRestored] = useState(false);
  // Clear & start over wiped the whole application in one press. It still
  // clears at once, and Undo in the note that follows puts it all back.
  const clearAndStartOver = () => {
    const before = formData;
    // Cleared by them, so every empty field is an answer now, on the server too.
    FIELDS().forEach((key) => typed.current.add(key));
    setFormData(INITIAL_FORM_DATA);
    setDraftRestored(false);
    toast("Cleared. Your application starts over.", {
      action: {
        label: "Undo",
        onClick: () => {
          setFormData(before);
          setDraftRestored(true);
        },
      },
      duration: 10_000,
    });
  };
  const [applicationId, setApplicationId] = useState<number | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [showOptionalStep1, setShowOptionalStep1] = useState(false);
  const [showOptionalStep2, setShowOptionalStep2] = useState(false);

  // Chat-first: the Gardener leads, the classic wizard is the review surface.
  // "talk" is the default; "form" is either the full review (reviewAll) after
  // the conversation, or the classic 5-step wizard for people who prefer typing.
  const [mode, setMode] = useState<"talk" | "form">("talk");
  const [reviewAll, setReviewAll] = useState(false);
  const [fromGardener, setFromGardener] = useState(false);
  const [transcript, setTranscript] = useState<CompanionTurn[]>([]);
  const talkNow = useRef(transcript);
  talkNow.current = transcript;
  /** Status of a pre-existing application (the server returns it instead of
   *  creating a duplicate). Pauses autosave for anything already submitted. */
  const [existingAppStatus, setExistingAppStatus] = useState<string | null>(null);
  const [existingAppName, setExistingAppName] = useState<string>("");
  const [saveNote, setSaveNote] = useState<string | null>(null);
  const isLocked = !!existingAppStatus && LOCKED_STATUSES.includes(existingAppStatus);
  const isSentEdit = !!existingAppStatus && SENT_STATUSES.includes(existingAppStatus);

  // The saved application on the server is the record, so a draft started on
  // another device (or before the browser copy was cleared) opens where the
  // applicant left it. One application per account; ?id= comes from the
  // profile's Submissions tab and opens the review form directly.
  const myApps = useSavedRow(trpc.applications.myApplications.useQuery(undefined, { ...readNow, enabled: !!user }));
  const myAppsRead = myApps.data !== undefined;
  // The dates are one line for somebody who comes back to an application, and
  // open for somebody new. Decided once a visit: decided again after the first
  // autosave, they folded away under the fingers of whoever was filling this in.
  const [cameBack, setCameBack] = useState<boolean | null>(null);
  if (cameBack === null && user && myApps.data) setCameBack(myApps.data.length > 0 || loadCopy(user.id) !== null);
  /** The conversations before this one, from the saved application, and what the server was last given of all of them. */
  const earlierTalk = useRef<CompanionTurn[]>([]);
  const talkSaved = useRef<string | null>(null);
  const hydratedRef = useRef(false);
  useEffect(() => {
    if (!user || !myApps.data) return;
    if (hydratedRef.current) {
      // Read again, when somebody comes back to this tab. What another device
      // has written meanwhile fills every field that wasn't touched here.
      const again = myApps.data.find((a: any) => a.id === applicationId);
      if (!again || !kept.another(formDataFromApplication(again), rowTime(again))) return;
      setExistingAppStatus(again.status);
      setExistingAppName(again.projectName);
      if (again.companionTranscript && again.companionTranscript !== talkSaved.current) {
        const mine = new Set(talkNow.current.map((turn) => JSON.stringify([turn.role, turn.content])));
        earlierTalk.current = talkOf(again).filter((turn) => !mine.has(JSON.stringify([turn.role, turn.content])));
        talkSaved.current = null;
      }
      return;
    }
    hydratedRef.current = true;
    const copy = restored.current = loadCopy(user.id);
    const requestedId = Number(new URLSearchParams(window.location.search).get("id"));
    const app = myApps.data.find((a: any) => a.id === requestedId) ?? myApps.data[0];
    if (!app) {
      kept.start(INITIAL_FORM_DATA, 0);
      if (copy) {
        setFormData((here) => mergeDrafts(here, { ...copy, seen: 0 }, 0));
        setDraftRestored(true);
      }
      return;
    }
    setApplicationId(app.id);
    setExistingAppStatus(app.status);
    setExistingAppName(app.projectName);
    const row = formDataFromApplication(app);
    kept.start(row, rowTime(app));
    earlierTalk.current = talkOf(app);
    if (LOCKED_STATUSES.includes(app.status)) { setFormData(row); return; }
    setFormData(mergeDrafts(row, copy, rowTime(app)));
    setDraftRestored(true);
    if (requestedId === app.id) {
      setReviewAll(true);
      setMode("form");
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [myApps.data, user]);

  // If the companion is not aboard (no LLM configured), fall back to the form.
  const companionFlags = trpc.companion.flags.useQuery(undefined, { staleTime: 60_000 });
  useEffect(() => {
    if (companionFlags.data && !companionFlags.data.companion) setMode("form");
  }, [companionFlags.data]);

  // Fetch the user's extended profile for pre-fill
  const { data: userProfile } = trpc.userProfiles.getMe.useQuery(undefined, {
    enabled: !!user,
  });

  // Pre-fill form from profile on first load (only if no draft was restored)
  useEffect(() => {
    if (!userProfile || draftRestored) return;
    setFormData(prev => ({
      ...prev,
      location: prev.location || userProfile.location || '',
      projectName: prev.projectName || userProfile.projectName || '',
    }));
  }, [userProfile]);

  /** The words that aren't on the server yet, kept in this browser. None left, no copy. */
  const keepCopy = usePersistFn(() => {
    if (!user) return;
    const written = new Set([...typed.current, ...(restored.current?.unsaved ?? Object.keys(restored.current?.answers ?? {}))]);
    const unsaved = Object.keys(kept.unsaved()).filter((key) => written.has(key));
    if (unsaved.length) writeApplyCopy(user.id, kept.now(), unsaved, kept.at());
    else dropApplyCopy();
  });
  const lsTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!typed.current.size) return;
    if (lsTimerRef.current) clearTimeout(lsTimerRef.current);
    lsTimerRef.current = setTimeout(keepCopy, 800);
    return () => { if (lsTimerRef.current) clearTimeout(lsTimerRef.current); };
  }, [formData, keepCopy]);

  const utils = trpc.useUtils();
  const createMutation = trpc.applications.create.useMutation(quietly);
  const updateMutation = trpc.applications.update.useMutation(quietly);
  const submitMutation = trpc.applications.submit.useMutation(quietly);

  const totalSteps = APPLY_STEPS.length;

  const updateField: UpdateField = useCallback((field, value) => {
    typed.current.add(field);
    setFormData(prev => ({ ...prev, [field]: value }));
  }, []);

  /** The application being made. Two saves at once make one. */
  const started = useRef<Promise<number> | null>(null);

  // Always the latest: a timer or a moved page ran an older one, without the id.
  const saveDraft = usePersistFn(async () => {
    // Whatever starts it: the talk, a button, or moving on to the review.
    if (!myAppsRead) throw new Error("The saved application hasn't been read.");
    // A new draft carries only these three fields. Everything else typed so far
    // is saved right after, not on the next save.
    const id = applicationId ?? await (started.current ??= createMutation.mutateAsync({
      projectName: formData.projectName || "Untitled Project",
      projectType: formData.projectType || "early_stage",
      location: formData.location || "TBD",
    }).then((made) => {
      setApplicationId(made.id);
      kept.start(formDataFromApplication(made), rowTime(made));
      earlierTalk.current = talkOf(made);
      // An application from another device, made since this page opened. Written
      // over it, this page would replace it, so the two come together here and
      // the next press saves. One with nothing in it is this page's own: made a
      // moment ago, and its answer was lost on the way.
      if (!justMade(made)) {
        setExistingAppStatus(made.status);
        setExistingAppName(made.projectName);
        if (LOCKED_STATUSES.includes(made.status)) throw new CameTogether(made.status);
        // Words from an earlier visit, kept in this browser, were written here too.
        const copy = restored.current;
        const writtenHere = new Set([...typed.current, ...(copy ? copy.unsaved ?? Object.keys(copy.answers) : [])]);
        const together = takeIn(formDataFromApplication(made), kept.now(), writtenHere);
        setFormData(together.form);
        throw new CameTogether(made.status, together);
      }
      analytics.applyStarted();
      return made.id;
    }).catch((failure) => { started.current = null; throw failure; }));
    // Only what was changed here, and again when something was written while
    // that was on its way: without a signal that can be a long time.
    for (let round = 0; round < 3; round++) {
      const answers = kept.unsaved();
      // The reviewers read how somebody talked about the project, and not just
      // the fields. A new conversation goes behind the ones before.
      const talk = talkNow.current.some((turn) => turn.role === "user") ? talkForServer(earlierTalk.current, talkNow.current) : talkSaved.current;
      const talkedMore = talk !== null && talk !== talkSaved.current;
      if (!Object.keys(answers).length && !talkedMore) break;
      const saved = await updateMutation.mutateAsync({
        id,
        data: { ...forServer(answers), ...(talkedMore ? { companionTranscript: talk } : {}) } as Parameters<typeof updateMutation.mutateAsync>[0]["data"],
      });
      kept.saved(answers, rowTime(saved));
      talkSaved.current = talk;
      keepCopy();
    }
    // Refresh the profile's Submissions list and /apply/status.
    void utils.applications.invalidate();
    return id;
  });

  // ── The Gardener (chat-first application) ──────────────────────────────────

  /** Values the conversation already holds, so the Gardener never re-asks. */
  const companionCollected = useMemo(() => {
    const out: Record<string, string> = {};
    for (const key of GARDENER_FIELD_KEYS) {
      const v = formData[key];
      if (typeof v === "string" && v.trim()) out[key] = v;
      else if (typeof v === "number" && v > 0) out[key] = String(v);
    }
    return out;
  }, [formData]);

  const gardenerFilledCount = GARDENER_REQUIRED.filter(({ key }) => {
    const v = formData[key];
    return typeof v === "string" ? v.trim() !== "" : typeof v === "number" && v > 0;
  }).length;

  /** Map a value the Gardener heard into typed form state. Defense in depth:
   *  enums are normalized, numbers parsed, unknown keys ignored. */
  const handleGardenerField = useCallback((key: string, value: string) => {
    const v = value.trim();
    if (!v) return;
    switch (key) {
      case "projectType": {
        const low = v.toLowerCase();
        if (low.includes("mature")) updateField("projectType", "mature");
        else if (low.includes("early")) updateField("projectType", "early_stage");
        return;
      }
      case "landStatus": {
        const low = v.toLowerCase();
        const match = (["owned", "leased", "committed", "seeking"] as const).find((s) => low.includes(s.slice(0, 4)));
        if (match) updateField("landStatus", match);
        return;
      }
      case "teamSize": {
        const n = parseInt(v, 10);
        if (Number.isFinite(n) && n > 0) updateField("teamSize", n);
        return;
      }
      case "projectSizeHectares": {
        const n = parseFloat(v);
        if (Number.isFinite(n) && n > 0) updateField("projectSizeHectares", n);
        return;
      }
      default: {
        if ((GARDENER_FIELD_KEYS as string[]).includes(key)) updateField(key as keyof FormData, v);
      }
    }
  }, [updateField]);

  /** Move from the conversation to the full review (all sections on one page). */
  const [movedOn, setMovedOn] = useState(0);
  const goToReview = useCallback((viaGardener: boolean) => {
    setFromGardener(viaGardener);
    setReviewAll(true);
    setMode("form");
    setCurrentStep(1);
    window.scrollTo({ top: 0, behavior: "smooth" });
    setMovedOn((times) => times + 1);
  }, []);

  /** A save nobody pressed, always of what is on the page now. */
  const byItself = useRef<"idle" | "saving" | "once more">("idle");
  const saveByItself = usePersistFn(async () => {
    if (byItself.current !== "idle") { byItself.current = "once more"; return; }
    // Never over an application that is already in review or beyond.
    if (!myAppsRead || (existingAppStatus && !["draft", "changes_requested"].includes(existingAppStatus))) return;
    const asked = () => byItself.current;
    do {
      byItself.current = "saving";
      try {
        await saveDraft();
      } catch (failure) {
        // Anything else the next change tries again.
        if (!(failure instanceof CameTogether)) continue;
        toast(failure.message, { id: "apply-together", duration: 60_000 });
        break;
      }
    } while (asked() === "once more");
    byItself.current = "idle";
  });
  // After the page has taken in the Gardener's last answer, which comes with it.
  useEffect(() => { if (movedOn) void saveByItself(); }, [movedOn, saveByItself]);

  // Debounced server autosave while talking, so a closed tab loses nothing.
  const talkSaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (mode !== "talk") return;
    // Wait for the saved application to load, so a draft from another device
    // is merged in before anything here can write over it.
    if (!myAppsRead) return;
    const hasContent = Object.keys(companionCollected).length > 0 || transcript.length > 1;
    if (!hasContent) return;
    if (talkSaveTimer.current) clearTimeout(talkSaveTimer.current);
    talkSaveTimer.current = setTimeout(() => void saveByItself(), 3000);
    return () => { if (talkSaveTimer.current) clearTimeout(talkSaveTimer.current); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [companionCollected, transcript, mode, myAppsRead]);

  const handleNext = async () => {
    setSubmitError(null);
    try {
      if (!isLocked) await saveDraft();
    } catch (err: any) {
      // Next saves first. Without a word here a weak signal looked like a dead button.
      setSubmitError(err?.data ? notSaved(err) : "Your answers couldn't be saved just now. They are still here, so please try again.");
      return;
    }
    if (currentStep < totalSteps) {
      analytics.applyStepAdvanced(currentStep + 1);
      setCurrentStep(currentStep + 1);
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  const handleBack = () => {
    if (currentStep > 1) {
      setCurrentStep(currentStep - 1);
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  const [sending, setSending] = useState(false);
  const handleSubmit = async () => {
    setSubmitError(null);
    setSending(true);
    try {
      const id = await saveDraft();
      await submitMutation.mutateAsync({ id });
      // Or the next page still calls it a draft for a minute.
      void utils.applications.myApplications.invalidate();
      analytics.applyFormSubmitted();
      // Every box stays open while it goes, and without a signal for long. What
      // was written after the press goes with it.
      if (Object.keys(kept.unsaved()).length) {
        try {
          await saveDraft();
        } catch {
          setExistingAppStatus("submitted");
          setSubmitError("Your application is sent. The last things you wrote aren't in it yet, so press Save changes.");
          return;
        }
      }
      keepCopy();
      navigate("/apply/success");
    } catch (err: any) {
      // It stands right above the button they pressed, so the page stays there.
      setSubmitError(notSaved(err));
    } finally {
      setSending(false);
    }
  };

  /** The Save button: says it saved, and where to find the draft again. */
  const handleSaveDraft = async () => {
    setSubmitError(null);
    setSaveNote(null);
    try {
      await saveDraft();
      setSaveNote(isSentEdit
        ? "Changes saved."
        : "Draft saved. Find it any time in your profile, under Submissions.");
    } catch (err: any) {
      setSubmitError(notSaved(err));
    }
  };

  /** An application already sent: save the edits and go back to the profile. */
  const handleSaveChanges = async () => {
    setSubmitError(null);
    try {
      await saveDraft();
      keepCopy();
      navigate("/profile?tab=submissions");
    } catch (err: any) {
      setSubmitError(notSaved(err));
    }
  };

  // Stable versions for the memoized pieces; each runs the latest handler.
  const onBack = usePersistFn(handleBack);
  const onNext = usePersistFn(handleNext);
  const onSaveDraft = usePersistFn(handleSaveDraft);
  const onSubmit = usePersistFn(() => (isSentEdit ? handleSaveChanges() : handleSubmit()));
  const toggleOptionalStep1 = usePersistFn(() => setShowOptionalStep1(!showOptionalStep1));
  const toggleOptionalStep2 = usePersistFn(() => setShowOptionalStep2(!showOptionalStep2));
  const setDocuments = useCallback((files: UploadedFile[]) => updateField("documents", files), [updateField]);
  const setNeedsText = useCallback((v: string) => updateField("needsText", v), [updateField]);
  const setOffersText = useCallback((v: string) => updateField("offersText", v), [updateField]);

  if (user && myApps.failed) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f0ebe3]">
        <ApplyHead />
        <BackButton />
        <DidNotLoad query={myApps}>Your application didn't load. What you have written is safe.</DidNotLoad>
      </div>
    );
  }

  // No form before the saved application has been read: what stands at the top
  // and every answer come from it, and this page saves by itself.
  if (authLoading || (user && !myAppsRead)) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#0d2818]">
        <ApplyHead />
        <BackButton />
        <Loader2 className="w-8 h-8 animate-spin text-[#7dd87d]" />
      </div>
    );
  }

  if (!user) {
    return (
      <>
        <ApplyHead />
        <ApplySignedOut
          steps={APPLY_STEPS}
          requiredCount={GARDENER_REQUIRED.length}
          // Straight into the OAuth flow, which handles both new and returning users.
          onSignIn={() => {
            const returnTo = window.location.pathname + window.location.search;
            sessionStorage.setItem("returnTo", returnTo);
            window.location.href = getLoginUrl(returnTo);
          }}
        />
      </>
    );
  }

  const isLoading = createMutation.isPending || updateMutation.isPending || submitMutation.isPending;

  const page = (
    <div className="min-h-screen bg-[#f0ebe3] py-12">
      <StillBannerDisplay bannerKey="apply-banner" />
      <div className="container max-w-4xl min-w-0">
        {/* Header */}
        <div className="text-center mb-8">
          <h1 className="text-4xl font-bold text-[#1a472a] mb-2">
            {APPLY_BUTTON_LABEL}
          </h1>
          <p className="text-[#1a472a]">
            Join the ReGen Civics Alliance
          </p>
        </div>

        <StillApplicationsNotice tone="light" showLink={false} folded={!!cameBack} className={cameBack ? "mb-4" : "mb-8"} />

        {/* Chat-first: the Gardener leads the application. */}
        {mode === "talk" && (
          <Card className="p-6 sm:p-8 bg-white apply-form-dark mb-8">
            {draftRestored && (
              <div className="mb-4 flex items-center justify-between gap-3 rounded-lg border border-[#4a7c59]/30 bg-[#f0f7f0] px-4 py-3 text-sm text-[#1a472a]">
                <span>Draft restored from your last session. The Gardener can pick up where you left off.</span>
                <button
                  type="button"
                  className="min-h-6 shrink-0 text-xs underline underline-offset-2 hover:no-underline pointer-coarse:min-h-11"
                  onClick={clearAndStartOver}
                >
                  Clear &amp; start over
                </button>
              </div>
            )}

            {existingAppStatus && !["draft", "changes_requested"].includes(existingAppStatus) && (
              <div className="mb-4 rounded-lg border border-amber-500/40 bg-amber-50 px-4 py-3 text-sm text-[#7a5a00]">
                You already have a submitted application, so nothing here saves automatically.{" "}
                <Link href="/apply/status" className="underline">Check your application status</Link>.
              </div>
            )}

            <FormCompanion
              formId="land-application"
              context={gardenerContext(APPLICATIONS, calls)}
              collected={companionCollected}
              onField={handleGardenerField}
              onTranscript={setTranscript}
              onReadyForReview={() => goToReview(true)}
            />

            {/* Live progress: what she has written down so far. */}
            <div className="mt-2">
              <div className="flex items-center justify-between mb-2">
                <p className="text-sm font-semibold text-[#1a472a]">What she's written down</p>
                <span className="text-xs text-[#1a472a]/75">{gardenerFilledCount} of {GARDENER_REQUIRED.length}</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {GARDENER_REQUIRED.map(({ key, label }) => {
                  const v = formData[key];
                  const filled = typeof v === "string" ? v.trim() !== "" : typeof v === "number" && v > 0;
                  return (
                    <span
                      key={key}
                      className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs ${
                        filled
                          ? "border-[#7dd87d] bg-[#7dd87d]/15 text-[#1a472a]"
                          : "border-[#1a472a]/15 text-[#1a472a]/75"
                      }`}
                    >
                      {filled && <CheckCircle2 className="w-3 h-3 text-[#4a7c59]" />}
                      {label}
                    </span>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 mt-6 pt-5 border-t border-[#1a472a]/10">
              <Button
                onClick={() => goToReview(gardenerFilledCount > 0)}
                className="bg-[#7dd87d] hover:bg-[#9de89d] text-[#1a472a] font-semibold"
              >
                Review and submit
                <ArrowRight className="w-4 h-4 ml-2" />
              </Button>
              <button
                type="button"
                onClick={() => { setReviewAll(false); setFromGardener(false); setMode("form"); }}
                className="text-sm text-[#4a7c59] underline underline-offset-2 hover:text-[#1a472a]"
              >
                I'd rather fill out the form myself
              </button>
            </div>
          </Card>
        )}

        {/* Arrived from the conversation: one green banner, then the review. */}
        {mode === "form" && fromGardener && (
          <div className="mb-6 rounded-lg border-2 border-[#7dd87d]/60 bg-[#f0f7f0] px-4 py-3 text-sm text-[#1a472a]">
            The Gardener wrote this down with you. Look everything over, fix anything she misheard,
            add the map pin or documents if you have them, then submit.
          </div>
        )}

        {/* Reopener back to the conversation. */}
        {mode === "form" && companionFlags.data?.companion !== false && (
          <div className="mb-4">
            <button
              type="button"
              onClick={() => setMode("talk")}
              className="text-sm text-[#4a7c59] underline underline-offset-2 hover:text-[#1a472a]"
            >
              Talk it out with the Gardener instead
            </button>
          </div>
        )}

        {/* Step progress bar (classic wizard only; review shows everything). */}
        {mode === "form" && !reviewAll && (
        <div className="mb-8">
          <div className="flex items-center justify-between mb-2">
            <span className="text-sm text-[#1a472a]/80">Step {currentStep} of {totalSteps}</span>
            <span className="text-sm font-medium text-[#1a472a]">{APPLY_STEPS[currentStep - 1].title}</span>
          </div>
          <div className="w-full bg-[#e8e4de] rounded-full h-1.5">
            <div
              className="bg-[#7dd87d] h-1.5 rounded-full transition-all duration-500"
              style={{ width: `${(currentStep / totalSteps) * 100}%` }}
            />
          </div>
        </div>
        )}

        {mode === "form" && reviewAll && (
          <div className="mb-6">
            <h2 className="text-xl font-bold text-[#1a472a]">Review your application</h2>
            <p className="text-sm text-[#1a472a]/80">Every section is on this one page. Edit anything, then submit at the bottom.</p>
          </div>
        )}

        {/* Form Steps. apply-form-dark scopes the shared Label/Input/Select
            tokens (tuned for dark surfaces) back to the forest palette so
            labels, headings, field text, and placeholders render dark enough
            to read on the parchment Card background. */}
        {mode === "form" && (
        <Card className="p-8 bg-white apply-form-dark">
          {isLocked && (
            <div className="mb-4 rounded-lg border border-amber-500/40 bg-amber-50 px-4 py-3 text-sm text-[#7a5a00]">
              {existingAppName || "Your project"} is already accepted, so this form can't change it.{" "}
              {applicationId && (
                <Link href={projectPathForApplication(applicationId, existingAppName)} className="underline">Open your project page</Link>
              )}
            </div>
          )}
          {isSentEdit && (
            <div className="mb-4 rounded-lg border border-[#4a7c59]/30 bg-[#f0f7f0] px-4 py-3 text-sm text-[#1a472a]">
              You're editing the application you already sent. Press Save changes when you're done and it stays in the review queue.
            </div>
          )}
          {/* Draft restored banner */}
          {draftRestored && !isSentEdit && (
            <div className="mb-4 flex items-center justify-between gap-3 rounded-lg border border-[#4a7c59]/30 bg-[#f0f7f0] px-4 py-3 text-sm text-[#1a472a]">
              <span>Draft restored from your last session.</span>
              <button
                type="button"
                className="min-h-6 shrink-0 text-xs underline underline-offset-2 hover:no-underline pointer-coarse:min-h-11"
                onClick={clearAndStartOver}
              >
                Clear &amp; start over
              </button>
            </div>
          )}

          {/* Step 1: Basic Information */}
          {(reviewAll || currentStep === 1) && (
            <div className="space-y-6">
              <h2 className="text-2xl font-bold text-[#1a472a] mb-4">
                Basic Information
              </h2>

              <div>
                <StillLabel htmlFor="projectName">Project Name *</StillLabel>
                <FieldInput
                  name="projectName"
                  value={formData.projectName}
                  onField={updateField}
                  placeholder="Enter your project name"
                  className="mt-1"
                />
              </div>

              <div>
                <StillLabel htmlFor="projectType">Project Type *</StillLabel>
                <ChoiceSelect
                  name="projectType"
                  value={formData.projectType}
                  onField={updateField}
                  placeholder="Select project type"
                  options={PROJECT_TYPES}
                  triggerClassName="mt-1 w-full"
                />
                <p className="text-sm text-[#1a472a]/80 mt-1">
                  Early stage: Just past land acquisition. Mature: Established and ready for funding.
                </p>
              </div>

              <div>
                <StillLabel htmlFor="location">Location *</StillLabel>
                <FieldInput
                  name="location"
                  value={formData.location}
                  onField={updateField}
                  placeholder="City, Country"
                  className="mt-1"
                />
              </div>

              <OptionalToggle open={showOptionalStep1} onToggle={toggleOptionalStep1} />

              {showOptionalStep1 && (
              <div className="space-y-4 mt-4 pt-4 border-t border-[#1a472a]/10">

              {/* Interactive Map Pin Location - for globe map placement */}
              <div className="bg-[#f0f7f0] p-4 rounded-lg border border-[#4a7c59]/20">
                <PinIntro />
                <PinMap latitude={formData.latitude} longitude={formData.longitude} onField={updateField} />

                {/* Coordinate display + manual entry */}
                <div className="grid grid-cols-2 gap-3 mb-3">
                  <div>
                    <StillLabel htmlFor="latitude" className="text-xs text-[#1a472a]">Latitude</StillLabel>
                    <FieldInput
                      name="latitude"
                      type="number"
                      step="any"
                      value={formData.latitude ?? ""}
                      onField={updateField}
                      parse={toFloatOrNull}
                      placeholder="e.g. 12.4567"
                      className="mt-1"
                    />
                  </div>
                  <div>
                    <StillLabel htmlFor="longitude" className="text-xs text-[#1a472a]">Longitude</StillLabel>
                    <FieldInput
                      name="longitude"
                      type="number"
                      step="any"
                      value={formData.longitude ?? ""}
                      onField={updateField}
                      parse={toFloatOrNull}
                      placeholder="e.g. -85.1234"
                      className="mt-1"
                    />
                  </div>
                </div>
                <div className="mb-3">
                  <StillLabel htmlFor="country" className="text-xs text-[#1a472a]">Country</StillLabel>
                  <FieldInput
                    name="country"
                    value={formData.country}
                    onField={updateField}
                    placeholder="e.g. Costa Rica"
                    className="mt-1"
                  />
                </div>
                <UseMyLocation onField={updateField} />
                <PinnedAt latitude={formData.latitude} longitude={formData.longitude} country={formData.country} />
              </div>

              </div>
              )}

              <div>
                <StillLabel htmlFor="vision">Project Vision *</StillLabel>
                <FieldInput
                  name="vision"
                  multiline
                  value={formData.vision}
                  onField={updateField}
                  placeholder="Describe your project's vision and purpose..."
                  rows={5}
                  className="mt-1"
                />
              </div>
            </div>
          )}

          {/* Step 2: Land & Team */}
          {(reviewAll || currentStep === 2) && (
            <div className="space-y-6">
              <h2 className="text-2xl font-bold text-[#1a472a] mb-4">
                Land & Team
              </h2>

              <div>
                <StillLabel htmlFor="landStatus">Land Status *</StillLabel>
                <ChoiceSelect
                  name="landStatus"
                  value={formData.landStatus}
                  onField={updateField}
                  placeholder="Select land status"
                  options={LAND_STATUSES}
                  triggerClassName="mt-1 w-full"
                />
              </div>

              {/* Project Size with Bidirectional Conversion */}
              <div>
                <StillLabel className="text-base font-semibold text-[#1a472a]">Project Size</StillLabel>
                <p className="text-sm text-[#1a472a]/80 mb-2">Enter in either hectares or acres - the other will auto-calculate.</p>
                <div className="grid grid-cols-2 gap-4 mt-1">
                  <div>
                    <StillLabel htmlFor="projectSizeHectares" className="text-sm">Hectares</StillLabel>
                    <FieldInput
                      name="projectSizeHectares"
                      type="number"
                      min="0"
                      step="0.1"
                      value={formData.projectSizeHectares || ""}
                      onField={updateField}
                      parse={toFloatOrNull}
                      placeholder="e.g., 50"
                      className="mt-1"
                    />
                  </div>
                  <div>
                    <StillLabel htmlFor="projectSizeAcres" className="text-sm">Acres</StillLabel>
                    <FieldInput
                      name="projectSizeHectares"
                      id="projectSizeAcres"
                      type="number"
                      min="0"
                      step="0.1"
                      value={formData.projectSizeHectares ? (formData.projectSizeHectares * 2.471).toFixed(1) : ""}
                      onField={updateField}
                      parse={acresToHectares}
                      placeholder="e.g., 123.5"
                      className="mt-1"
                    />
                  </div>
                </div>
                <p className="text-xs text-[#1a472a]/80 mt-2">
                  1 hectare = 2.471 acres | 1 acre = 0.4047 hectares
                </p>
              </div>

              <OptionalToggle open={showOptionalStep2} onToggle={toggleOptionalStep2} />

              {showOptionalStep2 && (
              <div className="space-y-4 mt-4 pt-4 border-t border-[#1a472a]/10">

              {/* Current Community Size */}
              <div className="border border-[#1a472a]/20 rounded-lg p-4 bg-[#f8f5f0]">
                <StillLabel className="text-base font-semibold text-[#1a472a]">Current Community Size</StillLabel>
                <p className="text-sm text-[#1a472a]/80 mb-3">How many people and households currently live on the project?</p>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <StillLabel htmlFor="currentPeopleCount" className="text-sm">People</StillLabel>
                    <FieldInput
                      name="currentPeopleCount"
                      type="number"
                      min="0"
                      value={formData.currentPeopleCount || ""}
                      onField={updateField}
                      parse={toIntOrNull}
                      placeholder="# of people"
                      className="mt-1"
                    />
                  </div>
                  <div>
                    <StillLabel htmlFor="currentHouseholdCount" className="text-sm">Households</StillLabel>
                    <FieldInput
                      name="currentHouseholdCount"
                      type="number"
                      min="0"
                      value={formData.currentHouseholdCount || ""}
                      onField={updateField}
                      parse={toIntOrNull}
                      placeholder="# of households"
                      className="mt-1"
                    />
                  </div>
                </div>
              </div>

              {/* Intended Full Community Size */}
              <div className="border border-[#1a472a]/20 rounded-lg p-4 bg-[#f8f5f0]">
                <StillLabel className="text-base font-semibold text-[#1a472a]">Intended Full Community Size</StillLabel>
                <p className="text-sm text-[#1a472a]/80 mb-3">What is your target community size at full capacity?</p>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <StillLabel htmlFor="intendedPeopleCount" className="text-sm">People</StillLabel>
                    <FieldInput
                      name="intendedPeopleCount"
                      type="number"
                      min="0"
                      value={formData.intendedPeopleCount || ""}
                      onField={updateField}
                      parse={toIntOrNull}
                      placeholder="# of people"
                      className="mt-1"
                    />
                  </div>
                  <div>
                    <StillLabel htmlFor="intendedHouseholdCount" className="text-sm">Households</StillLabel>
                    <FieldInput
                      name="intendedHouseholdCount"
                      type="number"
                      min="0"
                      value={formData.intendedHouseholdCount || ""}
                      onField={updateField}
                      parse={toIntOrNull}
                      placeholder="# of households"
                      className="mt-1"
                    />
                  </div>
                </div>
              </div>

              {/* Mixed Use Selection */}
              <div>
                <StillLabel className="text-base">Mixed Use (Select all that apply)</StillLabel>
                <p className="text-sm text-[#1a472a]/80 mb-3">What types of land use does your project include?</p>
                <div className="flex flex-wrap gap-3">
                  {MIXED_USES.map((use) => (
                    <button
                      key={use}
                      type="button"
                      onClick={() => {
                        const current = formData.mixedUse || [];
                        if (current.includes(use)) {
                          updateField("mixedUse", current.filter(u => u !== use));
                        } else {
                          updateField("mixedUse", [...current, use]);
                        }
                      }}
                      className={`px-4 py-2 rounded-full border-2 transition-all capitalize ${
                        (formData.mixedUse || []).includes(use)
                          ? "border-[#7dd87d] bg-[#7dd87d]/20 text-[#1a472a]"
                          : "border-[#1a472a]/20 bg-white text-[#1a472a] hover:border-[#7dd87d]/50"
                      }`}
                    >
                      {use}
                    </button>
                  ))}
                </div>
              </div>

              {/* Meeting Frequency */}
              <div className="space-y-2">
                <StillLabel htmlFor="meetingFrequency" className="text-base font-semibold text-[#1a472a]">
                  Meeting Frequency
                </StillLabel>
                <p className="text-sm text-[#1a472a]/80">How often does your core community gather in person?</p>
                <ChoiceSelect
                  name="meetingFrequency"
                  value={formData.meetingFrequency}
                  onField={updateField}
                  placeholder="Select meeting frequency..."
                  options={MEETING_FREQUENCIES}
                  triggerId="meetingFrequency"
                />
              </div>

              </div>
              )}

              <div>
                <StillLabel htmlFor="teamSize">Core Team Size *</StillLabel>
                <FieldInput
                  name="teamSize"
                  type="number"
                  min="1"
                  value={formData.teamSize || ""}
                  placeholder="# of people on the core team"
                  onField={updateField}
                  parse={toTeamSize}
                  className="mt-1"
                />
              </div>

              <div>
                <StillLabel htmlFor="teamDescription">Team Description *</StillLabel>
                <FieldInput
                  name="teamDescription"
                  multiline
                  value={formData.teamDescription}
                  onField={updateField}
                  placeholder="Describe your core team members, their roles, and relevant experience..."
                  rows={5}
                  className="mt-1"
                />
              </div>
            </div>
          )}

          {/* Step 3: Values & Alignment */}
          {(reviewAll || currentStep === 3) && (
            <div className="space-y-6">
              <h2 className="text-2xl font-bold text-[#1a472a] mb-4">
                Values & Alignment
              </h2>

              <div>
                <StillLabel htmlFor="regenerativePractices">Regenerative Practices *</StillLabel>
                <FieldInput
                  name="regenerativePractices"
                  multiline
                  value={formData.regenerativePractices}
                  onField={updateField}
                  placeholder="Describe your regenerative practices and ecological restoration approach..."
                  rows={5}
                  className="mt-1"
                />
              </div>

              <div>
                <StillLabel htmlFor="governanceApproach">Governance Approach *</StillLabel>
                <FieldInput
                  name="governanceApproach"
                  multiline
                  value={formData.governanceApproach}
                  onField={updateField}
                  placeholder="Describe your governance structure and decision-making processes..."
                  rows={5}
                  className="mt-1"
                />
              </div>

              <div>
                <StillLabel htmlFor="communityEngagement">Community Engagement *</StillLabel>
                <FieldInput
                  name="communityEngagement"
                  multiline
                  value={formData.communityEngagement}
                  onField={updateField}
                  placeholder="How does your project engage with and serve the broader community?..."
                  rows={5}
                  className="mt-1"
                />
              </div>

              {/* Dietary Patterns */}
              <DietaryPatterns patterns={formData.dietaryPatterns} onField={updateField} />
            </div>
          )}

          {/* Step 4: Commitment & Resources */}
          {(reviewAll || currentStep === 4) && (
            <div className="space-y-6">
              <h2 className="text-2xl font-bold text-[#1a472a] mb-4">
                Commitment & Resources
              </h2>

              <div>
                <StillLabel htmlFor="timeCommitment">Time Commitment *</StillLabel>
                <FieldInput
                  name="timeCommitment"
                  multiline
                  value={formData.timeCommitment}
                  onField={updateField}
                  placeholder="Describe your team's availability for the season (1 day/week minimum)..."
                  rows={3}
                  className="mt-1"
                />
              </div>

              <p className="text-sm text-[#1a472a]/80">
                If your project is accepted, your two funding answers show on our map, so people can decide if they want to commit to it.
              </p>

              <div>
                <StillLabel htmlFor="currentFunding">Current Funding</StillLabel>
                <FieldInput
                  name="currentFunding"
                  multiline
                  value={formData.currentFunding}
                  onField={updateField}
                  placeholder="Describe any current funding sources or financial resources..."
                  rows={3}
                  className="mt-1"
                />
              </div>

              <div>
                <StillLabel htmlFor="fundingNeeds">Funding Needs *</StillLabel>
                <FieldInput
                  name="fundingNeeds"
                  multiline
                  value={formData.fundingNeeds}
                  onField={updateField}
                  placeholder="What funding or resources do you need to move forward?..."
                  rows={5}
                  className="mt-1"
                />
              </div>
            </div>
          )}

          {/* Step 5: Additional Information */}
          {(reviewAll || currentStep === 5) && (
            <div className="space-y-6">
              <h2 className="text-2xl font-bold text-[#1a472a] mb-4">
                Additional Information
              </h2>

              {/* The library tools the project uses (ADR-73). Saves on its own, outside formData. */}
              <div>
                <StillLabel>Tools your project uses</StillLabel>
                <div className="mt-1"><StillProjectToolsPicker applicationId={applicationId} /></div>
              </div>

              <div>
                <StillLabel htmlFor="websiteUrl">Website URL</StillLabel>
                <FieldInput
                  name="websiteUrl"
                  type="url"
                  value={formData.websiteUrl}
                  onField={updateField}
                  placeholder="https://yourproject.com"
                  className="mt-1"
                />
              </div>

              <div>
                <StillLabel htmlFor="videoUrl">Video URL</StillLabel>
                <FieldInput
                  name="videoUrl"
                  type="url"
                  value={formData.videoUrl}
                  onField={updateField}
                  placeholder="https://youtube.com/..."
                  className="mt-1"
                  aria-describedby="video-hint"
                />
                <p id="video-hint" className="text-sm text-[#1a472a]/80 mt-1">
                  Optional: Share a video introducing your project
                </p>
              </div>

              {/* File Upload Section */}
              <StillFileUpload
                value={formData.documents}
                onChange={setDocuments}
                maxFiles={5}
                maxSizeMB={10}
                accept=".pdf,.jpg,.jpeg,.png,.gif"
                label="Project Documents"
                helperText="Upload supporting documents (pitch deck, photos, plans, etc.)"
              />

              <div>
                <StillLabel htmlFor="additionalNotes">Additional Notes</StillLabel>
                <FieldInput
                  name="additionalNotes"
                  multiline
                  value={formData.additionalNotes}
                  onField={updateField}
                  placeholder="Anything else you'd like us to know?..."
                  rows={5}
                  className="mt-1"
                />
              </div>

              <StillNeedsOffersFields
                needsText={formData.needsText}
                offersText={formData.offersText}
                onNeedsChange={setNeedsText}
                onOffersChange={setOffersText}
                variant="light"
              />

              <div className="bg-[#f0f7f0] border-2 border-[#7dd87d]/50 rounded-lg p-4">
                <p className="text-[#1a472a] font-medium mb-2">
                  Ready to submit?
                </p>
                <p className="text-[#1a472a] text-sm safe-prose">
                  By submitting this application, you agree that, if picked, you'll participate in ReGen Civics next Season and commit to the time requirements (1 day / week) outlined in the program. Or, let us know ASAP if you're not going to be able to participate, so we can offer to another project if you were to be selected.
                </p>
                <p className="text-[#1a472a] text-sm safe-prose mt-2">
                  {WHO_SEES_AN_APPLICATION}
                </p>
              </div>
            </div>
          )}

          {/* Submit error summary */}
          {submitError && (
            <div role="alert" className="mt-6 rounded-lg border border-red-700/50 bg-red-50 p-3 text-sm text-red-900">
              {submitError}
            </div>
          )}

          {saveNote && !submitError && (
            <p className="mt-6 text-sm text-[#4a7c59]" role="status">{saveNote}</p>
          )}

          {/* Navigation Buttons - Mobile Optimized */}
          <FormNav
            reviewAll={reviewAll}
            currentStep={currentStep}
            totalSteps={totalSteps}
            isLoading={isLoading}
            isSending={sending}
            isLocked={isLocked}
            isSentEdit={isSentEdit}
            onBack={onBack}
            onSaveDraft={onSaveDraft}
            onNext={onNext}
            onSubmit={onSubmit}
          />
        </Card>
        )}
      </div>
    </div>
  );

  return <PageContent.Provider value={page}>{PAGE_FRAME}</PageContent.Provider>;
}

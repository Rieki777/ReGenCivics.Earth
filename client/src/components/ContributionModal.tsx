import { useState, useEffect, useRef } from "react";
import { Link } from "wouter";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";
import type { CapitalType, NeedKind } from "@shared/crowdpoolingTaxonomy";
import { MAX_OFFER_HOURS, isHoursNeed, roleFillState, scaleRoleValue } from "@shared/roleCapacity";
import { dayBefore, isThingKind, localToday, modesFor, needVerb, sheetCopy, toDay, todayUtc, type NeedVerb } from "@shared/crowdpoolNeedAction";
import {
  FOLLOW,
  GIVE_LEND,
  LINK,
  LOAN_RISK_LINE,
  OFFER_FORM,
  OFFER_TYPES,
  RECEIPT,
  TOKEN_HELD_LINE,
  TOKEN_LINE,
  TOKEN_PRACTICE_LINE,
} from "@shared/crowdpoolCopy";
import { useAuth } from "@/_core/hooks/useAuth";
import { AuthDialog } from "@/components/AuthDialog";
import { FollowControl } from "@/components/crowdpool/FollowControl";
import { useReturnFocus } from "@/hooks/useReturnFocus";
import { useUnsentWork } from "@/hooks/useUnsentWork";
import { getReferralData } from "@/components/SharePrompt";
import {
  Leaf,
  Wrench,
  UserCheck,
  Package,
  BookOpen,
  Loader2,
  CheckCircle2,
  CalendarPlus,
  Share2,
  UserPlus,
  Link2,
  Copy
} from "lucide-react";

/** A campaign need passed in when the contributor picks Apply, Offer or Sign up on a need. */
export interface ContributionNeed {
  id: number;
  kind: NeedKind | string;
  capitalType?: CapitalType | string | null;
  title: string;
  quantityWanted: number;
  quantityClaimed: number;
  quantityDelivered: number;
  estimatedValue: number;
  /**
   * 'hours_per_week' on a role measured in hours a week: quantityWanted,
   * quantityClaimed and quantityDelivered are then hours needed, accepted
   * and delivered. Missing or 'count' means slots, as before.
   */
  capacityUnit?: string | null;
  hoursPerWeek?: number | null;
  shiftStartsAt?: string | Date | null;
  shiftEndsAt?: string | Date | null;
  loanWindowStart?: string | Date | null;
  loanWindowEnd?: string | Date | null;
  /** Which ways a thing may come (shared/crowdpoolNeedAction.ts modesFor). */
  acceptsGift?: number | boolean | null;
  acceptsLoan?: number | boolean | null;
  /** When the project needs it, 'YYYY-MM-DD'. */
  neededFrom?: string | null;
  neededUntil?: string | null;
  workMode?: string | null;
}

interface ContributionModalProps {
  isOpen: boolean;
  onClose: () => void;
  campaignId: number;
  campaignTitle: string;
  currency?: string;
  /**
   * Called once the server takes the sheet. `practice` is true on an example
   * campaign: nothing was written, so callers should not refetch or thank.
   */
  onSuccess?: (result: { practice: boolean }) => void;
  /** When set, the type picker is skipped and the form is preloaded from this need. */
  need?: ContributionNeed;
  /**
   * Section id on this page to open after someone makes their account from
   * the thank-you step, for example "your-contributions" on a project page.
   * The email sign-in link and Google both land there.
   */
  afterSignUpAnchor?: string;
  /** The project's name, for the token line and "Follow {project}". Falls back to the campaign title. */
  projectName?: string;
  /** The campaign's completion rule (progressLines(...).completion), shown on the receipt. */
  completionLine?: string | null;
  /** The need's own link on the project page, for "Share this need". */
  sharePath?: string;
  /** An example campaign: the token line is the practice line. */
  isExample?: boolean;
  /**
   * The project page key, for Follow on the receipt (FollowControl, build
   * spec 2026-09-27, section 12.5). Without it the real receipt offers no Follow.
   */
  projectKey?: string;
  /** Whether the signed-in viewer already follows the project (projects.getPublic viewer.followsProject). */
  followsProject?: boolean;
}

/** This page with its hash swapped for `anchor`, as a same-site path. */
function pathWithAnchor(anchor: string): string | undefined {
  if (typeof window === "undefined") return undefined;
  return `${window.location.pathname}${window.location.search}#${anchor}`;
}

type ContributionType = 'land' | 'equipment' | 'role' | 'resource' | 'knowledge';

/** The freeform type picker (spec 10.4). Money is never offered here: it goes through the project's routes. */
const contributionTypes = [
  { value: 'land', label: OFFER_TYPES.land, icon: Leaf, color: 'text-green-700' },
  { value: 'equipment', label: OFFER_TYPES.equipment, icon: Wrench, color: 'text-orange-700' },
  { value: 'role', label: OFFER_TYPES.role, icon: UserCheck, color: 'text-blue-700' },
  { value: 'resource', label: OFFER_TYPES.resource, icon: Package, color: 'text-purple-700' },
  { value: 'knowledge', label: OFFER_TYPES.knowledge, icon: BookOpen, color: 'text-indigo-700' },
] as const;

const KIND_LABELS: Record<string, string> = {
  item: 'Item',
  role: 'Role',
  shift: 'Shift',
  loan: 'Loan',
  knowledge: 'Knowledge',
};

/** Maps a need kind to the contribution type the server records. */
const TYPE_FOR_KIND: Record<string, ContributionType> = {
  item: 'resource',
  role: 'role',
  shift: 'role',
  loan: 'equipment',
  knowledge: 'knowledge',
};

/** Per-slot value of a need, so quantity offers scale proportionally. */
function perUnitValue(need: ContributionNeed): number {
  if (need.quantityWanted > 1 && need.estimatedValue > 0) {
    return Math.round(need.estimatedValue / need.quantityWanted);
  }
  return need.estimatedValue;
}

/** A whole number of hours from 1 to 168, or null. */
export function parseOfferHours(raw: string): number | null {
  const t = raw.trim();
  if (!/^[0-9]+$/.test(t)) return null;
  const n = parseInt(t, 10);
  if (!Number.isInteger(n) || n < 1 || n > MAX_OFFER_HOURS) return null;
  return n;
}

function fillForNeed(need: ContributionNeed) {
  return roleFillState({
    kind: String(need.kind),
    capacityUnit: need.capacityUnit ?? null,
    quantityWanted: need.quantityWanted || 0,
    quantityClaimed: need.quantityClaimed || 0,
    quantityDelivered: need.quantityDelivered || 0,
    estimatedValue: need.estimatedValue || 0,
  });
}

/**
 * The server's value for an offer of `hours` on an hours need. The server
 * sets every need-attached value itself; this is only what the sheet sends
 * along, and it is never shown (no price in front of a person's time).
 */
export function offerValue(need: ContributionNeed, hours: number): number {
  const needed = need.quantityWanted || 0;
  return scaleRoleValue(need.estimatedValue || 0, needed, Math.min(hours, needed));
}

/** The sheet's fields that can carry a message of their own. */
export type OfferField = 'name' | 'email' | 'mode' | 'from' | 'until' | 'title' | 'hours' | 'months' | 'value';
export type OfferFieldErrors = Partial<Record<OfferField, string>>;

/** The fields in the order they sit on the sheet: the first with a message is scrolled to and focused. */
export const FIELD_ORDER: readonly OfferField[] = ['name', 'email', 'mode', 'from', 'until', 'title', 'hours', 'months', 'value'];

/**
 * The element each field focuses. Hours is either input: the hours-a-week
 * offer on an hours need, or Hours/Week on a role or shift.
 */
const FIELD_ELEMENT_IDS: Record<OfferField, readonly string[]> = {
  name: ['name'],
  email: ['email'],
  mode: ['offer-mode-give'],
  from: ['lendFrom'],
  until: ['lendUntil'],
  title: ['title'],
  hours: ['offerHours', 'hours'],
  months: ['duration'],
  value: ['value'],
};

/**
 * The lend fields checked the way the server checks them (campaigns.ts
 * checkGiveOrLend), so a person sees each problem on the field it belongs
 * to. `today` is the person's own day (localToday). That is never earlier
 * than the server's earliest day (the day before today in UTC), so a date
 * the sheet lets through is never refused as past. Empty when fine.
 */
export function lendDateErrors(a: { until: string; from: string; neededFrom?: string | null; today?: string }): { from?: string; until?: string } {
  const today = a.today ?? localToday();
  const until = a.until.trim();
  const from = a.from.trim();
  const neededFrom = toDay(a.neededFrom ?? null);
  const errors: { from?: string; until?: string } = {};
  if (from && from < today) errors.from = GIVE_LEND.pastDate;
  if (!until) errors.until = GIVE_LEND.missingUntil;
  else if (until < today) errors.until = GIVE_LEND.pastDate;
  else if (from && until < from) errors.until = GIVE_LEND.untilBeforeFrom;
  else if (neededFrom && until < neededFrom) errors.until = GIVE_LEND.untilBeforeNeed;
  return errors;
}

/**
 * The address check submitContribution makes: its contributorEmail is
 * z.string().email(), and this is zod's own email pattern, copied so the
 * sheet does not ship zod. A looser check let "sam@mail.c" past the field
 * and the server's refusal came back as raw text above Send.
 * ContributionModal.test.tsx pins it to z.regexes.email.
 */
export const OFFER_EMAIL_PATTERN = /^(?:[A-Za-z0-9_'+\-]+\.)*[A-Za-z0-9_'+\-]*[A-Za-z0-9_+-]@(?:[A-Za-z0-9][A-Za-z0-9\-]*\.)+[A-Za-z]{2,}$/;

/** True when the server will take this address. */
export function isOfferEmail(value: string): boolean {
  return OFFER_EMAIL_PATTERN.test(value.trim());
}

/** The most submitContribution takes for estimatedValue (z.number().max). */
export const MAX_OFFER_VALUE = 10_000_000;

/** submitContribution's input fields that the sheet shows, by the sheet's name. */
const INPUT_FIELDS: Record<string, { field: OfferField; message: string }> = {
  contributorEmail: { field: 'email', message: OFFER_FORM.emailInvalid },
  hoursPerWeek: { field: 'hours', message: OFFER_FORM.hours(MAX_OFFER_HOURS) },
  durationMonths: { field: 'months', message: OFFER_FORM.months },
  estimatedValue: { field: 'value', message: OFFER_FORM.valueTooHigh },
};

/**
 * A refusal from the server's input check in words a person can act on.
 * tRPC sends that refusal's message as zod's issue list in JSON, which reads
 * as code. The first issue goes on its field when the sheet has one, or
 * becomes a plain line above Send. Null for every other refusal (the offer
 * limit, a filled need, a date), which already reads as words.
 */
export function inputRefusal(message: string): { field: OfferField | null; message: string } | null {
  if (!message.trimStart().startsWith('[')) return null;
  let issues: unknown;
  try {
    issues = JSON.parse(message);
  } catch {
    return null;
  }
  if (!Array.isArray(issues) || issues.length === 0) return null;
  const first = issues[0] as { path?: unknown } | null;
  const key = first && Array.isArray(first.path) ? String(first.path[0] ?? '') : '';
  return INPUT_FIELDS[key] ?? { field: null, message: OFFER_FORM.checkForm };
}

/** The server's date refusals that belong on the until field (or, for a past start, on from). */
const UNTIL_REFUSALS: readonly string[] = [GIVE_LEND.missingUntil, GIVE_LEND.untilBeforeFrom, GIVE_LEND.untilBeforeNeed];

/**
 * Which date field a server refusal belongs to, or null when it belongs to
 * no field (the offer limit, a filled need, a started shift). The server
 * checks until before from, both against the day before today in UTC, so a
 * past-date refusal is on from only when until passed that check.
 */
export function serverDateField(message: string, a: { from: string; until: string; today?: string }): 'from' | 'until' | null {
  if (message === GIVE_LEND.pastDate) {
    const earliest = dayBefore(a.today ?? todayUtc());
    const from = a.from.trim();
    const until = a.until.trim();
    return until && until >= earliest && from && from < earliest ? 'from' : 'until';
  }
  return UNTIL_REFUSALS.includes(message) ? 'until' : null;
}

/** A field's message, under it. */
function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return <p id={id} role="alert" className="text-sm font-medium text-red-700">{message}</p>;
}

function toIcsDate(d: string | Date): string {
  return new Date(d).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

export function ContributionModal({
  isOpen,
  onClose,
  campaignId,
  campaignTitle,
  currency = 'USD',
  onSuccess,
  need,
  afterSignUpAnchor,
  projectName,
  completionLine,
  sharePath,
  isExample = false,
  projectKey,
  followsProject = false,
}: ContributionModalProps) {
  const [step, setStep] = useState<'type' | 'details' | 'success'>('type');
  // The receipt, practice or real. At 375px the form is long, so people
  // scroll down to send; the receipt then opened at the form's old scroll
  // offset, with "Offer sent" and "We'll email you" above the view. The
  // sheet goes back to its top when the receipt shows (review 2026-09-28).
  const receiptRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (step !== 'success') return;
    const sheet = receiptRef.current?.closest<HTMLElement>('[data-slot="dialog-content"]');
    if (sheet) sheet.scrollTop = 0;
  }, [step]);
  const [contributionType, setContributionType] = useState<ContributionType | null>(null);
  // An offer someone has started is unsent work until it is sent, whether or
  // not a field of it is on screen (lib/unsentWords.ts).
  useUnsentWork(step === 'details' || contributionType !== null, isOpen && step !== 'success');
  const { user, isAuthenticated } = useAuth();
  const utils = trpc.useUtils();
  const [authOpen, setAuthOpen] = useState(false);
  // The email the offer went out under, kept for the success screen after
  // the form resets.
  const [sentEmail, setSentEmail] = useState('');
  // True when the server answered with a practice run (an example campaign):
  // the success screen is then a practice receipt.
  const [practice, setPractice] = useState(false);
  // The private status link for a signed-out offer (build spec 2026-09-27,
  // section 10.5): '/offer#<token>'. Held only for this receipt.
  const [statusPath, setStatusPath] = useState<string | null>(null);

  const project = projectName?.trim() || campaignTitle;
  const verb: NeedVerb | 'Freeform' = need ? (needVerb(String(need.kind)) ?? 'Offer') : 'Freeform';
  const copy = sheetCopy(verb, need?.title ?? '', campaignTitle);

  // A role measured in hours a week. Legacy roles still on 'count' take the
  // slot path below, exactly as before.
  const hoursNeed = !!need && isHoursNeed({ kind: String(need.kind), capacityUnit: need.capacityUnit ?? null });
  const fill = need ? fillForNeed(need) : null;
  // A thing need: the project says whether it takes it as a gift, on loan, or both.
  const thingNeed = !!need && isThingKind(String(need.kind));
  const modes = need && thingNeed ? modesFor(need) : { gift: true, loan: false };
  const bothModes = thingNeed && modes.gift && modes.loan;
  const loanOnly = thingNeed && modes.loan && !modes.gift;

  // Form state
  const [contributorName, setContributorName] = useState('');
  const [contributorEmail, setContributorEmail] = useState('');
  const [contributorPhone, setContributorPhone] = useState('');
  const [contributorBio, setContributorBio] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [estimatedValue, setEstimatedValue] = useState('');
  const [contributorNotes, setContributorNotes] = useState('');
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [quantityPledged, setQuantityPledged] = useState('1');

  // Give or lend (spec 6.2). Nothing is chosen for the person.
  const [offerMode, setOfferMode] = useState<'give' | 'lend' | null>(null);
  const [lendFrom, setLendFrom] = useState('');
  const [lendUntil, setLendUntil] = useState('');
  const [lendTerms, setLendTerms] = useState('');
  // Every check Send makes shows on its own field (build spec 2026-10-01, section 7.2).
  const [fieldErrors, setFieldErrors] = useState<OfferFieldErrors>({});
  // A server refusal that belongs to no field (the offer limit, a filled
  // need, a started shift), shown right above Send: on a phone the toast and
  // the top of the sheet are out of view.
  const [submitError, setSubmitError] = useState<string | null>(null);
  const detailsRef = useRef<HTMLDivElement>(null);
  // The person's own day, for the date fields' min and the prefill.
  const today = localToday();

  const clearError = (field: OfferField) =>
    setFieldErrors((f) => (f[field] ? { ...f, [field]: undefined } : f));

  /** Scroll to the first field with a message and put the cursor in it. */
  const focusFirstError = (errors: OfferFieldErrors) => {
    const field = FIELD_ORDER.find((k) => errors[k]);
    if (!field) return;
    requestAnimationFrame(() => {
      const root = detailsRef.current;
      if (!root) return;
      // Looked up inside the sheet: the page behind it may use the same ids.
      const el = FIELD_ELEMENT_IDS[field]
        .map((id) => root.querySelector<HTMLElement>(`[id="${id}"]`))
        .find((node): node is HTMLElement => !!node);
      if (!el) return;
      const reduceMotion = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      el.scrollIntoView?.({ block: 'center', behavior: reduceMotion ? 'auto' : 'smooth' });
      el.focus({ preventScroll: true });
    });
  };

  // Type-specific fields
  const [landHectares, setLandHectares] = useState('');
  const [landRegion, setLandRegion] = useState('');
  const [equipmentName, setEquipmentName] = useState('');
  const [equipmentQuantity, setEquipmentQuantity] = useState('1');
  const [equipmentCondition, setEquipmentCondition] = useState('');
  const [roleTitle, setRoleTitle] = useState('');
  const [hoursPerWeek, setHoursPerWeek] = useState('');
  const [durationMonths, setDurationMonths] = useState('');
  const [resourceName, setResourceName] = useState('');
  const [resourceQuantity, setResourceQuantity] = useState('1');
  const [resourceUnit, setResourceUnit] = useState('');
  const [sessionLength, setSessionLength] = useState('');

  const remainingSlots = need
    ? Math.max(1, (need.quantityWanted || 1) - (need.quantityClaimed || 0))
    : 1;
  const lending = thingNeed && (loanOnly || offerMode === 'lend');

  // Preload from the need: skip the type picker and prefill the form.
  useEffect(() => {
    if (isOpen && need) {
      const mapped = TYPE_FOR_KIND[need.kind] ?? 'resource';
      setStep('details');
      setContributionType(mapped);
      setTitle(need.title);
      setQuantityPledged('1');
      const unit = perUnitValue(need);
      setEstimatedValue(unit > 0 ? String(unit) : '');
      if (mapped === 'resource') {
        setResourceName(need.title);
      }
      if (mapped === 'role') {
        setRoleTitle(need.title);
      }
      if (isHoursNeed({ kind: String(need.kind), capacityUnit: need.capacityUnit ?? null })) {
        // Prefill the open hours, kept inside what one person can offer.
        // People can offer more or less; the steward decides at accept.
        const open = fillForNeed(need).open;
        const start = Math.min(Math.max(open, 1), MAX_OFFER_HOURS);
        setHoursPerWeek(String(start));
        setEstimatedValue(String(offerValue(need, start)));
      }
      if (mapped === 'equipment') {
        setEquipmentName(need.title);
      }
      // Loan dates start from when the project needs the thing, and never
      // before today: a need whose start has passed starts today, and an
      // end that has passed is left for the person to choose.
      const day = localToday();
      const neededFrom = toDay(need.neededFrom ?? null);
      const neededUntil = toDay(need.neededUntil ?? null);
      setOfferMode(null);
      setLendFrom(neededFrom ? (neededFrom > day ? neededFrom : day) : '');
      setLendUntil(neededUntil && neededUntil >= day ? neededUntil : '');
      setLendTerms('');
      setFieldErrors({});
      setSubmitError(null);
    }
  }, [isOpen, need]);

  // Signed in: start the form from the account, so the offer carries the
  // email the account signs in with.
  useEffect(() => {
    if (!isOpen || !user) return;
    const u = user as { name?: string | null; email?: string | null };
    setContributorName((v) => v || u.name || '');
    setContributorEmail((v) => v || u.email || '');
  }, [isOpen, user]);

  // Signed out with the sheet open: someone may finish signing in by email
  // link in another tab. Check again when they come back to this one.
  useEffect(() => {
    if (!isOpen || isAuthenticated) return;
    const recheck = () => { void utils.auth.me.invalidate(); };
    window.addEventListener('focus', recheck);
    return () => window.removeEventListener('focus', recheck);
  }, [isOpen, isAuthenticated, utils]);

  // Once signed in (here or in another tab), the sign-in dialog has done its job.
  useEffect(() => {
    if (isAuthenticated) setAuthOpen(false);
  }, [isAuthenticated]);

  const submitMutation = trpc.campaigns.submitContribution.useMutation({
    onSuccess: (result) => {
      const isPractice = result?.practice === true;
      setPractice(isPractice);
      // A signed-out offer on a real campaign comes back with its private
      // status link (/offer#<token>). A practice run never has one.
      setStatusPath(result && result.practice === false && typeof result.statusPath === 'string' ? result.statusPath : null);
      setSentEmail(contributorEmail.trim());
      setStep('success');
      onSuccess?.({ practice: isPractice });
    },
    // Every value the person typed stays on any refusal. A date refusal goes
    // on its field; anything else shows above Send. The toast stays too.
    onError: (error) => {
      // The server's input check answers in zod's issue list: never show
      // that. Its message goes on the field it names when the sheet shows
      // that field, and above Send otherwise.
      const refusal = inputRefusal(error.message || '');
      if (refusal) {
        const field = refusal.field;
        const shown = !!field && FIELD_ELEMENT_IDS[field].some((id) => !!detailsRef.current?.querySelector(`[id="${id}"]`));
        if (field && shown) {
          toast.error(refusal.message);
          const errors: OfferFieldErrors = { [field]: refusal.message };
          setFieldErrors((f) => ({ ...f, ...errors }));
          focusFirstError(errors);
        } else {
          toast.error(OFFER_FORM.checkForm);
          setSubmitError(OFFER_FORM.checkForm);
        }
        return;
      }
      const message = error.message || "Couldn't send that. Try again.";
      toast.error(message);
      const field = lending ? serverDateField(message, { from: lendFrom, until: lendUntil }) : null;
      if (field) {
        const errors: OfferFieldErrors = { [field]: message };
        setFieldErrors((f) => ({ ...f, ...errors }));
        focusFirstError(errors);
      } else {
        setSubmitError(message);
      }
    }
  });

  const resetForm = () => {
    setStep('type');
    setContributionType(null);
    setContributorName('');
    setContributorEmail('');
    setContributorPhone('');
    setContributorBio('');
    setTitle('');
    setDescription('');
    setEstimatedValue('');
    setContributorNotes('');
    setIsAnonymous(false);
    setQuantityPledged('1');
    setOfferMode(null);
    setLendFrom('');
    setLendUntil('');
    setLendTerms('');
    setFieldErrors({});
    setSubmitError(null);
    setLandHectares('');
    setLandRegion('');
    setEquipmentName('');
    setEquipmentQuantity('1');
    setEquipmentCondition('');
    setRoleTitle('');
    setHoursPerWeek('');
    setDurationMonths('');
    setResourceName('');
    setResourceQuantity('1');
    setResourceUnit('');
    setSessionLength('');
  };

  /** True once the person has typed anything worth losing. */
  const isDirty = step === 'details' && Boolean(
    contributorName || contributorEmail || contributorPhone || contributorBio ||
    description || contributorNotes || lendTerms || (!need && estimatedValue)
  );

  const handleClose = () => {
    resetForm();
    setSentEmail('');
    setPractice(false);
    setStatusPath(null);
    onClose();
  };

  /**
   * A tap on the backdrop used to wipe a fully filled form with no confirmation
   * and no undo, which on a phone is easy to do by accident while scrolling a
   * sheet that fills the screen. The X and Escape still close it, because a
   * deliberate close should stay one action.
   */
  const handleOpenChange = (open: boolean) => {
    if (open) return;
    if (isDirty && !window.confirm('Discard what you have filled in?')) return;
    handleClose();
  };

  // Quantity changes rescale the value the sheet sends along (the server sets its own).
  const handleQuantityChange = (raw: string) => {
    // Allow the field to be empty WHILE TYPING. Clamping on every keystroke meant
    // deleting the last digit instantly refilled "1", so getting from 1 to 12 on a
    // phone required selecting the digit rather than backspacing over it. It is
    // normalized on blur instead.
    if (raw === '') {
      setQuantityPledged('');
      return;
    }
    const qty = Math.min(remainingSlots, Math.max(1, parseInt(raw) || 1));
    setQuantityPledged(String(qty));
    if (need) {
      const unit = perUnitValue(need);
      if (unit > 0) setEstimatedValue(String(unit * qty));
    }
  };

  // Hours offered on an hours need: never capped by the open hours.
  const handleOfferHoursChange = (raw: string) => {
    setHoursPerWeek(raw);
    if (!need) return;
    const h = parseOfferHours(raw);
    if (h !== null) setEstimatedValue(String(offerValue(need, h)));
  };

  const handleSubmit = () => {
    if (!contributionType) return;
    setSubmitError(null);

    // Every check, each on its own field (build spec 2026-10-01, section
    // 7.2). The first field with a message is scrolled to and focused.
    const errors: OfferFieldErrors = {};
    const email = contributorEmail.trim();
    if (!contributorName.trim()) errors.name = OFFER_FORM.nameMissing;
    if (!email) errors.email = OFFER_FORM.emailMissing;
    else if (!isOfferEmail(email)) errors.email = OFFER_FORM.emailInvalid;
    // Give or lend (spec 6.2), and a lend's dates against the person's own day.
    if (bothModes && !offerMode) errors.mode = GIVE_LEND.chooseError;
    if (lending) {
      Object.assign(errors, lendDateErrors({ until: lendUntil, from: lendFrom, neededFrom: need?.neededFrom, today: localToday() }));
    }
    if (!title.trim()) errors.title = OFFER_FORM.titleMissing;

    let offerHours: number | undefined;
    if (hoursNeed || (contributionType === 'role' && hoursPerWeek.trim() !== '')) {
      const h = parseOfferHours(hoursPerWeek);
      if (h === null) errors.hours = OFFER_FORM.hours(MAX_OFFER_HOURS);
      else offerHours = h;
    }

    let months: number | undefined;
    if (durationMonths.trim() !== '') {
      const m = Number(durationMonths.trim());
      if (!Number.isInteger(m) || m < 1 || m > 120) errors.months = OFFER_FORM.months;
      else months = m;
    }

    // On an offer against a need the server sets the value from the need;
    // this number only rides along. A freeform offer keeps the person's own
    // rough value, which may be left blank (0).
    let value = 0;
    if (need) {
      // Ignored by the server, so kept inside what its input check takes.
      value = Math.min(MAX_OFFER_VALUE, hoursNeed && offerHours !== undefined
        ? Math.round(offerValue(need, offerHours))
        : Math.max(0, Math.round(Number(estimatedValue) || 0)));
    } else {
      const raw = estimatedValue.trim();
      const n = raw === '' ? 0 : Number(raw);
      if (!Number.isFinite(n) || n < 0) errors.value = OFFER_FORM.value;
      else if (Math.round(n) > MAX_OFFER_VALUE) errors.value = OFFER_FORM.valueTooHigh;
      else value = Math.round(n);
    }

    setFieldErrors(errors);
    if (FIELD_ORDER.some((k) => errors[k])) {
      focusFirstError(errors);
      return;
    }

    // useReferralCapture records ?ref= on landing and then takes it out of
    // the address, so by the time someone sends an offer it is gone from
    // the URL. captureReferral (App.tsx) kept it in sessionStorage; read it
    // from there when the URL no longer has it. Every old /campaign/:id?ref=
    // share link lands this way through the redirect.
    const refParam = typeof window !== 'undefined'
      ? (new URLSearchParams(window.location.search).get('ref') || getReferralData()?.ref || null)
      : null;

    const mode: 'give' | 'lend' | undefined = thingNeed
      ? (loanOnly ? 'lend' : bothModes ? (offerMode ?? undefined) : undefined)
      : undefined;

    submitMutation.mutate({
      campaignId,
      campaignItemId: need?.id,
      // On an hours need the server sets quantityPledged from hoursPerWeek.
      quantityPledged: need && !hoursNeed ? (parseInt(quantityPledged) || 1) : 1,
      isAnonymous,
      referredBy: refParam ? refParam.slice(0, 16) : undefined,
      contributorName: contributorName.trim(),
      contributorEmail: contributorEmail.trim(),
      contributorPhone: contributorPhone.trim() || undefined,
      contributorBio: contributorBio.trim() || undefined,
      contributionType,
      title: title.trim(),
      description: description.trim() || undefined,
      estimatedValue: value,
      contributorNotes: contributorNotes.trim() || undefined,
      // Type-specific fields
      landHectares: landHectares ? parseInt(landHectares) : undefined,
      landRegion: landRegion.trim() || undefined,
      equipmentName: equipmentName.trim() || undefined,
      equipmentQuantity: equipmentQuantity ? parseInt(equipmentQuantity) : undefined,
      equipmentCondition: equipmentCondition || undefined,
      roleTitle: roleTitle.trim() || undefined,
      // Knowledge sessions record their length in hours on hoursPerWeek.
      hoursPerWeek: contributionType === 'knowledge'
        ? (parseOfferHours(sessionLength) ?? undefined)
        : offerHours,
      durationMonths: months,
      resourceName: resourceName.trim() || undefined,
      resourceQuantity: resourceQuantity ? parseInt(resourceQuantity) : undefined,
      resourceUnit: resourceUnit.trim() || undefined,
      // Give or lend. A gift carries no dates; the server drops them anyway.
      offerMode: mode,
      availableFrom: mode === 'lend' && lendFrom.trim() ? lendFrom.trim() : undefined,
      lendUntil: mode === 'lend' ? lendUntil.trim() : undefined,
      lendTerms: mode === 'lend' && lendTerms.trim() ? lendTerms.trim().slice(0, 300) : undefined,
    });
  };

  // Client-side .ics download for shift sign-ups.
  const handleDownloadIcs = () => {
    if (!need?.shiftStartsAt || !need?.shiftEndsAt) return;
    const lines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//ReGen Civics//Crowdpooling//EN',
      'BEGIN:VEVENT',
      `UID:need-${need.id}-${Date.now()}@regencivics.earth`,
      `DTSTAMP:${toIcsDate(new Date())}`,
      `DTSTART:${toIcsDate(need.shiftStartsAt)}`,
      `DTEND:${toIcsDate(need.shiftEndsAt)}`,
      `SUMMARY:${campaignTitle}: ${need.title}`,
      'END:VEVENT',
      'END:VCALENDAR',
    ];
    const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `shift-${need.id}.ics`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleShare = async () => {
    if (!sharePath || typeof window === 'undefined') return;
    const url = `${window.location.origin}${sharePath}`;
    try {
      await navigator.clipboard.writeText(url);
      toast.success('Link copied');
    } catch {
      toast.error("Couldn't copy the link.");
    }
  };

  // The whole private link, fragment and all, for the person to keep.
  const handleCopyStatusLink = async () => {
    if (!statusPath || typeof window === 'undefined') return;
    try {
      await navigator.clipboard.writeText(`${window.location.origin}${statusPath}`);
      toast.success(LINK.copied);
    } catch {
      toast.error("Couldn't copy the link.");
    }
  };

  const tokenLine = isExample ? TOKEN_PRACTICE_LINE : TOKEN_LINE(project);
  // Opened from a need's button through state, so focus goes back there by hand.
  const returnFocus = useReturnFocus(isOpen);

  return (
    <>
    <Dialog open={isOpen} onOpenChange={handleOpenChange}>
      {/* No max-h here on purpose. DialogContent already caps at 100dvh on mobile
          and 90vh from md up. Re-adding max-h-[90vh] put a static vh cap back over
          the dynamic one, so with the iOS URL bar showing, the sheet was taller
          than the visible area and its header sat off the top of the screen. */}
      <DialogContent className="max-w-lg bg-white text-[#1a472a] apply-form-dark light-form-island" onCloseAutoFocus={returnFocus}>
        <DialogHeader>
          {/* pr-12 keeps a wrapped title clear of the 44px close button. Without
              it a long need title wrapped under the X, so tapping what looked like
              the heading closed the modal and discarded the form. */}
          <DialogTitle className="text-[#1a472a] text-left leading-tight pr-12 sm:pr-0">
            {step === 'success' ? (practice ? 'Practice run complete' : copy.success) : copy.title}
          </DialogTitle>
          <DialogDescription className="text-[#1a472a]/85">
            {step === 'type' && OFFER_TYPES.description}
            {step === 'details' && copy.description}
            {step === 'success' && (practice ? `A practice run on ${campaignTitle}` : copy.description)}
          </DialogDescription>
        </DialogHeader>

        {/* Step 1: Select Type (skipped when a need is preloaded) */}
        {step === 'type' && (
          <div className="space-y-3 py-4">
            {contributionTypes.map((type) => {
              const Icon = type.icon;
              return (
                <button
                  key={type.value}
                  type="button"
                  onClick={() => {
                    setContributionType(type.value);
                    setStep('details');
                  }}
                  className={`w-full flex items-center gap-4 p-4 rounded-xl border-2 transition-all hover:border-[#7dd87d] hover:bg-[#f0f7f0] ${
                    contributionType === type.value ? 'border-[#7dd87d] bg-[#f0f7f0]' : 'border-gray-200'
                  }`}
                >
                  <div className={`w-12 h-12 rounded-full bg-gray-100 flex items-center justify-center ${type.color}`}>
                    <Icon className="w-6 h-6" />
                  </div>
                  <span className="font-medium text-[#1a472a] text-left">{type.label}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Step 2: Enter Details */}
        {step === 'details' && contributionType && (
          <div ref={detailsRef} className="space-y-4 py-4">
            {!isAuthenticated && (
              <p className="text-sm text-[#1a472a]/85">
                <button
                  type="button"
                  onClick={() => setAuthOpen(true)}
                  className="inline-flex items-center min-h-11 py-2 font-semibold text-[#4a7c59] underline underline-offset-2 hover:text-[#1a472a]"
                >
                  Have an account? Sign in first
                </button>
              </p>
            )}

            {/* The need being answered */}
            {need && (
              <div className="bg-[#f0f7f0] rounded-xl p-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <span className="text-xs font-bold text-[#1a472a] uppercase tracking-wide">
                    {KIND_LABELS[need.kind] || 'Need'}
                  </span>
                  <p className="text-sm font-medium text-[#1a472a] break-words">{need.title}</p>
                </div>
                <span className="text-xs text-[#1a472a]/80 text-right">
                  {hoursNeed && fill
                    ? `${fill.accepted} of ${fill.needed} hours a week filled`
                    : `${need.quantityClaimed || 0} of ${need.quantityWanted} filled`}
                </span>
              </div>
            )}

            {/* Contributor Info */}
            <div className="space-y-4 pb-4 border-b border-gray-200">
              <h3 className="font-semibold text-[#1a472a]">Your Information</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="name">Name *</Label>
                  <Input
                    id="name"
                    autoComplete="name"
                    maxLength={255}
                    value={contributorName}
                    onChange={(e) => { setContributorName(e.target.value); clearError('name'); }}
                    aria-invalid={fieldErrors.name ? true : undefined}
                    aria-describedby={fieldErrors.name ? 'offer-name-error' : undefined}
                    placeholder="Your full name"
                  />
                  <FieldError id="offer-name-error" message={fieldErrors.name} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="email">Email *</Label>
                  <Input
                    id="email"
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    value={contributorEmail}
                    onChange={(e) => { setContributorEmail(e.target.value); clearError('email'); }}
                    aria-invalid={fieldErrors.email ? true : undefined}
                    aria-describedby={[fieldErrors.email ? 'offer-email-error' : '', !isAuthenticated ? 'offer-email-help' : ''].filter(Boolean).join(' ') || undefined}
                    placeholder="your@email.com"
                  />
                  <FieldError id="offer-email-error" message={fieldErrors.email} />
                  {!isAuthenticated && (
                    <p id="offer-email-help" className="text-xs text-[#1a472a]/85">
                      Use the email you'd sign in with. If you make an account with it later, this offer links to your account.
                    </p>
                  )}
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="phone">Phone (optional)</Label>
                <Input
                  id="phone"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  value={contributorPhone}
                  onChange={(e) => setContributorPhone(e.target.value)}
                  placeholder="+1 (555) 123-4567"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="bio">Short Bio (optional)</Label>
                <Textarea
                  id="bio"
                  value={contributorBio}
                  onChange={(e) => setContributorBio(e.target.value)}
                  placeholder="Tell the project about yourself..."
                  rows={2}
                />
              </div>
              <div className="flex items-start gap-2">
                <Checkbox
                  id="anonymous"
                  checked={isAnonymous}
                  onCheckedChange={(v) => setIsAnonymous(v === true)}
                  className="mt-0.5"
                />
                <Label htmlFor="anonymous" className="text-sm font-normal leading-snug text-[#1a472a]/80">
                  List me as "A contributor" publicly; the steward still sees your details
                </Label>
              </div>
            </div>

            {/* What they are offering */}
            <div className="space-y-4">
              <h3 className="font-semibold text-[#1a472a]">Your offer</h3>

              {/* Give or lend: the first control on a thing that takes both. Nothing is chosen for the person. */}
              {bothModes && (
                <fieldset
                  className="space-y-2"
                  aria-describedby={fieldErrors.mode ? 'offer-mode-error' : undefined}
                  aria-invalid={fieldErrors.mode ? true : undefined}
                >
                  <legend className="text-sm font-medium text-[#1a472a] mb-2">{GIVE_LEND.legend}</legend>
                  <div className="grid grid-cols-2 gap-2">
                    {(['give', 'lend'] as const).map((m) => (
                      <label
                        key={m}
                        className={`flex items-center gap-2 min-h-11 rounded-xl border-2 px-3 cursor-pointer ${
                          offerMode === m ? 'border-[#4a7c59] bg-[#f0f7f0]' : 'border-gray-200'
                        }`}
                      >
                        <input
                          type="radio"
                          id={`offer-mode-${m}`}
                          name="offer-mode"
                          value={m}
                          checked={offerMode === m}
                          onChange={() => { setOfferMode(m); clearError('mode'); }}
                          className="h-4 w-4 accent-[#4a7c59]"
                        />
                        <span className="text-sm font-medium">{m === 'give' ? GIVE_LEND.give : GIVE_LEND.lend}</span>
                      </label>
                    ))}
                  </div>
                  {fieldErrors.mode && (
                    <p id="offer-mode-error" role="alert" className="text-sm font-medium text-red-700">{fieldErrors.mode}</p>
                  )}
                </fieldset>
              )}
              {loanOnly && (
                <p className="text-sm text-[#1a472a]/85 bg-[#f0f7f0] rounded-xl p-3">{GIVE_LEND.loanOnly}</p>
              )}
              {lending && (
                <div className="space-y-3 rounded-xl border border-[#4a7c59]/25 p-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-2">
                      <Label htmlFor="lendFrom">{GIVE_LEND.availableFrom}</Label>
                      <Input
                        id="lendFrom"
                        type="date"
                        min={today}
                        value={lendFrom}
                        onChange={(e) => {
                          setLendFrom(e.target.value);
                          // A new start can settle "can't end before it starts" too.
                          setFieldErrors((f) => ({ ...f, from: undefined, until: f.until === GIVE_LEND.untilBeforeFrom ? undefined : f.until }));
                        }}
                        aria-invalid={fieldErrors.from ? true : undefined}
                        aria-describedby={fieldErrors.from ? 'lend-from-error' : undefined}
                        className="text-base md:text-sm"
                      />
                      <FieldError id="lend-from-error" message={fieldErrors.from} />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="lendUntil">{GIVE_LEND.until} *</Label>
                      <Input
                        id="lendUntil"
                        type="date"
                        required
                        min={lendFrom || today}
                        value={lendUntil}
                        onChange={(e) => { setLendUntil(e.target.value); clearError('until'); }}
                        aria-invalid={fieldErrors.until ? true : undefined}
                        aria-describedby={fieldErrors.until ? 'lend-until-error' : undefined}
                        className="text-base md:text-sm"
                      />
                      <FieldError id="lend-until-error" message={fieldErrors.until} />
                    </div>
                  </div>
                  <p className="text-xs text-[#1a472a]/85">{LOAN_RISK_LINE}</p>
                  <div className="space-y-2">
                    <Label htmlFor="lendTerms">{GIVE_LEND.terms}</Label>
                    <Input
                      id="lendTerms"
                      maxLength={300}
                      value={lendTerms}
                      onChange={(e) => setLendTerms(e.target.value)}
                      className="text-base md:text-sm"
                    />
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <Label htmlFor="title">{contributionType === 'knowledge' ? 'Topic *' : 'Title *'}</Label>
                <Input
                  id="title"
                  maxLength={255}
                  value={title}
                  onChange={(e) => { setTitle(e.target.value); clearError('title'); }}
                  aria-invalid={fieldErrors.title ? true : undefined}
                  aria-describedby={fieldErrors.title ? 'offer-title-error' : undefined}
                  placeholder={
                    contributionType === 'land' ? 'e.g., 5 hectares in Costa Rica' :
                    contributionType === 'equipment' ? 'e.g., Solar Panel System' :
                    contributionType === 'role' ? 'e.g., Full-stack Developer' :
                    contributionType === 'resource' ? 'e.g., Organic Seeds' :
                    'e.g., Permaculture Design Session'
                  }
                />
                <FieldError id="offer-title-error" message={fieldErrors.title} />
              </div>

              {/* Quantity when the need has multiple slots */}
              {need && !hoursNeed && need.quantityWanted > 1 && (
                <div className="space-y-2">
                  <Label htmlFor="qty">How many slots? (up to {remainingSlots})</Label>
                  <Input
                    id="qty"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={remainingSlots}
                    value={quantityPledged}
                    onChange={(e) => handleQuantityChange(e.target.value)}
                    // The field may be empty while typing; settle it on blur so
                    // nobody is left looking at a blank slot count. Submit already
                    // falls back to 1, so this is about what the person sees.
                    onBlur={() => { if (quantityPledged === '') handleQuantityChange('1'); }}
                  />
                </div>
              )}

              {/* Type-specific fields */}
              {contributionType === 'land' && (
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="hectares">Hectares</Label>
                    <Input
                      id="hectares"
                      type="number"
                      value={landHectares}
                      onChange={(e) => setLandHectares(e.target.value)}
                      placeholder="e.g., 10"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="region">Region/Location</Label>
                    <Input
                      id="region"
                      value={landRegion}
                      onChange={(e) => setLandRegion(e.target.value)}
                      placeholder="e.g., Costa Rica"
                    />
                  </div>
                </div>
              )}

              {contributionType === 'equipment' && (
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="eqName">Equipment Name</Label>
                    <Input
                      id="eqName"
                      value={equipmentName}
                      onChange={(e) => setEquipmentName(e.target.value)}
                      placeholder="e.g., Tractor"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="eqQty">Quantity</Label>
                    <Input
                      id="eqQty"
                      type="number"
                      value={equipmentQuantity}
                      onChange={(e) => setEquipmentQuantity(e.target.value)}
                      placeholder="1"
                    />
                  </div>
                  <div className="space-y-2 col-span-2">
                    <Label htmlFor="condition">Condition</Label>
                    <Select value={equipmentCondition} onValueChange={setEquipmentCondition}>
                      <SelectTrigger id="condition">
                        <SelectValue placeholder="Select condition" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="new">New</SelectItem>
                        <SelectItem value="used">Used - Good</SelectItem>
                        <SelectItem value="refurbished">Refurbished</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              )}

              {hoursNeed && fill && (
                <div className="space-y-2">
                  <Label htmlFor="offerHours">Hours a week you can offer *</Label>
                  <Input
                    id="offerHours"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={MAX_OFFER_HOURS}
                    step={1}
                    value={hoursPerWeek}
                    onChange={(e) => { handleOfferHoursChange(e.target.value); clearError('hours'); }}
                    aria-invalid={fieldErrors.hours ? true : undefined}
                    aria-describedby={fieldErrors.hours ? 'offer-hours-error' : undefined}
                  />
                  <FieldError id="offer-hours-error" message={fieldErrors.hours} />
                  <p className="text-xs text-[#1a472a]/85">
                    {fill.open} of {fill.needed} hours a week are still open. You can offer more or less.
                  </p>
                </div>
              )}

              {contributionType === 'role' && (
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2 col-span-2">
                    <Label htmlFor="roleTitle">Role Title</Label>
                    <Input
                      id="roleTitle"
                      value={roleTitle}
                      onChange={(e) => setRoleTitle(e.target.value)}
                      placeholder="e.g., Project Manager"
                    />
                  </div>
                  {!hoursNeed && (
                    <div className="space-y-2">
                      <Label htmlFor="hours">Hours/Week</Label>
                      <Input
                        id="hours"
                        type="number"
                        inputMode="numeric"
                        min={1}
                        max={MAX_OFFER_HOURS}
                        step={1}
                        value={hoursPerWeek}
                        onChange={(e) => { setHoursPerWeek(e.target.value); clearError('hours'); }}
                        aria-invalid={fieldErrors.hours ? true : undefined}
                        aria-describedby={fieldErrors.hours ? 'offer-hours-error' : undefined}
                        placeholder="e.g., 20"
                      />
                      <FieldError id="offer-hours-error" message={fieldErrors.hours} />
                    </div>
                  )}
                  <div className="space-y-2">
                    <Label htmlFor="duration">Duration (months)</Label>
                    <Input
                      id="duration"
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={120}
                      step={1}
                      value={durationMonths}
                      onChange={(e) => { setDurationMonths(e.target.value); clearError('months'); }}
                      aria-invalid={fieldErrors.months ? true : undefined}
                      aria-describedby={fieldErrors.months ? 'offer-months-error' : undefined}
                      placeholder="e.g., 6"
                    />
                    <FieldError id="offer-months-error" message={fieldErrors.months} />
                  </div>
                </div>
              )}

              {contributionType === 'resource' && (
                <div className="grid grid-cols-3 gap-4">
                  <div className="space-y-2 col-span-3 sm:col-span-1">
                    <Label htmlFor="resName">Resource Name</Label>
                    <Input
                      id="resName"
                      value={resourceName}
                      onChange={(e) => setResourceName(e.target.value)}
                      placeholder="e.g., Seeds"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="resQty">Quantity</Label>
                    <Input
                      id="resQty"
                      type="number"
                      value={resourceQuantity}
                      onChange={(e) => setResourceQuantity(e.target.value)}
                      placeholder="100"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="resUnit">Unit</Label>
                    <Input
                      id="resUnit"
                      value={resourceUnit}
                      onChange={(e) => setResourceUnit(e.target.value)}
                      placeholder="e.g., kg"
                    />
                  </div>
                </div>
              )}

              {contributionType === 'knowledge' && (
                <div className="space-y-2">
                  <Label htmlFor="sessionLength">Session Length (hours)</Label>
                  <Input
                    id="sessionLength"
                    type="number"
                    value={sessionLength}
                    onChange={(e) => setSessionLength(e.target.value)}
                    placeholder="e.g., 2"
                  />
                  <p className="text-xs text-[#1a472a]/85">
                    How long a session are you offering?
                  </p>
                </div>
              )}

              <div className="space-y-2">
                <Label htmlFor="description">Description (optional)</Label>
                <Textarea
                  id="description"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder={
                    contributionType === 'knowledge'
                      ? 'What will the session cover, and who is it for?'
                      : 'Tell the stewards a little more about what you would bring...'
                  }
                  rows={3}
                />
              </div>

              {/* A freeform offer's rough value. An offer on a need carries the need's own value (set by the server). */}
              {!need && (
                <div className="space-y-2">
                  <Label htmlFor="value">{GIVE_LEND.freeformValueLabel}</Label>
                  <Input
                    id="value"
                    type="number"
                    inputMode="decimal"
                    min={0}
                    value={estimatedValue}
                    onChange={(e) => { setEstimatedValue(e.target.value); clearError('value'); }}
                    placeholder={`e.g., 500 (${currency})`}
                    aria-invalid={fieldErrors.value ? true : undefined}
                    aria-describedby={fieldErrors.value ? 'offer-value-error value-help' : 'value-help'}
                  />
                  <FieldError id="offer-value-error" message={fieldErrors.value} />
                  <p id="value-help" className="text-xs text-[#1a472a]/85">{GIVE_LEND.freeformValueHelper}</p>
                </div>
              )}

              <div className="space-y-2">
                <Label htmlFor="notes">Additional Notes (optional)</Label>
                <Textarea
                  id="notes"
                  value={contributorNotes}
                  onChange={(e) => setContributorNotes(e.target.value)}
                  placeholder="Any additional information for the project team..."
                  rows={2}
                />
              </div>
            </div>

            {/* The token line, once, above the send button (R33). Copy only: this build issues no tokens. */}
            <p className="text-xs text-[#1a472a]/85 pt-2">{tokenLine}</p>

            {/* A refusal that belongs to no field, right above Send, where the
                person is looking. The form keeps everything they typed. */}
            {submitError && (
              <p
                role="alert"
                data-testid="offer-submit-error"
                className="rounded-xl border border-red-700/40 bg-red-50 p-3 text-sm font-medium text-red-800 break-words"
              >
                {submitError}
              </p>
            )}

            {/* Actions */}
            <div className="flex gap-3 pt-2">
              <Button
                variant="outline"
                onClick={() => need ? handleClose() : setStep('type')}
                className="flex-1 min-h-11"
              >
                {need ? 'Cancel' : 'Back'}
              </Button>
              <Button
                onClick={handleSubmit}
                disabled={submitMutation.isPending}
                // White on the deep green: dark text on #4a7c59 measured 4.04:1.
                className="flex-1 min-h-11 bg-[#1a472a] hover:bg-[#14331f] text-white"
              >
                {submitMutation.isPending ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    Sending...
                  </>
                ) : (
                  copy.submit
                )}
              </Button>
            </div>
          </div>
        )}

        {/* Step 3, on an example campaign: a practice receipt. The server
            wrote nothing (campaigns.submitContribution returns practice:true),
            so there is no steward to hear back from, no account nudge and no
            thank-you to wait for. Rye, 2026-09-24 (decision B12c). */}
        {step === 'success' && practice && (
          <div ref={receiptRef} className="py-8 text-center" data-testid="practice-receipt">
            <div role="status">
              <div className="w-16 h-16 rounded-full bg-[#f0f7f0] flex items-center justify-center mx-auto mb-4">
                <CheckCircle2 className="w-8 h-8 text-[#4a7c59]" aria-hidden="true" />
              </div>
              <h3 className="text-xl font-bold text-[#1a472a] mb-2">Practice run complete</h3>
            </div>
            <p className="text-sm text-[#1a472a]/85 max-w-sm mx-auto mb-3">
              This was an example campaign, so nothing reached a real project. The first real campaigns open soon.
            </p>
            <p className="text-sm text-[#1a472a]/85 max-w-sm mx-auto mb-5">{TOKEN_PRACTICE_LINE}</p>
            {/* The one Follow control in season mode: an example project can't
                be followed, so it offers the season waitlist, prefilled with
                the address just used (build spec 2026-09-27, section 12.5). */}
            <div className="text-left max-w-sm mx-auto mb-5">
              <FollowControl mode="season" variant="receipt" heading={FOLLOW.practiceHeading} defaultEmail={sentEmail} />
            </div>
            <div className="flex flex-col sm:flex-row gap-2 justify-center">
              <Button asChild variant="outline" className="border-[#4a7c59] text-[#1a472a]">
                <Link href="/campaigns" onClick={handleClose}>Browse campaigns</Link>
              </Button>
              <Button onClick={handleClose} className="bg-[#4a7c59] hover:bg-[#1a472a] text-white">
                Close
              </Button>
            </div>
          </div>
        )}

        {/* Step 3: the receipt (spec 10.4). It is the confirmation: no toast repeats it. */}
        {step === 'success' && !practice && (
          <div ref={receiptRef} className="py-6" data-testid="receipt">
            <div role="status" className="text-center">
              <div className="w-16 h-16 rounded-full bg-green-100 flex items-center justify-center mx-auto mb-4">
                <CheckCircle2 className="w-8 h-8 text-green-700" aria-hidden="true" />
              </div>
              <h3 className="text-xl font-bold text-[#1a472a] mb-3">{copy.success}</h3>
            </div>
            <div className="text-left max-w-sm mx-auto space-y-3 mb-5 text-sm text-[#1a472a]/85">
              <p>{isAuthenticated ? RECEIPT.answerSignedIn : RECEIPT.answerSignedOut(sentEmail)}</p>
              <p>{TOKEN_LINE(project)}</p>
              {!isAuthenticated && <p>{TOKEN_HELD_LINE}</p>}
              {completionLine && <p>{completionLine}</p>}
              <p>{RECEIPT.countsOnceAccepted}</p>
            </div>
            {need?.kind === 'shift' && need.shiftStartsAt && need.shiftEndsAt && (
              <div className="text-center">
                <Button
                  variant="outline"
                  onClick={handleDownloadIcs}
                  className="mb-4 min-h-11 border-[#4a7c59] text-[#1a472a]"
                >
                  <CalendarPlus className="w-4 h-4 mr-2" />
                  Add shift to calendar (.ics)
                </Button>
              </div>
            )}
            <div className="flex flex-col sm:flex-row flex-wrap gap-2 justify-center max-w-sm mx-auto">
              {sharePath && (
                <Button variant="outline" onClick={handleShare} className="min-h-11 border-[#4a7c59] text-[#1a472a]">
                  <Share2 className="w-4 h-4 mr-2" />
                  {RECEIPT.shareNeed}
                </Button>
              )}
              {/* Follow the project: one tap signed in; signed out, the email
                  follow prefilled with the address just used, sent only when
                  they tap it (build spec 2026-09-27, section 12.5). */}
              {projectKey && (
                <FollowControl
                  mode="project"
                  variant="receipt"
                  projectKey={projectKey}
                  campaignId={campaignId}
                  projectName={project}
                  initiallyFollowing={followsProject}
                  defaultEmail={sentEmail || undefined}
                />
              )}
              {/* text-white: the default text-primary-foreground drew near-black on
                  #4a7c59, 4.04:1 (review 2026-09-28). White is 4.86:1. */}
              <Button onClick={handleClose} className="min-h-11 bg-[#4a7c59] hover:bg-[#1a472a] text-white">
                {RECEIPT.close}
              </Button>
            </div>
            {/* The private status link (spec 2026-09-27, section 10.5): signed
                out, real offers only. A plain link, so it opens as a fresh
                page load and the app takes the token out of the address
                before anything else runs. */}
            {!isAuthenticated && statusPath && (
              <div className="text-left max-w-sm mx-auto mt-5 rounded-xl border border-[#1a472a]/25 bg-white p-4 space-y-2" data-testid="receipt-status-link">
                <p className="text-sm font-semibold text-[#1a472a]">{LINK.receiptLead}</p>
                <div className="flex flex-col sm:flex-row gap-2">
                  <a
                    href={statusPath}
                    className="inline-flex items-center justify-center min-h-11 rounded-md bg-[#1a472a] hover:bg-[#0f2e1a] px-4 text-sm font-semibold text-white"
                  >
                    <Link2 className="w-4 h-4 mr-2" aria-hidden="true" />
                    {LINK.receiptOpen}
                  </a>
                  <Button variant="outline" onClick={handleCopyStatusLink} className="min-h-11 border-[#4a7c59] text-[#1a472a]">
                    <Copy className="w-4 h-4 mr-2" aria-hidden="true" />
                    {LINK.copy}
                  </Button>
                </div>
                <p className="text-sm text-[#1a472a]/85">{LINK.receiptHelp}</p>
              </div>
            )}
            {!isAuthenticated && sentEmail && (
              <div className="text-left max-w-sm mx-auto mt-5 rounded-xl border border-[#4a7c59]/30 bg-[#f0f7f0] p-4 space-y-2">
                <p className="text-sm text-[#1a472a]">
                  Make a free account with <strong className="break-all">{sentEmail}</strong> and you'll see every answer, delivery and thank-you in your notifications. This offer and any you made before with this email link to your account when you sign in, and show on each project's page.
                </p>
                <p className="text-sm text-[#1a472a]">{TOKEN_HELD_LINE}</p>
                <Button
                  onClick={() => setAuthOpen(true)}
                  className="mt-1 w-full min-h-11 bg-[#4a7c59] hover:bg-[#1a472a] text-white"
                >
                  <UserPlus className="w-4 h-4 mr-2" />
                  Make my account
                </Button>
              </div>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
    <AuthDialog
      open={authOpen}
      onOpenChange={setAuthOpen}
      onLogin={() => setAuthOpen(false)}
      defaultEmail={step === 'success' ? sentEmail : (contributorEmail.trim() || undefined)}
      returnTo={step === 'success' && afterSignUpAnchor ? pathWithAnchor(afterSignUpAnchor) : undefined}
    />
    </>
  );
}

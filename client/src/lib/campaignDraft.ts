/**
 * A campaign being built (CreateCampaign), kept in this browser until it is
 * created, one per project. The builder is the most work anyone can lose on
 * the site, so a reload, a closed tab or a new version of the site brings it
 * back where it was (like Apply's draft). It lives in localStorage only, per
 * person and project (two stewards on one browser never see each other's),
 * and is dropped once the campaign is created, or after 30 days.
 */

export interface CampaignDraft {
  currentStep: number;
  details: Record<string, unknown>;
  landRequirements: unknown[];
  equipment: unknown[];
  roles: unknown[];
  otherNeeds: unknown[];
  moneyChoice: string | null;
  financialTarget: number;
  maEarthUrl: string;
  stewardUrl: string;
  durationDays: number;
  currency: string;
}

const KEEP_MS = 30 * 24 * 60 * 60 * 1000;
const keyFor = (userId: number, projectId: number) => `regen_campaign_draft:${userId}:${projectId}`;

/** The draft and when it was saved, or null. */
export function loadCampaignDraft(userId: number, projectId: number, now = Date.now()): { draft: CampaignDraft; savedAt: number } | null {
  try {
    const raw = localStorage.getItem(keyFor(userId, projectId));
    if (!raw) return null;
    const { v, savedAt, ...draft } = JSON.parse(raw);
    const lists = [draft.landRequirements, draft.equipment, draft.roles, draft.otherNeeds];
    if (v !== 1 || typeof savedAt !== "number" || now - savedAt > KEEP_MS || !lists.every(Array.isArray) || typeof draft.details !== "object" || !draft.details) {
      localStorage.removeItem(keyFor(userId, projectId));
      return null;
    }
    return { draft: draft as CampaignDraft, savedAt };
  } catch {
    return null;
  }
}

/** Writes the draft; returns false when storage is full or blocked. */
export function saveCampaignDraft(userId: number, projectId: number, draft: CampaignDraft, now = Date.now()): boolean {
  try {
    localStorage.setItem(keyFor(userId, projectId), JSON.stringify({ v: 1, savedAt: now, ...draft }));
    return true;
  } catch {
    return false;
  }
}

export function clearCampaignDraft(userId: number, projectId: number): void {
  try {
    localStorage.removeItem(keyFor(userId, projectId));
  } catch {
    // Storage blocked: nothing was kept.
  }
}

/** True when the draft holds anything the person added to the project's starting details. */
export function campaignDraftHasWork(draft: CampaignDraft, startDetails: Record<string, unknown>): boolean {
  if (draft.currentStep > 0 || draft.moneyChoice !== null) return true;
  if ([draft.landRequirements, draft.equipment, draft.roles, draft.otherNeeds].some((l) => l.length > 0)) return true;
  if (draft.maEarthUrl.trim() || draft.stewardUrl.trim()) return true;
  return JSON.stringify(draft.details) !== JSON.stringify(startDetails);
}

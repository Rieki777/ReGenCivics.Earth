import { afterEach, describe, expect, it } from "vitest";
import { campaignDraftHasWork, clearCampaignDraft, loadCampaignDraft, saveCampaignDraft, type CampaignDraft } from "./campaignDraft";

const start = { campaignName: "Toa Hermitage", campaignDescription: "" };
const draft = (over: Partial<CampaignDraft> = {}): CampaignDraft => ({
  currentStep: 0,
  details: { ...start },
  landRequirements: [],
  equipment: [],
  roles: [],
  otherNeeds: [],
  moneyChoice: null,
  financialTarget: 0,
  maEarthUrl: "",
  stewardUrl: "",
  durationDays: 90,
  currency: "USD",
  ...over,
});

afterEach(() => localStorage.clear());

describe("campaign draft", () => {
  it("keeps a draft per project and gives it back", () => {
    const d = draft({ currentStep: 2, roles: [{ title: "Builder" }], details: { ...start, campaignDescription: "Half written" } });
    expect(saveCampaignDraft(7, d)).toBe(true);
    expect(loadCampaignDraft(7)).toEqual(d);
    expect(loadCampaignDraft(8)).toBeNull();
    clearCampaignDraft(7);
    expect(loadCampaignDraft(7)).toBeNull();
  });

  it("drops a draft older than 30 days, and one it cannot read", () => {
    saveCampaignDraft(7, draft(), Date.now() - 31 * 24 * 3600_000);
    expect(loadCampaignDraft(7)).toBeNull();
    localStorage.setItem("regen_campaign_draft:9", JSON.stringify({ v: 1, savedAt: Date.now(), roles: "not a list" }));
    expect(loadCampaignDraft(9)).toBeNull();
    expect(localStorage.getItem("regen_campaign_draft:9")).toBeNull();
    localStorage.setItem("regen_campaign_draft:10", "{");
    expect(loadCampaignDraft(10)).toBeNull();
  });

  it("knows a draft with work from one that only holds the project's own details", () => {
    expect(campaignDraftHasWork(draft(), start)).toBe(false);
    expect(campaignDraftHasWork(draft({ currentStep: 1 }), start)).toBe(true);
    expect(campaignDraftHasWork(draft({ equipment: [{ name: "Tractor" }] }), start)).toBe(true);
    expect(campaignDraftHasWork(draft({ moneyChoice: "none" }), start)).toBe(true);
    expect(campaignDraftHasWork(draft({ details: { ...start, campaignDescription: "Ours" } }), start)).toBe(true);
  });
});

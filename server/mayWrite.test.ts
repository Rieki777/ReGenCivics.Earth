/**
 * A ban stops a member at every question that puts their words or reactions
 * before others as it is answered (server/lib/mayWrite.ts). Nine did when a ban
 * first meant that; a reader then asked nearly all of the server's writing
 * questions as a banned member and found the rest (2026-12-23). A new one of
 * this kind belongs in the list below.
 */
import { describe, expect, it, vi } from "vitest";
import { CANT_WRITE_MSG } from "@shared/const";

vi.mock("./db", async (original) => ({ ...(await original<typeof import("./db")>()), isUserBanned: vi.fn(async () => true) }));
import { appRouter } from "./routers";

const WRITING = [
  "messages.conversations.getOrCreate", "messages.messages.send",
  "forum.createPost", "forum.updatePost", "forum.createReply", "forum.toggleLike", "forum.incrementTriedThis", "forum.reactions.toggle",
  "gratitude.send", "playerProfiles.vouchPlayer", "game.endorse", "tools.endorse", "plays.endorse", "plays.submitPlay",
  "needsOffers.postNeed", "needsOffers.postOffer", "marketplace.addGift", "marketplace.addNeed",
  "features.create", "agreements.create", "economicSuggestions.create", "quests.create", "proposals.create",
  "govProposals.create", "govProposals.addComment", "governance.createStrawPoll", "governance.postPreMortemConcern",
];

describe("a banned member", () => {
  const caller = appRouter.createCaller({
    user: { id: 7, role: "user", email: "otto@meadow.example" }, authMethod: "legacy",
    req: { protocol: "https", ip: "10.92.0.9", headers: {} }, res: {},
  } as never) as unknown as Record<string, never>;

  it.each(WRITING)("can't write through %s", async (path) => {
    const ask = path.split(".").reduce<unknown>((at, step) => (at as Record<string, unknown>)[step], caller) as (input: unknown) => Promise<unknown>;
    await expect(ask({})).rejects.toMatchObject({ code: "FORBIDDEN", message: CANT_WRITE_MSG });
  });
});

/**
 * The site makes a set number of pictures a day, whoever asks for them
 * (server/_core/imageGeneration.ts). It starts again at midnight UTC.
 *
 * No database, and no picture is made: the image worker is played here.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.IMAGE_GEN_WORKER_URL = "https://pictures.example";
  process.env.IMAGE_GEN_SECRET = "test-only";
});

import type { TrpcContext } from "./_core/context";
import { ENV } from "./_core/env";
import { generateImage } from "./_core/imageGeneration";
import { logPictureFailure } from "./lib/pictureFailure";
import { imageStudioRouter } from "./routes/admin";
import { imagesRouter } from "./routes/global";

const worker = vi.fn();
const log = vi.spyOn(console, "error");

const picture = () => generateImage({ contentType: "forum", contentId: 1, contextText: "a garden" });
const answer = (call: Promise<unknown>) => call.then(() => "made", (e: Error) => e.message);
const several = (n: number, call: () => Promise<unknown> = picture) => Promise.all(Array.from({ length: n }, () => answer(call())));
const made = (n: number) => Array<string>(n).fill("made");
const full = (wait: string) => `The site has made as many pictures as it can for today. Please try again in about ${wait}.`;

let days = 0;

beforeEach(() => {
  // Each test has a day of its own, so it starts with nothing made.
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(Date.UTC(2027, 0, 4 + 3 * days++, 19, 30)) });
  worker.mockReset().mockImplementation(async () => Response.json({ key: "k", url: "https://assets.example/k.png" }));
  vi.stubGlobal("fetch", worker);
  log.mockReset().mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const later = (minutes: number) => vi.setSystemTime(Date.now() + minutes * 60_000);

describe("the day's pictures", () => {
  beforeEach(() => {
    vi.stubEnv("IMAGE_GEN_DAILY_BUDGET", "3");
  });

  it("stop at the number, even when they are all asked for at once", async () => {
    expect(await several(6)).toEqual([...made(3), ...Array(3).fill(full("5 hours"))]);
    expect(worker).toHaveBeenCalledTimes(3);
  });

  it("start again at midnight UTC, and the wait is never too short", async () => {
    await several(3);
    later(3 * 60 + 29); // 22:59
    expect(await several(1)).toEqual([full("2 hours")]);
    later(1); // 23:00
    expect(await several(1)).toEqual([full("60 minutes")]);
    later(59); // 23:59
    expect(await several(1)).toEqual([full("1 minute")]);
    later(1);
    expect(await several(4)).toEqual([...made(3), full("24 hours")]);
  });

  it("are logged once a day when they run out", async () => {
    await several(3);
    expect(log).not.toHaveBeenCalled();
    await several(5);
    expect(log).toHaveBeenCalledTimes(1);
    expect(log.mock.calls[0][0]).toContain("IMAGE_GEN_DAILY_BUDGET");
    later(24 * 60);
    await several(5);
    expect(log).toHaveBeenCalledTimes(2);
  });

  it("add no line for each post left without one, and any other failure still does", async () => {
    const post = () => picture().catch((e) => logPictureFailure("forum post 1", e));
    await Promise.all(Array.from({ length: 8 }, post));
    expect(log).toHaveBeenCalledTimes(1);

    later(24 * 60);
    worker.mockImplementation(async () => new Response("busy", { status: 500 }));
    await post();
    expect(log).toHaveBeenCalledTimes(2);
    expect(log.mock.calls[1][0]).toContain("forum post 1");
  });

  it("the studio shows the ones that were made, and says why when there are none", async () => {
    const admin = imageStudioRouter.createCaller({ user: { id: 990_302, role: "admin" }, req: { headers: {} }, res: {}, authMethod: null } as unknown as TrpcContext);
    const round = { mode: "create" as const, contentType: "blog" as const, title: "a garden", count: 4 };
    expect(await admin.generateVariations(round)).toEqual({ variations: Array(3).fill("https://assets.example/k.png"), keys: ["k", "k", "k"] });
    await expect(admin.generateVariations(round)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE", message: full("5 hours") });
  });

  it("count a try the worker could not finish, because it may have been paid for", async () => {
    worker.mockImplementation(async () => new Response("busy", { status: 500 }));
    const seen = await several(4);
    expect(seen.slice(0, 3)).toEqual(Array(3).fill("Image generation worker returned 500: busy"));
    expect(seen[3]).toBe(full("5 hours"));
  });

  it("are not used up while the worker is not set up", async () => {
    const url = ENV.imageGenWorkerUrl;
    ENV.imageGenWorkerUrl = "";
    try {
      for (const said of await several(5)) expect(said).toContain("Image generation not configured");
    } finally {
      ENV.imageGenWorkerUrl = url;
    }
    expect(await several(3)).toEqual(made(3));
  });

  it("are shared by everyone, and the person at the Generate button reads why", async () => {
    await several(3); // pictures for forum posts
    const member = imagesRouter.createCaller({ user: { id: 990_301, role: "user" }, req: { headers: {} }, res: {}, authMethod: null } as unknown as TrpcContext);
    await expect(member.generate({ context: "profile", title: "a garden" })).rejects.toMatchObject({
      code: "SERVICE_UNAVAILABLE",
      message: full("5 hours"),
    });
    expect(worker).toHaveBeenCalledTimes(3);
  });
});

describe("IMAGE_GEN_DAILY_BUDGET", () => {
  it.each([["not set", undefined], ["empty", ""], ["not a number", "lots"], ["negative", "-1"]])("%s: a thousand a day", async (_how, value) => {
    vi.stubEnv("IMAGE_GEN_DAILY_BUDGET", value);
    expect(await several(1001)).toEqual([...made(1000), full("5 hours")]);
  });

  it("0 takes the ceiling away", async () => {
    vi.stubEnv("IMAGE_GEN_DAILY_BUDGET", "0");
    expect(await several(1001)).toEqual(made(1001));
  });
});

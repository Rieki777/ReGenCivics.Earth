/**
 * The walk's storage takes files from the site's own storage code, byte for
 * byte. Real requests on this machine, no browser and no database.
 */
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { storageDelete, storagePut, storageStream } from "../../server/storage";
// @ts-expect-error a plain script, without types
import { fileStorage, storageSettings } from "./storage.mjs";

const PLAN = Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.alloc(3 * 1024 * 1024, "plan ")]);
let storage: Server;
let address: string;

beforeAll(async () => {
  storage = fileStorage();
  await new Promise<void>((r) => storage.listen(0, "127.0.0.1", r));
  address = `http://127.0.0.1:${(storage.address() as AddressInfo).port}`;
  for (const [name, value] of Object.entries(storageSettings(address))) vi.stubEnv(name, value as string);
});
afterAll(async () => {
  vi.unstubAllEnvs();
  await new Promise((r) => storage.close(r));
});

describe("the walk's file storage", () => {
  it("gives a 3 MB file back whole, at the address the site hands out", async () => {
    const { url } = await storagePut("uploads/7/plan.pdf", PLAN, "application/pdf");
    expect(url.startsWith(`${address}/`)).toBe(true);
    const answer = await fetch(url);
    expect(answer.headers.get("content-type")).toBe("application/pdf");
    expect(PLAN.equals(Buffer.from(await answer.arrayBuffer()))).toBe(true);
  });

  it("gives it to the site's own reader too", async () => {
    await storagePut("uploads/7/read.pdf", PLAN, "application/pdf");
    const { body, contentLength } = await storageStream("uploads/7/read.pdf");
    body.resume();
    expect(contentLength).toBe(PLAN.length);
  });

  it("says a file is missing when it never came, or was taken down", async () => {
    await expect(storageStream("uploads/7/never.pdf")).rejects.toMatchObject({ name: "NoSuchKey" });
    const { key, url } = await storagePut("uploads/7/gone.pdf", PLAN, "application/pdf");
    await storageDelete(key);
    expect((await fetch(url)).status).toBe(404);
  });
});

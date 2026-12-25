import { beforeEach, describe, expect, it, vi } from "vitest";

const send = vi.fn(async (_command: unknown) => ({}));
vi.mock("@aws-sdk/client-s3", () => {
  class Command { constructor(public input: Record<string, unknown>) {} }
  return {
    S3Client: class { send = send; },
    PutObjectCommand: class extends Command {},
    GetObjectCommand: class extends Command {},
    DeleteObjectCommand: class extends Command {},
  };
});

import { DeleteObjectCommand } from "@aws-sdk/client-s3";
import { storageDelete } from "./storage";

describe("taking a person's photo away for good", () => {
  beforeEach(() => {
    send.mockClear();
    vi.stubEnv("AWS_BUCKET_NAME", "the-bucket");
  });

  it("deletes the file somebody put here", async () => {
    for (const key of ["campaigns/3/images/V1StGXR8_Z5jdHi6B-myT.jpg", "uploads/7/V1StGXR8_Z5jdHi6B-myT.png"]) {
      await storageDelete(key);
      const command = send.mock.lastCall![0] as { input: unknown };
      expect(command).toBeInstanceOf(DeleteObjectCommand);
      expect(command.input).toEqual({ Bucket: "the-bucket", Key: key });
    }
  });

  it("never touches anything else in storage", async () => {
    for (const key of ["", "OfqiIKxSsWfMhFwN.webp", "core/home-hero-640.webp", "campaigns/demo/campaign-terra-nova-1241736.webp", "campaigns/3/images/", "campaigns/3/images", "uploads/7/../8/a.jpg", "uploads/", "/uploads/7/a.jpg", "generated/blog/a.png", "harvest/shots/1/a.jpg", "test/a.jpg"]) {
      await expect(storageDelete(key), key).rejects.toThrow("Not a file a person can take down");
    }
    expect(send).not.toHaveBeenCalled();
  });
});

import { describe, expect, it } from "vitest";
import { DrizzleQueryError } from "drizzle-orm";
import { isDuplicate } from "./isDuplicate";

const driver = (code: string) => Object.assign(new Error(code), { code });

describe("isDuplicate", () => {
  it("knows a row that is there already, as the driver says it and as Drizzle wraps it", () => {
    expect(isDuplicate(driver("ER_DUP_ENTRY"))).toBe(true);
    expect(isDuplicate({ errno: 1062 })).toBe(true);
    expect(isDuplicate(new DrizzleQueryError("insert into `votes` values (?)", [1], driver("ER_DUP_ENTRY")))).toBe(true);
  });
  it("takes nothing else for one", () => {
    expect(isDuplicate(new DrizzleQueryError("insert into `votes` values (?)", ["ER_DUP_ENTRY"], driver("ER_NO_SUCH_TABLE")))).toBe(false);
    for (const other of [null, undefined, "ER_DUP_ENTRY", new Error("Duplicate")]) expect(isDuplicate(other)).toBe(false);
  });
});

import { describe, expect, it } from "vitest";
import { normalizeReturnTo } from "@shared/oauthReturnTo";
import { isUpReturnPath, signInEmail } from "./lib/signInEmail";

const LINK = "https://regencivics.earth/api/auth/email/verify?token=abc123";
const from = (raw: string | null) => signInEmail(LINK, normalizeReturnTo(raw));

describe("the sign-in email speaks for the site it was asked from", () => {
  it("is United Planet's when sign-in started there", () => {
    for (const path of ["/up", "/up/passport", "/up/upgrades/school-meals-from-nearby-farms", "/up/quests?x=1", "/up#up-missions"]) {
      const email = from(path);
      expect(email.subject, path).toBe("Your United Planet sign-in link");
      expect(email.html).toContain("Sign in to United Planet");
      // The sender and the link are ReGen Civics', so it says why.
      expect(email.html).toContain("ReGen Civics hosts United Planet's site");
      // Its own frame, or the shared one adds ReGen Civics' banner around it.
      expect(email.skipBrandedWrap).toBe(true);
    }
  });

  it("stays ReGen Civics' everywhere else", () => {
    for (const path of [null, "/", "/profile", "/upgrade", "/updates", "/upload/up", "/community?next=/up", "//up.evil.example", "https://evil.example/up"]) {
      const email = from(path);
      expect(email.subject, String(path)).toBe("Your ReGen Civics login link");
      expect(email.html).not.toContain("United Planet");
      expect(email.skipBrandedWrap).toBeUndefined();
    }
  });

  it("carries the same single link either way, and nothing from the request", () => {
    for (const path of ["/profile", "/up/upgrades/x\"><script>alert(1)</script>"]) {
      const { html } = from(path);
      expect(html.match(/href="([^"]+)"/g)).toEqual([`href="${LINK}"`]);
      expect(html).not.toContain("<script");
      expect(html).not.toContain("alert(1)");
    }
  });

  it("reads the path, not the query, to tell the two apart", () => {
    expect(isUpReturnPath("/up?x")).toBe(true);
    expect(isUpReturnPath("/profile?from=/up/passport")).toBe(false);
    expect(isUpReturnPath(null)).toBe(false);
  });
});

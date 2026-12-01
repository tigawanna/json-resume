import { AuthSnapshot, defaultAuthClaims, signedOutSnapshot } from "@/services/auth/types";
import { describe, expect, it } from "vite-plus/test";
import { shouldOfferWaitlistClaim } from "./claim";

function snapshot({
  waitlist = false,
  premium = false,
}: { waitlist?: boolean; premium?: boolean } = {}): AuthSnapshot {
  return {
    ...signedOutSnapshot({ provider: "firebase" }),
    status: "authenticated",
    user: {
      id: "user-1",
      email: "person@example.com",
      name: null,
      image: null,
      emailVerified: true,
      role: null,
    },
    claims: {
      ...defaultAuthClaims,
      waitlist,
      entitlements: premium ? ["premium"] : [],
    },
  };
}

describe("explicit waitlist claim offer", () => {
  it("offers claim for a verified account without waitlist or premium claims", () => {
    expect(shouldOfferWaitlistClaim({ snapshot: snapshot(), userId: "user-1" })).toBe(true);
  });

  it("hides claim when email is not verified", () => {
    const unverified = snapshot();
    if (unverified.user) unverified.user.emailVerified = false;
    expect(shouldOfferWaitlistClaim({ snapshot: unverified, userId: "user-1" })).toBe(false);
  });

  it("skips accounts already projected as waitlisted or premium", () => {
    expect(
      shouldOfferWaitlistClaim({ snapshot: snapshot({ waitlist: true }), userId: "user-1" }),
    ).toBe(false);
    expect(
      shouldOfferWaitlistClaim({ snapshot: snapshot({ premium: true }), userId: "user-1" }),
    ).toBe(false);
  });

  it("skips loading, anonymous, and missing-user states", () => {
    expect(shouldOfferWaitlistClaim({ snapshot: snapshot(), userId: null })).toBe(false);
    expect(
      shouldOfferWaitlistClaim({
        snapshot: { ...signedOutSnapshot({ provider: "firebase" }), status: "loading" },
        userId: "user-1",
      }),
    ).toBe(false);
    expect(
      shouldOfferWaitlistClaim({
        snapshot: signedOutSnapshot({ provider: "firebase" }),
        userId: "user-1",
      }),
    ).toBe(false);
  });
});

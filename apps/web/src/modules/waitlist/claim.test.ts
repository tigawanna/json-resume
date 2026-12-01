import { AuthSnapshot, defaultAuthClaims, signedOutSnapshot } from "@/services/auth/types";
import { describe, expect, it } from "vite-plus/test";
import { shouldClaimWaitlist } from "./claim";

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

describe("automatic waitlist claim", () => {
  it("claims once for a signed-in account without waitlist or premium claims", () => {
    expect(shouldClaimWaitlist({ snapshot: snapshot(), userId: "user-1" })).toBe(true);
  });

  it("skips accounts already projected as waitlisted or premium", () => {
    expect(shouldClaimWaitlist({ snapshot: snapshot({ waitlist: true }), userId: "user-1" })).toBe(
      false,
    );
    expect(shouldClaimWaitlist({ snapshot: snapshot({ premium: true }), userId: "user-1" })).toBe(
      false,
    );
  });

  it("skips loading, anonymous, and missing-user states", () => {
    expect(shouldClaimWaitlist({ snapshot: snapshot(), userId: null })).toBe(false);
    expect(
      shouldClaimWaitlist({
        snapshot: { ...signedOutSnapshot({ provider: "firebase" }), status: "loading" },
        userId: "user-1",
      }),
    ).toBe(false);
    expect(
      shouldClaimWaitlist({
        snapshot: signedOutSnapshot({ provider: "firebase" }),
        userId: "user-1",
      }),
    ).toBe(false);
  });
});

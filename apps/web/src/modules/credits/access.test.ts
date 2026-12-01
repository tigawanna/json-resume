import { AuthSnapshot, defaultAuthClaims, signedOutSnapshot } from "@/services/auth/types";
import { describe, expect, it } from "vite-plus/test";
import { canReadCredits, classifyCreditsAccess, hasPremium } from "./access";

const user = {
  id: "firebase-user-1",
  email: "person@example.com",
  name: "Person",
  image: null,
  emailVerified: true,
  role: null,
};

function authenticatedSnapshot({ premium = false }: { premium?: boolean } = {}): AuthSnapshot {
  return {
    ...signedOutSnapshot({ provider: "firebase" }),
    status: "authenticated",
    user,
    claims: {
      ...defaultAuthClaims,
      entitlements: premium ? ["premium"] : [],
      premium: premium ? { source: "waitlist", tier: "pro" } : null,
      waitlist: premium,
    },
  };
}

describe("credits access", () => {
  it("classifies loading and anonymous snapshots without granting access", () => {
    expect(
      classifyCreditsAccess({
        snapshot: { ...signedOutSnapshot({ provider: "firebase" }), status: "loading" },
      }),
    ).toBe("loading");
    expect(classifyCreditsAccess({ snapshot: signedOutSnapshot({ provider: "firebase" }) })).toBe(
      "anonymous",
    );
  });

  it("classifies signed-in free and premium snapshots", () => {
    expect(classifyCreditsAccess({ snapshot: authenticatedSnapshot() })).toBe("free");
    expect(classifyCreditsAccess({ snapshot: authenticatedSnapshot({ premium: true }) })).toBe(
      "premium",
    );
  });

  it("requires verified premium entitlement, not premium metadata alone", () => {
    const snapshot = authenticatedSnapshot();
    snapshot.claims.premium = { source: "admin", tier: "pro" };

    expect(hasPremium({ snapshot })).toBe(false);
    expect(classifyCreditsAccess({ snapshot })).toBe("free");
  });

  it("fails closed for an authenticated status without a user", () => {
    const snapshot = { ...authenticatedSnapshot({ premium: true }), user: null };

    expect(hasPremium({ snapshot })).toBe(false);
    expect(classifyCreditsAccess({ snapshot })).toBe("anonymous");
  });

  it("only pings Nest credits for a verified premium wallet", () => {
    const premium = authenticatedSnapshot({ premium: true });
    premium.claims.creditsAvailable = true;
    expect(canReadCredits({ snapshot: premium })).toBe(true);

    const unverified = authenticatedSnapshot({ premium: true });
    unverified.claims.creditsAvailable = true;
    if (unverified.user) unverified.user.emailVerified = false;
    expect(canReadCredits({ snapshot: unverified })).toBe(false);

    const free = authenticatedSnapshot();
    free.claims.creditsAvailable = true;
    expect(canReadCredits({ snapshot: free })).toBe(false);
  });
});

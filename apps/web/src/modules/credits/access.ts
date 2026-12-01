import { AuthSnapshot } from "@/services/auth/types";

export type CreditsAccess = "loading" | "anonymous" | "free" | "premium";

export function hasPremium({ snapshot }: { snapshot: AuthSnapshot }): boolean {
  return (
    snapshot.status === "authenticated" &&
    snapshot.user !== null &&
    snapshot.claims.entitlements.includes("premium")
  );
}

export function classifyCreditsAccess({ snapshot }: { snapshot: AuthSnapshot }): CreditsAccess {
  if (snapshot.status === "loading") return "loading";
  if (snapshot.status === "unauthenticated" || snapshot.user === null) return "anonymous";
  if (hasPremium({ snapshot })) return "premium";
  return "free";
}

/**
 * Fast pre-request gate. `creditsAvailable` is a derived claim from Postgres;
 * without an authenticated Firebase session and that claim, no Nest credits
 * endpoint should be pinged at all.
 */
export function canReadCredits({ snapshot }: { snapshot: AuthSnapshot }): boolean {
  return (
    hasPremium({ snapshot }) &&
    snapshot.user?.emailVerified === true &&
    snapshot.claims.creditsAvailable === true
  );
}

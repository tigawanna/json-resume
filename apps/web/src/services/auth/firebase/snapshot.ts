import type { FirebaseSession } from "@/lib/firebase/auth";
import {
  type AuthResult,
  type AuthSnapshot,
  defaultAuthClaims,
  readAppRole,
  readClaimVersion,
  readCreditsAvailable,
  readEntitlements,
  readPremium,
  readWaitlist,
  signedOutSnapshot,
} from "../types";

export function firebaseLoadingSnapshot(): AuthSnapshot {
  return {
    provider: "firebase",
    status: "loading",
    user: null,
    claims: defaultAuthClaims,
    error: null,
  };
}

export function firebaseSessionSnapshot({
  session,
}: {
  session: FirebaseSession | null;
}): AuthSnapshot {
  if (!session) return signedOutSnapshot({ provider: "firebase" });
  return {
    provider: "firebase",
    status: "authenticated",
    user: {
      id: session.user.uid,
      email: session.user.email,
      name: session.user.displayName,
      image: session.user.photoURL,
      emailVerified: session.user.emailVerified,
      createdAt: session.user.createdAt,
      role: readAppRole({ value: session.claims.appRole }),
    },
    claims: {
      entitlements: readEntitlements({ value: session.claims.entitlements }),
      premium: readPremium({ value: session.claims.premium }),
      waitlist: readWaitlist({ value: session.claims.waitlist }),
      creditsAvailable: readCreditsAvailable({ value: session.claims.creditsAvailable }),
      claimVersion: readClaimVersion({ value: session.claims.claimVersion }),
      appRole: readAppRole({ value: session.claims.appRole }),
    },
    error: null,
  };
}

export function firebaseResult({ snapshot }: { snapshot: AuthSnapshot }): AuthResult {
  return { user: snapshot.user, redirectUrl: null };
}

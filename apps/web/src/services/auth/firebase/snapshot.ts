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
    },
    claims: {
      entitlements: readEntitlements(session.claims.entitlements),
      premium: readPremium(session.claims.premium),
      waitlist: readWaitlist(session.claims.waitlist),
      creditsAvailable: readCreditsAvailable(session.claims.creditsAvailable),
      claimVersion: readClaimVersion(session.claims.claimVersion),
      appRole: readAppRole(session.claims.appRole),
    },
    error: null,
  };
}

export function firebaseResult({ snapshot }: { snapshot: AuthSnapshot }): AuthResult {
  return { user: snapshot.user, redirectUrl: null };
}

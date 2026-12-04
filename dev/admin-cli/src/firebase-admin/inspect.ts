import type { UserRecord } from "firebase-admin/auth";
import { isObject } from "./util.js";

type ClaimsStatus = "checked" | "none" | "unverified";

type DerivedClaims = {
  entitlements: string[];
  isPremium: boolean;
  onWaitlist: boolean;
  creditsAvailable: boolean;
  appRole: string | null;
  claimVersion: number | null;
};

export type InspectedUser = {
  uid: string;
  email: string | null;
  emailVerified: boolean;
  disabled: boolean;
  claims: {
    status: ClaimsStatus;
    value: Record<string, unknown> | null;
    bytes: number | null;
  };
  derived: DerivedClaims | null;
  raw: ReturnType<UserRecord["toJSON"]>;
};

/** Only verified users get their claims projected into `derived`. */
export function inspectUser({ record }: { record: UserRecord }): InspectedUser {
  const claims = isObject(record.customClaims) ? record.customClaims : null;

  let status: ClaimsStatus;
  if (!record.emailVerified) status = "unverified";
  else if (claims) status = "checked";
  else status = "none";

  return {
    uid: record.uid,
    email: record.email ?? null,
    emailVerified: record.emailVerified,
    disabled: record.disabled,
    claims: {
      status,
      value: claims,
      bytes: claims ? Buffer.byteLength(JSON.stringify(claims), "utf8") : null,
    },
    derived: !record.emailVerified || !claims ? null : deriveClaims({ claims }),
    raw: record.toJSON(),
  };
}

function deriveClaims({ claims }: { claims: Record<string, unknown> }): DerivedClaims {
  const entitlements = Array.isArray(claims.entitlements)
    ? claims.entitlements.filter((item): item is string => typeof item === "string")
    : [];
  const premium = isObject(claims.premium) ? claims.premium : null;

  return {
    entitlements,
    isPremium: entitlements.includes("premium") || premium !== null,
    onWaitlist: claims.waitlist === true,
    creditsAvailable: claims.creditsAvailable === true,
    appRole: typeof claims.appRole === "string" ? claims.appRole : null,
    claimVersion: typeof claims.claimVersion === "number" ? claims.claimVersion : null,
  };
}

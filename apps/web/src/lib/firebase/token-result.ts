import { getIdTokenResult, type User } from "@firebase/auth";

export type FirebaseTokenResult = {
  token: string;
  expiresAtMs: number;
};

/**
 * The Firebase SDK owns token parsing and expiry. Never decode an ID token by
 * hand: `expirationTime` already carries the SDK's authoritative expiry.
 */
export async function readFirebaseToken({ user }: { user: User }): Promise<FirebaseTokenResult> {
  const result = await getIdTokenResult(user);
  const expiresAtMs = Date.parse(result.expirationTime);
  return {
    token: result.token,
    expiresAtMs: Number.isFinite(expiresAtMs) ? expiresAtMs : Date.now() + 60_000,
  };
}

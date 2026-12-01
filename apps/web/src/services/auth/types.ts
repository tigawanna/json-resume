import { authErrorMessage } from "./errors/firebase-message";

export const authProviders = ["firebase"] as const;

export type AuthProvider = (typeof authProviders)[number];
export type AuthStatus = "loading" | "authenticated" | "unauthenticated";
export type OAuthProvider = "github" | "google";

export type AuthUser = {
  id: string;
  email: string | null;
  name: string | null;
  image: string | null;
  emailVerified: boolean;
};

export type PremiumClaims = {
  source: "waitlist" | "purchase" | "admin";
  tier: string | null;
};

export type AuthClaims = {
  entitlements: readonly string[];
  premium: PremiumClaims | null;
  waitlist: boolean;
  creditsAvailable: boolean;
  claimVersion: number;
  appRole: string | null;
};

export const defaultAuthClaims: AuthClaims = {
  entitlements: [],
  premium: null,
  waitlist: false,
  creditsAvailable: false,
  claimVersion: 0,
  appRole: null,
};

export type AuthSnapshot = {
  provider: AuthProvider;
  status: AuthStatus;
  user: AuthUser | null;
  claims: AuthClaims;
  error: AuthError | null;
};

export type AuthResult = {
  user: AuthUser | null;
  redirectUrl: string | null;
};

export type PasswordInput = {
  email: string;
  password: string;
};

export type SignupInput = PasswordInput & {
  name: string;
  image?: string | null;
};

export type OAuthInput = {
  provider: OAuthProvider;
  returnTo: string;
};

export interface AuthService {
  readonly provider: AuthProvider;
  getSnapshot(): AuthSnapshot;
  getServerSnapshot(): AuthSnapshot;
  observe(input: { onChange: (snapshot: AuthSnapshot) => void }): () => void;
  signInWithPassword(input: PasswordInput): Promise<AuthResult>;
  signUpWithPassword(input: SignupInput): Promise<AuthResult>;
  signInWithOAuth(input: OAuthInput): Promise<AuthResult>;
  requestPasswordReset(input: { email: string }): Promise<void>;
  confirmPasswordReset(input: { oobCode: string; newPassword: string }): Promise<void>;
  sendEmailVerification(): Promise<void>;
  applyEmailVerification(input: { oobCode: string }): Promise<void>;
  reloadUser(): Promise<void>;
  signOut(): Promise<void>;
  getIdToken(input?: { forceRefresh?: boolean }): Promise<string | null>;
  /** Firebase-managed token and SDK-reported expiry; no manual JWT decoding. */
  getTokenResult(): Promise<{ token: string; expiresAtMs: number } | null>;
  refreshClaims(): Promise<void>;
  deleteAccount(): Promise<void>;
  /** Resolves once auth has left the loading state. Null when signed out. */
  readViewer(): Promise<AuthViewerUser | null>;
}

export type AuthViewerUser = {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  image: string | null;
  role: string | null;
  banned: boolean | null;
  banReason: string | null;
  banExpires: string | null;
  createdAt: string;
  updatedAt: string;
};

export class AuthError extends Error {
  readonly code: string;

  constructor({ code, message, cause }: { code: string; message: string; cause?: unknown }) {
    super(message, { cause });
    this.name = "AuthError";
    this.code = code;
  }
}

export function normalizeAuthError({
  error,
  fallback,
}: {
  error: unknown;
  fallback: string;
}): AuthError {
  if (error instanceof AuthError) return error;
  if (typeof error === "object" && error !== null) {
    const code = "code" in error && typeof error.code === "string" ? error.code : "AUTH_ERROR";
    const rawMessage =
      "message" in error && typeof error.message === "string" ? error.message : undefined;
    return new AuthError({
      code,
      message: authErrorMessage({ code, message: rawMessage, fallback }),
      cause: error,
    });
  }
  return new AuthError({ code: "AUTH_ERROR", message: fallback, cause: error });
}

export function readEntitlements({ value }: { value: unknown }): readonly string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((entry): entry is string => typeof entry === "string");
}

export function readPremium({ value }: { value: unknown }): PremiumClaims | null {
  if (typeof value !== "object" || value === null) return null;
  const source = "source" in value ? value.source : null;
  if (source !== "waitlist" && source !== "purchase" && source !== "admin") return null;
  const rawTier = "tier" in value ? value.tier : null;
  const tier = typeof rawTier === "string" && rawTier.length > 0 ? rawTier : null;
  return { source, tier };
}

export function readWaitlist({ value }: { value: unknown }): boolean {
  return value === true;
}

export function readCreditsAvailable({ value }: { value: unknown }): boolean {
  return value === true;
}

export function readClaimVersion({ value }: { value: unknown }): number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : 0;
}

export function readAppRole({ value }: { value: unknown }): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

export function signedOutSnapshot({
  provider,
  error = null,
}: {
  provider: AuthProvider;
  error?: AuthError | null;
}): AuthSnapshot {
  return {
    provider,
    status: "unauthenticated",
    user: null,
    claims: defaultAuthClaims,
    error,
  };
}

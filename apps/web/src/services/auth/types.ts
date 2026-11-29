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

export type AuthClaims = {
  entitlements: readonly string[];
  appRole: string | null;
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
  banned: null;
  banReason: null;
  banExpires: null;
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

export function readEntitlements(value: unknown): readonly string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((entry): entry is string => typeof entry === "string");
}

export function readAppRole(value: unknown): string | null {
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
    claims: { entitlements: [], appRole: null },
    error,
  };
}

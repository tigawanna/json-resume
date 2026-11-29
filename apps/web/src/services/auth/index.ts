import { clientEnv } from "@/lib/env/client-env";
import { createFirebaseAuthGateway } from "@/lib/firebase/auth";
import { firebaseConfig } from "@/lib/firebase/config";
import { createBetterAuthAdapter } from "./better-auth/adapter";
import { createBetterAuthGateway } from "./better-auth/gateway";
import { createFirebaseAdapter } from "./firebase/adapter";
import type { AuthPort, AuthProvider } from "./port";

export function createAuthService({
  provider,
  betterAuth,
  firebase,
}: {
  provider: AuthProvider;
  betterAuth: AuthPort;
  firebase: AuthPort | null;
}): AuthPort {
  if (provider === "better-auth") return betterAuth;
  if (!firebase)
    throw new Error("Firebase Auth is selected but its public configuration is missing");
  return firebase;
}

const betterAuth = createBetterAuthAdapter({ gateway: createBetterAuthGateway() });
const firebase = createFirebaseAdapter({
  gateway: createFirebaseAuthGateway({ config: firebaseConfig }),
});

export const authService = createAuthService({
  provider: clientEnv.VITE_AUTH_PROVIDER,
  betterAuth,
  firebase,
});

export { AuthError } from "./port";
export type {
  AuthClaims,
  AuthPort,
  AuthProvider,
  AuthResult,
  AuthSnapshot,
  AuthUser,
  OAuthInput,
  OAuthProvider,
  PasswordInput,
  SignupInput,
} from "./port";

import { clientEnv } from "@/lib/env/client-env";
import { createFirebaseAuthGateway } from "@/lib/firebase/auth";
import { firebaseConfig } from "@/lib/firebase/config";
import { createFirebaseAdapter } from "./firebase/adapter";

export const authService = createFirebaseAdapter({
  gateway: createFirebaseAuthGateway({
    config: {
      ...firebaseConfig,
      projectId: clientEnv.VITE_FIREBASE_PROJECT_ID ?? firebaseConfig.projectId,
    },
    emulatorHost: clientEnv.VITE_FIREBASE_AUTH_EMULATOR_HOST,
  }),
});

export { AuthError } from "./types";
export type {
  AuthClaims,
  AuthProvider,
  AuthResult,
  AuthService,
  AuthSnapshot,
  AuthUser,
  AuthViewerUser,
  OAuthInput,
  OAuthProvider,
  PasswordInput,
  PremiumClaims,
  SignupInput,
} from "./types";

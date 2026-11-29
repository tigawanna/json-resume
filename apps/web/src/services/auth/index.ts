import { createFirebaseAuthGateway } from "@/lib/firebase/auth";
import { firebaseConfig } from "@/lib/firebase/config";
import { createFirebaseAdapter } from "./firebase/adapter";

export const authService = createFirebaseAdapter({
  gateway: createFirebaseAuthGateway({ config: firebaseConfig }),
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
  SignupInput,
} from "./types";

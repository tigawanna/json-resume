import {
  type Auth,
  GithubAuthProvider,
  GoogleAuthProvider,
  applyActionCode,
  confirmPasswordReset,
  connectAuthEmulator,
  createUserWithEmailAndPassword,
  deleteUser,
  getAuth,
  getIdToken,
  getIdTokenResult,
  onIdTokenChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
} from "@firebase/auth";
import { getFirebaseApp } from "./app";
import { type FirebaseConfig, authActionUrl } from "./config";
import { type FirebaseTokenResult, readFirebaseToken } from "./token-result";

export type FirebaseIdentity = {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
  emailVerified: boolean;
  createdAt: string | null;
};

export type FirebaseSession = {
  user: FirebaseIdentity;
  claims: Record<string, unknown>;
};

export type FirebaseAuthEvent = {
  session: FirebaseSession | null;
  error: unknown;
};

export interface FirebaseAuthGateway {
  observe(input: { onChange: (event: FirebaseAuthEvent) => void }): () => void;
  getCurrentSession(): Promise<FirebaseSession | null>;
  signInWithPassword(input: { email: string; password: string }): Promise<FirebaseSession>;
  signUpWithPassword(input: {
    email: string;
    password: string;
    name: string;
  }): Promise<FirebaseSession>;
  signInWithOAuth(input: { provider: "github" | "google" }): Promise<FirebaseSession>;
  requestPasswordReset(input: { email: string; continueUrl?: string }): Promise<void>;
  confirmPasswordReset(input: { oobCode: string; newPassword: string }): Promise<void>;
  sendEmailVerification(input?: { continueUrl?: string }): Promise<void>;
  applyEmailVerification(input: { oobCode: string }): Promise<void>;
  reloadUser(): Promise<FirebaseSession | null>;
  getIdToken(input: { forceRefresh: boolean }): Promise<string | null>;
  getTokenResult(): Promise<FirebaseTokenResult | null>;
  refreshClaims(): Promise<FirebaseSession | null>;
  signOut(): Promise<void>;
  deleteAccount(): Promise<void>;
}

export function createFirebaseAuthGateway({
  config,
  emulatorHost,
}: {
  config: FirebaseConfig;
  emulatorHost?: string;
}): FirebaseAuthGateway {
  let authInstance: Auth | null = null;
  let emulatorConnected = false;

  const auth = () => {
    if (typeof window === "undefined")
      throw new Error("Firebase Auth is only available in the browser");
    if (!authInstance) {
      authInstance = getAuth(getFirebaseApp({ config }));
    }
    if (emulatorHost && !emulatorConnected) {
      connectAuthEmulator(authInstance, `http://${emulatorHost}`, { disableWarnings: true });
      emulatorConnected = true;
    }
    return authInstance;
  };

  return {
    observe({ onChange }) {
      let version = 0;
      const unsubscribe = onIdTokenChanged(auth(), (user) => {
        const current = ++version;
        if (!user) {
          onChange({ session: null, error: null });
          return;
        }
        void readSession({ user }).then(
          (session) => {
            if (current === version) onChange({ session, error: null });
          },
          (error: unknown) => {
            if (current === version) onChange({ session: null, error });
          },
        );
      });
      return () => {
        version += 1;
        unsubscribe();
      };
    },
    async getCurrentSession() {
      const instance = auth();
      await instance.authStateReady();
      const user = instance.currentUser;
      return user ? readSession({ user }) : null;
    },
    async signInWithPassword(input) {
      const credential = await signInWithEmailAndPassword(auth(), input.email, input.password);
      return readSession({ user: credential.user });
    },
    async signUpWithPassword(input) {
      const credential = await createUserWithEmailAndPassword(auth(), input.email, input.password);
      await updateProfile(credential.user, { displayName: input.name });
      return readSession({ user: credential.user });
    },
    async signInWithOAuth({ provider }) {
      const authProvider =
        provider === "github" ? new GithubAuthProvider() : new GoogleAuthProvider();
      const credential = await signInWithPopup(auth(), authProvider);
      return readSession({ user: credential.user });
    },
    async requestPasswordReset(input) {
      await sendPasswordResetEmail(auth(), input.email, {
        url: input.continueUrl ?? authActionUrl(),
        handleCodeInApp: false,
      });
    },
    async confirmPasswordReset(input) {
      await confirmPasswordReset(auth(), input.oobCode, input.newPassword);
    },
    async sendEmailVerification(input = {}) {
      const user = auth().currentUser;
      if (!user) throw new Error("No authenticated user");
      await sendEmailVerification(user, {
        url: input.continueUrl ?? authActionUrl(),
        handleCodeInApp: false,
      });
    },
    async applyEmailVerification(input) {
      await applyActionCode(auth(), input.oobCode);
    },
    async reloadUser() {
      const user = auth().currentUser;
      if (!user) return null;
      await user.reload();
      return readSession({ user, forceRefresh: true });
    },
    async getIdToken({ forceRefresh }) {
      const user = auth().currentUser;
      return user ? getIdToken(user, forceRefresh) : null;
    },
    async getTokenResult() {
      const user = auth().currentUser;
      return user ? readFirebaseToken({ user }) : null;
    },
    async refreshClaims() {
      const user = auth().currentUser;
      if (!user) return null;
      return readSession({ user, forceRefresh: true });
    },
    async signOut() {
      await signOut(auth());
    },
    async deleteAccount() {
      const user = auth().currentUser;
      if (!user) throw new Error("No authenticated user");
      await deleteUser(user);
    },
  };
}

async function readSession({
  user,
  forceRefresh = false,
}: {
  user: Parameters<typeof getIdTokenResult>[0];
  forceRefresh?: boolean;
}): Promise<FirebaseSession> {
  const result = await getIdTokenResult(user, forceRefresh);
  return {
    user: {
      uid: user.uid,
      email: user.email,
      displayName: user.displayName,
      photoURL: user.photoURL,
      emailVerified: user.emailVerified,
      createdAt: user.metadata.creationTime ?? null,
    },
    claims: result.claims,
  };
}

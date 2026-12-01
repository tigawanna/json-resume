import type { FirebaseAuthEvent, FirebaseAuthGateway } from "@/lib/firebase/auth";
import { readAuthViewer } from "../read-viewer";
import {
  type AuthService,
  type AuthSnapshot,
  normalizeAuthError,
  signedOutSnapshot,
} from "../types";
import { firebaseLoadingSnapshot, firebaseResult, firebaseSessionSnapshot } from "./snapshot";

export function createFirebaseAdapter({ gateway }: { gateway: FirebaseAuthGateway }): AuthService {
  const listeners = new Set<(snapshot: AuthSnapshot) => void>();
  const serverSnapshot = firebaseLoadingSnapshot();
  let snapshot = serverSnapshot;
  let listening = false;
  // Bumped on every authoritative snapshot change so a late hydrate cannot overwrite sign-in.
  let eventVersion = 0;

  const emit = (next: AuthSnapshot) => {
    snapshot = next;
    for (const listener of listeners) listener(next);
  };

  const applyEvent = ({ session, error }: FirebaseAuthEvent) => {
    if (error) {
      emit(
        signedOutSnapshot({
          provider: "firebase",
          error: normalizeAuthError({ error, fallback: "Could not load your Firebase session" }),
        }),
      );
      return;
    }
    emit(firebaseSessionSnapshot({ session }));
  };

  const hydrate = async () => {
    const version = ++eventVersion;
    try {
      const session = await gateway.getCurrentSession();
      // Skip if sign-in, sign-out, or onIdTokenChanged already moved the version.
      if (version === eventVersion) applyEvent({ session, error: null });
    } catch (error: unknown) {
      if (version === eventVersion) applyEvent({ session: null, error });
    }
  };

  const reload = async () => {
    const session = await gateway.reloadUser();
    emit(firebaseSessionSnapshot({ session }));
  };

  const auth: AuthService = {
    provider: "firebase",
    getSnapshot: () => snapshot,
    getServerSnapshot: () => serverSnapshot,
    observe({ onChange }) {
      listeners.add(onChange);
      // New subscribers get the current session immediately; do not re-read Auth.
      if (snapshot.status !== "loading") onChange(snapshot);
      if (!listening) {
        listening = true;
        gateway.observe({
          onChange: (event) => {
            eventVersion += 1;
            applyEvent(event);
          },
        });
        void hydrate();
      }
      return () => listeners.delete(onChange);
    },
    async signInWithPassword(input) {
      try {
        const session = await gateway.signInWithPassword(input);
        eventVersion += 1; // Invalidate any hydrate that started while the popup/form was in flight.
        emit(firebaseSessionSnapshot({ session }));
        return firebaseResult({ snapshot });
      } catch (error: unknown) {
        throw normalizeAuthError({ error, fallback: "Could not sign in" });
      }
    },
    async signUpWithPassword(input) {
      try {
        const session = await gateway.signUpWithPassword(input);
        eventVersion += 1; // Same as sign-in: drop a stale signed-out hydrate.
        emit(firebaseSessionSnapshot({ session }));
        return firebaseResult({ snapshot });
      } catch (error: unknown) {
        throw normalizeAuthError({ error, fallback: "Could not sign up" });
      }
    },
    async signInWithOAuth(input) {
      try {
        const session = await gateway.signInWithOAuth({ provider: input.provider });
        eventVersion += 1; // Google/GitHub can finish after the first hydrate already started.
        emit(firebaseSessionSnapshot({ session }));
        return firebaseResult({ snapshot });
      } catch (error: unknown) {
        throw normalizeAuthError({ error, fallback: "Could not sign in with OAuth" });
      }
    },
    async requestPasswordReset(input) {
      try {
        await gateway.requestPasswordReset(input);
      } catch (error: unknown) {
        throw normalizeAuthError({ error, fallback: "Could not send the reset email" });
      }
    },
    async confirmPasswordReset(input) {
      try {
        await gateway.confirmPasswordReset(input);
      } catch (error: unknown) {
        throw normalizeAuthError({ error, fallback: "Could not reset your password" });
      }
    },
    async sendEmailVerification() {
      try {
        await gateway.sendEmailVerification();
      } catch (error: unknown) {
        throw normalizeAuthError({ error, fallback: "Could not send the verification email" });
      }
    },
    async applyEmailVerification(input) {
      try {
        await gateway.applyEmailVerification(input);
        await reload();
      } catch (error: unknown) {
        throw normalizeAuthError({ error, fallback: "Could not verify your email" });
      }
    },
    async reloadUser() {
      try {
        await reload();
      } catch (error: unknown) {
        throw normalizeAuthError({ error, fallback: "Could not refresh your session" });
      }
    },
    async signOut() {
      try {
        await gateway.signOut();
        emit(signedOutSnapshot({ provider: "firebase" }));
      } catch (error: unknown) {
        throw normalizeAuthError({ error, fallback: "Could not sign out" });
      }
    },
    async getIdToken({ forceRefresh = false } = {}) {
      try {
        return await gateway.getIdToken({ forceRefresh });
      } catch (error: unknown) {
        throw normalizeAuthError({ error, fallback: "Could not retrieve an ID token" });
      }
    },
    async getTokenResult() {
      try {
        return await gateway.getTokenResult();
      } catch (error: unknown) {
        throw normalizeAuthError({ error, fallback: "Could not load your Firebase session" });
      }
    },
    async refreshClaims() {
      try {
        const session = await gateway.refreshClaims();
        emit(firebaseSessionSnapshot({ session }));
      } catch (error: unknown) {
        throw normalizeAuthError({ error, fallback: "Could not refresh claims" });
      }
    },
    async deleteAccount() {
      try {
        await gateway.deleteAccount();
        emit(signedOutSnapshot({ provider: "firebase" }));
      } catch (error: unknown) {
        throw normalizeAuthError({ error, fallback: "Could not delete your account" });
      }
    },
    readViewer() {
      return readAuthViewer({
        getIdToken: () => auth.getIdToken(),
        observe: (input) => auth.observe(input),
      });
    },
  };
  return auth;
}

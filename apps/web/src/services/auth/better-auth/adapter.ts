import { readAuthViewer } from "../read-viewer";
import {
  type AuthResult,
  type AuthService,
  type AuthSnapshot,
  normalizeAuthError,
  readAppRole,
  signedOutSnapshot,
} from "../types";
import type { BetterAuthGateway, BetterAuthSessionIdentity } from "./gateway";

export function createBetterAuthAdapter({ gateway }: { gateway: BetterAuthGateway }): AuthService {
  const listeners = new Set<(snapshot: AuthSnapshot) => void>();
  const serverSnapshot = loadingSnapshot();
  let snapshot = serverSnapshot;
  let refreshVersion = 0;
  let listening = false;

  const emit = (next: AuthSnapshot) => {
    snapshot = next;
    for (const listener of listeners) listener(next);
  };

  const refresh = async () => {
    const version = ++refreshVersion;
    const { data, error } = await gateway.getSession();
    if (version !== refreshVersion) return;
    if (error) {
      emit({
        ...snapshot,
        error: normalizeAuthError({ error, fallback: "Could not load your session" }),
      });
      return;
    }
    emit(sessionSnapshot({ session: data }));
  };

  const auth: AuthService = {
    provider: "better-auth",
    getSnapshot: () => snapshot,
    getServerSnapshot: () => serverSnapshot,
    observe({ onChange }) {
      listeners.add(onChange);
      if (!listening) {
        listening = true;
        gateway.listenForSessionChanges({ onChange: () => void refresh() });
      }
      void refresh();
      return () => listeners.delete(onChange);
    },
    async signInWithPassword(input) {
      const { error } = await gateway.signInWithPassword(input);
      if (error) throw normalizeAuthError({ error, fallback: "Could not sign in" });
      await refresh();
      return resultFromSnapshot({ snapshot });
    },
    async signUpWithPassword(input) {
      const { error } = await gateway.signUpWithPassword(input);
      if (error) throw normalizeAuthError({ error, fallback: "Could not sign up" });
      await refresh();
      return resultFromSnapshot({ snapshot });
    },
    async signInWithOAuth(input) {
      const { data, error } = await gateway.signInWithOAuth(input);
      if (error) throw normalizeAuthError({ error, fallback: "Could not start OAuth sign-in" });
      const redirectUrl = readRedirectUrl({ data });
      if (redirectUrl) return { user: null, redirectUrl };
      await refresh();
      return resultFromSnapshot({ snapshot });
    },
    async signOut() {
      try {
        await gateway.signOut();
        emit(signedOutSnapshot({ provider: "better-auth" }));
      } catch (error: unknown) {
        throw normalizeAuthError({ error, fallback: "Could not sign out" });
      }
    },
    async getIdToken() {
      try {
        return await gateway.getAccessToken();
      } catch (error: unknown) {
        throw normalizeAuthError({ error, fallback: "Could not retrieve an access token" });
      }
    },
    async refreshClaims() {
      await refresh();
    },
    async deleteAccount() {
      try {
        await gateway.deleteAccount();
        emit(signedOutSnapshot({ provider: "better-auth" }));
      } catch (error: unknown) {
        throw normalizeAuthError({ error, fallback: "Could not delete your account" });
      }
    },
    readViewer() {
      return readAuthViewer({ observe: (input) => auth.observe(input) });
    },
  };
  return auth;
}

function loadingSnapshot(): AuthSnapshot {
  return {
    provider: "better-auth",
    status: "loading",
    user: null,
    claims: { entitlements: [], appRole: null },
    error: null,
  };
}

function sessionSnapshot({ session }: { session: BetterAuthSessionIdentity | null }): AuthSnapshot {
  if (!session) return signedOutSnapshot({ provider: "better-auth" });
  return {
    provider: "better-auth",
    status: "authenticated",
    user: {
      id: session.user.id,
      email: session.user.email,
      name: session.user.name,
      image: session.user.image ?? null,
      emailVerified: session.user.emailVerified,
    },
    claims: { entitlements: [], appRole: readAppRole(session.user.role) },
    error: null,
  };
}

function resultFromSnapshot({ snapshot }: { snapshot: AuthSnapshot }): AuthResult {
  return { user: snapshot.user, redirectUrl: null };
}

function readRedirectUrl({ data }: { data: unknown }): string | null {
  if (typeof data !== "object" || data === null || !("url" in data)) return null;
  return typeof data.url === "string" ? data.url : null;
}

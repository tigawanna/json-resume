import { authClient, frontendCallbackUrl, type BetterAuthSession } from "@/lib/better-auth/client";
import { NEST_API_ORIGIN } from "@/lib/env/client-env";
import type { OAuthInput, PasswordInput, SignupInput } from "../types";

export type BetterAuthIdentity = Pick<
  BetterAuthSession["user"],
  "id" | "email" | "name" | "image" | "emailVerified" | "role"
>;

export type BetterAuthSessionIdentity = {
  user: BetterAuthIdentity;
};

export interface BetterAuthGateway {
  getSession(): Promise<{ data: BetterAuthSessionIdentity | null; error: unknown }>;
  signInWithPassword(input: PasswordInput): Promise<{ data: unknown; error: unknown }>;
  signUpWithPassword(input: SignupInput): Promise<{ data: unknown; error: unknown }>;
  signInWithOAuth(input: OAuthInput): Promise<{ data: unknown; error: unknown }>;
  listenForSessionChanges(input: { onChange: () => void }): () => void;
  getAccessToken(): Promise<string | null>;
  signOut(): Promise<void>;
  deleteAccount(): Promise<void>;
}

export function createBetterAuthGateway({
  client = authClient,
}: { client?: typeof authClient } = {}): BetterAuthGateway {
  return {
    async getSession() {
      return client.getSession();
    },
    async signInWithPassword(input) {
      return client.signIn.email(input);
    },
    async signUpWithPassword(input) {
      return client.signUp.email({ ...input, image: input.image ?? undefined });
    },
    async signInWithOAuth(input) {
      const callbackURL = oauthCallbackUrl({ returnTo: input.returnTo });
      return client.signIn.social({
        provider: input.provider,
        ...(callbackURL ? { callbackURL } : {}),
      });
    },
    listenForSessionChanges({ onChange }) {
      client.$store.listen("$sessionSignal", () => onChange());
      return () => undefined;
    },
    async getAccessToken() {
      const response = await fetch(`${NEST_API_ORIGIN}/api/auth/token`, { credentials: "include" });
      if (response.status === 401 || response.status === 403) return null;
      if (!response.ok) throw new Error(`Could not retrieve an access token (${response.status})`);
      const body: unknown = await response.json();
      if (typeof body === "object" && body !== null && "token" in body) {
        return typeof body.token === "string" ? body.token : null;
      }
      return null;
    },
    async signOut() {
      const { error } = await client.signOut();
      if (error) throw error;
    },
    async deleteAccount() {
      const { error } = await client.deleteUser({});
      if (error) throw error;
    },
  };
}

function oauthCallbackUrl({ returnTo }: { returnTo: string }): string | undefined {
  if (typeof window === "undefined") return undefined;
  const search = new URLSearchParams(window.location.search);
  if (search.has("client_id") && search.has("sig")) return undefined;
  return frontendCallbackUrl({ callbackURL: returnTo });
}

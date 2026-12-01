export type FirebaseConfig = {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
  measurementId: string;
};

/** Public Firebase web config. Not an Admin credential. */
export const firebaseConfig = {
  apiKey: "AIzaSyAZLxAZ7IOMmu6FC66-KaQICaelWikyoL4",
  authDomain: "mkulima-mdogo-92c1b.firebaseapp.com",
  // authDomain: "crafted.tigawanna.vip",
  projectId: "mkulima-mdogo-92c1b",
  storageBucket: "mkulima-mdogo-92c1b.firebasestorage.app",
  messagingSenderId: "557596250865",
  appId: "1:557596250865:web:8a30ba9fcd575a4feb0f50",
  measurementId: "G-7GRVCSTD23",
} satisfies FirebaseConfig;

/** Continue URL path for Firebase Auth email action links (reset / verify). */
export const AUTH_ACTION_PATH = "/auth/action";

/**
 * Build the `actionCodeSettings.url` for password-reset and verification emails.
 * Firebase only honors authorized domains, so derive the URL from the active web
 * origin instead of hard-coding an environment. `origin` is for SSR/tests.
 */
export function authActionUrl({ origin }: { origin?: string } = {}): string {
  const base =
    origin ?? (typeof window === "undefined" ? "http://localhost:3040" : window.location.origin);
  return `${base.replace(/\/+$/, "")}${AUTH_ACTION_PATH}`;
}

import z from "zod";
import type { FirebaseConfig } from "@/lib/firebase/config";

const originSchema = z.url().transform((value) => value.replace(/\/+$/, ""));

const firebaseConfigSchema = z.object({
  apiKey: z.string().min(1),
  authDomain: z.string().min(1),
  projectId: z.string().min(1),
  appId: z.string().min(1),
  storageBucket: z.string().min(1).optional(),
  messagingSenderId: z.string().min(1).optional(),
});

const envSchema = z.object({
  VITE_AUTH_PROVIDER: z.enum(["better-auth", "firebase"]).default("better-auth"),
  VITE_FIREBASE_API_KEY: z.string().optional(),
  VITE_FIREBASE_AUTH_DOMAIN: z.string().optional(),
  VITE_FIREBASE_PROJECT_ID: z.string().optional(),
  VITE_FIREBASE_APP_ID: z.string().optional(),
  VITE_FIREBASE_STORAGE_BUCKET: z.string().optional(),
  VITE_FIREBASE_MESSAGING_SENDER_ID: z.string().optional(),
  VITE_FIREBASE_AUTH_EMULATOR_HOST: z.string().optional(),
  VITE_API_URL: z.url().optional(),
  /** Canonical public origin for Nest product and auth routes. */
  VITE_API_ORIGIN: originSchema.optional(),
  /** Temporary alias for VITE_API_ORIGIN. Remove after deploy configs migrate. */
  VITE_NEST_API_URL: originSchema.optional(),
  VITE_SENTRY_DSN: z.url().optional(),
  /** Legacy projected read models and maintenance actions. Off for event-log-only launch. */
  VITE_SYNC_PROJECTION_ENABLED: z.enum(["true", "false"]).default("false"),
  /** Master switch for résumé credits, mirrored client-side. */
  VITE_CREDITS_ENABLED: z.enum(["true"]).optional(),
  /** Desktop builds keep local, un-metered use. */
  VITE_DESKTOP: z.enum(["true"]).optional(),
});

// Each key must be a direct `import.meta.env.VITE_*` read. Vite only inlines
// those static accesses in the browser bundle. Passing `import.meta.env` itself
// drops the values.
const raw = {
  VITE_AUTH_PROVIDER: import.meta.env.VITE_AUTH_PROVIDER,
  VITE_FIREBASE_API_KEY: import.meta.env.VITE_FIREBASE_API_KEY,
  VITE_FIREBASE_AUTH_DOMAIN: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  VITE_FIREBASE_PROJECT_ID: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  VITE_FIREBASE_APP_ID: import.meta.env.VITE_FIREBASE_APP_ID,
  VITE_FIREBASE_STORAGE_BUCKET: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  VITE_FIREBASE_MESSAGING_SENDER_ID: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  VITE_FIREBASE_AUTH_EMULATOR_HOST: import.meta.env.VITE_FIREBASE_AUTH_EMULATOR_HOST,
  VITE_API_URL: import.meta.env.VITE_API_URL,
  VITE_API_ORIGIN: import.meta.env.VITE_API_ORIGIN,
  VITE_NEST_API_URL: import.meta.env.VITE_NEST_API_URL,
  VITE_SENTRY_DSN: import.meta.env.VITE_SENTRY_DSN,
  VITE_SYNC_PROJECTION_ENABLED: import.meta.env.VITE_SYNC_PROJECTION_ENABLED,
  VITE_CREDITS_ENABLED: import.meta.env.VITE_CREDITS_ENABLED,
  VITE_DESKTOP: import.meta.env.VITE_DESKTOP,
};

const { success, error, data } = envSchema.safeParse(raw);

if (!success) {
  const formattedErrors = error.issues.map((e) => `- ${e.path.join(".")}: ${e.message}`).join("\n");
  throw new Error(`Invalid environment variables:\n${formattedErrors}`);
}

const firebaseResult = firebaseConfigSchema.safeParse({
  apiKey: data.VITE_FIREBASE_API_KEY,
  authDomain: data.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: data.VITE_FIREBASE_PROJECT_ID,
  appId: data.VITE_FIREBASE_APP_ID,
  storageBucket: data.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: data.VITE_FIREBASE_MESSAGING_SENDER_ID,
});

if (data.VITE_AUTH_PROVIDER === "firebase" && !firebaseResult.success) {
  const formattedErrors = firebaseResult.error.issues
    .map((issue) => `- VITE_FIREBASE_${issue.path.join("_").toUpperCase()}: ${issue.message}`)
    .join("\n");
  throw new Error(`Invalid Firebase configuration:\n${formattedErrors}`);
}

const firebaseConfig: FirebaseConfig | null = firebaseResult.success ? firebaseResult.data : null;
export const clientEnv = { ...data, firebaseConfig };

/** One API origin for product routes and Better Auth. */
export const apiOrigin = data.VITE_API_ORIGIN ?? data.VITE_NEST_API_URL ?? "http://localhost:5040";

/** Public origin of this web app. Nest owns API secrets; this is only the UI URL. */
export const siteOrigin = data.VITE_API_URL ?? "http://localhost:3040";

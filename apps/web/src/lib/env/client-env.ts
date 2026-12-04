import z from "zod";

const originSchema = z.url().transform((value) => value.replace(/\/+$/, ""));

const optionalUrl = z.preprocess((value) => {
  if (typeof value !== "string") return value;
  const trimmed = value.trim();
  if (trimmed === "") return undefined;
  return trimmed;
}, z.url().optional());

const envSchema = z.object({
  /** Public origin of the Nest API. Required; there is no localhost fallback. */
  VITE_NEST_API_URL: z
    .string({ error: "VITE_NEST_API_URL is required" })
    .trim()
    .min(1, "VITE_NEST_API_URL is required")
    .pipe(originSchema),
  VITE_SENTRY_DSN: optionalUrl,
  /** Legacy projected read models and maintenance actions. Off for event-log-only launch. */
  VITE_SYNC_PROJECTION_ENABLED: z.enum(["true", "false"]).default("false"),
  /** Master switch for résumé credits, mirrored client-side. Explicit false disables it. */
  VITE_CREDITS_ENABLED: z.enum(["true", "false"]).optional(),
  /** Desktop builds keep local, un-metered use. */
  VITE_DESKTOP: z.enum(["true"]).optional(),
  /** `host:port` of a local Firebase Auth emulator. Unset uses the live service. */
  VITE_FIREBASE_AUTH_EMULATOR_HOST: z.string().trim().min(1).optional(),
  /** Optional project ID override for local Firebase Auth emulators. */
  VITE_FIREBASE_PROJECT_ID: z.string().trim().min(1).optional(),
  /** Firebase Analytics runs in production; set "true" to opt in locally. */
  VITE_FIREBASE_ANALYTICS_ENABLED: z
    .enum(["true", "false"])
    .default(import.meta.env.PROD ? "true" : "false"),
});

// Each key must be a direct `import.meta.env.VITE_*` read. Vite only inlines
// those static accesses in the browser bundle. Passing `import.meta.env` itself
// drops the values.
const raw = {
  VITE_NEST_API_URL: import.meta.env.VITE_NEST_API_URL,
  VITE_SENTRY_DSN: import.meta.env.VITE_SENTRY_DSN,
  VITE_SYNC_PROJECTION_ENABLED: import.meta.env.VITE_SYNC_PROJECTION_ENABLED,
  VITE_CREDITS_ENABLED: import.meta.env.VITE_CREDITS_ENABLED,
  VITE_DESKTOP: import.meta.env.VITE_DESKTOP,
  VITE_FIREBASE_AUTH_EMULATOR_HOST: import.meta.env.VITE_FIREBASE_AUTH_EMULATOR_HOST,
  VITE_FIREBASE_PROJECT_ID: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  VITE_FIREBASE_ANALYTICS_ENABLED: import.meta.env.VITE_FIREBASE_ANALYTICS_ENABLED,
};

const { success, error, data } = envSchema.safeParse(raw);

if (!success) {
  const formattedErrors = error.issues.map((e) => `- ${e.path.join(".")}: ${e.message}`).join("\n");
  throw new Error(`Invalid environment variables:\n${formattedErrors}`);
}

export const clientEnv = data;

export const NEST_API_ORIGIN = data.VITE_NEST_API_URL;

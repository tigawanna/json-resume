import type { RefinementCtx } from "zod";
import { validateProductionUrls, validateTrustedOrigins } from "./env.urls.js";

type EnvRelationships = {
  NODE_ENV: string;
  AUTH_PROVIDER: string;
  FIREBASE_PROJECT_ID?: string;
  POSTGRES_URL: string;
  SERVER_URL: string;
  BETTER_AUTH_URL: string;
  FRONTEND_URL: string;
  GITHUB_API_BASE_URL: string;
  BETTER_AUTH_SECRET: string;
  BETTER_AUTH_TRUSTED_ORIGINS?: string;
  GITHUB_CLIENT_ID?: string;
  GITHUB_CLIENT_SECRET?: string;
  HOSTED_AI_ALLOW_ANONYMOUS?: string;
  SYNC_PROJECTION_ENABLED?: string;
  CREDITS_ENABLED?: string;
  OBSERVE_APP_KEY?: string;
  OBSERVE_APP_SECRET?: string;
};

export function validateEnvRelationships({
  env,
  ctx,
}: {
  env: EnvRelationships;
  ctx: RefinementCtx;
}) {
  validateOptionalPair({
    first: env.GITHUB_CLIENT_ID,
    second: env.GITHUB_CLIENT_SECRET,
    firstPath: "GITHUB_CLIENT_ID",
    secondPath: "GITHUB_CLIENT_SECRET",
    ctx,
  });
  validateOptionalPair({
    first: env.OBSERVE_APP_KEY,
    second: env.OBSERVE_APP_SECRET,
    firstPath: "OBSERVE_APP_KEY",
    secondPath: "OBSERVE_APP_SECRET",
    ctx,
  });
  validateTrustedOrigins({
    value: env.BETTER_AUTH_TRUSTED_ORIGINS,
    isProduction: env.NODE_ENV === "production",
    ctx,
  });
  if (env.AUTH_PROVIDER === "firebase" && !env.FIREBASE_PROJECT_ID) {
    addIssue({
      ctx,
      path: "FIREBASE_PROJECT_ID",
      message: "must be set when AUTH_PROVIDER=firebase",
    });
  }
  if (env.NODE_ENV !== "production") return;

  validateProductionUrls({ env, ctx });
  if (env.BETTER_AUTH_SECRET.trim().length < 32) {
    addIssue({
      ctx,
      path: "BETTER_AUTH_SECRET",
      message: "must be at least 32 characters",
    });
  }
  if (env.HOSTED_AI_ALLOW_ANONYMOUS) {
    addIssue({
      ctx,
      path: "HOSTED_AI_ALLOW_ANONYMOUS",
      message: "must not be set in production",
    });
  }
  if (env.CREDITS_ENABLED === "true" && env.SYNC_PROJECTION_ENABLED !== "true") {
    addIssue({
      ctx,
      path: "CREDITS_ENABLED",
      message: "requires SYNC_PROJECTION_ENABLED=true until credit charging is decoupled",
    });
  }
}

function validateOptionalPair({
  first,
  second,
  firstPath,
  secondPath,
  ctx,
}: {
  first: string | undefined;
  second: string | undefined;
  firstPath: string;
  secondPath: string;
  ctx: RefinementCtx;
}) {
  if (first && !second) {
    addIssue({
      ctx,
      path: secondPath,
      message: `must be set with ${firstPath}`,
    });
  }
  if (!first && second) {
    addIssue({
      ctx,
      path: firstPath,
      message: `must be set with ${secondPath}`,
    });
  }
}

function addIssue({ ctx, path, message }: { ctx: RefinementCtx; path: string; message: string }) {
  ctx.addIssue({ code: "custom", path: [path], message });
}

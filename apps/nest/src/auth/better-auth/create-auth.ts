import { apiKey } from "@better-auth/api-key";
import { organizationAc, organizationRoles } from "@repo/isomorphic/auth-roles";
import * as authSchema from "@repo/db/postgres/schema/auth-schema";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import type { AccessControl } from "better-auth/plugins/access";
import { admin } from "better-auth/plugins/admin";
import { jwt } from "better-auth/plugins/jwt";
import { multiSession } from "better-auth/plugins/multi-session";
import { openAPI } from "better-auth/plugins";
import { organization } from "better-auth/plugins/organization";
import type { DrizzleDB } from "../../database/database.module.js";

type AuthEnv = {
  secret: string;
  baseURL: string;
  trustedOrigins: string[];
  githubClientId?: string;
  githubClientSecret?: string;
  secureCookies: boolean;
};

export const AUTH_BASE_PATH = "/api/auth";

export function createAuth({ db, env }: { db: DrizzleDB; env: AuthEnv }) {
  return betterAuth({
    baseURL: env.baseURL,
    basePath: AUTH_BASE_PATH,
    secret: env.secret,
    trustedOrigins: env.trustedOrigins,
    database: drizzleAdapter(db, {
      provider: "pg",
      schema: authSchema,
    }),
    advanced: {
      database: { joins: true },
      defaultCookieAttributes: {
        sameSite: env.secureCookies ? "none" : "lax",
        secure: env.secureCookies,
      },
    },
    emailAndPassword: { enabled: true },
    user: {
      deleteUser: { enabled: true },
    },
    ...(env.githubClientId && env.githubClientSecret
      ? {
          socialProviders: {
            github: {
              clientId: env.githubClientId,
              clientSecret: env.githubClientSecret,
            },
          },
        }
      : {}),
    plugins: [
      admin(),
      organization({
        ac: organizationAc as AccessControl,
        roles: organizationRoles,
      }),
      multiSession(),
      jwt({
        jwks: { keyPairConfig: { alg: "ES256" } },
        jwt: {
          issuer: env.baseURL,
          audience: env.baseURL,
          expirationTime: "15m",
        },
      }),
      apiKey({
        defaultPrefix: "ajr",
        rateLimit: { enabled: true, timeWindow: 60_000, maxRequests: 120 },
      }),
      openAPI({ disableDefaultReference: true }),
    ],
  });
}

export type Auth = ReturnType<typeof createAuth>;

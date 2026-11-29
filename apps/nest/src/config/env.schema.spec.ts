import { validateEnv } from "./env.schema.js";

const required = {
  POSTGRES_URL: "postgresql://example.com/resume",
  BETTER_AUTH_SECRET: "secret",
  GITHUB_CLIENT_ID: "id",
  GITHUB_CLIENT_SECRET: "gh-secret",
};

const production = {
  NODE_ENV: "production",
  POSTGRES_URL: "postgresql://user:password@db.internal:5432/resume",
  BETTER_AUTH_SECRET: "a".repeat(32),
  SERVER_URL: "https://api.example.com",
  BETTER_AUTH_URL: "https://api.example.com",
  FRONTEND_URL: "https://app.example.com",
};

const publicUrlKeys = [
  "SERVER_URL",
  "BETTER_AUTH_URL",
  "FRONTEND_URL",
  "GITHUB_API_BASE_URL",
] as const;

describe("validateEnv", () => {
  it("accepts production without GitHub OAuth or Observe", () => {
    const env = validateEnv({ source: production });
    expect(env.SYNC_PROJECTION_ENABLED).toBe("false");
    expect(env.GITHUB_CLIENT_ID).toBeUndefined();
    expect(env.GITHUB_CLIENT_SECRET).toBeUndefined();
    expect(env.OBSERVE_APP_KEY).toBeUndefined();
    expect(env.OBSERVE_APP_SECRET).toBeUndefined();
    expect(env.AUTH_PROVIDER).toBe("better-auth");
  });

  it("accepts Firebase configuration when a project ID is provided", () => {
    const env = validateEnv({
      source: { ...production, AUTH_PROVIDER: "firebase", FIREBASE_PROJECT_ID: "ajr-firebase" },
    });
    expect(env.AUTH_PROVIDER).toBe("firebase");
    expect(env.FIREBASE_PROJECT_ID).toBe("ajr-firebase");
  });

  it("requires a Firebase project ID for the Firebase provider", () => {
    expect(() =>
      validateEnv({
        source: { ...production, AUTH_PROVIDER: "firebase" },
      }),
    ).toThrow(/FIREBASE_PROJECT_ID/);
  });

  it.each(publicUrlKeys)("requires HTTPS for %s in production", (key) => {
    expect(() => validateEnv({ source: { ...production, [key]: "http://example.com" } })).toThrow(
      new RegExp(key),
    );
  });

  it.each([...publicUrlKeys, "POSTGRES_URL"] as const)(
    "rejects localhost for %s in production",
    (key) => {
      const value =
        key === "POSTGRES_URL"
          ? "postgresql://user:password@localhost:5432/resume"
          : "https://localhost";
      expect(() => validateEnv({ source: { ...production, [key]: value } })).toThrow(
        new RegExp(key),
      );
    },
  );

  it("rejects wildcard trusted origins", () => {
    expect(() =>
      validateEnv({
        source: {
          ...required,
          BETTER_AUTH_TRUSTED_ORIGINS: "https://*.example.com",
        },
      }),
    ).toThrow(/BETTER_AUTH_TRUSTED_ORIGINS/);
  });

  it("requires trusted origins to use HTTPS and not localhost in production", () => {
    for (const origin of ["http://app.example.com", "https://localhost"]) {
      expect(() =>
        validateEnv({
          source: { ...production, BETTER_AUTH_TRUSTED_ORIGINS: origin },
        }),
      ).toThrow(/BETTER_AUTH_TRUSTED_ORIGINS/);
    }
  });

  it("rejects anonymous hosted AI in production", () => {
    expect(() =>
      validateEnv({
        source: { ...production, HOSTED_AI_ALLOW_ANONYMOUS: "true" },
      }),
    ).toThrow(/HOSTED_AI_ALLOW_ANONYMOUS/);
  });

  it("requires a 32-character Better Auth secret in production", () => {
    expect(() =>
      validateEnv({
        source: { ...production, BETTER_AUTH_SECRET: "a".repeat(31) },
      }),
    ).toThrow(/BETTER_AUTH_SECRET/);
  });

  it("requires GitHub credentials as a pair", () => {
    expect(() => validateEnv({ source: { ...required, GITHUB_CLIENT_SECRET: undefined } })).toThrow(
      /GITHUB_CLIENT_SECRET/,
    );
    expect(() => validateEnv({ source: { ...required, GITHUB_CLIENT_ID: undefined } })).toThrow(
      /GITHUB_CLIENT_ID/,
    );
  });

  it("requires Observe credentials as a pair", () => {
    expect(() => validateEnv({ source: { ...required, OBSERVE_APP_KEY: "observe-key" } })).toThrow(
      /OBSERVE_APP_SECRET/,
    );
    expect(() =>
      validateEnv({
        source: { ...required, OBSERVE_APP_SECRET: "observe-secret" },
      }),
    ).toThrow(/OBSERVE_APP_KEY/);
  });

  it("treats blank optional credentials as absent", () => {
    const env = validateEnv({
      source: {
        ...required,
        GITHUB_CLIENT_ID: " ",
        GITHUB_CLIENT_SECRET: "",
        OBSERVE_APP_KEY: "",
        OBSERVE_APP_SECRET: " ",
      },
    });
    expect(env.GITHUB_CLIENT_ID).toBeUndefined();
    expect(env.GITHUB_CLIENT_SECRET).toBeUndefined();
    expect(env.OBSERVE_APP_KEY).toBeUndefined();
    expect(env.OBSERVE_APP_SECRET).toBeUndefined();
  });

  it("keeps local HTTP URLs available outside production", () => {
    const env = validateEnv({
      source: { ...required, HOSTED_AI_ALLOW_ANONYMOUS: "true" },
    });
    expect(env.FRONTEND_URL).toBe("http://localhost:3040");
    expect(env.HOSTED_AI_ALLOW_ANONYMOUS).toBe("true");
  });

  it("normalizes and deduplicates trusted origins", () => {
    const env = validateEnv({
      source: {
        ...required,
        FRONTEND_URL: "https://app.example.com/path",
        BETTER_AUTH_TRUSTED_ORIGINS: "https://app.example.com, https://other.example.com",
      },
    });
    expect(env.TRUSTED_ORIGINS).toEqual([
      "https://app.example.com",
      "http://localhost:5040",
      "https://other.example.com",
    ]);
  });

  it("rejects credits when projected read models are disabled", () => {
    expect(() => validateEnv({ source: { ...production, CREDITS_ENABLED: "true" } })).toThrow(
      /requires SYNC_PROJECTION_ENABLED=true/,
    );
  });

  it("allows credits with compatibility projection explicitly enabled", () => {
    const env = validateEnv({
      source: { ...production, CREDITS_ENABLED: "true", SYNC_PROJECTION_ENABLED: "true" },
    });
    expect(env.CREDITS_ENABLED).toBe("true");
  });

  it("rejects ADMIN_BYPASS_SECRET in production", () => {
    expect(() =>
      validateEnv({
        source: { ...production, ADMIN_BYPASS_SECRET: "postman-key" },
      }),
    ).toThrow(/ADMIN_BYPASS_SECRET/);
  });
});

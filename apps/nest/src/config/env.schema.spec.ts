import { validateEnv } from "./env.schema.js";

const required = {
  POSTGRES_URL: "postgresql://example.com/resume",
  BETTER_AUTH_SECRET: "secret",
  GITHUB_CLIENT_ID: "id",
  GITHUB_CLIENT_SECRET: "gh-secret",
};

describe("validateEnv", () => {
  it("rejects ADMIN_BYPASS_SECRET in production", () => {
    expect(() =>
      validateEnv({
        source: { ...required, NODE_ENV: "production", ADMIN_BYPASS_SECRET: "postman-key" },
      }),
    ).toThrow(/ADMIN_BYPASS_SECRET/);
  });
});

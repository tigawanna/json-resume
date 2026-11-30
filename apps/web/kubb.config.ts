import { pluginFetch } from "@kubb/plugin-fetch";
import { pluginTs } from "@kubb/plugin-ts";
import { defineConfig } from "kubb/config";

// Kubb consumes Nest's bearer-authenticated OpenAPI contract. Firebase client
// auth is implemented separately in `services/auth/firebase`.
const include = [
  "meta",
  "auth",
  "github",
  "public-resumes",
  "legacy-import",
  "credits",
  "waitlist",
  "admin",
  "sync",
].map((tag) => ({
  type: "tag" as const,
  pattern: `^${tag}$`,
}));

export default defineConfig({
  name: "nest-api",
  input: process.env.NEST_OPENAPI_URL ?? "http://localhost:5040/api/docs-json",
  output: {
    path: "./src/services/nest/generated",
    clean: true,
    format: "oxfmt",
  },
  diagnostics: { ignore: ["KUBB_DEPRECATED"] },
  plugins: [
    pluginTs({
      output: { path: "models", barrel: { type: "named" } },
      include,
    }),
    pluginFetch({
      output: { path: "clients", barrel: { type: "named" } },
      group: { type: "tag" },
      include,
      returnType: "data",
    }),
  ],
});

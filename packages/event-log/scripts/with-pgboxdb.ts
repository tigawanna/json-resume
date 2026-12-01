import { execFileSync, spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const packageDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const rootDir = resolve(packageDir, "../..");

function testDatabaseUrl() {
  const output = execFileSync("pgboxdb", ["run", "--json"], {
    cwd: rootDir,
    encoding: "utf8",
    env: { ...process.env, PGBOXDB_PORT: process.env.PGBOXDB_PORT ?? "55430" },
  });
  const parsed: unknown = JSON.parse(output);
  if (
    !parsed ||
    typeof parsed !== "object" ||
    !("url" in parsed) ||
    typeof parsed.url !== "string"
  ) {
    throw new Error("pgboxdb run did not return a connection URL");
  }
  return parsed.url;
}

const args = process.argv.slice(2).filter((arg) => arg !== "--");
const databaseUrl = testDatabaseUrl();

const result = spawnSync(
  "pnpm",
  ["exec", "vitest", "run", "--config", "./vitest.e2e.config.ts", ...args],
  {
    cwd: packageDir,
    stdio: "inherit",
    env: { ...process.env, POSTGRES_URL: databaseUrl },
  },
);
process.exit(result.status ?? 1);

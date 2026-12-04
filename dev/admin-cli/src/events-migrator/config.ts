import { existsSync, readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { UsageError } from "../firebase-admin/cli.js";

export type MigrateConfig = {
  sqlitePath: string;
  postgresUrl: string;
  email: string | null;
  dryRun: boolean;
  confirmedProd: boolean;
  batchSize: number;
};

const repoRoot = resolve(fileURLToPath(new URL("../../../../", import.meta.url)));
const localHosts = new Set(["localhost", "127.0.0.1", "::1"]);

function envValue({ name, env }: { name: string; env: NodeJS.ProcessEnv }): string | undefined {
  if (env[name]) return env[name];
  const envPath = resolve(repoRoot, "apps/nest/.env");
  if (!existsSync(envPath)) return undefined;
  for (const line of readFileSync(envPath, "utf8").split("\n")) {
    const trimmed = line.trim();
    if (!trimmed.startsWith(`${name}=`)) continue;
    const value = trimmed
      .slice(name.length + 1)
      .trim()
      .replace(/^["']|["']$/g, "");
    if (value) return value;
  }
  return undefined;
}

export function targetLabel({ url }: { url: string }): string {
  const parsed = new URL(url);
  return `${parsed.hostname}${parsed.port ? `:${parsed.port}` : ""}/${parsed.pathname.slice(1)}`;
}

export function parseMigrateArgs({
  argv,
  env = process.env,
}: {
  argv: string[];
  env?: NodeJS.ProcessEnv;
}): MigrateConfig {
  const { values } = parseArgs({
    args: argv,
    options: {
      from: { type: "string" },
      to: { type: "string" },
      email: { type: "string" },
      batch: { type: "string" },
      "dry-run": { type: "boolean" },
      "confirm-prod": { type: "boolean" },
    },
  });

  const batchSize = values.batch === undefined ? 250 : Number(values.batch);
  if (!Number.isInteger(batchSize) || batchSize < 1 || batchSize > 1000) {
    throw new UsageError("--batch must be an integer between 1 and 1000");
  }

  const config: MigrateConfig = {
    sqlitePath: resolve(values.from ?? resolve(repoRoot, ".local-db/json-resume-latest.db")),
    postgresUrl: values.to ?? envValue({ name: "POSTGRES_URL", env }) ?? "",
    email: values.email ?? null,
    dryRun: values["dry-run"] === true,
    confirmedProd: values["confirm-prod"] === true,
    batchSize,
  };

  if (!existsSync(config.sqlitePath)) {
    throw new UsageError(`SQLite source not found: ${config.sqlitePath}`);
  }
  if (!config.dryRun && !config.postgresUrl) {
    throw new UsageError("POSTGRES_URL is required (set it or pass --to <url>)");
  }
  if (config.postgresUrl && !/^postgres(?:ql)?:\/\//.test(config.postgresUrl)) {
    throw new UsageError("Target must be a postgres:// or postgresql:// URL");
  }

  const host = config.postgresUrl ? new URL(config.postgresUrl).hostname : "";
  if (host && !localHosts.has(host) && !config.dryRun && !config.confirmedProd) {
    throw new UsageError(`Remote target ${host} requires --confirm-prod`);
  }

  return config;
}

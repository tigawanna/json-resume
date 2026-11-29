import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

export type SeedConfig = {
  sqlitePath: string;
  postgresUrl: string;
  tables: string[] | null;
  noDeps: boolean;
  dryRun: boolean;
  truncate: boolean;
  force: boolean;
  insertOnly: boolean;
  replayEvents: boolean;
  batchSize: number;
  confirmedProd: boolean;
};

export const HELP = `Seed the local SQLite records into a Postgres database.

Usage:
  pnpm --dir packages/db db:seed:postgres [options]

Options:
  --from <path>      SQLite source (default: .local-db/json-resume.db)
  --to <url>         Postgres target (default: POSTGRES_URL from env or apps/nest/.env)
  --tables <a,b>     Seed only these tables (dependencies are included)
  --no-deps          With --tables, do not add dependencies
  --batch <n>        Rows per INSERT (default: 250, max: 1000)
  --dry-run          Read SQLite, print counts, write nothing
  --insert-only      Skip updates for rows that already exist
  --truncate         Delete target rows first (requires --force)
  --force            Acknowledge destructive --truncate
  --confirm-prod     Required when the target host is not localhost
  --help             Show this help

The script is idempotent: by default rows are upserted on their primary key.
Credentials are never printed; only the target host and database name are shown.
`;

const repoRoot = resolve(import.meta.dirname, "../../../..");
const localHosts = new Set(["localhost", "127.0.0.1", "::1"]);

function envValue(name: string, env: NodeJS.ProcessEnv): string | undefined {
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

function takeValue(args: string[], index: number, flag: string): string {
  const value = args[index];
  if (!value || value.startsWith("--")) throw new Error(`${flag} requires a value`);
  return value;
}

export function targetLabel(url: string): string {
  const parsed = new URL(url);
  return `${parsed.hostname}${parsed.port ? `:${parsed.port}` : ""}/${parsed.pathname.slice(1)}`;
}

export function parseConfig(args: string[], env: NodeJS.ProcessEnv = process.env): SeedConfig {
  const config: SeedConfig = {
    sqlitePath: resolve(repoRoot, ".local-db/json-resume.db"),
    postgresUrl: envValue("POSTGRES_URL", env) ?? "",
    tables: null,
    noDeps: false,
    dryRun: false,
    truncate: false,
    force: false,
    insertOnly: false,
    replayEvents: false,
    batchSize: 250,
    confirmedProd: false,
  };

  for (let index = 0; index < args.length; index += 1) {
    const flag = args[index];
    switch (flag) {
      case "--from":
        config.sqlitePath = resolve(takeValue(args, ++index, flag));
        break;
      case "--to":
        config.postgresUrl = takeValue(args, ++index, flag);
        break;
      case "--tables":
        config.tables = takeValue(args, ++index, flag)
          .split(",")
          .map((name) => name.trim())
          .filter(Boolean);
        break;
      case "--batch": {
        const parsed = Number(takeValue(args, ++index, flag));
        if (!Number.isInteger(parsed) || parsed < 1 || parsed > 1000) {
          throw new Error("--batch must be an integer between 1 and 1000");
        }
        config.batchSize = parsed;
        break;
      }
      case "--no-deps":
        config.noDeps = true;
        break;
      case "--dry-run":
        config.dryRun = true;
        break;
      case "--insert-only":
        config.insertOnly = true;
        break;
      case "--truncate":
        config.truncate = true;
        break;
      case "--force":
        config.force = true;
        break;
      case "--confirm-prod":
        config.confirmedProd = true;
        break;
      default:
        throw new Error(`Unknown option: ${flag}\n${HELP}`);
    }
  }

  if (!existsSync(config.sqlitePath))
    throw new Error(`SQLite source not found: ${config.sqlitePath}`);
  if (!config.dryRun && !config.postgresUrl) {
    throw new Error("POSTGRES_URL is required (set it or pass --to <url>)");
  }
  if (config.postgresUrl && !/^postgres(?:ql)?:\/\//.test(config.postgresUrl)) {
    throw new Error("Target must be a postgres:// or postgresql:// URL");
  }
  if (config.truncate && !config.force) throw new Error("--truncate requires --force");

  const host = config.postgresUrl ? new URL(config.postgresUrl).hostname : "";
  if (!localHosts.has(host) && !config.dryRun && !config.confirmedProd) {
    throw new Error(`Remote target ${host} requires --confirm-prod`);
  }

  return config;
}

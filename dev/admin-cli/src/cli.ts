import { parseCommand as parseFirebaseCommand, UsageError } from "./firebase-admin/cli.js";
import type { Command as FirebaseCommand } from "./firebase-admin/cli.js";
import { parseMigrateArgs, type MigrateConfig } from "./events-migrator/config.js";

export { UsageError };

export type AppCommand =
  | { kind: "firebase"; command: FirebaseCommand }
  | { kind: "migrate-events"; config: MigrateConfig };

export function parseAppCommand({ argv }: { argv: string[] }): AppCommand {
  const [name] = argv;
  if (!name) throw new UsageError("Missing command");
  if (name === "migrate-events") {
    return { kind: "migrate-events", config: parseMigrateArgs({ argv: argv.slice(1) }) };
  }
  if (name !== "get" && name !== "list") {
    throw new UsageError(`Unknown command: ${name}`);
  }
  return { kind: "firebase", command: parseFirebaseCommand({ argv }) };
}

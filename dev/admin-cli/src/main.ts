import { parseAppCommand, UsageError } from "./cli.js";
import { HELP } from "./help.js";
import { runMigrateEvents } from "./events-migrator/run.js";
import { createAuth } from "./firebase-admin/firebase.js";
import { run } from "./firebase-admin/run.js";

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  if (argv[0] === "--") argv.shift();
  if (argv.length === 1 && ["--help", "-h", "help"].includes(argv[0])) {
    process.stdout.write(HELP);
    return;
  }

  const command = parseAppCommand({ argv });
  const auth = createAuth();

  if (command.kind === "firebase") {
    const report = await run({ command: command.command, auth });
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    return;
  }

  const report = await runMigrateEvents({ config: command.config, auth });
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
}

main().catch((error: unknown) => {
  if (error instanceof UsageError) {
    process.stderr.write(`admin-cli: ${error.message}\n\n${HELP}\n`);
    process.exitCode = 2;
    return;
  }
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`admin-cli: ${message}\n`);
  process.exitCode = 1;
});

import { parseCommand, UsageError } from "./cli.js";
import { createAuth } from "./firebase.js";
import { HELP } from "./help.js";
import { run } from "./run.js";

async function main(): Promise<void> {
  // `pnpm --filter <pkg> start -- get ...` forwards a literal leading `--`.
  const argv = process.argv.slice(2);
  if (argv[0] === "--") argv.shift();
  if (argv.length === 1 && ["--help", "-h", "help"].includes(argv[0])) {
    process.stdout.write(HELP);
    return;
  }

  const command = parseCommand({ argv });
  const auth = createAuth();
  const report = await run({ command, auth });
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
}

main().catch((error: unknown) => {
  if (error instanceof UsageError) {
    process.stderr.write(`firebase-admin-cli: ${error.message}\n\n${HELP}\n`);
    process.exitCode = 2;
    return;
  }
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`firebase-admin-cli: ${message}\n`);
  process.exitCode = 1;
});

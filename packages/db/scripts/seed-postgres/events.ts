import { HELP, parseConfig, targetLabel } from "./config.ts";
import { seed } from "./seed.ts";

const args = process.argv.slice(2);

if (args.includes("--help") || args.includes("-h")) {
  console.log(`${HELP}
Event-log mode: only sync_event is loaded; rows that already exist are skipped.
`);
} else {
  try {
    const parsed = parseConfig(args);
    const config = {
      ...parsed,
      tables: ["sync_event"],
      noDeps: true,
      insertOnly: true,
      replayEvents: true,
      truncate: false,
      force: false,
    };
    console.log("Mode:   event log (insert-only; existing events are skipped)");
    console.log(`Source: ${config.sqlitePath}`);
    console.log(`Target: ${config.dryRun ? "dry-run" : targetLabel(config.postgresUrl)}`);

    const report = await seed(config);
    const result = report.tables.find((table) => table.name === "sync_event");
    if (result) {
      console.log(
        `sync_event source=${result.source} inserted=${result.written} existing=${result.source - result.written}`,
      );
    }
    if (!result || result.verified < result.source) {
      console.error("Event-log seed did not verify every source event");
      process.exitCode = 1;
    }
  } catch (error) {
    console.error(
      `Event-log seed failed: ${error instanceof Error ? error.message : String(error)}`,
    );
    process.exitCode = 1;
  }
}

import { HELP, parseConfig, targetLabel } from "./config.ts";
import { seed } from "./seed.ts";

const args = process.argv.slice(2);

if (args.includes("--help") || args.includes("-h")) {
  console.log(HELP);
} else {
  try {
    const config = parseConfig(args);
    console.log(`Source: ${config.sqlitePath}`);
    console.log(`Target: ${config.dryRun ? "dry-run" : targetLabel(config.postgresUrl)}`);
    if (config.truncate) console.log("Mode:   truncate + upsert");
    else if (config.insertOnly) console.log("Mode:   insert only");
    else console.log("Mode:   upsert");

    const report = await seed(config);
    for (const table of report.tables) {
      if (!table.source && !table.written) continue;
      const label = table.name.padEnd(30);
      console.log(
        `${label} source=${String(table.source).padStart(5)} written=${String(table.written).padStart(5)} verified=${String(table.verified).padStart(5)}`,
      );
    }
    const failures = report.tables.filter((table) => table.verified < table.source);
    if (failures.length) {
      console.error(`Verification failed for: ${failures.map((table) => table.name).join(", ")}`);
      process.exitCode = 1;
    } else {
      const total = report.tables.reduce((sum, table) => sum + table.source, 0);
      console.log(`Done: ${total} source rows across ${report.tables.length} tables.`);
    }
  } catch (error) {
    console.error(`Seed failed: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  }
}

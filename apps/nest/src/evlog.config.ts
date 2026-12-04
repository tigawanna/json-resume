import { defineEvlog } from "evlog";
import { createFsDrain } from "evlog/fs";
import path from "node:path";

const isDevelopment = process.env.NODE_ENV === "development";

export default defineEvlog({
  service: "nest",
  enabled: isDevelopment,
  drain: isDevelopment
    ? createFsDrain({
        dir: path.resolve(process.cwd(), ".evlog/logs"),
        maxFiles: 14,
      })
    : undefined,
  exclude: ["/health", "/ready"],
});

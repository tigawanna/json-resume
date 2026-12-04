import { GoogleAuth, OAuth2Client } from "google-auth-library";
import { parseConfig } from "./config.js";
import { createGoogleApiClient } from "./google/client.js";
import { createSpendGuardServer } from "./server.js";

// Spend-guard process (not Nest): budget Pub/Sub → scale Nest API + pause compactor.
const config = parseConfig({ env: process.env });
const auth = new GoogleAuth({ scopes: ["https://www.googleapis.com/auth/cloud-platform"] });
const client = new OAuth2Client();
const server = createSpendGuardServer({
  config,
  googleApi: createGoogleApiClient({ auth }),
  tokenClient: client,
});

server.listen(config.port, "0.0.0.0", () => {
  process.stdout.write(
    `${JSON.stringify({ level: "info", event: "spend_guard_started", port: config.port })}\n`,
  );
});

for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.on(signal, () => server.close(() => process.exit(0)));
}

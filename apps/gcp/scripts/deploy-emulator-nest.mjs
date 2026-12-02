/** Floci smoke: Nest API Cloud Run only. Does not deploy Gateway, compactor, or spend guard. */
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const envFile = path.join(root, "apps/nest/.env");
if (existsSync(envFile)) process.loadEnvFile(envFile);

const endpoint = process.env.FLOCI_GCP_ENDPOINT ?? "http://localhost:4588";
const project = process.env.FLOCI_GCP_PROJECT ?? "cravfted";
const location = process.env.FLOCI_GCP_LOCATION ?? "us-central1";
const serviceId = process.env.FLOCI_NEST_SERVICE_ID ?? "cravfted-nest-emulator";
const frontendUrl = process.env.FLOCI_FRONTEND_URL ?? "http://localhost:3042";
const firebaseProjectId = process.env.FIREBASE_PROJECT_ID ?? "mkulima-mdogo-92c1b";
const firebaseAuthEmulatorHost =
  process.env.FLOCI_FIREBASE_AUTH_EMULATOR_HOST ?? "host.docker.internal:19099";
const parent = `projects/${project}/locations/${location}`;
const serviceName = `${parent}/services/${serviceId}`;

const postgresUrl = await readSecret("cravfted-postgres-url");
const env = {
  NODE_ENV: "development",
  PORT: "8080",
  SERVER_URL: endpoint,
  FRONTEND_URL: frontendUrl,
  POSTGRES_POOL_MAX: "2",
  SYNC_PROJECTION_ENABLED: "false",
  FIREBASE_PROJECT_ID: firebaseProjectId,
  GATEWAY_BACKEND_AUDIENCE: "https://cravfted-nest",
  FIREBASE_AUTH_EMULATOR_HOST: firebaseAuthEmulatorHost,
  POSTGRES_URL: postgresUrl,
};
const template = {
  executionEnvironment: "EXECUTION_ENVIRONMENT_GEN2",
  maxInstanceRequestConcurrency: 20,
  timeout: "300s",
  scaling: { minInstanceCount: 0, maxInstanceCount: 2 },
  containers: [
    {
      name: "nest",
      image: process.env.FLOCI_NEST_IMAGE ?? "cravfted-nest:local",
      ports: [{ name: "http1", containerPort: 8080 }],
      env: Object.entries(env).map(([name, value]) => ({ name, value })),
      resources: { limits: { cpu: "1", memory: "512Mi" } },
    },
  ],
};

const existing = await fetch(`${endpoint}/v2/${serviceName}`);
let operation;
if (existing.ok) {
  operation = await requestJson(
    `${endpoint}/v2/${serviceName}?updateMask=template,customAudiences`,
    {
      method: "PATCH",
      body: { template, customAudiences: ["https://cravfted-nest"] },
    },
  );
} else {
  operation = await requestJson(`${endpoint}/v2/${parent}/services?serviceId=${serviceId}`, {
    method: "POST",
    body: {
      name: serviceName,
      ingress: "INGRESS_TRAFFIC_ALL",
      customAudiences: ["https://cravfted-nest"],
      labels: { application: "cravfted", component: "nest-api", managedBy: "floci" },
      template,
    },
  });
}

const completed = await waitForOperation(operation);
const service = completed.response ?? completed;
console.log(`Cloud Run service ready: ${service.uri ?? `${endpoint}/run/v2/${serviceName}`}`);

async function readSecret(name) {
  const response = await fetch(
    `${endpoint}/v1/projects/${project}/secrets/${name}/versions/latest:access`,
  );
  if (!response.ok) throw new Error(`Could not read Floci secret ${name}: ${response.status}`);
  const body = await response.json();
  return Buffer.from(body.payload.data, "base64").toString("utf8");
}

async function requestJson(url, init) {
  const response = await fetch(url, {
    ...init,
    headers: { "content-type": "application/json" },
    ...(init.body ? { body: JSON.stringify(init.body) } : {}),
  });
  const body = await response.json();
  if (!response.ok)
    throw new Error(`Floci request failed: ${response.status} ${JSON.stringify(body)}`);
  return body;
}

async function waitForOperation(operation) {
  if (!operation?.name) throw new Error("Missing Cloud Run operation name");
  for (let attempt = 0; attempt < 180; attempt += 1) {
    if (operation.done) {
      if (operation.error)
        throw new Error(`Cloud Run operation failed: ${JSON.stringify(operation.error)}`);
      return operation;
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
    operation = await requestJson(`${endpoint}/v2/${operation.name}`, { method: "GET" });
  }
  throw new Error("Cloud Run operation timed out");
}

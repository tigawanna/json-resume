import type * as pulumi from "@pulumi/pulumi";

export type RecordedResource = {
  type: string;
  name: string;
  inputs: Record<string, unknown>;
};

export function createMocks({
  resources,
}: {
  resources: RecordedResource[];
}): pulumi.runtime.Mocks {
  return {
    call: ({ token }) => {
      if (token === "gcp:organizations/getProject:getProject") {
        return { number: "123456789", projectId: "test-project" };
      }
      return {};
    },
    newResource: (args) => {
      const inputs = requireRecord({ value: args.inputs, label: "mock inputs" });
      resources.push({ type: args.type, name: args.name, inputs });
      const name = optionalString({ value: inputs.name });
      const accountId = optionalString({ value: inputs.accountId });
      const location =
        optionalString({ value: inputs.location }) ??
        optionalString({ value: inputs.region }) ??
        "europe-west3";
      const state: Record<string, unknown> = { ...inputs };

      if (args.type === "gcp:serviceaccount/account:Account" && accountId) {
        const email = `${accountId}@test-project.iam.gserviceaccount.com`;
        state.email = email;
        state.member = `serviceAccount:${email}`;
        state.name = `projects/test-project/serviceAccounts/${email}`;
      }
      if (args.type === "gcp:cloudrunv2/service:Service" && name) {
        state.name = `projects/test-project/locations/${location}/services/${name}`;
        state.uri = `https://${name}-mock.run.app`;
      }
      if (args.type === "gcp:cloudrunv2/job:Job" && name) {
        state.name = `projects/test-project/locations/${location}/jobs/${name}`;
      }
      if (args.type === "gcp:cloudscheduler/job:Job" && name) {
        state.name = `projects/test-project/locations/${location}/jobs/${name}`;
      }
      if (args.type === "gcp:pubsub/topic:Topic" && name) {
        state.name = `projects/test-project/topics/${name}`;
        state.id = state.name;
      }
      if (args.type === "gcp:pubsub/subscription:Subscription" && name) {
        state.name = `projects/test-project/subscriptions/${name}`;
      }
      if (args.type === "gcp:apigateway/api:Api" && name) {
        state.name = `projects/test-project/locations/global/apis/${name}`;
      }
      if (args.type === "gcp:apigateway/apiConfig:ApiConfig") {
        state.name =
          "projects/test-project/locations/global/apis/cravfted-api/configs/cravfted-v1-mock";
      }
      if (args.type === "gcp:apigateway/gateway:Gateway") {
        state.defaultHostname = `cravfted-gateway-mock.${location}.gateway.dev`;
      }
      if (args.type === "gcp:billing/budget:Budget") {
        state.name = "billingAccounts/ABC123/budgets/budget-id";
      }
      const fallbackId =
        args.type === "gcp:pubsub/topic:Topic" && name
          ? `projects/test-project/topics/${name}`
          : `${args.name}-id`;
      return { id: args.id ?? fallbackId, state };
    },
  };
}

export function resolveOutput<T>({ output }: { output: pulumi.Output<T> }) {
  return new Promise<T>((resolve) => {
    output.apply((value) => {
      resolve(value);
      return value;
    });
  });
}

export function requireRecord({
  value,
  label,
}: {
  value: unknown;
  label: string;
}): Record<string, unknown> {
  if (!isRecord(value)) throw new Error(`Expected ${label} to be an object`);
  return value;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function optionalString({ value }: { value: unknown }) {
  return typeof value === "string" ? value : undefined;
}

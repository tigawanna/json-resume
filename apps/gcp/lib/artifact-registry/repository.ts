import * as gcp from "@pulumi/gcp";
import type * as pulumi from "@pulumi/pulumi";
import type { GcpConfig } from "../config/index.js";

export function createRepository({
  config,
  provider,
  parent,
  dependsOn,
}: {
  config: GcpConfig;
  provider: gcp.Provider;
  parent: pulumi.ComponentResource;
  dependsOn: pulumi.Resource[];
}) {
  return new gcp.artifactregistry.Repository(
    "images",
    {
      project: config.project,
      location: config.region,
      repositoryId: "ajr",
      description: "Agentic JSON Resume Cloud Run images",
      format: "DOCKER",
      labels: { application: "agentic-json-resume", managedBy: "pulumi" },
    },
    { provider, parent, dependsOn },
  );
}

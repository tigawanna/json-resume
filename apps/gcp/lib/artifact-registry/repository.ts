import * as gcp from "@pulumi/gcp";
import type * as pulumi from "@pulumi/pulumi";
import type { GcpConfig } from "../config/index.js";
import { cravftedLabels, gcpNames } from "../names.js";

/** Docker repo `cravfted`: Nest API image and spend-guard image. Web is not here. */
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
      repositoryId: gcpNames.imageRepository,
      description: "CraVfted Cloud Run images",
      format: "DOCKER",
      labels: cravftedLabels(),
    },
    { provider, parent, dependsOn },
  );
}

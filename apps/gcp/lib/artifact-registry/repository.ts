import * as gcp from "@pulumi/gcp";
import * as pulumi from "@pulumi/pulumi";
import type { GcpConfig } from "../config/index.js";
import { cravftedLabels, gcpNames } from "../names.js";

/** Docker repo `cravfted`: Nest API image and spend-guard image. Web is not here. */
export function createRepository({
  config,
  dependsOn,
}: {
  config: GcpConfig;
  provider: gcp.Provider;
  parent: pulumi.ComponentResource;
  dependsOn: pulumi.Resource[];
}) {
  // Keep the stack-root URN from `pulumi import` (no parent, default provider).
  // Nesting under Platform would delete+recreate and wipe pushed images.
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
    {
      protect: true,
      dependsOn,
      aliases: [{ parent: pulumi.rootStackResource }],
    },
  );
}

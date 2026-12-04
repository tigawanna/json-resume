import * as gcp from "@pulumi/gcp";
import type * as pulumi from "@pulumi/pulumi";
import type { GcpConfig } from "../config/index.js";

const REQUIRED_APIS = [
  "run.googleapis.com",
  "artifactregistry.googleapis.com",
  "secretmanager.googleapis.com",
  "iam.googleapis.com",
  "iamcredentials.googleapis.com",
  "cloudresourcemanager.googleapis.com",
  "serviceusage.googleapis.com",
  "apigateway.googleapis.com",
  "servicemanagement.googleapis.com",
  "servicecontrol.googleapis.com",
  "cloudscheduler.googleapis.com",
  "pubsub.googleapis.com",
  "cloudbilling.googleapis.com",
  "billingbudgets.googleapis.com",
  "monitoring.googleapis.com",
] as const;

export function enableGoogleApis({
  config,
  provider,
  parent,
}: {
  config: GcpConfig;
  provider: gcp.Provider;
  parent: pulumi.ComponentResource;
}) {
  const services = REQUIRED_APIS.filter(
    (service) => config.apiGatewayEnabled || service !== "apigateway.googleapis.com",
  );
  return services.map(
    (service) =>
      new gcp.projects.Service(
        `enable-${service.replace(".googleapis.com", "")}`,
        {
          project: config.project,
          service,
          disableOnDestroy: false,
          disableDependentServices: false,
        },
        { provider, parent },
      ),
  );
}

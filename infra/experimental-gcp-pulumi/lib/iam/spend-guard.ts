import * as gcp from "@pulumi/gcp";
import type * as pulumi from "@pulumi/pulumi";
import type { GcpConfig } from "../config/index.js";
import { gcpNames } from "../names.js";

const PERMISSIONS = [
  "run.services.get",
  "run.services.update",
  "run.operations.get",
  "cloudscheduler.jobs.get",
  "cloudscheduler.jobs.pause",
  "serviceusage.services.use",
  "serviceusage.services.get",
  "serviceusage.services.disable",
];

export function grantSpendGuardAccess({
  config,
  serviceAccount,
  provider,
  parent,
  dependsOn,
}: {
  config: GcpConfig;
  serviceAccount: gcp.serviceaccount.Account;
  provider: gcp.Provider;
  parent: pulumi.ComponentResource;
  dependsOn: pulumi.Resource[];
}) {
  const role = new gcp.projects.IAMCustomRole(
    "spend-guard-role",
    {
      project: config.project,
      roleId: gcpNames.spendGuardRole,
      title: "CraVfted spend guard",
      description:
        "Scale Nest to zero, pause the weekly compactor, disable API Gateway. Cannot re-enable.",
      permissions: PERMISSIONS,
      stage: "GA",
    },
    { provider, parent, dependsOn },
  );

  return new gcp.projects.IAMMember(
    "spend-guard-binding",
    {
      project: config.project,
      role: role.name,
      member: serviceAccount.member,
    },
    { provider, parent, dependsOn: [...dependsOn, role] },
  );
}

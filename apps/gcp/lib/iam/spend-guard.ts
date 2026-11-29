import * as gcp from "@pulumi/gcp";
import type * as pulumi from "@pulumi/pulumi";
import type { GcpConfig } from "../config/index.js";

const PERMISSIONS = [
  "run.services.get",
  "run.services.update",
  "run.operations.get",
  "cloudscheduler.jobs.get",
  "cloudscheduler.jobs.pause",
  "serviceusage.services.use",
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
      roleId: "ajrSpendGuard",
      title: "Agentic JSON Resume spend guard",
      description: "Disable Nest and pause compaction without broader admin access",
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

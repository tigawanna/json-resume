import * as GCP from "@alchemy.run/gcp";
import * as Output from "alchemy/Output";
import * as Effect from "effect/Effect";
import { GCP_PROJECT_ID } from "../spend-guard/names.ts";
import { GITHUB_DEPLOYER_ACCOUNT_ID, githubWorkloadIdentityMember } from "./ci.ts";

/** Roles the product stack needs to plan/apply (Nest, Gateway, jobs, secrets). */
export const GITHUB_DEPLOYER_ROLES = [
  "roles/run.admin",
  "roles/artifactregistry.admin",
  "roles/storage.admin",
  "roles/iam.serviceAccountAdmin",
  "roles/iam.serviceAccountUser",
  "roles/resourcemanager.projectIamAdmin",
  "roles/secretmanager.admin",
  "roles/apigateway.admin",
  "roles/cloudscheduler.admin",
  "roles/pubsub.admin",
  "roles/serviceusage.serviceUsageConsumer",
] as const;

export const githubDeployer = Effect.gen(function* () {
  const deployer = yield* GCP.IAM.ServiceAccount("Deployer", {
    accountId: GITHUB_DEPLOYER_ACCOUNT_ID,
    displayName: "GitHub Actions Alchemy deployer",
  });

  for (const role of GITHUB_DEPLOYER_ROLES) {
    const suffix = role.slice("roles/".length);
    yield* GCP.IAM.Member(`Deployer-${suffix}`, {
      kind: "project",
      name: GCP_PROJECT_ID,
      role,
      member: Output.interpolate`serviceAccount:${deployer.email}`,
    });
  }

  yield* GCP.IAM.Member("DeployerFromGitHub", {
    kind: "iam.serviceAccount",
    name: deployer.name,
    role: "roles/iam.workloadIdentityUser",
    member: githubWorkloadIdentityMember,
  });

  return deployer;
});

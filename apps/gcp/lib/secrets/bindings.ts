import * as gcp from "@pulumi/gcp";
import type * as pulumi from "@pulumi/pulumi";
import type { GcpConfig } from "../config/index.js";

export function grantSecretAccess({
  config,
  serviceAccount,
  secretNames,
  provider,
  parent,
  dependsOn,
}: {
  config: GcpConfig;
  serviceAccount: gcp.serviceaccount.Account;
  secretNames: string[];
  provider: gcp.Provider;
  parent: pulumi.ComponentResource;
  dependsOn: pulumi.Resource[];
}) {
  return secretNames.map(
    (secretId, index) =>
      new gcp.secretmanager.SecretIamMember(
        `secret-${index}`,
        {
          project: config.project,
          secretId,
          role: "roles/secretmanager.secretAccessor",
          member: serviceAccount.member,
        },
        { provider, parent, dependsOn },
      ),
  );
}

export function nestSecretNames({ config }: { config: GcpConfig }) {
  return [
    config.postgresSecretName,
    config.betterAuthSecretName,
    ...(config.githubClientIdSecretName && config.githubClientSecretSecretName
      ? [config.githubClientIdSecretName, config.githubClientSecretSecretName]
      : []),
    ...(config.observeAppKeySecretName && config.observeAppSecretSecretName
      ? [config.observeAppKeySecretName, config.observeAppSecretSecretName]
      : []),
  ];
}

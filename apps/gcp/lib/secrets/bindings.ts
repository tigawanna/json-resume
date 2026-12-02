import * as gcp from "@pulumi/gcp";
import type * as pulumi from "@pulumi/pulumi";
import type { GcpConfig } from "../config/index.js";

/** Grant Secret Accessor. Secret values themselves are never in Pulumi config. */
export function grantSecretAccess({
  config,
  namePrefix,
  serviceAccount,
  secretNames,
  provider,
  parent,
  dependsOn,
}: {
  config: GcpConfig;
  namePrefix: string;
  serviceAccount: gcp.serviceaccount.Account;
  secretNames: string[];
  provider: gcp.Provider;
  parent: pulumi.ComponentResource;
  dependsOn: pulumi.Resource[];
}) {
  return secretNames.map(
    (secretId) =>
      new gcp.secretmanager.SecretIamMember(
        `${namePrefix}-secret-${secretId}`,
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

export function nestApiSecretNames({ config }: { config: GcpConfig }) {
  return [
    config.postgresSecretName,
    ...(config.githubClientIdSecretName && config.githubClientSecretSecretName
      ? [config.githubClientIdSecretName, config.githubClientSecretSecretName]
      : []),
    ...(config.observeAppKeySecretName && config.observeAppSecretSecretName
      ? [config.observeAppKeySecretName, config.observeAppSecretSecretName]
      : []),
  ];
}

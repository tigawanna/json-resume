import * as gcp from "@pulumi/gcp";
import * as pulumi from "@pulumi/pulumi";
import { createFirebaseApiGateway } from "../api-gateway/gateway.js";
import { createRepository } from "../artifact-registry/repository.js";
import { createMonthlyProjectBudget } from "../budget/budget.js";
import { createBudgetAlertTopic } from "../budget/topic.js";
import { createEventLogCompactorJob } from "../cloud-run/event-log-compactor.js";
import { createNestApiService } from "../cloud-run/nest-api.js";
import { loadConfig } from "../config/index.js";
import { createRuntimeIdentities } from "../iam/accounts.js";
import { grantSpendGuardAccess } from "../iam/spend-guard.js";
import { createCompactorFailedAlert } from "../monitoring/compactor-failed.js";
import { createProvider } from "../platform/provider.js";
import { enableGoogleApis } from "../platform/services.js";
import { createWeeklyCompactorSchedule } from "../scheduler/weekly-compactor.js";
import { grantSecretAccess, nestApiSecretNames } from "../secrets/bindings.js";
import { createSpendGuardService } from "../spend-guard/service.js";
import { createSpendGuardSubscription } from "../spend-guard/subscription.js";

/** Nest API (`cravfted-nest`), event-log compactor job + weekly schedule, Firebase API Gateway, spend guard. Web/Postgres/Auth are not here. */
export async function createProgram() {
  const config = loadConfig();
  const provider = createProvider({ config });
  const platform = new pulumi.ComponentResource("cravfted:gcp:Platform", "cravfted");
  const apis = config.emulatorEndpoint
    ? []
    : enableGoogleApis({ config, provider, parent: platform });
  const identities = createRuntimeIdentities({
    config,
    provider,
    parent: platform,
    dependsOn: apis,
  });
  const imageRepository = config.emulatorEndpoint
    ? undefined
    : createRepository({ config, provider, parent: platform, dependsOn: apis });

  const nestApiSecrets = grantSecretAccess({
    config,
    namePrefix: "nest-api",
    serviceAccount: identities.nestApi,
    secretNames: nestApiSecretNames({ config }),
    provider,
    parent: platform,
    dependsOn: apis,
  });
  const eventLogCompactorSecrets = grantSecretAccess({
    config,
    namePrefix: "event-log-compactor",
    serviceAccount: identities.eventLogCompactor,
    secretNames: [config.postgresSecretName],
    provider,
    parent: platform,
    dependsOn: apis,
  });

  const nestApi = createNestApiService({
    config,
    identities,
    provider,
    parent: platform,
    dependsOn: [...apis, ...(imageRepository ? [imageRepository] : []), ...nestApiSecrets],
  });
  const eventLogCompactor = createEventLogCompactorJob({
    config,
    identities,
    provider,
    parent: platform,
    dependsOn: [
      ...apis,
      ...(imageRepository ? [imageRepository] : []),
      ...eventLogCompactorSecrets,
    ],
  });
  const weeklyCompactor = createWeeklyCompactorSchedule({
    config,
    identities,
    eventLogCompactor,
    provider,
    parent: platform,
    dependsOn: apis,
  });
  const firebaseApiGateway = config.emulatorEndpoint
    ? undefined
    : await createFirebaseApiGateway({
        config,
        identities,
        nestApiService: nestApi.service,
        nestApiInvoker: nestApi.gatewayInvoker,
        provider,
        parent: platform,
        dependsOn: apis,
      });

  const projectNumber = config.projectNumber
    ? pulumi.output(config.projectNumber)
    : gcp.organizations.getProjectOutput({ projectId: config.project }, { provider }).number;
  const budgetAlertTopic = createBudgetAlertTopic({
    config,
    identities,
    projectNumber,
    provider,
    parent: platform,
    dependsOn: apis,
  });
  const monthlyBudget = createMonthlyProjectBudget({
    config,
    topicName: budgetAlertTopic.topic.name,
    projectNumber,
    provider,
    parent: platform,
    dependsOn: [...apis, budgetAlertTopic.topic, budgetAlertTopic.billingPublisher],
  });
  const spendGuardAccess = grantSpendGuardAccess({
    config,
    serviceAccount: identities.spendGuard,
    provider,
    parent: platform,
    dependsOn: apis,
  });
  const spendGuard = createSpendGuardService({
    config,
    identities,
    monthlyBudget,
    nestApiService: nestApi.service,
    weeklyCompactorSchedule: weeklyCompactor.schedule,
    provider,
    parent: platform,
    dependsOn: [...apis, spendGuardAccess],
  });
  createCompactorFailedAlert({
    config,
    provider,
    parent: platform,
    dependsOn: apis,
  });
  const spendGuardSubscription = createSpendGuardSubscription({
    config,
    identities,
    topic: budgetAlertTopic.topic,
    spendGuardService: spendGuard.service,
    spendGuardInvoker: spendGuard.pushInvoker,
    pushTokenCreator: budgetAlertTopic.pushTokenCreator,
    provider,
    parent: platform,
    dependsOn: apis,
  });

  return {
    config,
    identities,
    nestApi,
    eventLogCompactor,
    weeklyCompactor,
    firebaseApiGateway,
    monthlyBudget,
    budgetAlertTopic,
    spendGuard,
    spendGuardSubscription,
    outputs: {
      gatewayUrl: firebaseApiGateway
        ? firebaseApiGateway.gateway.defaultHostname.apply((hostname) => `https://${hostname}`)
        : pulumi.output(""),
      nestApiServiceName: nestApi.service.name,
      eventLogCompactorJobName: eventLogCompactor.name,
      weeklyCompactorScheduleName: weeklyCompactor.schedule.name,
      budgetId: monthlyBudget.name.apply((name) => name.split("/").at(-1) ?? ""),
    },
  };
}

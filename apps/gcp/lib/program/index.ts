import * as gcp from "@pulumi/gcp";
import * as pulumi from "@pulumi/pulumi";
import { createRepository } from "../artifact-registry/repository.js";
import { createBudget } from "../budget/budget.js";
import { createBudgetTopic } from "../budget/topic.js";
import { loadConfig } from "../config/index.js";
import { createCompactionJob } from "../cloud-run/compaction-job.js";
import { createNestService } from "../cloud-run/nest-service.js";
import { createServiceAccounts } from "../iam/accounts.js";
import { grantSpendGuardAccess } from "../iam/spend-guard.js";
import { createGateway } from "../api-gateway/gateway.js";
import { createProvider } from "../platform/provider.js";
import { enableApis } from "../platform/services.js";
import { createCompactionSchedule } from "../scheduler/compaction.js";
import { grantSecretAccess, nestSecretNames } from "../secrets/bindings.js";
import { createSpendGuardService } from "../spend-guard/service.js";
import { createSpendGuardSubscription } from "../spend-guard/subscription.js";

export async function createProgram() {
  const config = loadConfig();
  const provider = createProvider({ config });
  const platform = new pulumi.ComponentResource("ajr:gcp:Platform", "agentic-json-resume");
  const apis = config.emulatorEndpoint ? [] : enableApis({ config, provider, parent: platform });
  const accounts = createServiceAccounts({ config, provider, parent: platform, dependsOn: apis });
  const repository = config.emulatorEndpoint
    ? undefined
    : createRepository({ config, provider, parent: platform, dependsOn: apis });

  const nestSecrets = grantSecretAccess({
    config,
    namePrefix: "nest",
    serviceAccount: accounts.nest,
    secretNames: nestSecretNames({ config }),
    provider,
    parent: platform,
    dependsOn: apis,
  });
  const compactionSecrets = grantSecretAccess({
    config,
    namePrefix: "compaction",
    serviceAccount: accounts.compaction,
    secretNames: [config.postgresSecretName],
    provider,
    parent: platform,
    dependsOn: apis,
  });

  const nest = createNestService({
    config,
    accounts,
    provider,
    parent: platform,
    dependsOn: [...apis, ...(repository ? [repository] : []), ...nestSecrets],
  });
  const compaction = createCompactionJob({
    config,
    accounts,
    provider,
    parent: platform,
    dependsOn: [...apis, ...(repository ? [repository] : []), ...compactionSecrets],
  });
  const scheduler = createCompactionSchedule({
    config,
    accounts,
    job: compaction,
    provider,
    parent: platform,
    dependsOn: apis,
  });
  const gateway = config.emulatorEndpoint
    ? undefined
    : await createGateway({
        config,
        accounts,
        nestService: nest.service,
        nestInvoker: nest.invoker,
        provider,
        parent: platform,
        dependsOn: apis,
      });

  const projectNumber = config.projectNumber
    ? pulumi.output(config.projectNumber)
    : gcp.organizations.getProjectOutput({ projectId: config.project }, { provider }).number;
  const budgetTopic = createBudgetTopic({
    config,
    accounts,
    projectNumber,
    provider,
    parent: platform,
    dependsOn: apis,
  });
  const budget = createBudget({
    config,
    topicName: budgetTopic.topic.name,
    projectNumber,
    provider,
    parent: platform,
    dependsOn: [...apis, budgetTopic.topic, budgetTopic.billingPublisher],
  });
  const guardAccess = grantSpendGuardAccess({
    config,
    serviceAccount: accounts.spendGuard,
    provider,
    parent: platform,
    dependsOn: apis,
  });
  const guard = createSpendGuardService({
    config,
    accounts,
    budget,
    nestService: nest.service,
    schedule: scheduler.schedule,
    provider,
    parent: platform,
    dependsOn: [...apis, guardAccess],
  });
  const subscription = createSpendGuardSubscription({
    config,
    accounts,
    topic: budgetTopic.topic,
    guardService: guard.service,
    guardInvoker: guard.invoker,
    pushTokenCreator: budgetTopic.pushTokenCreator,
    provider,
    parent: platform,
    dependsOn: apis,
  });

  return {
    config,
    accounts,
    nest,
    compaction,
    scheduler,
    gateway,
    budget,
    budgetTopic,
    guard,
    subscription,
    outputs: {
      gatewayUrl: gateway
        ? gateway.gateway.defaultHostname.apply((hostname) => `https://${hostname}`)
        : pulumi.output(""),
      nestServiceName: nest.service.name,
      compactionJobName: compaction.name,
      schedulerName: scheduler.schedule.name,
      budgetId: budget.name.apply((name) => name.split("/").at(-1) ?? ""),
    },
  };
}

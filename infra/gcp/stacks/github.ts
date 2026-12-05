import * as GCP from "@alchemy.run/gcp";
import * as GitHub from "@alchemy.run/github";
import * as Alchemy from "alchemy";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import {
  GCP_QUOTA_PROJECT,
  GCP_WORKLOAD_IDENTITY_PROVIDER,
  GITHUB_FULL_NAME,
  githubRepo,
  PRODUCT_ALCHEMY_STAGE,
} from "../src/github/ci.ts";
import { githubDeployer } from "../src/github/deployer.ts";
import { GCP_PROJECT_ID } from "../src/spend-guard/names.ts";

process.env.GOOGLE_CLOUD_QUOTA_PROJECT ??= GCP_QUOTA_PROJECT;
process.env.GOOGLE_CLOUD_PROJECT ??= GCP_PROJECT_ID;

/**
 * One-time laptop stack: deployer SA, WIF binding, Actions variables.
 * Not the product Nest/Gateway stack. Do not merge into alchemy.run.ts.
 */
export default Alchemy.Stack(
  "github",
  {
    providers: Layer.mergeAll(GCP.providers(), GitHub.providers()),
    state: GCP.state(),
  },
  Effect.gen(function* () {
    const deployer = yield* githubDeployer;

    yield* GitHub.Variable("GcpProvider", {
      ...githubRepo,
      name: "GCP_WORKLOAD_IDENTITY_PROVIDER",
      value: GCP_WORKLOAD_IDENTITY_PROVIDER,
    });

    yield* GitHub.Variable("GcpServiceAccount", {
      ...githubRepo,
      name: "GCP_SERVICE_ACCOUNT",
      value: deployer.email,
    });

    yield* GitHub.Variable("GcpProject", {
      ...githubRepo,
      name: "GCP_PROJECT_ID",
      value: GCP_PROJECT_ID,
    });

    yield* GitHub.Variable("AlchemyStage", {
      ...githubRepo,
      name: "ALCHEMY_STAGE",
      value: PRODUCT_ALCHEMY_STAGE,
    });

    return {
      repository: GITHUB_FULL_NAME,
      deployerEmail: deployer.email,
      workloadIdentityProvider: GCP_WORKLOAD_IDENTITY_PROVIDER,
      productStage: PRODUCT_ALCHEMY_STAGE,
    };
  }),
);

import { GCP_PROJECT_ID, GCP_PROJECT_NUMBER } from "../spend-guard/names.ts";

/** GitHub remote that Hosting workflows already use (`docs/deployment.md`). */
export const GITHUB_OWNER = "tigawanna";
export const GITHUB_REPOSITORY = "crafted";
export const GITHUB_FULL_NAME = `${GITHUB_OWNER}/${GITHUB_REPOSITORY}`;

/**
 * Product Alchemy stage. Default CLI stage is `live_$USER`; the live
 * stack is `live_dennis`. CI must pin this or it deploys `live_runner`.
 */
export const PRODUCT_ALCHEMY_STAGE = "live_dennis";

/** Isolated stage for `stacks/github.ts` (WIF deployer, not Nest). */
export const GITHUB_STACK_STAGE = "ci";

export const GITHUB_DEPLOYER_ACCOUNT_ID = "cravfted-gh-actions";

export const WORKLOAD_IDENTITY_POOL = "github";
export const WORKLOAD_IDENTITY_PROVIDER = "github";

export const GCP_WORKLOAD_IDENTITY_PROVIDER = `projects/${GCP_PROJECT_NUMBER}/locations/global/workloadIdentityPools/${WORKLOAD_IDENTITY_POOL}/providers/${WORKLOAD_IDENTITY_PROVIDER}`;

export const githubWorkloadIdentityMember = `principalSet://iam.googleapis.com/projects/${GCP_PROJECT_NUMBER}/locations/global/workloadIdentityPools/${WORKLOAD_IDENTITY_POOL}/attribute.repository/${GITHUB_FULL_NAME}`;

export const githubRepo = { owner: GITHUB_OWNER, repository: GITHUB_REPOSITORY };

export const GCP_QUOTA_PROJECT = GCP_PROJECT_ID;

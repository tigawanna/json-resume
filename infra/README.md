# Infra

| Path                                                             | Role                                                                            |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| [`gcp`](./gcp/README.md)                                         | **Production GCP.** Alchemy stack for Nest, API Gateway, spend-guard runtime.   |
| [`experimental-gcp-pulumi`](./experimental-gcp-pulumi/README.md) | **Experiment.** Pulumi sketch of the same topology. Do not apply unless asked.  |
| [`experimental-aws-cdk`](./experimental-aws-cdk/README.md)       | **Experiment.** CDK sketch for the legacy Hono API. Do not deploy unless asked. |

Production app code is `apps/web` + `apps/nest`. Production cloud is `infra/gcp`.
Laptop tools live in `dev/`.

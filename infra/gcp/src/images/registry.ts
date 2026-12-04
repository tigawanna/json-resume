import { GCP_PROJECT_ID } from "../spend-guard/names.ts";

/** Artifact Registry lives with the rest of product Run (not the Gateway). */
export const ARTIFACT_REGION = "europe-west3";
export const ARTIFACT_REPOSITORY_ID = "nest";

export const artifactRegistryHost = `${ARTIFACT_REGION}-docker.pkg.dev`;

export function artifactImage({ name }: { name: "api" | "spend-guard" }) {
  return `${artifactRegistryHost}/${GCP_PROJECT_ID}/${ARTIFACT_REPOSITORY_ID}/${name}:latest`;
}

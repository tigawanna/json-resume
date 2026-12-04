import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { artifactImage, artifactRegistryHost } from "../src/images/registry.ts";

const repoRoot = fileURLToPath(new URL("../../../", import.meta.url));
const spendGuardRoot = fileURLToPath(new URL("../spend-guard/", import.meta.url));

const nestRef = artifactImage({ name: "api" });
const spendGuardRef = artifactImage({ name: "spend-guard" });

/**
 * Sequential laptop build+push. Run this before `alchemy deploy` so Artifact
 * Registry already has the layers; Alchemy's second push is then a short
 * manifest check and is less likely to stall the state lock.
 */
await run({
  command: "gcloud",
  args: ["auth", "configure-docker", artifactRegistryHost, "--quiet"],
  cwd: repoRoot,
});

await run({
  command: "docker",
  args: ["build", "--platform", "linux/amd64", "-f", "apps/nest/Dockerfile", "-t", nestRef, "."],
  cwd: repoRoot,
});
await run({ command: "docker", args: ["push", nestRef], cwd: repoRoot });

await run({
  command: "docker",
  args: ["build", "--platform", "linux/amd64", "-f", "Dockerfile", "-t", spendGuardRef, "."],
  cwd: spendGuardRoot,
});
await run({ command: "docker", args: ["push", spendGuardRef], cwd: repoRoot });

process.stdout.write(`Pushed ${nestRef}\nPushed ${spendGuardRef}\n`);

function run({ command, args, cwd }: { command: string; args: string[]; cwd: string }) {
  return new Promise<void>((resolve, reject) => {
    const child = spawn(command, args, { cwd, stdio: "inherit" });
    child.on("error", reject);
    child.on("exit", (code) => {
      if (code === 0) {
        resolve();
        return;
      }
      reject(new Error(`${command} ${args.join(" ")} exited ${code ?? "null"}`));
    });
  });
}

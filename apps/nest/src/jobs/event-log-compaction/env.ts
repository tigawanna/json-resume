import { z } from "zod";

const positiveInt = z.coerce.number().int().positive();
const jobEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("production"),
  POSTGRES_URL: z.string().regex(/^postgres(?:ql)?:\/\//),
  POSTGRES_POOL_MAX: positiveInt.max(5).default(1),
  COMPACTION_RETENTION_MS: positiveInt.default(604_800_000),
  COMPACTION_DRY_RUN: z.enum(["true", "false"]).default("false"),
  COMPACTION_MAX_USERS: positiveInt.max(500).default(100),
  COMPACTION_MAX_EVENTS_PER_USER: positiveInt.max(20_000).default(5_000),
  COMPACTION_TIME_BUDGET_MS: positiveInt.max(600_000).default(120_000),
});

export function validateJobEnv({ source }: { source: Record<string, unknown> }) {
  const parsed = jobEnvSchema.safeParse(source);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((issue) => `- ${issue.path.join(".")}: ${issue.message}`)
      .join("\n");
    throw new Error(`Invalid event-log compaction environment:\n${issues}`);
  }
  return parsed.data;
}

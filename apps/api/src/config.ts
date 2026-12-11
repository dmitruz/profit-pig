import { z } from 'zod';

const EnvSchema = z.object({
  DATABASE_URL: z.string().url(),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  JWT_EXPIRES_IN_SECONDS: z.coerce.number().int().positive().default(3600),
  INTELLIGENCE_PYTHON: z.string().min(1).default('python3'),
  INTELLIGENCE_TIMEOUT_MS: z.coerce.number().int().positive().default(15000),
  UPLOAD_DIR: z.string().min(1).default('./uploads'),
  PORT: z.coerce.number().int().positive().default(3000),
  /** json: one JSON object per line (production log collectors); pretty: readable local output. */
  LOG_FORMAT: z.enum(['json', 'pretty']).default('json'),
  LOG_LEVEL: z
    .enum(['fatal', 'error', 'warn', 'log', 'debug', 'verbose'])
    .default('log'),
  /** Seconds a successful worker readiness check is reused by /health/ready. */
  HEALTH_WORKER_CACHE_SECONDS: z.coerce.number().int().min(0).default(60),
});

export type Env = z.infer<typeof EnvSchema>;

/** Validates environment variables once at startup; fails fast with a readable message. */
export function validateEnv(raw: Record<string, unknown>): Env {
  const parsed = EnvSchema.safeParse(raw);
  if (!parsed.success) {
    throw new Error(`Invalid environment: ${z.prettifyError(parsed.error)}`);
  }
  return parsed.data;
}

import { z } from 'zod';

const EnvSchema = z
  .object({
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
    /** log: no email is sent (dev; the API returns the link). smtp | resend | ses: real delivery. */
    MAIL_TRANSPORT: z.enum(['log', 'smtp', 'resend', 'ses']).default('log'),
    MAIL_FROM: z.string().min(3).default('PROFIT Pig <no-reply@localhost>'),
    /** smtp(s)://user:password@host:port, e.g. from Brevo, Mailgun or AWS SES SMTP. */
    SMTP_URL: z.string().url().optional(),
    RESEND_API_KEY: z.string().min(1).optional(),
    /** SES region and credentials (MAIL_TRANSPORT=ses). */
    AWS_REGION: z.string().min(1).optional(),
    AWS_ACCESS_KEY_ID: z.string().min(1).optional(),
    AWS_SECRET_ACCESS_KEY: z.string().min(1).optional(),
    /** Base URL of the web app, used in links sent by email. */
    APP_URL: z.string().url().default('http://localhost:3001'),
    INVITATION_TTL_HOURS: z.coerce.number().int().min(1).max(720).default(168),
    /** Seconds a successful worker readiness check is reused by /health/ready. */
    HEALTH_WORKER_CACHE_SECONDS: z.coerce.number().int().min(0).default(60),
  })
  .refine((e) => e.MAIL_TRANSPORT !== 'smtp' || e.SMTP_URL, {
    message: 'SMTP_URL is required when MAIL_TRANSPORT=smtp',
    path: ['SMTP_URL'],
  })
  .refine(
    (e) =>
      e.MAIL_TRANSPORT !== 'ses' ||
      (e.AWS_REGION && e.AWS_ACCESS_KEY_ID && e.AWS_SECRET_ACCESS_KEY),
    {
      message:
        'AWS_REGION, AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY are required when MAIL_TRANSPORT=ses',
      path: ['AWS_REGION'],
    },
  )
  .refine((e) => e.MAIL_TRANSPORT !== 'resend' || e.RESEND_API_KEY, {
    message: 'RESEND_API_KEY is required when MAIL_TRANSPORT=resend',
    path: ['RESEND_API_KEY'],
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

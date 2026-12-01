import { z } from 'zod';

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3001),
  FRONTEND_ORIGIN: z.string().url().default('http://localhost:3000'),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),

  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  JWT_EXPIRES_IN: z.string().default('24h'),
  AUTH_COOKIE_NAME: z.string().default('kss_access_token'),
  ENABLE_DEMO_PERSONA_SWITCH: z
    .enum(['true', 'false'])
    .default('true')
    .transform((v) => v === 'true'),

  ROLLING_ROSTER_HORIZON_DAYS: z.coerce.number().int().min(7).max(180).default(60),
  MAX_BOOKING_HORIZON_DAYS: z.coerce.number().int().min(1).max(90).default(30),
  MIN_CUSTOMER_ADVANCE_MINUTES: z.coerce.number().int().min(0).default(120),

  EMAIL_DISPATCH_MODE: z.enum(['SANDBOX', 'SMTP']).default('SANDBOX'),
  REMINDER_DISPATCH_MODE: z.enum(['SANDBOX', 'LIVE']).default('SANDBOX'),
  SMTP_HOST: z.string().default('localhost'),
  SMTP_PORT: z.coerce.number().int().positive().default(1025),
  SMTP_FROM: z.string().default('no-reply@keyloop-demo.vn'),

  CHAT_PROVIDER_MODE: z.enum(['MOCK', 'BEDROCK_LIVE']).default('MOCK'),
  ENABLE_BEDROCK_AGENT_MEMORY: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  AWS_REGION: z.string().default('us-east-1'),
  BEDROCK_MODEL_ID: z.string().default('us.amazon.nova-pro-v1:0'),
  BEDROCK_AGENT_ID: z.string().optional().default(''),
  BEDROCK_AGENT_ALIAS_ID: z.string().optional().default(''),
  BEDROCK_GUARDRAIL_ID: z.string().optional().default(''),
  BEDROCK_GUARDRAIL_VERSION: z.string().optional().default(''),
  BEDROCK_EMBEDDING_MODEL_ID: z.string().default('amazon.titan-embed-text-v2:0'),
});

export type AppEnv = z.infer<typeof envSchema>;

export function validateEnv(config: Record<string, unknown>): AppEnv {
  const parsed = envSchema.safeParse(config);
  if (!parsed.success) {
    const formatted = parsed.error.issues
      .map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${formatted}`);
  }
  return parsed.data;
}

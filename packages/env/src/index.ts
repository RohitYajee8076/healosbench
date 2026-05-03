import { z } from "zod";

const envSchema = z.object({
  ANTHROPIC_API_KEY: z.string().min(1),
  ANTHROPIC_BASE_URL: z.string().url().optional(),
  DEFAULT_MODEL: z.string().default("claude-haiku-4-5-20251001"),
  DATABASE_URL: z.string().default("./healosbench.db"),
  PORT: z.coerce.number().default(8787),
  MAX_CONCURRENCY: z.coerce.number().default(5),
  MAX_RETRIES: z.coerce.number().default(3),
  COST_CAP_USD: z.coerce.number().optional(),
});

export type Env = z.infer<typeof envSchema>;

let _env: Env | null = null;

export function loadEnv(overrides?: Partial<Env>): Env {
  if (_env && !overrides) return _env;
  _env = envSchema.parse({ ...process.env, ...overrides });
  return _env;
}

export function getEnv(): Env {
  if (!_env) return loadEnv();
  return _env;
}

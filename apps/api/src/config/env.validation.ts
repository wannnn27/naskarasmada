import { z } from 'zod';

const booleanFromEnv = z
  .union([z.boolean(), z.string()])
  .transform((value) => {
    if (typeof value === 'boolean') return value;
    return ['1', 'true', 'yes', 'on'].includes(value.trim().toLowerCase());
  });

export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(3000),
    DATABASE_URL: z.string().min(1, 'DATABASE_URL wajib diisi'),
    JWT_SECRET: z
      .string()
      .min(32, 'JWT_SECRET minimal 32 karakter acak')
      .default('development-only-secret-change-me-please-32'),
    SESSION_TTL_HOURS: z.coerce.number().int().min(1).max(24).default(8),
    COOKIE_SECURE: booleanFromEnv.default(false),
    COOKIE_SAME_SITE: z.enum(['lax', 'strict', 'none']).default('lax'),
    CORS_ORIGINS: z.string().default('http://localhost:5173'),
    WEB_ORIGIN: z.string().default('http://localhost:5173'),
    STORAGE_ROOT: z.string().default('./var/storage'),
    MAX_TEMPLATE_MB: z.coerce.number().int().min(1).max(20).default(4),
    MAX_QUERY_LENGTH: z.coerce.number().int().min(10).max(500).default(100),
    NUMBER_SUFFIX: z
      .string()
      .regex(/^[A-Za-z0-9.-]{1,20}$/, 'NUMBER_SUFFIX harus 1-20 karakter aman')
      .default('SMADA'),
    SCHOOL_NAME: z.string().min(3).max(120).default('SMA Negeri 2 Wonosari'),
    SCHOOL_ADDRESS: z.string().max(300).default('Wonosari, Gunungkidul, D.I. Yogyakarta'),
    HEADMASTER_NIP: z.string().max(32).optional().default(''),
    PUBLIC_LETTERS_ENABLED: booleanFromEnv.default(true),
    TRUST_PROXY: z.coerce.number().int().min(0).max(10).default(0),
    LIBREOFFICE_PATH: z.string().optional().default(''),
    SWAGGER_ENABLED: booleanFromEnv.default(true),
    AUDIT_RETENTION_DAYS: z.coerce.number().int().min(30).max(3650).default(730),
    // Layanan Neon (opsional; diisi oleh `neon env pull` / `neon deploy`).
    DATABASE_URL_UNPOOLED: z.string().optional(),
    NEON_BRANCH: z.string().optional(),
    NEON_BRANCH_ID: z.string().optional(),
    NEON_AUTH_BASE_URL: z.string().url().optional(),
    NEON_AUTH_JWKS_URL: z.string().url().optional(),
    NEON_AI_GATEWAY_BASE_URL: z.string().url().optional(),
    NEON_AI_GATEWAY_TOKEN: z.string().optional(),
    NEON_REALTIME_URL: z.string().optional(),
    NEON_REALTIME_SECRET: z.string().optional(),
    NEON_FUNCTION_HOST_SUFFIX: z.string().optional(),
    NEON_FUNCTION_SLUG: z
      .string()
      .regex(/^[a-z0-9]{1,20}$/, 'NEON_FUNCTION_SLUG hanya huruf kecil dan angka')
      .optional()
      .default('hello'),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV === 'production' && env.JWT_SECRET.startsWith('development-only')) {
      ctx.addIssue({
        code: 'custom',
        path: ['JWT_SECRET'],
        message: 'JWT_SECRET default tidak boleh dipakai di production',
      });
    }
    if (env.COOKIE_SAME_SITE === 'none' && !env.COOKIE_SECURE) {
      ctx.addIssue({
        code: 'custom',
        path: ['COOKIE_SAME_SITE'],
        message: 'SameSite=none memerlukan COOKIE_SECURE=1',
      });
    }
  });

export type Env = z.infer<typeof envSchema>;

export function validateEnv(config: Record<string, unknown>): Env {
  const parsed = envSchema.safeParse(config);
  if (!parsed.success) {
    const detail = parsed.error.issues
      .map((issue) => `${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Konfigurasi environment tidak valid: ${detail}`);
  }
  return parsed.data;
}

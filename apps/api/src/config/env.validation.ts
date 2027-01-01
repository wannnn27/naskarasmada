import { z } from 'zod';

const booleanFromEnv = z.union([
  z.boolean(),
  z
    .string()
    .trim()
    .pipe(
      z.stringbool({
        truthy: ['1', 'true', 'yes', 'on'],
        falsy: ['0', 'false', 'no', 'off'],
      }),
    ),
]);

function secureEndpoint(protocol: 'https:' | 'wss:') {
  return z
    .string()
    .refine((value) => {
      if (!value) return true;
      if (!URL.canParse(value)) return false;
      const url = new URL(value);
      return url.protocol === protocol && !url.username && !url.password && !url.hash;
    }, 'Endpoint Neon harus memakai koneksi aman tanpa kredensial di URL')
    .optional();
}

export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    HOST: z.string().trim().min(1).default('127.0.0.1'),
    PORT: z.coerce.number().int().positive().max(65535).default(3000),
    DATABASE_URL: z.string().min(1, 'DATABASE_URL wajib diisi'),
    JWT_SECRET: z.string().trim().min(32, 'JWT_SECRET minimal 32 karakter acak'),
    SESSION_TTL_HOURS: z.coerce.number().int().min(1).max(24).default(8),
    COOKIE_SECURE: booleanFromEnv.default(false),
    COOKIE_SAME_SITE: z.enum(['lax', 'strict', 'none']).default('lax'),
    CORS_ORIGINS: z.string().default('http://localhost:5173'),
    WEB_ORIGIN: z.string().default('http://localhost:5173'),
    STORAGE_DRIVER: z.enum(['filesystem', 'postgres']).default('filesystem'),
    STORAGE_ROOT: z.string().trim().min(1).default('./var/storage'),
    MAX_TEMPLATE_MB: z.coerce.number().int().min(1).max(20).default(4),
    MAX_QUERY_LENGTH: z.coerce.number().int().min(10).max(500).default(100),
    NUMBER_SUFFIX: z
      .string()
      .regex(/^[A-Za-z0-9.-]{1,20}$/, 'NUMBER_SUFFIX harus 1-20 karakter aman')
      .default('SMADA'),
    SCHOOL_NAME: z.string().min(3).max(120).default('SMA Negeri 2 Wonosari'),
    SCHOOL_ADDRESS: z.string().max(300).default('Wonosari, Gunungkidul, D.I. Yogyakarta'),
    HEADMASTER_NIP: z.string().max(32).optional().default(''),
    PUBLIC_LETTERS_ENABLED: booleanFromEnv.default(false),
    TRUST_PROXY: z.coerce.number().int().min(0).max(10).default(0),
    LIBREOFFICE_PATH: z.string().optional().default(''),
    SWAGGER_ENABLED: booleanFromEnv.default(false),
    AUDIT_RETENTION_DAYS: z.coerce.number().int().min(30).max(3650).default(730),
    // Layanan Neon (opsional; diisi oleh `neon env pull` / `neon deploy`).
    DATABASE_URL_UNPOOLED: z.string().optional(),
    NEON_BRANCH: z.string().optional(),
    NEON_BRANCH_ID: z
      .string()
      .regex(/^[a-zA-Z0-9-]{0,100}$/)
      .optional(),
    NEON_AUTH_BASE_URL: secureEndpoint('https:'),
    NEON_AUTH_JWKS_URL: secureEndpoint('https:'),
    NEON_AI_GATEWAY_BASE_URL: secureEndpoint('https:'),
    NEON_AI_GATEWAY_TOKEN: z.string().optional(),
    NEON_REALTIME_URL: secureEndpoint('wss:'),
    NEON_REALTIME_SECRET: z.string().optional(),
    NEON_FUNCTION_HOST_SUFFIX: z
      .string()
      .regex(/^[a-zA-Z0-9.-]{0,253}$/)
      .optional(),
    NEON_FUNCTION_SLUG: z
      .string()
      .regex(/^[a-z0-9]{1,20}$/, 'NEON_FUNCTION_SLUG hanya huruf kecil dan angka')
      .optional()
      .default('hello'),
  })
  .superRefine((env, ctx) => {
    if (env.CORS_ORIGINS.includes('*') || (env.NODE_ENV === 'production' && !env.COOKIE_SECURE)) {
      ctx.addIssue({
        code: 'custom',
        message: 'Gunakan origin eksplisit dan cookie aman di produksi',
      });
    }
    if (env.NODE_ENV === 'production') {
      const origins = env.CORS_ORIGINS.split(',').map((value) => value.trim());
      for (const value of [...origins, env.WEB_ORIGIN]) {
        if (
          !URL.canParse(value) ||
          new URL(value).protocol !== 'https:' ||
          new URL(value).origin !== value
        ) {
          ctx.addIssue({
            code: 'custom',
            path: ['CORS_ORIGINS'],
            message: 'Produksi memerlukan origin HTTPS tanpa path, kredensial atau slash akhir',
          });
          break;
        }
      }
      if (!origins.includes(env.WEB_ORIGIN))
        ctx.addIssue({
          code: 'custom',
          path: ['WEB_ORIGIN'],
          message: 'Origin web harus diizinkan CORS',
        });
    }
    if (env.JWT_SECRET.startsWith('development-only') || new Set(env.JWT_SECRET).size === 1) {
      ctx.addIssue({
        code: 'custom',
        path: ['JWT_SECRET'],
        message: 'JWT_SECRET default harus diganti',
      });
    }
    if (env.COOKIE_SAME_SITE === 'none' && !env.COOKIE_SECURE) {
      ctx.addIssue({
        code: 'custom',
        path: ['COOKIE_SAME_SITE'],
        message: 'SameSite=none memerlukan COOKIE_SECURE=1',
      });
    }
  })
  .transform((env) => ({
    ...env,
    SWAGGER_ENABLED: env.NODE_ENV !== 'production' && env.SWAGGER_ENABLED,
  }));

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

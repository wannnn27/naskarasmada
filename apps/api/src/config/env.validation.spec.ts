import { envSchema } from './env.validation';
import { wibToday } from '../common/utils/date';

it('menutup layanan opsional secara default', () => {
  expect(
    envSchema.parse({
      JWT_SECRET: crypto.randomUUID(),
      DATABASE_URL: 'postgresql://localhost/test',
    }),
  ).toMatchObject({ HOST: '127.0.0.1', SWAGGER_ENABLED: false, PUBLIC_LETTERS_ENABLED: false });
});
it('menolak cookie tidak aman dan wildcard', () => {
  const input = {
    DATABASE_URL: 'postgresql://localhost/test',
    NODE_ENV: 'production',
    JWT_SECRET: crypto.randomUUID(),
  };
  expect(envSchema.safeParse(input).success).toBe(false);
  expect(envSchema.safeParse({ ...input, COOKIE_SECURE: true, CORS_ORIGINS: '*' }).success).toBe(
    false,
  );
});
it('mengganti tanggal pada tengah malam WIB', () => {
  expect(wibToday(new Date('2026-12-31T16:59:59Z'))).toBe('2026-12-31');
  expect(wibToday(new Date('2026-12-31T17:00:00Z'))).toBe('2027-01-01');
});

it('memerlukan origin HTTPS yang eksplisit dan konsisten di produksi', () => {
  const input = {
    NODE_ENV: 'production',
    DATABASE_URL: 'postgresql://localhost/test',
    JWT_SECRET: crypto.randomUUID(),
    COOKIE_SECURE: true,
    WEB_ORIGIN: 'https://tu.example',
    CORS_ORIGINS: 'https://tu.example',
  };
  expect(envSchema.safeParse(input).success).toBe(true);
  for (const bad of [
    'http://tu.example',
    'https://tu.example/path',
    'https://user@tu.example',
    'https://other.example',
    '',
  ])
    expect(envSchema.safeParse({ ...input, CORS_ORIGINS: bad }).success).toBe(false);
});

it('menolak flag ambigu, endpoint tidak aman dan Swagger di produksi', () => {
  const base = {
    NODE_ENV: 'production',
    DATABASE_URL: 'postgresql://localhost/test',
    JWT_SECRET: crypto.randomUUID(),
    COOKIE_SECURE: true,
    WEB_ORIGIN: 'https://tu.example',
    CORS_ORIGINS: 'https://tu.example',
  };
  expect(envSchema.parse({ ...base, SWAGGER_ENABLED: '1' }).SWAGGER_ENABLED).toBe(false);
  for (const invalid of [
    { COOKIE_SECURE: 'tru' },
    { PUBLIC_LETTERS_ENABLED: 'maybe' },
    { NEON_AI_GATEWAY_BASE_URL: 'http://example.test' },
    { NEON_REALTIME_URL: 'ws://example.test' },
    { NEON_FUNCTION_HOST_SUFFIX: 'example.test/path' },
    { JWT_SECRET: ' '.repeat(40) },
  ])
    expect(envSchema.safeParse({ ...base, ...invalid }).success).toBe(false);
});

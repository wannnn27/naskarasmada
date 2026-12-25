import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Env } from './env.validation';

@Injectable()
export class AppConfigService {
  constructor(private readonly config: ConfigService<Env, true>) {}

  get nodeEnv(): Env['NODE_ENV'] {
    return this.config.get('NODE_ENV', { infer: true });
  }

  get isProduction(): boolean {
    return this.nodeEnv === 'production';
  }

  get host(): string {
    return this.config.get('HOST', { infer: true });
  }

  get port(): number {
    return this.config.get('PORT', { infer: true });
  }

  get databaseUrl(): string {
    return this.config.get('DATABASE_URL', { infer: true });
  }

  get jwtSecret(): string {
    return this.config.get('JWT_SECRET', { infer: true });
  }

  get sessionTtlHours(): number {
    return this.config.get('SESSION_TTL_HOURS', { infer: true });
  }

  get cookieSecure(): boolean {
    return this.config.get('COOKIE_SECURE', { infer: true });
  }

  get cookieSameSite(): 'lax' | 'strict' | 'none' {
    return this.config.get('COOKIE_SAME_SITE', { infer: true });
  }

  get corsOrigins(): string[] {
    return this.config
      .get('CORS_ORIGINS', { infer: true })
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
  }

  get webOrigin(): string {
    return this.config.get('WEB_ORIGIN', { infer: true });
  }

  get storageDriver() {
    return this.config.get('STORAGE_DRIVER', { infer: true });
  }

  get storageRoot(): string {
    return this.config.get('STORAGE_ROOT', { infer: true });
  }

  get maxTemplateBytes(): number {
    return this.config.get('MAX_TEMPLATE_MB', { infer: true }) * 1024 * 1024;
  }

  get maxQueryLength(): number {
    return this.config.get('MAX_QUERY_LENGTH', { infer: true });
  }

  get numberSuffix(): string {
    return this.config.get('NUMBER_SUFFIX', { infer: true });
  }

  get schoolName(): string {
    return this.config.get('SCHOOL_NAME', { infer: true });
  }

  get schoolAddress(): string {
    return this.config.get('SCHOOL_ADDRESS', { infer: true });
  }

  get headmasterNip(): string {
    return this.config.get('HEADMASTER_NIP', { infer: true });
  }

  get publicLettersEnabled(): boolean {
    return this.config.get('PUBLIC_LETTERS_ENABLED', { infer: true });
  }

  get trustProxy(): number {
    return this.config.get('TRUST_PROXY', { infer: true });
  }

  get libreOfficePath(): string {
    return this.config.get('LIBREOFFICE_PATH', { infer: true });
  }

  get swaggerEnabled(): boolean {
    return this.config.get('SWAGGER_ENABLED', { infer: true });
  }

  get auditRetentionDays(): number {
    return this.config.get('AUDIT_RETENTION_DAYS', { infer: true });
  }

  get databaseUrlUnpooled(): string | undefined {
    return this.config.get('DATABASE_URL_UNPOOLED', { infer: true });
  }

  get neonBranchId(): string | undefined {
    return this.config.get('NEON_BRANCH_ID', { infer: true });
  }

  get neonAuthBaseUrl(): string | undefined {
    return this.config.get('NEON_AUTH_BASE_URL', { infer: true });
  }

  get neonAuthJwksUrl(): string | undefined {
    return this.config.get('NEON_AUTH_JWKS_URL', { infer: true });
  }

  get neonAiGatewayBaseUrl(): string | undefined {
    return this.config.get('NEON_AI_GATEWAY_BASE_URL', { infer: true });
  }

  get neonAiGatewayToken(): string | undefined {
    return this.config.get('NEON_AI_GATEWAY_TOKEN', { infer: true });
  }

  get neonRealtimeUrl(): string | undefined {
    return this.config.get('NEON_REALTIME_URL', { infer: true });
  }

  get neonRealtimeSecret(): string | undefined {
    return this.config.get('NEON_REALTIME_SECRET', { infer: true });
  }

  get neonFunctionHostSuffix(): string | undefined {
    return this.config.get('NEON_FUNCTION_HOST_SUFFIX', { infer: true });
  }

  get neonFunctionSlug(): string {
    return this.config.get('NEON_FUNCTION_SLUG', { infer: true });
  }

  get neonFunctionUrl(): string | null {
    const branchId = this.neonBranchId;
    const suffix = this.neonFunctionHostSuffix;
    if (!branchId || !suffix) return null;
    const normalizedSuffix = suffix.startsWith('.') ? suffix : `.${suffix}`;
    return `https://${branchId}-${this.neonFunctionSlug}${normalizedSuffix}/`;
  }
}

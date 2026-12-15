import {
  Injectable,
  Logger,
  OnModuleDestroy,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import {
  createRealtime,
  rawSql,
  type RawSqlQuery,
  type RealtimeDirectServer,
} from '@neon/realtime';
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose';
import { AppConfigService } from '../../config/app-config.service';
import { PrismaService } from '../../database/prisma.service';
import { NeonAiChatDto } from './dto/neon.dto';

export interface ProbeResult {
  ok: boolean;
  latencyMs: number;
  error?: string;
  [key: string]: unknown;
}

interface AiModelsResponse {
  data?: Array<{
    id?: string;
    enabled?: boolean;
    unavailable_reason?: string;
    recovery_url?: string;
  }>;
}

interface AiChatResponse {
  model?: string;
  choices?: Array<{ message?: { content?: string | null } }>;
  usage?: unknown;
  error?: {
    message?: string;
    unavailable_reason?: string;
    recovery_url?: string;
  };
  unavailable_reason?: string;
  recovery_url?: string;
  message?: string;
}

export interface SealedLettersQuery {
  capability: string;
  expiresAt: number;
  queryFingerprint: string;
}

const DEFAULT_AI_MODEL = 'gpt-5-mini';
const PROBE_TIMEOUT_MS = 10_000;

@Injectable()
export class NeonService implements OnModuleDestroy {
  private readonly logger = new Logger(NeonService.name);
  private jwks?: { url: string; keySet: JWTVerifyGetKey };
  private realtime?: RealtimeDirectServer<RawSqlQuery<unknown>>;

  constructor(
    private readonly config: AppConfigService,
    private readonly prisma: PrismaService,
  ) {}

  onModuleDestroy(): void {
    this.realtime?.close();
    this.realtime = undefined;
  }

  private async probePostgres(): Promise<ProbeResult> {
    const startedAt = Date.now();
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      return { ok: true, latencyMs: Date.now() - startedAt };
    } catch (error) {
      return {
        ok: false,
        latencyMs: Date.now() - startedAt,
        error: error instanceof Error ? error.message : 'Koneksi Postgres gagal',
      };
    }
  }


  private async probeAuth(): Promise<ProbeResult> {
    const baseUrl = this.config.neonAuthBaseUrl;
    const jwksUrl = this.config.neonAuthJwksUrl;
    if (!baseUrl || !jwksUrl) {
      return { ok: false, latencyMs: 0, error: 'Neon Auth belum dikonfigurasi' };
    }
    const startedAt = Date.now();
    try {
      const response = await fetch(`${baseUrl.replace(/\/+$/, '')}/get-session`, {
        signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
      });
      if (!response.ok && response.status !== 401) {
        throw new Error(`Neon Auth merespons HTTP ${response.status}`);
      }
      const jwksResponse = await fetch(jwksUrl, {
        signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
      });
      if (!jwksResponse.ok) {
        throw new Error(`JWKS Neon Auth merespons HTTP ${jwksResponse.status}`);
      }
      const jwks = (await jwksResponse.json()) as { keys?: unknown[] };
      if (!Array.isArray(jwks.keys) || jwks.keys.length === 0) {
        throw new Error('JWKS Neon Auth tidak memuat kunci');
      }
      return { ok: true, latencyMs: Date.now() - startedAt, jwksKeys: jwks.keys.length };
    } catch (error) {
      return {
        ok: false,
        latencyMs: Date.now() - startedAt,
        error: error instanceof Error ? error.message : 'Neon Auth tidak dapat dijangkau',
      };
    }
  }

  private async probeFunction(): Promise<ProbeResult> {
    const url = this.config.neonFunctionUrl;
    if (!url) {
      return {
        ok: false,
        latencyMs: 0,
        url: null,
        error: 'URL Neon Function belum dapat dibentuk dari environment',
      };
    }
    const startedAt = Date.now();
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(PROBE_TIMEOUT_MS) });
      const body = (await response.text()).trim();
      if (!response.ok) throw new Error(`Function merespons HTTP ${response.status}`);
      return {
        ok: true,
        latencyMs: Date.now() - startedAt,
        url,
        response: body.slice(0, 120),
      };
    } catch (error) {
      return {
        ok: false,
        latencyMs: Date.now() - startedAt,
        url,
        error: error instanceof Error ? error.message : 'Function tidak dapat dijangkau',
      };
    }
  }

  private async probeAiGateway(): Promise<ProbeResult> {
    const baseUrl = this.config.neonAiGatewayBaseUrl;
    const token = this.config.neonAiGatewayToken;
    if (!baseUrl || !token) {
      return { ok: false, latencyMs: 0, error: 'Neon AI Gateway belum dikonfigurasi' };
    }
    const startedAt = Date.now();
    try {
      const response = await fetch(`${baseUrl.replace(/\/+$/, '')}/v1/models`, {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
      });
      if (!response.ok) throw new Error(`AI Gateway merespons HTTP ${response.status}`);
      const payload = (await response.json()) as AiModelsResponse;
      const models = payload.data ?? [];
      const enabled = models.filter((model) => model.enabled).length;
      const unavailableReason = models.find((model) => !model.enabled)?.unavailable_reason ?? null;
      const recoveryUrl = models.find((model) => !model.enabled)?.recovery_url ?? null;
      return {
        ok: true,
        latencyMs: Date.now() - startedAt,
        totalModels: models.length,
        enabledModels: enabled,
        unavailableReason,
        recoveryUrl,
      };
    } catch (error) {
      return {
        ok: false,
        latencyMs: Date.now() - startedAt,
        error: error instanceof Error ? error.message : 'AI Gateway tidak dapat dijangkau',
      };
    }
  }

  private async probeRealtime(): Promise<ProbeResult> {
    const url = this.config.neonRealtimeUrl;
    if (!url || !this.config.neonRealtimeSecret) {
      return { ok: false, latencyMs: 0, error: 'Neon Realtime belum dikonfigurasi' };
    }
    const startedAt = Date.now();
    try {
      const subscription = await this.getRealtime().subscribe(this.recentLettersQuery(1));
      try {
        return await this.waitForLiveRealtime(subscription, startedAt);
      } finally {
        subscription.unsubscribe();
      }
    } catch (error) {
      return {
        ok: false,
        latencyMs: Date.now() - startedAt,
        error: error instanceof Error ? error.message : 'Langganan Realtime gagal',
      };
    }
  }

  private async waitForLiveRealtime(
    subscription: {
      getState(): { status: string };
      getSnapshot(): {
        status: string;
        data?: readonly unknown[];
        error?: { message: string };
      };
    },
    startedAt: number,
  ): Promise<ProbeResult> {
    const deadline = Date.now() + PROBE_TIMEOUT_MS;
    while (
      Date.now() < deadline &&
      (subscription.getState().status === 'connecting' ||
        subscription.getState().status === 'stale')
    ) {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    const snapshot = subscription.getSnapshot();
    if (snapshot.status !== 'live') {
      const detail = snapshot.status === 'error' && snapshot.error ? `: ${snapshot.error.message}` : '';
      throw new Error(`Langganan Realtime berstatus ${snapshot.status}${detail}`);
    }
    return {
      ok: true,
      latencyMs: Date.now() - startedAt,
      status: snapshot.status,
      rows: snapshot.data?.length ?? 0,
    };
  }

  async status() {
    const [postgres, auth, functions, aiGateway, realtime] = await Promise.all([
      this.probePostgres(),
      this.probeAuth(),
      this.probeFunction(),
      this.probeAiGateway(),
      this.probeRealtime(),
    ]);

    return {
      checkedAt: new Date().toISOString(),
      services: { postgres, auth, functions, aiGateway, realtime },
    };
  }

  async chat(dto: NeonAiChatDto) {
    const baseUrl = this.config.neonAiGatewayBaseUrl;
    const token = this.config.neonAiGatewayToken;
    if (!baseUrl || !token) {
      throw new ServiceUnavailableException('Neon AI Gateway belum dikonfigurasi');
    }

    const model = dto.model?.trim() || DEFAULT_AI_MODEL;
    let response: Response;
    try {
      response = await fetch(`${baseUrl.replace(/\/+$/, '')}/v1/chat/completions`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model,
          messages: [{ role: 'user', content: dto.prompt }],
        }),
        signal: AbortSignal.timeout(30_000),
      });
    } catch (error) {
      this.logger.warn(`AI Gateway tidak dapat dihubungi: ${error instanceof Error ? error.message : 'unknown'}`);
      throw new ServiceUnavailableException('Neon AI Gateway tidak dapat dihubungi');
    }

    const raw = await response.text();
    let payload: AiChatResponse = {};
    try {
      payload = raw ? (JSON.parse(raw) as AiChatResponse) : {};
    } catch {
      payload = {};
    }

    if (!response.ok) {
      const reason =
        payload.error?.unavailable_reason ?? payload.unavailable_reason ?? null;
      const recoveryUrl = payload.error?.recovery_url ?? payload.recovery_url ?? null;
      const upstreamMessage =
        payload.error?.message ?? payload.message ?? `HTTP ${response.status}`;
      let message = `Neon AI Gateway menolak permintaan (${response.status}): ${upstreamMessage}`;
      if (reason === 'paid_plan_required') {
        message =
          'Neon AI Gateway belum dapat memakai model karena akun belum memiliki kredit AI Gateway (paid_plan_required). Tambahkan kartu dan beli kredit di halaman Billing Neon.';
      }
      if (recoveryUrl) message += ` Billing: ${recoveryUrl}`;
      throw new ServiceUnavailableException({
        message,
        error: 'Neon AI Gateway tidak tersedia',
        details: {
          model,
          upstreamStatus: response.status,
          reason,
          recoveryUrl,
        },
      });
    }

    return {
      model: payload.model ?? model,
      content: payload.choices?.[0]?.message?.content ?? null,
      usage: payload.usage ?? null,
    };
  }

  private getJwks(url: string): JWTVerifyGetKey {
    if (!this.jwks || this.jwks.url !== url) {
      this.jwks = { url, keySet: createRemoteJWKSet(new URL(url)) };
    }
    return this.jwks.keySet;
  }

  async verifyAuthToken(token: string) {
    const baseUrl = this.config.neonAuthBaseUrl;
    const jwksUrl = this.config.neonAuthJwksUrl;
    if (!baseUrl || !jwksUrl) {
      throw new ServiceUnavailableException('Neon Auth belum dikonfigurasi');
    }
    try {
      const origin = new URL(baseUrl).origin;
      const { payload } = await jwtVerify(token, this.getJwks(jwksUrl), {
        issuer: origin,
        audience: origin,
      });
      return {
        valid: true,
        subject: payload.sub ?? null,
        email: typeof payload.email === 'string' ? payload.email : null,
        name: typeof payload.name === 'string' ? payload.name : null,
        expiresAt: payload.exp ? new Date(payload.exp * 1000).toISOString() : null,
      };
    } catch {
      throw new UnauthorizedException('Token Neon Auth tidak valid atau telah kedaluwarsa');
    }
  }

  private getRealtime(): RealtimeDirectServer<RawSqlQuery<unknown>> {
    const secret = this.config.neonRealtimeSecret;
    const url = this.config.neonRealtimeUrl;
    if (!secret || !url) {
      throw new ServiceUnavailableException('Neon Realtime belum dikonfigurasi');
    }
    if (!this.realtime) {
      const database = new URL(this.config.databaseUrl).pathname.replace(/^\//, '') || 'neondb';
      this.realtime = createRealtime({ secret, url, db: database });
    }
    return this.realtime;
  }

  private recentLettersQuery(limit: number): RawSqlQuery<Record<string, unknown>> {
    return rawSql<Record<string, unknown>>(
      `SELECT "id", "letterNumber", "applicantName", "letterTypeLabel", "status", "createdAt"
       FROM "Letter"
       ORDER BY "createdAt" DESC
       LIMIT $1`,
      [limit],
    );
  }

  async sealRecentLetters(limit = 8): Promise<SealedLettersQuery> {
    const safeLimit = Math.min(50, Math.max(1, Math.trunc(limit)));
    const query = this.recentLettersQuery(safeLimit);
    return (await this.getRealtime().seal({ query })) as SealedLettersQuery;
  }
}

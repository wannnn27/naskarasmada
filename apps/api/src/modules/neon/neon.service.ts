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
import { PublicServiceUnavailableException } from '../../common/http/service-unavailable.exception';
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
  }>;
}

interface AiChatResponse {
  model?: string;
  choices?: Array<{ message?: { content?: string | null } }>;
  usage?: unknown;
  error?: {
    unavailable_reason?: string;
  };
  unavailable_reason?: string;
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
    } catch {
      return {
        ok: false,
        latencyMs: Date.now() - startedAt,
        error: 'Koneksi Postgres gagal',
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
        redirect: 'error',
        signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
      });
      if (!response.ok && response.status !== 401) {
        throw new Error(`Neon Auth merespons HTTP ${response.status}`);
      }
      const jwksResponse = await fetch(jwksUrl, {
        redirect: 'error',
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
    } catch {
      return {
        ok: false,
        latencyMs: Date.now() - startedAt,
        error: 'Neon Auth tidak dapat dijangkau',
      };
    }
  }

  private async probeFunction(): Promise<ProbeResult> {
    const url = this.config.neonFunctionUrl;
    if (!url) {
      return {
        ok: false,
        latencyMs: 0,
        error: 'URL Neon Function belum dapat dibentuk dari environment',
      };
    }
    const startedAt = Date.now();
    try {
      const response = await fetch(url, {
        redirect: 'error',
        signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
      });
      await response.body?.cancel();
      if (!response.ok) throw new Error(`Function merespons HTTP ${response.status}`);
      return {
        ok: true,
        latencyMs: Date.now() - startedAt,
      };
    } catch {
      return {
        ok: false,
        latencyMs: Date.now() - startedAt,
        error: 'Function tidak dapat dijangkau',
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
        redirect: 'error',
        signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
      });
      if (!response.ok) throw new Error(`AI Gateway merespons HTTP ${response.status}`);
      const payload = (await response.json()) as AiModelsResponse;
      const models = payload.data ?? [];
      const enabled = models.filter((model) => model.enabled).length;
      const unavailableReason = models.find((model) => !model.enabled)?.unavailable_reason ?? null;
      return {
        ok: true,
        latencyMs: Date.now() - startedAt,
        totalModels: models.length,
        enabledModels: enabled,
        unavailableReason: unavailableReason === 'paid_plan_required' ? unavailableReason : null,
      };
    } catch {
      return {
        ok: false,
        latencyMs: Date.now() - startedAt,
        error: 'AI Gateway tidak dapat dijangkau',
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
    } catch {
      return {
        ok: false,
        latencyMs: Date.now() - startedAt,
        error: 'Langganan Realtime gagal',
      };
    }
  }

  private async waitForLiveRealtime(
    subscription: {
      getState(): { status: string };
      getSnapshot(): {
        status: string;
        data?: readonly unknown[];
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
      throw new Error('Langganan Realtime belum siap');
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
        redirect: 'error',
        signal: AbortSignal.timeout(30_000),
      });
    } catch {
      this.logger.warn('AI Gateway tidak dapat dihubungi');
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
      const reason = payload.error?.unavailable_reason ?? payload.unavailable_reason ?? null;
      if (reason === 'paid_plan_required') {
        throw new PublicServiceUnavailableException('paid_plan_required');
      }
      throw new ServiceUnavailableException();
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
        requiredClaims: ['sub', 'exp'],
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

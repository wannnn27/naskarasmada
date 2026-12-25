import { randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { createRealtimeClient, type SealedLiveQuery } from '@neon/realtime';
import { AuthService } from '../src/modules/auth/auth.service';
import { configureHttp } from '../src/config/configure-http';
import request from 'supertest';
import { PrismaService } from '../src/database/prisma.service';

type CheckStatus = 'pass' | 'fail' | 'blocked';

interface CheckResult {
  name: string;
  status: CheckStatus;
  detail: string;
}

const checks: CheckResult[] = [];

function record(name: string, status: CheckStatus, detail: string): void {
  checks.push({ name, status, detail });
  const label = status === 'pass' ? 'PASS' : status === 'fail' ? 'FAIL' : 'BLOCKED';
  console.log(`[${label}] ${name}: ${detail}`);
}

function loadEnvFiles(appDir: string): void {
  for (const file of ['.env.local', '.env']) {
    const fullPath = resolve(appDir, file);
    if (!existsSync(fullPath)) continue;
    for (const rawLine of readFileSync(fullPath, 'utf8').split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const separator = line.indexOf('=');
      if (separator <= 0) continue;
      const key = line.slice(0, separator).trim();
      let value = line.slice(separator + 1).trim();
      if (
        value.length >= 2 &&
        ((value.startsWith('"') && value.endsWith('"')) ||
          (value.startsWith("'") && value.endsWith("'")))
      ) {
        value = value.slice(1, -1);
      }
      if (!(key in process.env)) process.env[key] = value;
    }
  }
}

function sessionCookiesFrom(response: Response): string {
  const headers = response.headers as Headers & { getSetCookie?: () => string[] };
  const list = typeof headers.getSetCookie === 'function' ? headers.getSetCookie() : [];
  const fallback = headers.get('set-cookie');
  const values = list.length > 0 ? list : fallback ? [fallback] : [];
  return values
    .map((value) => value.split(';')[0])
    .filter(Boolean)
    .join('; ');
}

function deleteNeonAuthUser(repoRoot: string, userId: string): void {
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(userId)) {
    record('cleanup-neon', 'fail', 'ID pengguna uji tidak valid');
    return;
  }
  const result = spawnSync('neon', ['neon-auth', 'user', 'delete', userId], {
    cwd: repoRoot,
    encoding: 'utf8',
    shell: process.platform === 'win32',
  });
  if (result.status !== 0) {
    record('cleanup-neon', 'fail', 'Pembersihan pengguna uji Neon Auth gagal');
  } else {
    console.log(`User uji Neon Auth ${userId} dihapus.`);
  }
}

async function main(): Promise<number> {
  const appDir = resolve(__dirname, '..');
  const repoRoot = resolve(appDir, '..', '..');
  process.chdir(appDir);
  loadEnvFiles(appDir);

  const required = [
    'DATABASE_URL',
    'NEON_AUTH_BASE_URL',
    'NEON_AUTH_JWKS_URL',
    'NEON_AI_GATEWAY_BASE_URL',
    'NEON_AI_GATEWAY_TOKEN',
    'NEON_REALTIME_URL',
    'NEON_REALTIME_SECRET',
    'NEON_BRANCH_ID',
    'NEON_FUNCTION_HOST_SUFFIX',
  ];
  const missing = required.filter((key) => !process.env[key]);
  if (missing.length > 0) {
    console.error(`Environment Neon belum lengkap: ${missing.join(', ')}`);
    return 1;
  }

  const { AppModule } = await import('../src/app.module');

  let app: INestApplication | undefined;
  let prisma: PrismaService | undefined;
  let tempUserId: string | undefined;
  let tempUsername: string | undefined;
  let tempLetterId: string | undefined;
  let neonAuthUserId: string | undefined;

  try {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication({ logger: false });
    configureHttp(app);
    await app.init();
    prisma = app.get<PrismaService>(PrismaService);
    const server = app.getHttpServer();

    // 1. Postgres via Prisma (Neon pooled URL)
    try {
      await prisma.$queryRaw`SELECT 1`;
      const userCount = await prisma.user.count();
      const migrations = await prisma.$queryRaw<Array<{ count: number }>>`
        SELECT COUNT(*)::int AS count FROM "_prisma_migrations" WHERE finished_at IS NOT NULL
      `;
      const migrationCount = migrations[0]?.count ?? 0;
      const health = await request(server).get('/health').expect(200);
      const healthOk = health.body?.status === 'ok';
      record(
        'postgres',
        healthOk && migrationCount > 0 ? 'pass' : 'fail',
        `host=${new URL(process.env.DATABASE_URL!).host} users=${userCount} migrasi=${migrationCount} health=${health.body?.status}`,
      );
    } catch (error) {
      record('postgres', 'fail', error instanceof Error ? error.message : String(error));
    }

    // 2. Login API lokal (JWT + cookie + CSRF tetap dipakai)
    const suffix = randomBytes(12).toString('hex');
    const password = randomBytes(32).toString('base64url') + 'A1';
    tempUsername = `neon_verify_${suffix}`;
    const passwordHash = await AuthService.hashPassword(password);
    const tempUser = await prisma.user.create({
      data: {
        username: tempUsername,
        passwordHash,
        role: 'ADMIN',
        active: true,
        mustChangePassword: false,
      },
    });
    tempUserId = tempUser.id;

    const agent = request.agent(server);
    const csrfResponse = await agent.get('/api/auth/csrf').expect(200);
    const csrfToken = csrfResponse.body.csrfToken as string;
    let loginBody: { csrfToken?: string };
    try {
      const loginResponse = await agent
        .post('/api/auth/login')
        .set('x-csrf-token', csrfToken)
        .send({ username: tempUsername, password })
        .expect(200);
      loginBody = loginResponse.body as { csrfToken?: string };
      const activeCsrf = loginBody.csrfToken ?? csrfToken;
      record('auth-lokal', 'pass', `login ${tempUsername} berhasil (cookie sesi + CSRF)`);

      // 3. Neon Functions
      const functionSlug = process.env.NEON_FUNCTION_SLUG || 'hello';
      const hostSuffixRaw = process.env.NEON_FUNCTION_HOST_SUFFIX!;
      const hostSuffix = hostSuffixRaw.startsWith('.') ? hostSuffixRaw : `.${hostSuffixRaw}`;
      const functionUrl = `https://${process.env.NEON_BRANCH_ID}-${functionSlug}${hostSuffix}/`;
      try {
        const functionResponse = await fetch(functionUrl);
        const functionBody = (await functionResponse.text()).trim();
        if (!functionResponse.ok) {
          throw new Error(`HTTP ${functionResponse.status}`);
        }
        record(
          'functions',
          functionResponse.ok && functionBody.length > 0 ? 'pass' : 'fail',
          `${functionUrl} -> HTTP ${functionResponse.status} "${functionBody.slice(0, 80)}"`,
        );
      } catch (error) {
        record('functions', 'fail', error instanceof Error ? error.message : String(error));
      }

      // 4. Neon Auth: sign-up, token JWT, verifikasi JWKS lewat API, sign-out
      const authBase = process.env.NEON_AUTH_BASE_URL!.replace(/\/+$/, '');
      const origin = process.env.WEB_ORIGIN || 'http://localhost:5173';
      const neonEmail = `neon-verify-${suffix}@example.test`;
      try {
        const signUpResponse = await fetch(`${authBase}/sign-up/email`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Origin: origin },
          body: JSON.stringify({
            email: neonEmail,
            password: randomBytes(32).toString('base64url') + 'A1',
            name: 'Neon Verify',
          }),
        });
        const signUpBody = (await signUpResponse.json()) as {
          user?: { id?: string };
          message?: string;
        };
        if (!signUpResponse.ok || !signUpBody.user?.id) {
          throw new Error(
            `sign-up HTTP ${signUpResponse.status}: ${signUpBody.message ?? 'tanpa user id'}`,
          );
        }
        neonAuthUserId = signUpBody.user.id;
        const cookieHeader = sessionCookiesFrom(signUpResponse);
        if (!cookieHeader) throw new Error('Cookie sesi Neon Auth tidak diterima');

        const tokenResponse = await fetch(`${authBase}/token`, {
          headers: { Cookie: cookieHeader, Origin: origin },
        });
        const tokenBody = (await tokenResponse.json()) as { token?: string };
        if (!tokenResponse.ok || !tokenBody.token) {
          throw new Error(`/token HTTP ${tokenResponse.status}`);
        }

        const verifyResponse = await request(server)
          .post('/api/neon/auth/verify')
          .set('Authorization', `Bearer ${tokenBody.token}`)
          .expect(200);
        const verified = verifyResponse.body as {
          valid?: boolean;
          subject?: string | null;
          email?: string | null;
        };
        if (!verified.valid || verified.subject !== neonAuthUserId) {
          throw new Error('Verifikasi JWT Neon Auth tidak cocok dengan subject');
        }

        const signOutResponse = await fetch(`${authBase}/sign-out`, {
          method: 'POST',
          headers: { Cookie: cookieHeader, Origin: origin },
        });
        const sessionResponse = await fetch(`${authBase}/get-session`, {
          headers: { Cookie: cookieHeader, Origin: origin },
        });
        const sessionBody = await sessionResponse.text();
        const signedOut = signOutResponse.ok && sessionResponse.ok && sessionBody.trim() === 'null';
        record(
          'auth-neon',
          signedOut ? 'pass' : 'fail',
          `sign-up ${neonEmail} -> JWT terverifikasi JWKS (sub=${verified.subject}); sign-out=${signedOut}`,
        );
      } catch (error) {
        record('auth-neon', 'fail', error instanceof Error ? error.message : String(error));
      }

      // 5. Neon AI Gateway: katalog model + chat completion lewat API
      const aiBase = process.env.NEON_AI_GATEWAY_BASE_URL!.replace(/\/+$/, '');
      const aiToken = process.env.NEON_AI_GATEWAY_TOKEN!;
      try {
        const modelsResponse = await fetch(`${aiBase}/v1/models`, {
          headers: { Authorization: `Bearer ${aiToken}` },
        });
        const modelsBody = (await modelsResponse.json()) as {
          data?: Array<{
            id?: string;
            enabled?: boolean;
            unavailable_reason?: string;
            recovery_url?: string;
          }>;
        };
        if (!modelsResponse.ok) throw new Error(`/v1/models HTTP ${modelsResponse.status}`);
        const models = modelsBody.data ?? [];
        const enabled = models.filter((model) => model.enabled).length;
        const disabled = models.find((model) => !model.enabled);
        record(
          'ai-gateway-katalog',
          'pass',
          `HTTP 200 models=${models.length} enabled=${enabled}` +
            (disabled
              ? ` alasan=${disabled.unavailable_reason ?? 'unknown'} recovery=${disabled.recovery_url ?? '-'}`
              : ''),
        );

        const chatResponse = await agent
          .post('/api/neon/ai/chat')
          .set('x-csrf-token', activeCsrf)
          .send({ prompt: 'Balas satu kata: OK', model: 'gpt-5-mini' });
        const chatBody = chatResponse.body as {
          content?: string | null;
          message?: string;
          reason?: string | null;
          upstreamStatus?: number;
          recoveryUrl?: string | null;
          details?: {
            model?: string;
            upstreamStatus?: number;
            reason?: string | null;
            recoveryUrl?: string | null;
          };
        };
        const reason = chatBody.details?.reason ?? chatBody.reason ?? null;
        const upstreamStatus = chatBody.details?.upstreamStatus ?? chatBody.upstreamStatus;
        const recoveryUrl = chatBody.details?.recoveryUrl ?? chatBody.recoveryUrl ?? null;
        if (chatResponse.status === 200) {
          record(
            'ai-gateway-chat',
            'pass',
            `HTTP 200 model=gpt-5-mini content=${JSON.stringify(chatBody.content)}`,
          );
        } else if (chatResponse.status === 503 && reason === 'paid_plan_required') {
          record(
            'ai-gateway-chat',
            'blocked',
            `HTTP 503 reason=paid_plan_required (upstream=${upstreamStatus ?? '?'}) billing=${recoveryUrl ?? '-'}`,
          );
        } else {
          record(
            'ai-gateway-chat',
            'fail',
            `HTTP ${chatResponse.status}: ${JSON.stringify(chatBody).slice(0, 300)}`,
          );
        }
      } catch (error) {
        record('ai-gateway-chat', 'fail', error instanceof Error ? error.message : String(error));
      }

      // 6. Neon Realtime: sealed query dari API + langganan live + INSERT/UPDATE row
      try {
        const sealedResponse = await agent
          .post('/api/neon/realtime/letters')
          .set('x-csrf-token', activeCsrf)
          .send({ limit: '5' })
          .expect(200);
        const sealed = sealedResponse.body as SealedLiveQuery<Record<string, unknown>>;
        if (!sealed.capability || !sealed.queryFingerprint || !sealed.expiresAt) {
          throw new Error('Sealed query tidak lengkap');
        }

        const client = createRealtimeClient({ url: process.env.NEON_REALTIME_URL! });
        const subscription = client.subscribe<Record<string, unknown>>(sealed);
        try {
          await subscription.awaitRows((rows) => Array.isArray(rows), 15_000);
          const liveState = subscription.getState().status;
          if (liveState !== 'live') {
            throw new Error(`Status langganan awal=${liveState}`);
          }

          tempLetterId = `neon_verify_${suffix}`;
          await prisma.letter.create({
            data: {
              id: tempLetterId,
              requestId: `neon-verify-${suffix}`,
              letterTypeKey: 'verify_neon',
              letterTypeLabel: 'Verifikasi Neon',
              category: 'UMUM',
              status: 'GENERATED',
              archiveCode: '000',
              letterDate: new Date('2026-12-15'),
              applicantName: 'Verifikasi Neon Realtime',
              payload: {},
              payloadSnapshot: {},
              payloadHash: `verify-${suffix}`,
              actorName: tempUsername!,
              actorRole: 'ADMIN',
            },
          });
          await subscription.awaitRows(
            (rows) => rows.some((row) => row.id === tempLetterId),
            15_000,
          );

          const updatedName = `Verifikasi Neon ${suffix}`;
          await prisma.letter.update({
            where: { id: tempLetterId },
            data: { applicantName: updatedName },
          });
          await subscription.awaitRows(
            (rows) =>
              rows.some((row) => row.id === tempLetterId && row.applicantName === updatedName),
            15_000,
          );

          record(
            'realtime',
            'pass',
            `seal+subscribe status=live; INSERT dan UPDATE row "${tempLetterId}" diterima realtime`,
          );
        } finally {
          subscription.unsubscribe();
          client.close();
        }
      } catch (error) {
        record('realtime', 'fail', error instanceof Error ? error.message : String(error));
      }

      // 7. Ringkasan pemeriksaan status terpadu lewat API admin
      try {
        const statusResponse = await agent.get('/api/neon/status').expect(200);
        const services = (
          statusResponse.body as {
            services?: Record<
              string,
              {
                ok?: boolean;
                enabledModels?: number;
                totalModels?: number;
                unavailableReason?: string | null;
              }
            >;
          }
        ).services;
        if (!services) throw new Error('Payload /api/neon/status tanpa services');
        const notOk = Object.entries(services)
          .filter(([, value]) => !value.ok)
          .map(([key]) => key);
        const ai = services.aiGateway;
        record(
          'neon-status',
          notOk.length === 0 ? 'pass' : 'fail',
          notOk.length === 0
            ? `semua probe ok; aiGateway totalModels=${ai?.totalModels} enabledModels=${ai?.enabledModels} alasan=${ai?.unavailableReason ?? '-'}`
            : `probe gagal: ${notOk.join(', ')}`,
        );
      } catch (error) {
        record('neon-status', 'fail', error instanceof Error ? error.message : String(error));
      }
    } catch (error) {
      record('auth-lokal', 'fail', error instanceof Error ? error.message : String(error));
    }
  } finally {
    if (prisma) {
      if (tempLetterId) {
        await prisma.letter.deleteMany({ where: { id: tempLetterId } }).catch(() => undefined);
      }
      if (tempUserId) {
        await prisma.user
          .updateMany({
            where: { id: tempUserId },
            data: { active: false, tokenVersion: { increment: 1 } },
          })
          .catch(() => record('cleanup-local', 'fail', 'Penonaktifan akun uji gagal'));
        await prisma.auditLog
          .deleteMany({
            where: {
              OR: [{ actorId: tempUserId }, { entityId: tempUserId }],
            },
          })
          .catch(() => undefined);
        await prisma.user
          .deleteMany({ where: { id: tempUserId } })
          .catch(() => record('cleanup-local', 'fail', 'Penghapusan akun uji gagal'));
      }
    }
    if (app) await app.close().catch(() => undefined);
    if (neonAuthUserId) deleteNeonAuthUser(repoRoot, neonAuthUserId);
  }

  const failed = checks.filter((check) => check.status === 'fail');
  const blocked = checks.filter((check) => check.status === 'blocked');
  console.log('\nRingkasan verifikasi Neon:');
  console.log(
    JSON.stringify(
      {
        pass: checks.filter((check) => check.status === 'pass').length,
        blocked: blocked.length,
        fail: failed.length,
        checks,
      },
      null,
      2,
    ),
  );
  if (failed.length > 0) return 1;
  if (blocked.length > 0) return 2;
  return 0;
}

void main()
  .then((code) => process.exit(code))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });

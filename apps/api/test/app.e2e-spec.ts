import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { randomBytes } from 'crypto';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/database/prisma.service';
import { StorageService } from '../src/storage/storage.service';
import { AuthService } from '../src/modules/auth/auth.service';

/**
 * Integration test terhadap PostgreSQL sungguhan (database pengembangan).
 * Data uji memakai akun dan surat bertanda `e2e-` yang dibersihkan kembali
 * pada `afterAll`. Jalankan dengan `npm run test:e2e -w @esurat/api`.
 */
describe('E-Surat API (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let storage: StorageService;

  const suffix = `${Date.now().toString(36)}${randomBytes(2).toString('hex')}`;
  const adminUsername = `e2e_admin_${suffix}`;
  const operatorUsername = `e2e_operator_${suffix}`;
  const password = 'RahasiaUji12345';
  const createdUserIds: string[] = [];
  const createdLetterIds: string[] = [];
  const createdStorageKeys: string[] = [];

  let adminId: string;
  let operatorId: string;
  let generatedLetterId: string;
  let generatedLetterNumber: string;

  async function csrfFor(agent: ReturnType<typeof request.agent>): Promise<string> {
    const response = await agent.get('/api/auth/csrf').expect(200);
    return response.body.csrfToken as string;
  }

  async function login(
    agent: ReturnType<typeof request.agent>,
    username: string,
  ): Promise<{ csrfToken: string; user: { id: string; role: string } }> {
    const csrf = await csrfFor(agent);
    const response = await agent
      .post('/api/auth/login')
      .set('x-csrf-token', csrf)
      .send({ username, password })
      .expect(200);
    return response.body;
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api', { exclude: ['health'] });
    app.use(cookieParser());
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        transformOptions: { enableImplicitConversion: false },
      }),
    );
    await app.init();

    prisma = app.get(PrismaService);
    storage = app.get(StorageService);

    const passwordHash = await AuthService.hashPassword(password);
    const admin = await prisma.user.create({
      data: {
        username: adminUsername,
        passwordHash,
        role: 'ADMIN',
        active: true,
        mustChangePassword: false,
      },
    });
    const operator = await prisma.user.create({
      data: {
        username: operatorUsername,
        passwordHash,
        role: 'OPERATOR',
        active: true,
        mustChangePassword: false,
      },
    });
    adminId = admin.id;
    operatorId = operator.id;
    createdUserIds.push(admin.id, operator.id);
  });

  afterAll(async () => {
    if (prisma) {
      const files = await prisma.archiveFile.findMany({
        where: { letterId: { in: createdLetterIds } },
        select: { storageKey: true },
      });
      for (const key of [...files.map((file) => file.storageKey), ...createdStorageKeys]) {
        await storage.delete(key).catch(() => undefined);
      }
      await prisma.letter.deleteMany({ where: { id: { in: createdLetterIds } } });
      await prisma.letter.deleteMany({ where: { requestId: { startsWith: `e2e-${suffix}` } } });
      await prisma.auditLog.deleteMany({
        where: {
          OR: [
            { actorId: { in: createdUserIds } },
            { actorName: { in: [adminUsername, operatorUsername] } },
            { entityId: { in: createdUserIds } },
          ],
        },
      });
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    }
    if (app) await app.close();
  });

  const publicPayload = (requestId: string) => ({
    templateKey: 'surat_pengantar_umum',
    tanggalSurat: '2026-02-03',
    requestId,
    fields: {
      tujuan: 'Kantor Dinas Pendidikan',
      alamat_tujuan: 'Wonosari, Gunungkidul',
      jenis_barang: 'Berkas usulan kegiatan',
      jumlah_barang: '1 berkas',
      keterangan_pengantar: 'Dikirim dengan hormat.',
    },
  });

  it('GET /health mengembalikan status ok', async () => {
    const response = await request(app.getHttpServer()).get('/health').expect(200);
    expect(response.body).toEqual(expect.objectContaining({ status: 'ok' }));
  });

  it('menyajikan jenis surat aktif tanpa membocorkan field internal ke publik', async () => {
    const response = await request(app.getHttpServer()).get('/api/letters/types').expect(200);
    const items = response.body.items as Array<{ key: string; fields: Array<{ name: string }> }>;
    expect(items.length).toBeGreaterThanOrEqual(13);
    const umum = items.find((item) => item.key === 'surat_pengantar_umum');
    expect(umum).toBeDefined();
    const fieldNames = umum!.fields.map((field) => field.name);
    expect(fieldNames).not.toContain('kode_arsip');
    expect(fieldNames).not.toContain('nomor_surat_custom');
    expect(fieldNames).toContain('tanggal_surat');
  });

  const previewPayload = () => {
    const { requestId: _requestId, ...rest } = publicPayload('');
    return rest;
  };

  it('menolak POST publik tanpa token CSRF', async () => {
    const agent = request.agent(app.getHttpServer());
    await agent.post('/api/letters/preview').send(previewPayload()).expect(403);
  });

  it('preview publik menyembunyikan kode arsip dan catatan internal', async () => {
    const agent = request.agent(app.getHttpServer());
    const csrf = await csrfFor(agent);
    const response = await agent
      .post('/api/letters/preview')
      .set('x-csrf-token', csrf)
      .send(previewPayload())
      .expect(200);
    expect(response.body.archiveCode).toBeUndefined();
    expect(response.body.archiveCodeLabel).toBeUndefined();
    expect(response.body.number).toBe('Otomatis saat unduh');
    expect(JSON.stringify(response.body)).not.toContain('800.1.11');
  });

  it('generate publik menghasilkan DOCX, header metadata, dan idempoten terhadap requestId', async () => {
    const agent = request.agent(app.getHttpServer());
    const csrf = await csrfFor(agent);
    const requestId = `e2e-${suffix}-gen`;
    const first = await agent
      .post('/api/letters/generate')
      .set('x-csrf-token', csrf)
      .send(publicPayload(requestId))
      .buffer(true)
      .parse((res, callback) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => callback(null, Buffer.concat(chunks)));
      })
      .expect(201);

    expect(first.headers['content-type']).toContain(
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    );
    expect(first.headers['x-letter-id']).toBeTruthy();
    expect(first.headers['x-letter-number']).toMatch(/^000\/\d{3}\/SMADA\/2026$/);
    expect(first.headers['x-letter-status']).toBe('GENERATED');
    expect(Buffer.isBuffer(first.body)).toBe(true);
    expect((first.body as Buffer).subarray(0, 2).toString()).toBe('PK');

    generatedLetterId = first.headers['x-letter-id'] as string;
    generatedLetterNumber = first.headers['x-letter-number'] as string;
    createdLetterIds.push(generatedLetterId);

    const second = await agent
      .post('/api/letters/generate')
      .set('x-csrf-token', csrf)
      .send(publicPayload(requestId))
      .buffer(true)
      .parse((res, callback) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => callback(null, Buffer.concat(chunks)));
      })
      .expect(201);
    expect(second.headers['x-letter-id']).toBe(first.headers['x-letter-id']);
    expect(second.headers['x-letter-number']).toBe(first.headers['x-letter-number']);

    // Payload berbeda dengan requestId sama harus ditolak 409.
    await agent
      .post('/api/letters/generate')
      .set('x-csrf-token', csrf)
      .send({
        ...publicPayload(requestId),
        fields: { ...publicPayload(requestId).fields, tujuan: 'Instansi Lain' },
      })
      .expect(409);
  });

  it('generate publik menolak kode arsip yang dikirim pengguna', async () => {
    const agent = request.agent(app.getHttpServer());
    const csrf = await csrfFor(agent);
    await agent
      .post('/api/letters/generate')
      .set('x-csrf-token', csrf)
      .send({ ...publicPayload(`e2e-${suffix}-code`), kodeArsip: '800.1.11' })
      .expect((res) => {
        expect([403, 422]).toContain(res.status);
      });
  });

  it('pencarian publik mengembalikan personel aktif tanpa data sensitif', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/public/search')
      .query({ q: 'GURU PENGUJIAN', kategori: 'guru' })
      .expect(200);
    const items = response.body.items as Array<Record<string, unknown>>;
    expect(items.length).toBeGreaterThan(0);
    const sample = items[0]!;
    expect(sample).toHaveProperty('id', '190000000000000002');
    expect(sample).toHaveProperty('name');
    expect(sample).not.toHaveProperty('ttl');
    expect(sample).not.toHaveProperty('golongan');
  });

  it('riwayat surat menolak akses tanpa sesi', async () => {
    await request(app.getHttpServer()).get('/api/letters/history').expect(401);
  });

  it('admin dapat login, melihat riwayat, mengunduh DOCX, dan membatalkan surat', async () => {
    const admin = request.agent(app.getHttpServer());
    const session = await login(admin, adminUsername);
    expect(session.user).toEqual(
      expect.objectContaining({ id: adminId, role: 'ADMIN', mustChangePassword: false }),
    );
    const csrf = session.csrfToken;

    const me = await admin.get('/api/auth/me').expect(200);
    expect(me.body.username).toBe(adminUsername);

    expect(generatedLetterId).toBeTruthy();
    const history = await admin
      .get('/api/letters/history')
      .query({ q: generatedLetterNumber, perPage: 10 })
      .expect(200);
    expect(history.body.total).toBeGreaterThanOrEqual(1);
    const letter = (history.body.items as Array<{ id: string }>).find(
      (item) => item.id === generatedLetterId,
    );
    expect(letter).toBeDefined();
    const letterId = letter!.id;

    const detail = await admin.get(`/api/letters/history/${letterId}`).expect(200);
    expect(detail.body.archiveCode).toBe('000');
    expect(detail.body.files.some((file: { format: string }) => file.format === 'DOCX')).toBe(true);

    const docx = await admin.get(`/api/letters/${letterId}/download`).query({ format: 'docx' });
    expect(docx.status).toBe(200);
    expect(docx.headers['content-type']).toContain('wordprocessingml');
    expect(docx.headers['content-disposition']).toContain('attachment');

    // PDF opsional: 200 bila LibreOffice tersedia, 503 dengan pesan jelas bila tidak.
    const pdf = await admin.get(`/api/letters/${letterId}/download`).query({ format: 'pdf' });
    expect([200, 503]).toContain(pdf.status);
    if (pdf.status === 503) {
      expect(JSON.stringify(pdf.body)).toMatch(/PDF|LibreOffice/i);
    }

    await admin
      .post(`/api/letters/history/${letterId}/cancel`)
      .set('x-csrf-token', csrf)
      .send({ reason: 'Uji pembatalan oleh integration test' })
      .expect(200);
    await admin
      .post(`/api/letters/history/${letterId}/cancel`)
      .set('x-csrf-token', csrf)
      .send({ reason: 'Uji pembatalan ganda' })
      .expect(409);

    const after = await admin.get(`/api/letters/history/${letterId}`).expect(200);
    expect(after.body.status).toBe('CANCELLED');

    const csv = await admin
      .get('/api/letters/history/export')
      .query({ perPage: 5 })
      .expect(200);
    expect(csv.headers['content-type']).toContain('text/csv');
  });

  it('operator tidak dapat mengakses pengguna, log audit, arsip, atau membatalkan surat', async () => {
    const operator = request.agent(app.getHttpServer());
    const session = await login(operator, operatorUsername);
    expect(session.user.role).toBe('OPERATOR');

    await operator.get('/api/users').expect(403);
    await operator.get('/api/audit-logs').expect(403);
    await operator.get('/api/archives').expect(403);

    expect(generatedLetterId).toBeTruthy();
    await operator.get(`/api/letters/history/${generatedLetterId}`).expect(200);

    await operator
      .post(`/api/letters/history/${generatedLetterId}/cancel`)
      .set('x-csrf-token', session.csrfToken)
      .send({ reason: 'Operator tidak boleh membatalkan' })
      .expect(403);

    // Master data dapat dibaca operator, tetapi tidak dapat diubah.
    const employees = await operator.get('/api/employees').query({ perPage: 5 }).expect(200);
    expect(employees.body.items.length).toBeGreaterThan(0);
    await operator
      .post('/api/employees')
      .set('x-csrf-token', session.csrfToken)
      .send({ nip: '190000000000000099', nama: 'Tidak Boleh', jabatan: 'Guru' })
      .expect(403);
  });

  it('validasi DTO menolak payload tidak valid dan properti asing', async () => {
    const agent = request.agent(app.getHttpServer());
    const csrf = await csrfFor(agent);
    const invalid = await agent
      .post('/api/letters/preview')
      .set('x-csrf-token', csrf)
      .send({ templateKey: 'surat_pengantar_umum', tanggalSurat: '03-02-2026', fields: {}, extra: 1 })
      .expect(400);
    expect(invalid.body.message).toBeDefined();
  });

  it('rute API memakai prefix /api dan endpoint terlindungi menolak tanpa sesi', async () => {
    // Swagger hanya dipasang di main.ts; di sini dipastikan route tidak bocor tanpa prefix.
    await request(app.getHttpServer()).get('/letters/types').expect(404);
    await request(app.getHttpServer()).get('/api/auth/me').expect(401);
  });
});

import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { PublicServiceUnavailableException } from '../src/common/http/service-unavailable.exception';
import { configureHttp } from '../src/config/configure-http';
import { randomBytes } from 'crypto';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/database/prisma.service';
import { StorageService } from '../src/storage/storage.service';
import { LettersService } from '../src/modules/letters/letters.service';
import { PdfService } from '../src/modules/letters/pdf.service';
import { AuthService } from '../src/modules/auth/auth.service';

/**
 * Integration test terhadap PostgreSQL terisolasi khusus pengujian.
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
  const password = randomBytes(18).toString('hex') + 'Q5';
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
    const cookies = response.headers['set-cookie'];
    const session =
      Array.isArray(cookies) && cookies.find((item) => item.startsWith('esurat_session='));
    expect(session).toContain('HttpOnly');
    expect(response.body.csrfToken).not.toBe(csrf);
    return response.body;
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    configureHttp(app);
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
      await prisma.letter.deleteMany({
        where: { id: { in: createdLetterIds } },
      });
      await prisma.letter.deleteMany({
        where: { requestId: { startsWith: `e2e-${suffix}` } },
      });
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

  it('memasang header keamanan dan menolak origin di luar daftar', async () => {
    const server = app.getHttpServer();
    const csrf = await request(server).get('/api/auth/csrf').expect(200);
    expect(csrf.headers['cache-control']).toContain('no-store');
    expect(csrf.headers['x-content-type-options']).toBe('nosniff');
    expect(csrf.headers['content-security-policy']).toContain("frame-ancestors 'none'");
    await request(server)
      .get('/api/auth/csrf')
      .set('Origin', 'https://invalid.example')
      .expect(403);
  });

  it('tidak memantulkan isi JSON rusak atau string query', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/letters/preview?private_marker=1')
      .type('json')
      .send('private_marker')
      .expect(400);
    expect(res.text).not.toContain('private_marker');
  });

  it('menyajikan jenis surat aktif tanpa membocorkan field internal ke publik', async () => {
    const response = await request(app.getHttpServer()).get('/api/letters/types').expect(200);
    const items = response.body.items as Array<{
      key: string;
      fields: Array<{ name: string }>;
    }>;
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

  it('menolak token CSRF yang tidak diterbitkan server', async () => {
    const token = 'a'.repeat(96);
    await request(app.getHttpServer())
      .post('/api/letters/preview')
      .set('Cookie', 'esurat_csrf=' + token)
      .set('x-csrf-token', token)
      .send(previewPayload())
      .expect(403);
  });

  it('menolak field asing, nilai bertingkat, kode bawaan publik dan teks tidak aman', async () => {
    const agent = request.agent(app.getHttpServer());
    const csrf = await csrfFor(agent);
    const payload = previewPayload();
    const send = (changes: object) =>
      agent
        .post('/api/letters/preview')
        .set('x-csrf-token', csrf)
        .send({ ...payload, ...changes });
    await send({ fields: { ...payload.fields, lain: 'nilai' } }).expect(422);
    await send({ fields: { ...payload.fields, tujuan: ['nilai'] } }).expect(400);
    await send({
      fields: { ...payload.fields, tujuan: '<b>contoh</b>' },
    }).expect(422);
    await send({ kodeArsip: '000' }).expect(422);
    await send({ personId: '1234' }).expect(422);
  });

  it('membatasi rute staf dan integrasi Neon tanpa autentikasi', async () => {
    const server = app.getHttpServer();
    for (const path of [
      'users',
      'employees',
      'students',
      'audit-logs',
      'archives',
      'neon/status',
      'letter-templates',
    ]) {
      await request(server)
        .get('/api/' + path)
        .expect(401);
    }
    await request(server).post('/api/neon/ai/chat').send({}).expect(401);
    await request(server).post('/api/neon/auth/verify').send({}).expect(401);
  });

  it('preview publik menyembunyikan kode arsip dan catatan internal', async () => {
    const agent = request.agent(app.getHttpServer());
    const csrf = await csrfFor(agent);
    const response = await agent
      .post('/api/letters/preview')
      .set('x-csrf-token', csrf)
      .send(previewPayload())
      .expect(200);
    expect(response.body.previewHash).toMatch(/^[0-9a-f]{64}$/);
    if (process.env.REQUIRE_PDF === '1') {
      expect(Buffer.from(response.body.pdfBase64, 'base64').subarray(0, 5).toString()).toBe(
        '%PDF-',
      );
    }
    expect(response.body.document).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: 'paragraph',
          text: expect.stringContaining('Kantor Dinas Pendidikan'),
        }),
        expect.objectContaining({ kind: 'table' }),
      ]),
    );
    expect(response.body.archiveCode).toBeUndefined();
    expect(response.body.archiveCodeLabel).toBeUndefined();
    expect(response.body.number).toBe('Otomatis saat unduh');
    expect(JSON.stringify(response.body)).not.toContain('800.1.11');
  });

  it('publik mengisi identitas sendiri dan admin merevisi arsip tanpa menimpa berkas asli', async () => {
    const guest = request.agent(app.getHttpServer());
    const csrf = await csrfFor(guest);
    const draft = {
      templateKey: 'izin_murid',
      tanggalSurat: '2027-01-01',
      manualPeople: [{ nama: 'Siswa Fiktif', nis: '12345', kelas: 'XII' }],
      fields: {
        nama_wali: 'Wali Fiktif',
        tanggal_mulai: '2027-01-01',
        tanggal_selesai: '2027-01-02',
        keperluan: 'Lomba',
      },
    };
    const preview = (body: object) =>
      guest.post('/api/letters/preview').set('x-csrf-token', csrf).send(body);
    await preview({ ...draft, personId: '12345' }).expect(422);
    await preview({ ...draft, manualPeople: [{ ...draft.manualPeople[0], nip: '1' }] }).expect(422);
    await preview({
      ...draft,
      manualPeople: [{ ...draft.manualPeople[0], nama: ['nested'] }],
    }).expect(400);
    const first = await preview(draft).expect(200);
    expect(first.body.recipients[0].name).toBe('Siswa Fiktif');
    expect(JSON.stringify(first.body.document)).not.toContain('MURID CONTOH');
    const svc = app.get(LettersService);
    const meta = { ip: '127.0.0.1', userAgent: 'e2e' };
    const admin = { id: adminId, username: adminUsername, role: 'ADMIN' as const, tokenVersion: 0 };
    const original = await svc.generate(
      {
        ...draft,
        previewHash: first.body.previewHash,
        output: 'docx',
        requestId: 'e2e-' + suffix + '-manual-person',
      },
      undefined,
      meta,
    );
    createdLetterIds.push(original.letterId);
    const revision = {
      ...draft,
      revisionOfId: original.letterId,
      nomorSuratCustom: original.letterNumber,
      fields: { ...draft.fields, keperluan: 'Koreksi kegiatan' },
    };
    await preview(revision).expect(403);
    await expect(svc.preview(revision, { ...admin, role: 'OPERATOR' })).rejects.toThrow(/admin TU/);
    await expect(svc.preview(revision, admin)).rejects.toThrow(/versi terbaru/);
    await svc.confirmDownload(original.letterId, original.receipt, undefined, meta);
    const source = await prisma.letter.findUniqueOrThrow({ where: { id: original.letterId } });
    expect(source.primaryStudentId).toBeNull();
    const corrected = await svc.preview(revision, admin);
    expect(corrected.number).toBe(original.letterNumber);
    const next = await svc.generate(
      {
        ...revision,
        output: 'docx',
        requestId: 'e2e-' + suffix + '-revised',
        previewHash: corrected.previewHash,
      },
      admin,
      meta,
    );
    createdLetterIds.push(next.letterId);
    expect((await svc.detail(original.letterId)).latestRevision).toBeNull();
    await svc.confirmDownload(next.letterId, next.receipt, admin, meta);
    expect((await svc.detail(original.letterId)).latestRevision?.id).toBe(next.letterId);
    expect((await svc.detail(next.letterId)).revisionOf?.id).toBe(original.letterId);
    await expect(svc.preview(revision, admin)).rejects.toThrow(/versi terbaru/);
    const saved = await prisma.archiveFile.findUniqueOrThrow({ where: { id: original.receipt } });
    expect((await storage.get(saved.storageKey)).equals(original.buffer)).toBe(true);
    expect(next.buffer.equals(original.buffer)).toBe(false);
  });

  it('pratinjau teks tetap tersedia saat konversi PDF sibuk', async () => {
    const dto = previewPayload();
    dto.fields.tujuan = 'Pengujian tanpa konversi';
    const conversion = jest
      .spyOn(app.get(PdfService), 'convert')
      .mockRejectedValueOnce(new PublicServiceUnavailableException('pdf_busy'));
    try {
      const preview = await app.get(LettersService).preview(dto, undefined);
      expect(preview.pdfBase64).toBeUndefined();
      expect(JSON.stringify(preview.document)).toContain(dto.fields.tujuan);
    } finally {
      conversion.mockRestore();
    }
  });

  it('PDF unduhan staf memakai berkas pratinjau yang sama tanpa konversi ulang', async () => {
    const letters = app.get(LettersService);
    const dto = { ...previewPayload(), nomorSuratCustom: 'PDF/' + suffix };
    const actor = { id: adminId, username: adminUsername, role: 'ADMIN' as const, tokenVersion: 0 };
    const pdf = Buffer.from('%PDF-preview-' + suffix);
    const conversion = jest.spyOn(app.get(PdfService), 'convert').mockResolvedValue(pdf);
    try {
      const preview = await letters.preview(dto, actor);
      const result = await letters.generate(
        { ...dto, previewHash: preview.previewHash, requestId: 'e2e-pdf-' + suffix, output: 'pdf' },
        actor,
        { ip: '127.0.0.1', userAgent: 'e2e' },
      );
      createdLetterIds.push(result.letterId);
      expect(conversion).toHaveBeenCalledTimes(1);
      expect(result.buffer.toString('base64')).toEqual(preview.pdfBase64);
      expect(await prisma.archiveFile.count({ where: { letterId: result.letterId } })).toBe(0);
    } finally {
      conversion.mockRestore();
    }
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
    const saved = await prisma.letter.findUniqueOrThrow({
      where: { id: generatedLetterId },
    });
    expect(saved.payloadSnapshot).toMatchObject({
      context: { penandatangan_id: '', nip_penandatangan: '', nip_kepsek: '' },
    });
    createdLetterIds.push(generatedLetterId);
    const archive = { where: { letterId: generatedLetterId } };
    expect(await prisma.archiveFile.count(archive)).toBe(0);
    const receipt = first.headers['x-download-receipt'];
    expect(receipt).toBeTruthy();
    const confirm = (token: string) =>
      agent
        .post('/api/letters/' + generatedLetterId + '/confirm-download')
        .set('x-csrf-token', csrf)
        .send({ receipt: token });
    await confirm('invalid-receipt').expect(404);
    expect(await prisma.archiveFile.count(archive)).toBe(0);
    await Promise.all([confirm(receipt).expect(204), confirm(receipt).expect(204)]);
    expect(await prisma.archiveFile.count(archive)).toBe(1);
    expect(await prisma.pendingDownload.count(archive)).toBe(0);
    const archived = await prisma.archiveFile.findFirstOrThrow(archive);
    expect(await storage.get(archived.storageKey)).toEqual(first.body);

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

  it('PDF gagal tidak mengarsipkan DOCX perantara dan Word bisa diulang dengan nomor yang sama', async () => {
    const letters = app.get(LettersService);
    const meta = { ip: '127.0.0.1', userAgent: 'e2e' };
    const dto = publicPayload('e2e-' + suffix + '-pdf-retry');
    const conversion = jest
      .spyOn(app.get(PdfService), 'convert')
      .mockRejectedValueOnce(new Error('PDF gagal'));
    try {
      await expect(letters.generate({ ...dto, output: 'pdf' }, undefined, meta)).rejects.toThrow(
        'PDF gagal',
      );
    } finally {
      conversion.mockRestore();
    }
    const failed = await prisma.letter.findUniqueOrThrow({
      where: { requestId: dto.requestId },
    });
    createdLetterIds.push(failed.id);
    expect(failed.status).toBe('FAILED');
    const where = { letterId: failed.id };
    expect(await prisma.archiveFile.count({ where })).toBe(0);
    expect(await prisma.pendingDownload.count({ where })).toBe(0);

    const word = await letters.generate({ ...dto, output: 'docx' }, undefined, meta);
    expect(word.letterNumber).toBe(failed.letterNumber);
    expect(word.letterId).toBe(failed.id);
    const staff = {
      id: adminId,
      username: adminUsername,
      role: 'ADMIN' as const,
      tokenVersion: 0,
    };
    await expect(
      letters.confirmDownload(word.letterId, word.receipt, staff, meta),
    ).rejects.toThrow();
    expect(await prisma.archiveFile.count({ where })).toBe(0);
    const finalDraft = {
      ...previewPayload(),
      confirmedRequestId: dto.requestId,
    };
    await expect(letters.preview(finalDraft, undefined)).rejects.toThrow('Unduhan tidak ditemukan');
    await letters.confirmDownload(word.letterId, word.receipt, undefined, meta);
    const finalPreview = await letters.preview(finalDraft, undefined);
    expect(finalPreview.number).toBe(word.letterNumber);
    expect(JSON.stringify(finalPreview.document)).toContain(word.letterNumber);
    if (process.env.REQUIRE_PDF === '1') expect(finalPreview.pdfBase64).toBeTruthy();
    expect((await prisma.archiveFile.findMany({ where })).map((file) => file.format)).toEqual([
      'DOCX',
    ]);
  });

  it('mengalokasikan nomor otomatis berbeda untuk penerbitan paralel', async () => {
    const agent = request.agent(app.getHttpServer());
    const csrf = await csrfFor(agent);
    const results = await Promise.all(
      [1, 2, 3].map((index) =>
        agent
          .post('/api/letters/generate')
          .set('x-csrf-token', csrf)
          .send(publicPayload('e2e-' + suffix + '-auto-' + index)),
      ),
    );
    for (const result of results)
      if (result.status === 201) createdLetterIds.push(result.headers['x-letter-id']);
    expect(results.map((result) => result.status)).toEqual([201, 201, 201]);
    expect(new Set(results.map((result) => result.headers['x-letter-number'])).size).toBe(3);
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

  it('menolak pencarian personel tanpa sesi', async () => {
    await request(app.getHttpServer())
      .get('/api/public/search')
      .query({ q: 'GURU', kategori: 'guru' })
      .expect(401);
  });

  it('riwayat surat menolak akses tanpa sesi', async () => {
    await request(app.getHttpServer()).get('/api/letters/history').expect(401);
  });

  it('admin dapat login, melihat riwayat, mengunduh DOCX, dan membatalkan surat', async () => {
    const admin = request.agent(app.getHttpServer());
    const session = await login(admin, adminUsername);
    expect(session.user).toEqual(
      expect.objectContaining({
        id: adminId,
        role: 'ADMIN',
        mustChangePassword: false,
      }),
    );
    const csrf = session.csrfToken;
    await admin
      .patch('/api/archive-codes/000')
      .set('x-csrf-token', csrf)
      .send({ kode: '123.456' })
      .expect(409);
    const number = 'TEST/' + suffix;
    const draft = { ...previewPayload(), nomorSuratCustom: number };
    const before = await prisma.letter.count();
    const preview = await admin
      .post('/api/letters/preview')
      .set('x-csrf-token', csrf)
      .send(draft)
      .expect(200);
    expect(preview.body.number).toBe(number);
    expect(JSON.stringify(preview.body.document)).toContain(number);
    expect(await prisma.letter.count()).toBe(before);
    await admin
      .post('/api/letters/generate')
      .set('x-csrf-token', csrf)
      .send({
        ...draft,
        nomorSuratCustom: number + '-stale',
        previewHash: preview.body.previewHash,
      })
      .expect(409);
    expect(await prisma.letter.count()).toBe(before);
    const attempts = await Promise.all(
      [1, 2].map((i) =>
        admin
          .post('/api/letters/generate')
          .set('x-csrf-token', csrf)
          .send({
            ...publicPayload('e2e-' + suffix + '-manual-' + i),
            nomorSuratCustom: number,
            previewHash: preview.body.previewHash,
          }),
      ),
    );
    for (const result of attempts)
      if (result.status === 201) createdLetterIds.push(result.headers['x-letter-id']);
    expect(attempts.map((r) => r.status).sort()).toEqual([201, 409]);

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

    await admin.get('/api/letters/' + letterId + '/download?format=zip').expect(400);
    await admin.get('/api/archives/' + letterId + '/zip').expect(400);
    await admin.get('/api/letter-template-versions/abc/download?kind=invalid').expect(400);
    await admin.get('/api/employees/by-nip/invalid').expect(400);
    await admin.get('/api/employees?active=unknown').expect(400);
    await admin.get('/api/employees?page=1e3').expect(400);
    await admin.get('/api/employees?page=1&page=2').expect(400);
    await admin.get('/api/students?active=false').expect(200);
    await admin
      .patch('/api/users/' + adminId)
      .set('x-csrf-token', csrf)
      .send({ active: null })
      .expect(400);

    const docx = await admin.get(`/api/letters/${letterId}/download`).query({ format: 'docx' });
    expect(docx.status).toBe(200);
    expect(docx.headers['content-type']).toContain('wordprocessingml');
    expect(docx.headers['content-disposition']).toContain('attachment');

    // PDF opsional: 200 bila LibreOffice tersedia, 503 dengan pesan jelas bila tidak.
    const pdf = await admin.get(`/api/letters/${letterId}/download`).query({ format: 'pdf' });
    expect([200, 503]).toContain(pdf.status);
    if (process.env.REQUIRE_PDF === '1') expect(pdf.status).toBe(200);
    if (pdf.status === 200) expect(pdf.body.subarray(0, 5).toString()).toBe('%PDF-');
    expect(await prisma.archiveFile.count({ where: { letterId } })).toBe(1);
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

    await prisma.letter.createMany({
      data: Array.from({ length: 5001 }, (_, i) => ({
        requestId: 'e2e-' + suffix + '-csv-' + i,
        letterNumber: 'CSV/' + i,
        letterTypeKey: 'uji_csv',
        letterTypeLabel: 'Uji CSV',
        category: 'UMUM' as const,
        archiveCode: '000',
        letterDate: new Date(),
        applicantName: 'Uji CSV',
        payload: {},
        payloadSnapshot: {},
        payloadHash: 'test',
        actorName: adminUsername,
        actorRole: 'ADMIN',
        status: 'RENDERING' as const,
        updatedAt: new Date(Date.now() - 660000),
      })),
    });
    const recovered = await admin
      .get('/api/letters/history')
      .query({ operator: adminUsername, jenis: 'uji_csv', status: 'FAILED' })
      .expect(200);
    expect(recovered.body.total).toBe(5001);
    const csv = await admin
      .get('/api/letters/history/export')
      .query({ perPage: 5, operator: adminUsername, jenis: 'uji_csv' })
      .expect(200);
    expect(new Set(csv.text.split('\r\n')).size).toBe(5002);
    expect(csv.headers['content-type']).toContain('text/csv');
  });

  it('memeriksa algoritma, peran aktual, masa berlaku dan versi sesi Bearer', async () => {
    const jwt = app.get(JwtService);
    const server = app.getHttpServer();
    const claims = {
      sub: operatorId,
      username: operatorUsername,
      role: 'ADMIN',
      tv: 0,
    };
    const token = await jwt.signAsync(claims);
    await request(server)
      .get('/api/users')
      .set('Authorization', 'Bearer ' + token)
      .expect(403);
    await request(server)
      .post('/api/letters/preview')
      .set('Authorization', 'Bearer ' + token)
      .send(previewPayload())
      .expect(200);
    for (const invalid of [
      await jwt.signAsync(claims, { algorithm: 'HS384' }),
      await jwt.signAsync(claims, { expiresIn: -1 }),
      await jwt.signAsync({ ...claims, tv: 1 }),
    ]) {
      await request(server)
        .get('/api/auth/me')
        .set('Authorization', 'Bearer ' + invalid)
        .expect(401);
    }
  });

  it('operator tidak dapat mengakses pengguna, log audit, arsip, atau membatalkan surat', async () => {
    const operator = request.agent(app.getHttpServer());
    const session = await login(operator, operatorUsername);
    expect(session.user.role).toBe('OPERATOR');

    await operator.get('/api/users').expect(403);
    await operator.get('/api/neon/status').expect(403);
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
      .send({
        templateKey: 'surat_pengantar_umum',
        tanggalSurat: '03-02-2026',
        fields: {},
        extra: 1,
      })
      .expect(400);
    expect(invalid.body.message).toBeDefined();
  });

  it('rute API memakai prefix /api dan endpoint terlindungi menolak tanpa sesi', async () => {
    // Swagger hanya dipasang di main.ts; di sini dipastikan route tidak bocor tanpa prefix.
    await request(app.getHttpServer()).get('/letters/types').expect(404);
    await request(app.getHttpServer()).get('/api/auth/me').expect(401);
  });
  it('membatasi sesi wajib ganti password dan mencabut semua token saat logout', async () => {
    const first = request.agent(app.getHttpServer());
    const second = request.agent(app.getHttpServer());
    await login(first, operatorUsername);
    const session = await login(second, operatorUsername);
    await prisma.user.update({
      where: { id: operatorId },
      data: { mustChangePassword: true },
    });
    await first.get('/api/auth/me').expect(200);
    await first.get('/api/letters/history').expect(403);
    await first.get('/api/letters/types').expect(403);
    await second.post('/api/auth/logout').set('x-csrf-token', session.csrfToken).expect(200);
    await first.get('/api/auth/me').expect(401);
  });
  it('mengelola akun dan memvalidasi perubahan password, akses dan template', async () => {
    const admin = request.agent(app.getHttpServer());
    const { csrfToken } = await login(admin, adminUsername);
    const username = 'e2e_new_' + suffix;
    const create = await admin
      .post('/api/users')
      .set('x-csrf-token', csrfToken)
      .send({ username, password, role: 'OPERATOR' })
      .expect(201);
    const id: string = create.body.id;
    createdUserIds.push(id);
    const staff = request.agent(app.getHttpServer());
    const tempSession = await login(staff, username);
    await staff.get('/api/public/search').query({ q: 'GURU', kategori: 'guru' }).expect(403);
    await staff
      .post('/api/auth/change-password')
      .set('x-csrf-token', tempSession.csrfToken)
      .send({ currentPassword: password, newPassword: password + 'Z' })
      .expect(200);
    await staff.get('/api/auth/me').expect(401);
    await admin
      .patch('/api/users/' + id)
      .set('x-csrf-token', csrfToken)
      .send({ role: 'ADMIN' })
      .expect(200);
    const reset = await admin
      .post('/api/users/' + id + '/reset-password')
      .set('x-csrf-token', csrfToken)
      .send({})
      .expect(200);
    expect(reset.body.user.mustChangePassword).toBe(true);
    await admin
      .delete('/api/users/' + id)
      .set('x-csrf-token', csrfToken)
      .expect(200);
    expect(await prisma.user.findUnique({ where: { id }, select: { active: true } })).toEqual({
      active: false,
    });
    await admin
      .get('/api/audit-logs')
      .query({ start: '2026-02-02', end: '2026-02-01' })
      .expect(400);
    const templates = await admin.get('/api/letter-templates').expect(200);
    const templateId: string = templates.body.items[0].id;
    await admin
      .post('/api/letter-templates/' + templateId + '/versions')
      .set('x-csrf-token', csrfToken)
      .attach('file', Buffer.from('invalid'), 'rusak.txt')
      .expect(400);
    await admin
      .post('/api/letter-templates/' + templateId + '/versions')
      .set('x-csrf-token', csrfToken)
      .attach('file', Buffer.alloc(templates.body.maxTemplateBytes + 1), 'besar.docx')
      .expect(413);
    const source = await prisma.letterTemplate.findUniqueOrThrow({
      where: { key: 'surat_pengantar_umum' },
      include: { currentVersion: true },
    });
    const sample = await storage.get(source.currentVersion!.originalStorageKey);
    const upload = await admin
      .post('/api/letter-templates')
      .set('x-csrf-token', csrfToken)
      .field('key', 'e2e_' + suffix)
      .field('label', 'Uji versi')
      .field('description', 'Uji paralel')
      .field('category', source.category)
      .field('signer', source.signer)
      .field('personMode', source.personMode)
      .field('defaultCode', source.defaultCode)
      .attach('file', sample, 'contoh.docx')
      .expect(201);
    const scratch = upload.body;
    try {
      const published = await request(app.getHttpServer()).get('/api/letters/types').expect(200);
      expect(published.body.items).toContainEqual(
        expect.objectContaining({ key: scratch.key, version: 1 }),
      );
      const guest = request.agent(app.getHttpServer());
      const csrf = await csrfFor(guest);
      const preview = await guest
        .post('/api/letters/preview')
        .set('x-csrf-token', csrf)
        .send({ ...previewPayload(), templateKey: scratch.key })
        .expect(200);
      expect(preview.body.templateLabel).toBe('Uji versi');
      const uploads = await Promise.all(
        [1, 2].map((i) =>
          admin
            .post('/api/letter-templates/' + scratch.id + '/versions')
            .set('x-csrf-token', csrfToken)
            .attach('file', sample, 'uji-' + i + '.docx'),
        ),
      );
      expect(uploads.map((r) => r.status)).toEqual([201, 201]);
      const publicList = await request(app.getHttpServer()).get('/api/letters/types').expect(200);
      expect(publicList.body.items).toContainEqual(
        expect.objectContaining({ key: scratch.key, version: 3 }),
      );
      await admin
        .patch('/api/letter-templates/' + scratch.id)
        .set('x-csrf-token', csrfToken)
        .send({ active: false })
        .expect(200);
      const without = await request(app.getHttpServer()).get('/api/letters/types').expect(200);
      expect(without.body.items).not.toContainEqual(expect.objectContaining({ key: scratch.key }));
      const versions = await prisma.letterTemplateVersion.findMany({
        where: { templateId: scratch.id },
        orderBy: { version: 'asc' },
      });
      expect(versions.map((v) => [v.version, v.status])).toEqual([
        [1, 'ARCHIVED'],
        [2, 'ARCHIVED'],
        [3, 'ACTIVE'],
      ]);
      for (const v of versions)
        expect((await storage.get(v.originalStorageKey)).equals(sample)).toBe(true);
    } finally {
      const versions = await prisma.letterTemplateVersion.findMany({
        where: { templateId: scratch.id },
      });
      for (const v of versions) createdStorageKeys.push(v.originalStorageKey, v.compiledStorageKey);
      await prisma.letterTemplate.delete({ where: { id: scratch.id } });
    }
    const search = await admin
      .get('/api/public/search')
      .query({ q: 'GURU PENGUJIAN', kategori: 'guru' })
      .expect(200);
    expect(search.body.items.length).toBeGreaterThan(0);
    expect(Object.keys(search.body.items[0]).sort()).toEqual([
      'detail',
      'id',
      'identifier',
      'name',
    ]);
  });

  it('membatasi percobaan login berulang', async () => {
    const agent = request.agent(app.getHttpServer());
    const csrf = await csrfFor(agent);
    let status = 0;
    for (let i = 0; i < 7 && status !== 429; i++) {
      status = (await agent.post('/api/auth/login').set('x-csrf-token', csrf).send({})).status;
    }
    expect(status).toBe(429);
  });
  it('readiness tidak mengungkap infrastruktur', async () => {
    await request(app.getHttpServer()).get('/health/ready').expect(200, { status: 'ok' });
  });
});

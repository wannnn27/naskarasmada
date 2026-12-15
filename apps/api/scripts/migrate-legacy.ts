/**
 * Migrasi data dari aplikasi Flask lama (SQLite) ke PostgreSQL baru.
 *
 * Sifat:
 * - Idempoten: setiap baris riwayat memakai `legacyRef` unik.
 * - Non-destruktif: tidak menghapus data baru; nomor surat lama dipertahankan
 *   apa adanya, termasuk duplikat.
 * - Dry-run secara default. Tambahkan `--apply` untuk menulis.
 *
 * Contoh (dari `apps/api`):
 *   npm run db:migrate:legacy
 *   npm run db:migrate:legacy -- --apply
 */
import 'dotenv/config';
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'crypto';
import { promises as fs } from 'fs';
import path from 'path';
import { NestFactory } from '@nestjs/core';
import type { Prisma, PrismaClient } from '@prisma/client';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/database/prisma.service';
import { LetterTemplatesService } from '../src/modules/letter-templates/letter-templates.service';
import { BUILTIN_TEMPLATES } from '../src/modules/letter-templates/builtin-registry';
import { parseLegacyTimestamp } from '../src/common/utils/date';
import { sanitizeFilename } from '../src/common/utils/text';
import { AUDIT_ACTIONS } from '../src/modules/audit-logs/audit-actions';

interface MigrationOptions {
  apply: boolean;
  sqlitePath: string;
}

interface LegacyRow {
  [key: string]: unknown;
}

const LEGACY_STATUSES = new Set(['rendering', 'generated', 'failed', 'cancelled']);

const LABEL_TO_KEY = new Map(
  BUILTIN_TEMPLATES.map((item) => [item.label.trim().toLowerCase(), item.key]),
);

const LEGACY_ARCHIVE_CODES = new Set([
  '000',
  '00.1',
  '400.3.8.6',
  '400.3.8.8',
  '400.3.8.9',
  '400.3.8.10',
  '800.1.11',
  '800.1.11.1',
  '800.1.11.2',
  '800.1.11.4',
]);

function printUsage(): void {
  console.log(
    [
      'Migrasi data Flask (SQLite) ke PostgreSQL baru.',
      '',
      'Opsi:',
      '  --apply                 Tulis ke database (default: dry-run)',
      '  --sqlite=<path>         Path absolut berkas SQLite legacy',
      '  --sqlite <path>         Bentuk pemisah spasi dari opsi yang sama',
      '                          (relatif dihitung dari apps/api saat via npm workspace)',
      '  --help, -h              Tampilkan bantuan ini',
      '',
      'Default SQLite: legacy-data/runtime/surat_smada.db',
      'Data master asli (guru/murid/kode arsip) tidak disentuh skrip ini;',
      'gunakan provisioning master data yang terkendali.',
    ].join('\n'),
  );
}

function parseArgs(argv: string[]): MigrationOptions {
  let apply = false;
  let sqlitePath = path.resolve(
    __dirname,
    '../../../legacy-data/runtime/surat_smada.db',
  );
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--apply') apply = true;
    else if (arg === '--help' || arg === '-h') {
      printUsage();
      process.exit(0);
    } else if (arg.startsWith('--sqlite=')) {
      sqlitePath = path.resolve(arg.slice('--sqlite='.length));
    } else if (arg === '--sqlite') {
      const value = argv[index + 1];
      if (!value) throw new Error('Opsi --sqlite memerlukan path berkas SQLite');
      sqlitePath = path.resolve(value);
      index += 1;
    } else {
      throw new Error(`Opsi tidak dikenal: ${arg}. Gunakan --help untuk bantuan.`);
    }
  }
  return { apply, sqlitePath };
}

function sha256(buffer: Buffer): string {
  return createHash('sha256').update(buffer).digest('hex');
}

function text(value: unknown, max = 500): string {
  if (value === null || value === undefined) return '';
  return String(value).normalize('NFKC').trim().slice(0, max);
}

function legacyDate(value: unknown, fallback: Date): Date {
  return parseLegacyTimestamp(value) ?? fallback;
}

function wibDateOnly(value: Date): Date {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(value);
  const year = Number(parts.find((part) => part.type === 'year')?.value);
  const month = Number(parts.find((part) => part.type === 'month')?.value);
  const day = Number(parts.find((part) => part.type === 'day')?.value);
  return new Date(Date.UTC(year, month - 1, day));
}

function statusOf(row: LegacyRow): 'RENDERING' | 'GENERATED' | 'FAILED' | 'CANCELLED' {
  const raw = text(row.status).toLowerCase();
  if (LEGACY_STATUSES.has(raw)) {
    return raw.toUpperCase() as 'RENDERING' | 'GENERATED' | 'FAILED' | 'CANCELLED';
  }
  return text(row.nomor_surat) ? 'GENERATED' : 'FAILED';
}

function categoryOf(row: LegacyRow): 'GURU' | 'MURID' | 'UMUM' {
  const raw = text(row.kategori).toLowerCase();
  if (raw === 'guru') return 'GURU';
  if (raw === 'murid') return 'MURID';
  if (raw === 'umum') return 'UMUM';
  const label = text(row.jenis_surat).toLowerCase();
  if (label.includes('siswa') || label.includes('murid')) return 'MURID';
  return 'GURU';
}

function stableHash(row: LegacyRow): string {
  const keys = Object.keys(row).sort();
  const material = JSON.stringify(row, keys);
  return `legacy:${createHash('sha256').update(material).digest('hex')}`;
}

async function loadLegacy(sqlitePath: string) {
  const db = new DatabaseSync(sqlitePath, { readOnly: true });
  try {
    const history = db.prepare('SELECT * FROM riwayat_surat ORDER BY id ASC').all() as LegacyRow[];
    const files = db.prepare('SELECT * FROM arsip_surat ORDER BY riwayat_id ASC').all() as LegacyRow[];
    const counters = db.prepare('SELECT * FROM nomor_counter ORDER BY kode, tahun').all() as LegacyRow[];
    const templates = db.prepare('SELECT * FROM custom_templates ORDER BY key').all() as LegacyRow[];
    return { history, files, counters, templates };
  } finally {
    db.close();
  }
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  const legacy = await loadLegacy(options.sqlitePath);

  console.log(`Sumber SQLite: ${options.sqlitePath}`);
  console.log(
    `Ditemukan: ${legacy.history.length} riwayat, ${legacy.files.length} berkas arsip, ${legacy.counters.length} counter, ${legacy.templates.length} template kustom.`,
  );
  console.log(options.apply ? 'Mode: APPLY (menulis ke database)' : 'Mode: DRY-RUN (tidak menulis)');

  const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
  const prisma = app.get(PrismaService);
  const templateService = app.get(LetterTemplatesService);
  const client = prisma as unknown as PrismaClient;

  try {
    const templateRows = await prisma.letterTemplate.findMany({
      select: { id: true, key: true, defaultCode: true, isBuiltin: true, active: true },
    });
    const templateByKey = new Map(templateRows.map((row) => [row.key, row]));
    if (templateRows.length === 0) {
      throw new Error('Template belum tersedia. Jalankan `npm run db:seed` lebih dahulu.');
    }

    const codeRows = await prisma.archiveCode.findMany({ select: { kode: true } });
    const codeSet = new Set(codeRows.map((row) => row.kode));
    if (!codeSet.has('000')) {
      throw new Error('Kode klasifikasi 000 belum ada. Jalankan `npm run db:seed` lebih dahulu.');
    }

    const admin = await prisma.user.findFirst({
      where: { role: 'ADMIN', active: true },
      orderBy: { createdAt: 'asc' },
    });

    const existingRefs = new Map(
      (
        await prisma.letter.findMany({
          where: { legacyRef: { not: null } },
          select: { legacyRef: true, id: true, letterNumber: true },
        })
      ).map((row) => [row.legacyRef as string, row]),
    );

    const planned: Array<{
      legacyRef: string;
      letter: Prisma.LetterUncheckedCreateInput;
      legacyId: number;
    }> = [];
    const warnings: string[] = [];

    for (const row of legacy.history) {
      const legacyId = Number(row.id);
      if (!Number.isFinite(legacyId)) {
        warnings.push(`Baris riwayat dengan id tidak valid dilewati: ${String(row.id)}`);
        continue;
      }
      const legacyRef = `legacy:riwayat:${legacyId}`;
      const existing = existingRefs.get(legacyRef);
      if (existing) {
        if (existing.letterNumber !== (text(row.nomor_surat) || null)) {
          warnings.push(
            `legacyRef ${legacyRef} sudah ada dengan nomor berbeda (${existing.letterNumber ?? 'null'} vs ${text(row.nomor_surat) || 'null'})`,
          );
        }
        continue;
      }

      const label = text(row.jenis_surat, 120) || 'Surat Lama';
      const mappedKey = LABEL_TO_KEY.get(label.toLowerCase());
      const template = mappedKey ? templateByKey.get(mappedKey) : undefined;
      const letterTypeKey = template?.key ?? `legacy_${legacyId}`;
      const createdAt = legacyDate(row.created_at, new Date());
      const updatedAt = legacyDate(row.updated_at, createdAt);
      const status = statusOf(row);
      const category = categoryOf(row);

      let archiveCode = template?.defaultCode ?? '000';
      if (!codeSet.has(archiveCode)) {
        archiveCode = '000';
      }

      const requestIdCandidate = text(row.request_id, 64);
      const requestId =
        /^[A-Za-z0-9][A-Za-z0-9._:-]{7,63}$/.test(requestIdCandidate) &&
        !(await prisma.letter.findUnique({ where: { requestId: requestIdCandidate } }))
          ? requestIdCandidate
          : null;

      const payload: Record<string, unknown> = {
        source: 'legacy-sqlite',
        legacyId,
        jenisSurat: label,
        nomorSurat: text(row.nomor_surat) || null,
        namaPemohon: text(row.nama_pemohon, 300),
        idPemohon: text(row.id_pemohon) || null,
        kategori: text(row.kategori) || null,
        keperluan: text(row.keperluan) || null,
      };

      const cancelledAt = row.cancelled_at
        ? legacyDate(row.cancelled_at, createdAt)
        : null;

      planned.push({
        legacyRef,
        legacyId,
        letter: {
          legacyRef,
          requestId,
          numberKey: null, // duplikat nomor lama dipertahankan tanpa constraint baru
          letterNumber: text(row.nomor_surat) || null,
          status,
          letterTypeKey,
          letterTypeLabel: label,
          category,
          archiveCode,
          letterDate: wibDateOnly(createdAt),
          applicantName: text(row.nama_pemohon, 300) || 'Tanpa Nama',
          applicantIdentifier: text(row.id_pemohon) || null,
          purpose: text(row.keperluan) || null,
          payload: payload as Prisma.InputJsonValue,
          payloadSnapshot: {
            ...payload,
            number: text(row.nomor_surat) || null,
            legacy: true,
          } as Prisma.InputJsonValue,
          templateSnapshot: {
            source: 'legacy-sqlite',
            label,
            legacyTemplate: text(row.template) || null,
          } as Prisma.InputJsonValue,
          payloadHash: stableHash(row),
          actorName: text(row.created_by, 80) || 'legacy',
          actorRole: text(row.created_by_role, 20).toUpperCase() || 'LEGACY',
          createdAt,
          updatedAt,
          generatedAt: status === 'GENERATED' ? createdAt : null,
          failedAt: status === 'FAILED' ? createdAt : null,
          error: status === 'FAILED' ? text(row.error, 1000) || 'Kegagalan dari sistem lama' : null,
          cancelledAt,
          cancelledBy: text(row.cancelled_by, 80) || null,
          cancelReason: text(row.cancel_reason, 300) || null,
        },
      });
    }

    console.log(`Riwayat baru yang akan dimigrasikan: ${planned.length}`);
    for (const item of planned) {
      console.log(
        `  - ${item.legacyRef} | ${item.letter.status} | nomor ${item.letter.letterNumber ?? '(kosong)'}`,
      );
    }

    const filePlans: Array<{
      legacyId: number;
      rowId: number;
      filename: string;
      mimeType: string;
      format: 'DOCX' | 'PDF';
      buffer: Buffer;
      sha256: string;
    }> = [];
    for (const row of legacy.files) {
      const legacyId = Number(row.riwayat_id);
      const content = row.content instanceof Uint8Array ? Buffer.from(row.content) : null;
      if (!content || content.length === 0) {
        warnings.push(`Berkas arsip untuk riwayat ${legacyId} kosong dan dilewati.`);
        continue;
      }
      const actual = sha256(content);
      const declared = text(row.sha256, 64);
      if (!declared || declared !== actual) {
        throw new Error(
          `Checksum arsip riwayat ${legacyId} tidak cocok. Migrasi dihentikan agar berkas tidak rusak.`,
        );
      }
      const filename = sanitizeFilename(text(row.filename), `arsip-${legacyId}.docx`);
      const mimeType = text(row.mimetype, 120) || 'application/octet-stream';
      const format = mimeType.includes('pdf') || filename.toLowerCase().endsWith('.pdf')
        ? 'PDF'
        : 'DOCX';
      filePlans.push({
        legacyId,
        rowId: Number(row.riwayat_id),
        filename,
        mimeType,
        format,
        buffer: content,
        sha256: actual,
      });
    }
    console.log(`Berkas arsip valid yang akan dimigrasikan: ${filePlans.length}`);

    const counterPlans = legacy.counters.map((row) => ({
      code: text(row.kode, 40),
      year: Number(row.tahun),
      lastSeq: Number(row.last_seq),
    }));
    console.log(`Counter nomor yang akan disinkronkan: ${counterPlans.length}`);

    if (!options.apply) {
      console.log('\nDRY-RUN selesai. Tidak ada perubahan database.');
      if (warnings.length > 0) {
        console.log('Peringatan:');
        for (const warning of warnings) console.log(`  ! ${warning}`);
      }
      return;
    }

    const letterIds = new Map<string, string>();
    for (const item of planned) {
      const created = await prisma.letter.create({ data: item.letter });
      letterIds.set(item.legacyRef, created.id);
    }
    const existingApplied = await prisma.letter.findMany({
      where: { legacyRef: { in: planned.map((item) => item.legacyRef) } },
      select: { legacyRef: true, id: true },
    });
    for (const row of existingApplied) {
      if (row.legacyRef) letterIds.set(row.legacyRef, row.id);
    }

    const storageRoot = path.resolve(process.cwd(), process.env.STORAGE_ROOT || './var/storage');
    for (const file of filePlans) {
      const legacyRef = `legacy:riwayat:${file.legacyId}`;
      const letterId = letterIds.get(legacyRef);
      if (!letterId) {
        warnings.push(`Berkas riwayat ${file.legacyId} tidak memiliki surat induk dan dilewati.`);
        continue;
      }
      const extension = file.format === 'PDF' ? 'pdf' : 'docx';
      const storageKey = `letters/${letterId}/${file.sha256.slice(0, 16)}.${extension}`;
      const target = path.resolve(storageRoot, storageKey);
      if (!target.startsWith(storageRoot + path.sep)) {
        throw new Error('Storage key migrasi keluar dari direktori penyimpanan');
      }
      await fs.mkdir(path.dirname(target), { recursive: true });
      await fs.writeFile(target, file.buffer, { mode: 0o600 });
      await prisma.archiveFile.upsert({
        where: { letterId_format: { letterId, format: file.format } },
        create: {
          letterId,
          format: file.format,
          filename: file.filename,
          mimeType: file.mimeType,
          size: file.buffer.length,
          sha256: file.sha256,
          storageKey,
        },
        update: {
          filename: file.filename,
          mimeType: file.mimeType,
          size: file.buffer.length,
          sha256: file.sha256,
          storageKey,
        },
      });
    }

    for (const counter of counterPlans) {
      if (!Number.isFinite(counter.year) || !counter.code || !Number.isFinite(counter.lastSeq)) {
        continue;
      }
      await prisma.numberCounter.upsert({
        where: { code_year: { code: counter.code, year: counter.year } },
        create: {
          code: counter.code,
          year: counter.year,
          lastSeq: Math.max(0, counter.lastSeq),
        },
        update: {},
      });
      await client.$executeRaw`
        UPDATE "NumberCounter"
        SET "lastSeq" = GREATEST("lastSeq", ${counter.lastSeq}), "updatedAt" = now()
        WHERE "code" = ${counter.code} AND "year" = ${counter.year}
      `;
    }

    for (const row of legacy.templates) {
      const key = text(row.key, 50);
      if (!key) continue;
      const existing = templateByKey.get(key);
      if (existing) {
        if (existing.isBuiltin) {
          throw new Error(
            `Template kustom lama "${key}" bertabrakan dengan template bawaan. Ganti key lalu ulangi.`,
          );
        }
        warnings.push(`Template kustom "${key}" sudah ada dan dilewati.`);
        continue;
      }
      if (!admin) {
        throw new Error('Template kustom memerlukan satu akun admin aktif. Jalankan seed terlebih dahulu.');
      }
      const category = text(row.category).toLowerCase();
      const signer = text(row.signer).toLowerCase();
      const personMode = text(row.person_mode).toLowerCase();
      if (!['guru', 'murid', 'umum'].includes(category)) {
        warnings.push(`Template "${key}" memiliki kategori tidak dikenal dan dilewati.`);
        continue;
      }
      if (!['kepsek', 'pemohon', 'wali'].includes(signer)) {
        warnings.push(`Template "${key}" memiliki penandatangan tidak dikenal dan dilewati.`);
        continue;
      }
      if (!['none', 'single', 'multiple'].includes(personMode)) {
        warnings.push(`Template "${key}" memiliki mode personel tidak dikenal dan dilewati.`);
        continue;
      }
      const content = row.content instanceof Uint8Array ? Buffer.from(row.content) : null;
      if (!content?.length) {
        warnings.push(`Template "${key}" tidak memiliki berkas dan dilewati.`);
        continue;
      }
      const declared = text(row.sha256, 64);
      if (declared && declared !== sha256(content)) {
        throw new Error(`Checksum template "${key}" tidak cocok. Migrasi dihentikan.`);
      }
      const defaultCode = LEGACY_ARCHIVE_CODES.has(text(row.default_code))
        ? text(row.default_code)
        : '000';
      const created = await templateService.createCustom(
        {
          key,
          label: text(row.label, 120) || key,
          description: text(row.description, 300) || 'Template hasil migrasi sistem lama',
          category: category.toUpperCase() as 'GURU' | 'MURID' | 'UMUM',
          signer: signer.toUpperCase() as 'KEPSEK' | 'PEMOHON' | 'WALI',
          personMode: personMode.toUpperCase() as 'NONE' | 'SINGLE' | 'MULTIPLE',
          maxPeople: Number(row.max_people) || undefined,
          defaultCode,
          icon: 'file-text',
          badge: 'Migrasi',
        },
        {
          buffer: content,
          originalname: sanitizeFilename(text(row.filename), `${key}.docx`),
          mimetype: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          size: content.length,
        },
        {
          id: admin.id,
          username: admin.username,
          role: admin.role,
          tokenVersion: admin.tokenVersion,
        },
      );
      if (Number(row.active) === 0) {
        await templateService.update(created.id, { active: false }, {
          id: admin.id,
          username: admin.username,
          role: admin.role,
          tokenVersion: admin.tokenVersion,
        });
      }
      console.log(`  + template kustom dimigrasikan: ${key}`);
    }

    await prisma.auditLog.create({
      data: {
        actorId: admin?.id ?? null,
        actorName: admin?.username ?? 'migration',
        actorRole: admin?.role ?? 'ADMIN',
        action: AUDIT_ACTIONS.MIGRATION_RUN,
        entityType: 'migration',
        metadata: {
          source: 'legacy-sqlite',
          letters: planned.length,
          files: filePlans.length,
          counters: counterPlans.length,
          customTemplates: legacy.templates.length,
        } as Prisma.InputJsonValue,
      },
    });

    console.log('\nMigrasi selesai.');
    if (warnings.length > 0) {
      console.log('Peringatan:');
      for (const warning of warnings) console.log(`  ! ${warning}`);
    }
    console.log('Jalankan `npm run db:verify` untuk memverifikasi hasil migrasi.');
  } finally {
    await app.close();
  }
}

main().catch((error: unknown) => {
  console.error('Migrasi gagal:', error instanceof Error ? error.message : error);
  process.exitCode = 1;
});

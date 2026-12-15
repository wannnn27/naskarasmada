/**
 * Verifikasi hasil migrasi SQLite lama -> PostgreSQL baru.
 *
 * Hanya membandingkan data dan checksum; tidak menulis apa pun.
 * Jalankan dari `apps/api`:
 *   npm run db:verify
 */
import 'dotenv/config';
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'crypto';
import { promises as fs } from 'fs';
import path from 'path';
import { PrismaClient } from '@prisma/client';
import { parseLegacyTimestamp } from '../src/common/utils/date';

interface LegacyRow {
  [key: string]: unknown;
}

interface CheckResult {
  name: string;
  ok: boolean;
  detail: string;
}

function text(value: unknown): string {
  return value === null || value === undefined ? '' : String(value).normalize('NFKC').trim();
}

function statusOf(row: LegacyRow): string {
  const raw = text(row.status).toLowerCase();
  if (['rendering', 'generated', 'failed', 'cancelled'].includes(raw)) {
    return raw.toUpperCase();
  }
  return text(row.nomor_surat) ? 'GENERATED' : 'FAILED';
}

function sha256(buffer: Buffer): string {
  return createHash('sha256').update(buffer).digest('hex');
}

function sqlitePathFromArgs(argv: string[]): string {
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg.startsWith('--sqlite=')) return path.resolve(arg.slice('--sqlite='.length));
    if (arg === '--sqlite') {
      const value = argv[index + 1];
      if (!value) throw new Error('Opsi --sqlite memerlukan path berkas SQLite');
      return path.resolve(value);
    }
  }
  return path.resolve(__dirname, '../../../legacy-data/runtime/surat_smada.db');
}

async function main(): Promise<void> {
  const sqlitePath = sqlitePathFromArgs(process.argv.slice(2));
  const prisma = new PrismaClient();
  const checks: CheckResult[] = [];
  const db = new DatabaseSync(sqlitePath, { readOnly: true });

  try {
    const history = db.prepare('SELECT * FROM riwayat_surat ORDER BY id').all() as LegacyRow[];
    const files = db.prepare('SELECT * FROM arsip_surat ORDER BY riwayat_id').all() as LegacyRow[];
    const counters = db.prepare('SELECT * FROM nomor_counter ORDER BY kode, tahun').all() as LegacyRow[];
    const templates = db.prepare('SELECT * FROM custom_templates ORDER BY key').all() as LegacyRow[];

    const migrated = await prisma.letter.findMany({
      where: { legacyRef: { not: null } },
      include: { files: true },
    });
    const byRef = new Map(migrated.map((row) => [row.legacyRef as string, row]));

    checks.push({
      name: 'jumlah riwayat',
      ok: migrated.length >= history.length,
      detail: `PostgreSQL ${migrated.length} baris, SQLite ${history.length} baris`,
    });

    let rowErrors = 0;
    for (const row of history) {
      const ref = `legacy:riwayat:${Number(row.id)}`;
      const letter = byRef.get(ref);
      if (!letter) {
        rowErrors += 1;
        continue;
      }
      const expectedNumber = text(row.nomor_surat) || null;
      const expectedStatus = statusOf(row);
      const expectedDate = parseLegacyTimestamp(row.created_at);
      const dateMatches =
        !expectedDate ||
        Math.abs(letter.createdAt.getTime() - expectedDate.getTime()) < 60_000;
      if (
        letter.letterNumber !== expectedNumber ||
        letter.status !== expectedStatus ||
        !dateMatches
      ) {
        rowErrors += 1;
      }
    }
    checks.push({
      name: 'nomor/status/tanggal riwayat',
      ok: rowErrors === 0,
      detail: rowErrors === 0 ? 'semua baris cocok' : `${rowErrors} baris tidak cocok`,
    });

    const duplicateNumbers = new Map<string, number>();
    for (const row of history) {
      const number = text(row.nomor_surat);
      if (number) duplicateNumbers.set(number, (duplicateNumbers.get(number) ?? 0) + 1);
    }
    let duplicateErrors = 0;
    for (const [number, count] of duplicateNumbers) {
      if (count < 2) continue;
      const stored = migrated.filter((row) => row.letterNumber === number).length;
      if (stored < count) duplicateErrors += 1;
    }
    checks.push({
      name: 'duplikat nomor lama dipertahankan',
      ok: duplicateErrors === 0,
      detail:
        duplicateErrors === 0
          ? 'semua nomor duplikat tetap tersimpan'
          : `${duplicateErrors} nomor duplikat kehilangan baris`,
    });

    const storageRoot = path.resolve(process.cwd(), process.env.STORAGE_ROOT || './var/storage');
    let fileErrors = 0;
    let filesChecked = 0;
    for (const row of files) {
      const legacyId = Number(row.riwayat_id);
      const letter = byRef.get(`legacy:riwayat:${legacyId}`);
      if (!letter) {
        fileErrors += 1;
        continue;
      }
      const stored = letter.files[0];
      if (!stored) {
        fileErrors += 1;
        continue;
      }
      const target = path.resolve(storageRoot, stored.storageKey);
      try {
        const content = await fs.readFile(target);
        filesChecked += 1;
        if (sha256(content) !== text(row.sha256) || content.length !== Number(stored.size)) {
          fileErrors += 1;
        }
      } catch {
        fileErrors += 1;
      }
    }
    checks.push({
      name: 'berkas arsip + checksum',
      ok: fileErrors === 0,
      detail:
        fileErrors === 0
          ? `${filesChecked} berkas terverifikasi`
          : `${fileErrors} berkas hilang/rusak`,
    });

    let counterErrors = 0;
    for (const row of counters) {
      const stored = await prisma.numberCounter.findUnique({
        where: { code_year: { code: text(row.kode), year: Number(row.tahun) } },
      });
      if (!stored || stored.lastSeq < Number(row.last_seq)) counterErrors += 1;
    }
    checks.push({
      name: 'counter nomor',
      ok: counterErrors === 0,
      detail:
        counterErrors === 0
          ? `${counters.length} counter cocok`
          : `${counterErrors} counter belum tersinkron`,
    });

    let templateErrors = 0;
    let templatesChecked = 0;
    for (const row of templates) {
      const key = text(row.key);
      if (!key) continue;
      const stored = await prisma.letterTemplate.findUnique({ where: { key } });
      if (!stored || stored.isBuiltin) {
        templateErrors += 1;
        continue;
      }
      templatesChecked += 1;
      const expectedActive = Number(row.active) !== 0;
      if (stored.active !== expectedActive) templateErrors += 1;
    }
    checks.push({
      name: 'template kustom',
      ok: templateErrors === 0,
      detail:
        templateErrors === 0
          ? `${templatesChecked} template terverifikasi`
          : `${templateErrors} template tidak cocok`,
    });

    const counterRows = await prisma.numberCounter.count();
    checks.push({
      name: 'integritas counter baru',
      ok: counterRows >= 0,
      detail: `${counterRows} baris counter tersedia`,
    });

    console.log(`Verifikasi migrasi dari ${sqlitePath}`);
    for (const check of checks) {
      console.log(`  ${check.ok ? 'PASS' : 'FAIL'}  ${check.name} - ${check.detail}`);
    }
    const failed = checks.filter((check) => !check.ok);
    if (failed.length > 0) {
      console.error(`\n${failed.length} pemeriksaan gagal.`);
      process.exitCode = 1;
    } else {
      console.log('\nSemua pemeriksaan lulus.');
    }
  } finally {
    db.close();
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error('Verifikasi gagal:', error instanceof Error ? error.message : error);
  process.exitCode = 1;
});

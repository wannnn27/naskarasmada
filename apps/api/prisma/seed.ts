/**
 * Seed data sintetis untuk pengembangan.
 *
 * Sumber data HANYA berkas uji di `apps/api/prisma/fixtures/master`. Data asli
 * (`legacy-data/master`) tidak boleh dipakai untuk seed; script menolak
 * direktori tersebut kecuali `ALLOW_REAL_MASTER_SEED=1` diberikan secara sadar.
 *
 * Jalankan dari `apps/api`:
 *   npm run db:seed
 */
import { NestFactory } from '@nestjs/core';
import { promises as fs } from 'fs';
import path from 'path';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/database/prisma.service';
import { LetterTemplatesService } from '../src/modules/letter-templates/letter-templates.service';
import { AuthService } from '../src/modules/auth/auth.service';
import { normalizeText } from '../src/common/utils/date';

interface GuruFixture {
  nip: string;
  nama: string;
  jabatan: string;
  golongan?: string;
  ttl?: string;
  status_pegawai?: string;
  tmt_golongan?: string;
  kedudukan?: string;
}

interface MuridFixture {
  nis: string;
  nisn: string;
  nama: string;
  kelas: string;
  jk?: string;
  agama?: string;
  mapel_pilihan?: string;
}

interface KodeArsipFixture {
  kode: string;
  keterangan: string;
}

function fixtureDirectory(): string {
  const configured = normalizeText(process.env.SEED_FIXTURE_DIR);
  if (configured) return path.resolve(configured);
  return path.resolve(__dirname, 'fixtures/master');
}

function assertSyntheticDirectory(directory: string): void {
  const normalized = directory.replace(/\\/g, '/').toLowerCase();
  if (normalized.includes('/legacy-data/master') && process.env.ALLOW_REAL_MASTER_SEED !== '1') {
    throw new Error(
      'Seed ditolak: direktori berisi data master asli. Gunakan fixture sintetis di apps/api/prisma/fixtures/master, atau set ALLOW_REAL_MASTER_SEED=1 bila benar-benar disengaja.',
    );
  }
}

async function readJson<T>(file: string): Promise<T> {
  const content = await fs.readFile(file, 'utf8');
  return JSON.parse(content) as T;
}

async function ensureUser(
  prisma: PrismaService,
  username: string,
  role: 'ADMIN' | 'OPERATOR',
  passwordFromEnv: string | undefined,
): Promise<{ created: boolean; username: string }> {
  const existing = await prisma.user.findUnique({ where: { username } });
  if (existing) {
    console.log(`  - akun ${username} sudah ada (dilewati)`);
    return { created: false, username };
  }
  const password = passwordFromEnv?.trim();
  if (
    !password ||
    password.length < 12 ||
    password.length > 128 ||
    !/[a-zA-Z]/.test(password) ||
    !/\d/.test(password)
  ) {
    throw new Error('Isi SEED_' + role + '_PASSWORD dengan 12–128 karakter, huruf dan angka');
  }
  await prisma.user.create({
    data: {
      username,
      passwordHash: await AuthService.hashPassword(password),
      role,
      active: true,
      mustChangePassword: true,
    },
  });
  return { created: true, username };
}

async function main(): Promise<void> {
  const adminPassword = process.env.SEED_ADMIN_PASSWORD?.trim();
  if (adminPassword && adminPassword === process.env.SEED_OPERATOR_PASSWORD?.trim()) {
    throw new Error('Gunakan password seed yang berbeda untuk admin dan operator');
  }
  const directory = fixtureDirectory();
  assertSyntheticDirectory(directory);

  const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
  const prisma = app.get(PrismaService);
  const templates = app.get(LetterTemplatesService);

  try {
    console.log(`Seed data sintetis dari ${directory}`);

    const codes = await readJson<KodeArsipFixture[]>(path.join(directory, 'kode_arsip.json'));
    for (const code of codes) {
      const kode = normalizeText(code.kode);
      if (!kode) continue;
      await prisma.archiveCode.upsert({
        where: { kode },
        create: { kode, keterangan: normalizeText(code.keterangan) || 'Klasifikasi arsip' },
        update: { keterangan: normalizeText(code.keterangan) || 'Klasifikasi arsip' },
      });
    }
    console.log(`  - ${codes.length} kode klasifikasi arsip`);

    const sync = await templates.syncBuiltins(null);
    console.log(
      `  - template bawaan: ${sync.created.length} dibuat, ${sync.updated.length} diperbarui, ${sync.skipped.length} tidak berubah`,
    );

    const gurus = await readJson<GuruFixture[]>(path.join(directory, 'guru.json'));
    let employeeCount = 0;
    for (const guru of gurus) {
      const nip = normalizeText(guru.nip);
      if (!nip) continue;
      const data = {
        nama: normalizeText(guru.nama),
        jabatan: normalizeText(guru.jabatan) || 'Guru',
        golongan: normalizeText(guru.golongan) || null,
        ttl: normalizeText(guru.ttl) || null,
        statusPegawai: normalizeText(guru.status_pegawai) || null,
        tmtGolongan: normalizeText(guru.tmt_golongan) || null,
        kedudukan: normalizeText(guru.kedudukan) || null,
        active: true,
      };
      await prisma.employee.upsert({
        where: { nip },
        create: { nip, ...data },
        update: data,
      });
      employeeCount += 1;
    }
    console.log(`  - ${employeeCount} pegawai sintetis`);

    const murid = await readJson<MuridFixture[]>(path.join(directory, 'murid.json'));
    let studentCount = 0;
    for (const siswa of murid) {
      const nis = normalizeText(siswa.nis);
      const nisn = normalizeText(siswa.nisn);
      if (!nis || !nisn) continue;
      const data = {
        nisn,
        nama: normalizeText(siswa.nama),
        kelas: normalizeText(siswa.kelas) || '-',
        jenisKelamin: normalizeText(siswa.jk) || null,
        agama: normalizeText(siswa.agama) || null,
        mapelPilihan: normalizeText(siswa.mapel_pilihan) || null,
        active: true,
      };
      await prisma.student.upsert({
        where: { nis },
        create: { nis, ...data },
        update: data,
      });
      studentCount += 1;
    }
    console.log(`  - ${studentCount} siswa sintetis`);

    console.log('Akun staf:');
    const admin = await ensureUser(
      prisma,
      normalizeText(process.env.SEED_ADMIN_USERNAME) || 'admin',
      'ADMIN',
      process.env.SEED_ADMIN_PASSWORD,
    );
    const operator = await ensureUser(
      prisma,
      normalizeText(process.env.SEED_OPERATOR_USERNAME) || 'operator',
      'OPERATOR',
      process.env.SEED_OPERATOR_PASSWORD,
    );

    for (const [label, result] of [
      ['admin', admin],
      ['operator', operator],
    ] as const) {
      if (result.created) {
        console.log(`  - ${label}: ${result.username}`);
        console.log('    Wajib diganti saat login pertama.');
      }
    }

    console.log('Seed selesai. Semua data master di atas adalah fiktif untuk pengujian.');
  } finally {
    await app.close();
  }
}

main().catch((error: unknown) => {
  console.error('Seed gagal:', error instanceof Error ? error.message : error);
  process.exitCode = 1;
});

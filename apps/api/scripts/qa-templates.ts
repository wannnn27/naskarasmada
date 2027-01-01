/**
 * QA konversi template: kompilasi 13 template lama, render dengan data
 * sintetis, lalu periksa sisa tag dan hasil loop tabel.
 *
 * Jalankan: npm run qa:templates -w @esurat/api
 */
import { ConfigService } from '@nestjs/config';
import { AppConfigService } from '../src/config/app-config.service';
import type { Env } from '../src/config/env.validation';
import { documentPreview } from '../src/modules/letters/document-preview';
import { PdfService } from '../src/modules/letters/pdf.service';
import { promises as fs } from 'fs';
import path from 'path';
import Docxtemplater from 'docxtemplater';
import PizZip from 'pizzip';
import { BUILTIN_TEMPLATES } from '../src/modules/letter-templates/builtin-registry';
import { compileTemplate } from '../src/modules/letter-templates/template-converter';
import { inspectTemplate } from '../src/modules/letter-templates/template-inspector';

const PEOPLE = [
  {
    nama: 'Guru Contoh Satu',
    nip: '199001012015011001',
    jabatan: 'Guru Contoh',
    golongan: 'III/a',
    nis: '0001',
    nisn: '0000000001',
    kelas: 'X Contoh',
    index: 1,
  },
  {
    nama: 'Guru Contoh Dua',
    nip: '199001012015011002',
    jabatan: 'Guru Contoh',
    golongan: 'III/b',
    nis: '0002',
    nisn: '0000000002',
    kelas: 'X Contoh',
    index: 2,
  },
];

function extractText(buffer: Buffer): string {
  const zip = new PizZip(buffer);
  const xml = zip.files['word/document.xml'].asText();
  return xml
    .replace(/<w:tab\/>/g, '\t')
    .replace(/<\/w:p>/g, '\n')
    .replace(/<\/w:tc>/g, ' | ')
    .replace(/<\/w:tr>/g, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{2,}/g, '\n')
    .trim();
}

function buildContext(definition: (typeof BUILTIN_TEMPLATES)[number], withNip: boolean) {
  const context: Record<string, unknown> = {
    nomor_surat: '800.1.11/001/SMADA/2026',
    tanggal_surat: '15 Januari 2026',
    tanggal_surat_iso: '2026-01-15',
    kode_arsip: definition.defaultCode,
    nama: PEOPLE[0].nama,
    nip: PEOPLE[0].nip,
    jabatan: PEOPLE[0].jabatan,
    golongan: PEOPLE[0].golongan,
    nis: PEOPLE[0].nis,
    nisn: PEOPLE[0].nisn,
    kelas: PEOPLE[0].kelas,
    jk: 'Laki-Laki',
    agama: 'Islam',
    ttl: 'Wonosari, 1 Januari 1990',
    unit_kerja: 'SMA Negeri 2 Wonosari',
    nama_wali: 'Wali Contoh',
    people: PEOPLE,
    students: PEOPLE,
    penandatangan_nama: 'Kepala Sekolah Contoh',
    penandatangan_jabatan: 'Kepala Sekolah',
    penandatangan_id: withNip ? '197001012000031001' : '',
    penandatangan_id_label: 'NIP.',
    penandatangan: { nama: 'Kepala Sekolah Contoh' },
    nama_kepsek: 'Kepala Sekolah Contoh',
    nip_kepsek: '197001012000031001',
    nama_penandatangan: 'Kepala Sekolah Contoh',
    nip_penandatangan: '197001012000031001',
    jabatan_penandatangan: 'Kepala Sekolah',
    peran_penandatangan: 'Kepala Sekolah',
  };
  for (const field of definition.fields) {
    context[field.name] =
      field.type === 'date'
        ? '01 Februari 2026'
        : field.type === 'select'
          ? (field.options?.[0] ?? 'Pilihan')
          : (field.default ?? 'Contoh isi');
  }
  return context;
}

async function main(): Promise<void> {
  const outputDir = process.env.QA_OUTPUT;
  const pdf = new PdfService(new AppConfigService(new ConfigService<Env, true>()));
  const requirePdf = process.env.REQUIRE_PDF === '1';
  if (outputDir) await fs.mkdir(outputDir, { recursive: true });
  let failures = 0;
  for (const definition of BUILTIN_TEMPLATES) {
    const assetPath = path.resolve(__dirname, '..', 'assets', 'templates', definition.templateFile);
    const source = await fs.readFile(assetPath);
    const compiled = compileTemplate(source);
    const inspection = inspectTemplate(compiled.buffer);
    const problems: string[] = [];

    for (const withNip of [true, false]) {
      const zip = new PizZip(compiled.buffer);
      const doc = new Docxtemplater(zip, {
        paragraphLoop: true,
        linebreaks: true,
        delimiters: { start: '{{', end: '}}' },
        nullGetter: () => '',
      });
      doc.render(buildContext(definition, withNip));
      const output = doc
        .getZip()
        .generate({ type: 'nodebuffer', compression: 'DEFLATE' }) as Buffer;
      const text = extractText(output);
      const blocks = documentPreview(output);
      const visible = blocks.flatMap(block => {
        if (block.kind === 'image') return [];
        return block.kind === 'paragraph' ? [block.text] : block.rows.flat();
      }).join(' ');
      if (!visible.includes('800.1.11/001/SMADA/2026') || !visible.includes('15 Januari 2026'))
        problems.push('nomor atau tanggal hilang dari pratinjau');
      if (definition.personMode === 'MULTIPLE' && !visible.includes(PEOPLE[1].nama))
        problems.push('personel kedua hilang dari pratinjau');
      const name = definition.key + (withNip ? '-nip' : '-tanpa-nip');
      if (outputDir) await fs.writeFile(path.join(outputDir, name + '.docx'), output);
      if (requirePdf) {
        const bytes = await pdf.convert(output, definition.key);
        if (!bytes.subarray(-1024).includes('%%EOF')) problems.push('PDF terpotong');
        if (outputDir) await fs.writeFile(path.join(outputDir, name + '.pdf'), bytes);
      }

      if (text.includes('{{') || text.includes('{%')) problems.push('masih ada tag tersisa');
      if (definition.personMode === 'MULTIPLE') {
        const rows =
          new PizZip(output)
            .file('word/document.xml')!
            .asText()
            .match(/<w:tr\b[\s\S]*?<\/w:tr>/g) ?? [];
        if (rows.some((row) => !row.replace(/<[^>]+>/g, '').trim()))
          problems.push('baris tabel kosong setelah render');
        if (!text.includes(PEOPLE[0].nama)) problems.push('personel pertama tidak muncul');
        if (!text.includes(PEOPLE[1].nama))
          problems.push('personel kedua tidak muncul (loop baris gagal)');
      }
      if (definition.personMode !== 'NONE' && !text.includes(PEOPLE[0].nama)) {
        problems.push('nama personel tidak muncul');
      }
      const hasNipLine = text.includes('197001012000031001');
      if (withNip && !hasNipLine) problems.push('baris NIP penandatangan hilang saat NIP diisi');
      if (!withNip && hasNipLine) problems.push('baris NIP tetap tampil saat NIP kosong');
      if (!text.includes('15 Januari 2026')) problems.push('tanggal surat tidak muncul');
    }

    const status = problems.length === 0 ? 'OK  ' : 'FAIL';
    if (problems.length > 0) failures += 1;
    console.log(
      `${status} ${definition.key.padEnd(32)} vars=${inspection.variables.length} person=${inspection.personFields.length} loops=${inspection.loops.join(',') || '-'}`,
    );
    if (problems.length > 0) {
      for (const problem of problems) console.log(`     - ${problem}`);
    }
  }
  if (failures > 0) {
    console.error(`${failures} template gagal diverifikasi`);
    process.exitCode = 1;
  } else {
    console.log('Semua template lolos verifikasi render sintetis.');
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

import { BUILTIN_TEMPLATES } from '../../../../api/src/modules/letter-templates/builtin-registry';
import { todayIso } from '@/lib/format';
import type { LetterPayload, LetterPreview, LetterTemplate, PersonSearchResult } from '@/lib/types';

const examples: Record<string, string> = {
  acara: 'Pameran karya siswa',
  alamat_penerima: 'Wonosari',
  alamat_selama_cuti: 'Jl. Contoh 12',
  alamat_tujuan: 'Wonosari',
  barang_hilang: 'Kartu pelajar',
  dasar: 'Program tahunan sekolah',
  email_guru_pendamping: 'guru@example.com',
  guru_pendamping: 'Bima Contoh',
  hari: new Date(todayIso() + 'T12:00:00').toLocaleDateString('id-ID', { weekday: 'long' }),
  jenis_barang: 'Proposal kegiatan',
  jumlah_barang: '1 berkas',
  keperluan: 'Mengikuti pameran karya siswa',
  kontak_peserta: '080000000000',
  lama_cuti: '1 hari',
  latar_kegiatan: 'Pekan literasi sekolah',
  nama_ibu_kandung: 'Sari Contoh',
  nama_kegiatan: 'Pameran karya siswa',
  nama_wali: 'Dina Contoh',
  nip_guru_pendamping: '000000000000000000',
  nomor_rekening: '0000000000',
  penerima: 'Ketua Komite Sekolah',
  penyelenggara: 'Panitia Pekan Literasi',
  perihal: 'Undangan pameran karya siswa',
  telepon_guru_pendamping: '080000000000',
  tempat_kegiatan: 'Aula sekolah',
  tempat_tanggal_lahir: 'Wonosari, 10 Mei 2010',
  tujuan: 'Ketua Komite Sekolah',
  waktu: '09.00 WIB',
};

export function demoCatalog() {
  const items: LetterTemplate[] = BUILTIN_TEMPLATES.map((t) => ({
    ...t,
    id: t.key,
    isBuiltin: true,
    active: true,
    version: 1,
    versionId: t.key,
    versionCreatedAt: null,
    sourceFilename: null,
    maxPeople: t.maxPeople ?? null,
    fields: t.fields.map((f) => ({
      ...f,
      default:
        f.default ||
        f.options?.[0] ||
        (f.type === 'date' ? todayIso() : examples[f.name] || f.label + ' contoh'),
    })),
  }));
  return { items, publicGenerationEnabled: true };
}

export function demoPeople(category: string, query: string) {
  const teacher = category === 'guru';
  const names = teacher
    ? ['Bima Contoh', 'Rani Demo', 'Dewi Simulasi']
    : ['Alya Contoh', 'Raka Demo', 'Dimas Simulasi'];
  const items = names
    .map((name, index) => ({
      name,
      id: name,
      identifier: 'DEMO-' + (teacher ? 'G' : 'S') + (index + 1),
      detail: teacher ? 'Guru • Simulasi' : 'Kelas XI • Simulasi',
    }))
    .filter((p) => (p.name + ' ' + p.identifier).toLowerCase().includes(query.toLowerCase()));
  return { items };
}

const dateLabel = (iso: string) =>
  new Date(iso + 'T12:00:00').toLocaleDateString('id-ID', { dateStyle: 'long' });

export function demoSummary(
  t: LetterTemplate,
  body: LetterPayload,
  people: PersonSearchResult[],
): LetterPreview {
  return {
    templateKey: t.key,
    templateLabel: t.label,
    category: t.category,
    number: 'DEMO / 001',
    letterDate: body.tanggalSurat,
    letterDateDisplay: dateLabel(body.tanggalSurat),
    fields: t.fields.map((f) => {
      const value = body.fields[f.name] || '';
      return {
        name: f.name,
        label: f.label,
        value: f.type === 'date' && value ? dateLabel(value) : value,
      };
    }),
    recipients: people.map((p, i) => ({
      ...p,
      position: i + 1,
      kind: t.category === 'GURU' ? 'EMPLOYEE' : 'STUDENT',
    })),
    signer: {
      name:
        t.signer === 'PEMOHON'
          ? people[0]?.name || 'Pemohon Contoh'
          : t.signer === 'WALI'
            ? 'Dina Contoh'
            : 'Kepala Sekolah Contoh',
      nip: '',
      role: t.signer,
      jabatan: 'Simulasi',
    },
  };
}

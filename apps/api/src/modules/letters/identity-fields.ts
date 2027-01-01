const common = { nama: 'Nama lengkap' };
const employee = {
  ...common,
  nip: 'NIP',
  jabatan: 'Jabatan',
  golongan: 'Pangkat / golongan',
  ttl: 'Tempat, tanggal lahir',
  status_pegawai: 'Status pegawai',
  tmt_golongan: 'TMT golongan',
  kedudukan: 'Kedudukan',
};
const student = {
  ...common,
  nis: 'NIS',
  kelas: 'Kelas',
  nisn: 'NISN',
  jk: 'Jenis kelamin',
  agama: 'Agama',
  mapel_pilihan: 'Mata pelajaran pilihan',
};

export function identityFields(category: string, tags: string[]) {
  const labels = category === 'GURU' ? employee : student;
  return Object.entries(labels)
    .map(([name, label]) => ({
      name,
      label,
      required: ['nama', 'nip', 'nis', 'kelas', 'jabatan'].includes(name),
      maxLength: ['nip', 'nis', 'nisn'].includes(name) ? 24 : 200,
    }))
    .filter((field) => field.required || tags.includes(field.name));
}

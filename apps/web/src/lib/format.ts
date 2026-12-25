import type { Category, LetterStatus, PersonMode, Role, SignerType } from './types';

export function formatNumber(value: number): string {
  return new Intl.NumberFormat('id-ID').format(value);
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / 1024 ** index;
  return `${new Intl.NumberFormat('id-ID', {
    maximumFractionDigits: value >= 10 || index === 0 ? 0 : 1,
  }).format(value)} ${units[index]}`;
}

export function todayIso(): string {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Jakarta' }).format(new Date());
}

export function categoryLabel(category: Category): string {
  return category === 'GURU'
    ? 'Guru & Staf'
    : category === 'MURID'
      ? 'Siswa / Murid'
      : 'Umum / Eksternal';
}

export function statusLabel(status: LetterStatus): string {
  const labels: Record<LetterStatus, string> = {
    RENDERING: 'Diproses',
    GENERATED: 'Terbit',
    FAILED: 'Gagal',
    CANCELLED: 'Dibatalkan',
  };
  return labels[status];
}

export function roleLabel(role: Role | 'PUBLIC'): string {
  if (role === 'ADMIN') return 'Administrator';
  if (role === 'OPERATOR') return 'Operator TU';
  return 'Publik';
}

export function signerLabel(signer: SignerType): string {
  return signer === 'KEPSEK'
    ? 'Kepala Sekolah'
    : signer === 'PEMOHON'
      ? 'Pemohon'
      : 'Orang Tua / Wali';
}

export function personModeLabel(mode: PersonMode): string {
  return mode === 'NONE'
    ? 'Tanpa personel'
    : mode === 'SINGLE'
      ? 'Satu personel'
      : 'Banyak personel';
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('');
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return '-';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '-';
  return new Intl.DateTimeFormat('id-ID', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Jakarta',
  }).format(date);
}

export function formatDateOnly(value: string | null | undefined): string {
  if (!value) return '-';
  const date = new Date(`${value.slice(0, 10)}T00:00:00+07:00`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('id-ID', {
    dateStyle: 'long',
    timeZone: 'Asia/Jakarta',
  }).format(date);
}

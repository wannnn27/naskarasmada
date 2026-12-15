const WIB_DATE_FORMATTER = new Intl.DateTimeFormat('id-ID', {
  timeZone: 'Asia/Jakarta',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

const WIB_TIMESTAMP_FORMATTER = new Intl.DateTimeFormat('id-ID', {
  timeZone: 'Asia/Jakarta',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

const MONTHS_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function normalizeText(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value).normalize('NFKC').trim();
}

export function isValidIsoDate(value: string): boolean {
  if (!ISO_DATE_RE.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

export function parseIsoDate(value: string): Date {
  if (!isValidIsoDate(value)) {
    throw new Error('Format tanggal harus YYYY-MM-DD yang valid');
  }
  return new Date(`${value}T00:00:00.000Z`);
}

export function formatIndonesianDate(value: string | Date): string {
  const date = typeof value === 'string' ? parseIsoDate(value) : value;
  const day = date.getUTCDate();
  const month = MONTHS_ID[date.getUTCMonth()];
  return `${day} ${month} ${date.getUTCFullYear()}`;
}

export function formatWibTimestamp(value: Date | string | null | undefined): string {
  if (!value) return '-';
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return '-';
  return WIB_TIMESTAMP_FORMATTER.format(date);
}

export function formatIndonesianDateFromWib(value: Date | string | null | undefined): string {
  if (!value) return '-';
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return '-';
  return WIB_DATE_FORMATTER.format(date);
}

/**
 * Batas awal/akhir hari WIB (UTC+7) untuk filter tanggal inklusif.
 */
export function wibDayRange(startIso: string, endIso: string): { start: Date; end: Date } {
  if (!isValidIsoDate(startIso) || !isValidIsoDate(endIso)) {
    throw new Error('Rentang tanggal tidak valid');
  }
  const start = new Date(`${startIso}T00:00:00.000+07:00`);
  const end = new Date(`${endIso}T00:00:00.000+07:00`);
  end.setUTCDate(end.getUTCDate() + 1);
  return { start, end };
}

export function dateOnlyToIso(value: Date): string {
  return value.toISOString().slice(0, 10);
}

export function parseLegacyTimestamp(value: unknown): Date | null {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  const text = normalizeText(value);
  if (!text) return null;
  const dmy = /^(\d{2})-(\d{2})-(\d{4})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(text);
  if (dmy) {
    const [, day, month, year, hour = '0', minute = '0', second = '0'] = dmy;
    return new Date(
      `${year}-${month}-${day}T${hour.padStart(2, '0')}:${minute.padStart(2, '0')}:${second.padStart(2, '0')}+07:00`,
    );
  }
  const parsed = new Date(text);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

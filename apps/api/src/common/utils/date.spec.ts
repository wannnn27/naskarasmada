import {
  dateOnlyToIso,
  formatIndonesianDate,
  formatWibTimestamp,
  isValidIsoDate,
  normalizeText,
  parseIsoDate,
  parseLegacyTimestamp,
  wibDayRange,
} from './date';

describe('date utils', () => {
  it('memvalidasi tanggal ISO dengan benar termasuk tahun kabisat', () => {
    expect(isValidIsoDate('2026-02-28')).toBe(true);
    expect(isValidIsoDate('2024-02-29')).toBe(true);
    expect(isValidIsoDate('2026-02-29')).toBe(false);
    expect(isValidIsoDate('2026-13-01')).toBe(false);
    expect(isValidIsoDate('2026-2-3')).toBe(false);
  });

  it('memformat tanggal Indonesia dari tanggal ISO', () => {
    expect(formatIndonesianDate('2026-08-17')).toBe('17 Agustus 2026');
    expect(formatIndonesianDate(parseIsoDate('2026-01-05'))).toBe('5 Januari 2026');
  });

  it('menolak parse tanggal tidak valid', () => {
    expect(() => parseIsoDate('2026-02-30')).toThrow();
  });

  it('menghitung rentang hari WIB inklusif', () => {
    const { start, end } = wibDayRange('2026-02-03', '2026-02-03');
    expect(start.toISOString()).toBe('2026-02-02T17:00:00.000Z');
    expect(end.toISOString()).toBe('2026-02-03T17:00:00.000Z');
    expect(() => wibDayRange('2026-02-03', 'x')).toThrow();
  });

  it('memformat timestamp WIB dan mengembalikan strip untuk nilai kosong', () => {
    expect(formatWibTimestamp('2026-02-03T17:30:00.000Z')).toBe('04/02/2026, 00.30');
    expect(formatWibTimestamp(null)).toBe('-');
    expect(formatWibTimestamp('invalid')).toBe('-');
  });

  it('membaca timestamp legacy format DD-MM-YYYY HH:mm', () => {
    const parsed = parseLegacyTimestamp('17-08-2026 09:15');
    expect(parsed?.toISOString()).toBe('2026-08-17T02:15:00.000Z');
    expect(dateOnlyToIso(parsed as Date)).toBe('2026-08-17');
    expect(parseLegacyTimestamp('')).toBeNull();
    expect(parseLegacyTimestamp('bukan tanggal')).toBeNull();
  });

  it('menormalkan teks NFKC dan memangkas spasi', () => {
    expect(normalizeText('  ﬁle  ')).toBe('file');
    expect(normalizeText(null)).toBe('');
  });
});

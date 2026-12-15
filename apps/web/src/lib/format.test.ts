import { describe, expect, it } from 'vitest';
import {
  categoryLabel,
  formatBytes,
  formatDateOnly,
  formatDateTime,
  initials,
  personModeLabel,
  roleLabel,
  signerLabel,
  statusLabel,
} from './format';

describe('format helpers', () => {
  it('memetakan label status surat', () => {
    expect(statusLabel('GENERATED')).toBe('Terbit');
    expect(statusLabel('RENDERING')).toBe('Diproses');
    expect(statusLabel('FAILED')).toBe('Gagal');
    expect(statusLabel('CANCELLED')).toBe('Dibatalkan');
  });

  it('memetakan label kategori, peran, penandatangan, dan mode personel', () => {
    expect(categoryLabel('GURU')).toBe('Guru & Staf');
    expect(categoryLabel('MURID')).toBe('Siswa / Murid');
    expect(categoryLabel('UMUM')).toBe('Umum / Eksternal');
    expect(roleLabel('ADMIN')).toBe('Administrator');
    expect(roleLabel('OPERATOR')).toBe('Operator TU');
    expect(roleLabel('PUBLIC')).toBe('Publik');
    expect(signerLabel('KEPSEK')).toBe('Kepala Sekolah');
    expect(signerLabel('PEMOHON')).toBe('Pemohon');
    expect(signerLabel('WALI')).toBe('Orang Tua / Wali');
    expect(personModeLabel('NONE')).toBe('Tanpa personel');
    expect(personModeLabel('SINGLE')).toBe('Satu personel');
    expect(personModeLabel('MULTIPLE')).toBe('Banyak personel');
  });

  it('memformat ukuran berkas', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(-5)).toBe('0 B');
    expect(formatBytes(1024)).toBe('1 KB');
    expect(formatBytes(1024 * 1024 * 2.5).replace(/\s/g, ' ')).toContain('MB');
  });

  it('memformat tanggal Indonesia dan mengembalikan strip untuk nilai kosong', () => {
    expect(formatDateOnly('2026-02-03')).toContain('2026');
    expect(formatDateOnly(null)).toBe('-');
    expect(formatDateTime(null)).toBe('-');
    expect(formatDateTime('bukan-tanggal')).toBe('-');
  });

  it('mengambil inisial maksimal dua kata', () => {
    expect(initials('Budi Santoso Wijaya')).toBe('BS');
    expect(initials('siti')).toBe('S');
  });
});

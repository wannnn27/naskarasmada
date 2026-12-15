import { describe, expect, it } from 'vitest';
import { parseFilename } from './api';

describe('parseFilename', () => {
  it('membaca filename* UTF-8 dari Content-Disposition', () => {
    const header =
      "attachment; filename=\"surat_.docx\"; filename*=UTF-8''surat%20%E2%80%93%20SMADA.docx";
    expect(parseFilename(header, 'fallback.docx')).toBe('surat – SMADA.docx');
  });

  it('membaca filename biasa', () => {
    expect(parseFilename('attachment; filename="surat-000.docx"', 'fallback.docx')).toBe(
      'surat-000.docx',
    );
  });

  it('memakai fallback saat header kosong atau tidak valid', () => {
    expect(parseFilename(null, 'fallback.docx')).toBe('fallback.docx');
    expect(parseFilename("attachment; filename*=UTF-8''%E0%A4%A", 'fallback.docx')).toBe(
      'fallback.docx',
    );
  });
});

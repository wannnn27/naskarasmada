import {
  csvCell,
  escapeHtml,
  maskIdentifier,
  maskName,
  sanitizeFilename,
  validateSafeText,
} from './text';

describe('text utils', () => {
  it('menolak tag HTML/XML, karakter kontrol, dan teks melebihi batas', () => {
    expect(validateSafeText('<script>', { maxLength: 100 })).toContain('HTML');
    expect(validateSafeText('baris\u0001baru', { maxLength: 100 })).toContain('kontrol');
    expect(validateSafeText('a'.repeat(11), { maxLength: 10 })).toContain('maksimal 10');
    expect(validateSafeText('', { maxLength: 10 })).toBe('wajib diisi');
    expect(validateSafeText('', { maxLength: 10, allowEmpty: true })).toBeNull();
    expect(validateSafeText('Surat keterangan\nbaris dua', { maxLength: 100 })).toBeNull();
  });

  it('menyamarkan identifier dan nama', () => {
    expect(maskIdentifier('123456789012345678')).toBe('***5678');
    expect(maskIdentifier('abc')).toBe('***');
    expect(maskIdentifier(null)).toBe('');
    expect(maskName('Budi Santoso')).toBe('B*** S******');
  });

  it('membersihkan nama berkas untuk header unduhan', () => {
    expect(sanitizeFilename('surat: a/b\\c?.docx')).toBe('surat- a-b-c-.docx');
    expect(sanitizeFilename('...')).toBe('dokumen');
    expect(sanitizeFilename('a'.repeat(300)).length).toBe(180);
  });

  it('mencegah formula injection pada sel CSV', () => {
    expect(csvCell('=SUM(A1)')).toBe("'=SUM(A1)");
    expect(csvCell('+cmd')).toBe("'+cmd");
    expect(csvCell('@x')).toBe("'@x");
    expect(csvCell('aman')).toBe('aman');
    expect(csvCell(null)).toBe('');
  });

  it('meng-escape HTML', () => {
    expect(escapeHtml(`<a href="x">'&`)).toBe('&lt;a href=&quot;x&quot;&gt;&#39;&amp;');
  });
});

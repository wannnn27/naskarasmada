import { describe, expect, it, vi } from 'vitest';
import { parseFilename, request, downloadAndSave, errorMessage, ApiError } from './api';

describe('parseFilename', () => {
  it('membaca filename* UTF-8 dari Content-Disposition', () => {
    const header =
      'attachment; filename="surat_.docx"; filename*=UTF-8\'\'surat%20%E2%80%93%20SMADA.docx';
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

it('memberi tahu sesi saat API dan unduhan menolak akses', async () => {
  const expired = vi.fn();
  window.addEventListener('sipena:unauthorized', expired);
  vi.stubGlobal('fetch', async () => new Response('{}', { status: 401 }));
  try {
    await expect(request('/letters/history')).rejects.toMatchObject({ status: 401 });
    await expect(downloadAndSave('/letters/1/download', 'file.docx')).rejects.toMatchObject({
      status: 401,
    });
    expect(expired).toHaveBeenCalledTimes(2);
  } finally {
    window.removeEventListener('sipena:unauthorized', expired);
    vi.unstubAllGlobals();
  }
});

it('hanya menampilkan pesan kesalahan API yang ditujukan untuk pengguna', () => {
  expect(errorMessage(new Error('internal-message'))).not.toContain('internal-message');
  expect(errorMessage(new ApiError(400, 'Data tidak valid'))).toBe('Data tidak valid');
});

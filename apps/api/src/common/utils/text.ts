import { normalizeText } from './date';

export interface SafeTextOptions {
  maxLength: number;
  allowEmpty?: boolean;
}

/**
 * Validasi teks bebas sebelum disimpan/dirender ke DOCX/HTML.
 * Menolak tag HTML/XML dan karakter kontrol agar tidak menjadi vektor injeksi.
 */
export function validateSafeText(value: unknown, options: SafeTextOptions): string | null {
  const text = normalizeText(value);
  if (!text) {
    return options.allowEmpty ? null : 'wajib diisi';
  }
  if (text.length > options.maxLength) {
    return `maksimal ${options.maxLength} karakter`;
  }
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0;
    if ((code < 32 && !['\r', '\n', '\t'].includes(char)) || code === 127) {
      return 'mengandung karakter kontrol yang tidak diizinkan';
    }
  }
  if (text.includes('<') || text.includes('>')) {
    return 'tidak boleh mengandung tag HTML/XML';
  }
  return null;
}

export function maskIdentifier(value: string | null | undefined): string {
  const text = normalizeText(value);
  if (!text) return '';
  if (text.length <= 4) return '***';
  return `***${text.slice(-4)}`;
}

export function maskName(value: string | null | undefined): string {
  const text = normalizeText(value);
  if (!text) return '';
  return text
    .split(/\s+/)
    .map((part) => (part.length <= 1 ? part : `${part[0]}${'*'.repeat(Math.min(part.length - 1, 6))}`))
    .join(' ');
}

export function sanitizeFilename(value: string, fallback = 'dokumen'): string {
  const normalized = normalizeText(value)
    .replace(/[\\/:*?"<>|\r\n\t]/g, '-')
    .replace(/\.{2,}/g, '.')
    .replace(/^[.\s-]+|[.\s-]+$/g, '')
    .slice(0, 180);
  return normalized || fallback;
}

export function csvCell(value: unknown): string {
  const text = value === null || value === undefined ? '' : String(value);
  if (/^[\t\r\n ]*[=+\-@]/.test(text) || /^[\t\r\n]/.test(text)) {
    return `'${text}`;
  }
  return text;
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

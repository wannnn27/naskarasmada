import type { Request } from 'express';
import { sanitizeFilename } from '../utils/text';

export function contentDisposition(filename: string): string {
  const clean = Buffer.from(sanitizeFilename(filename)).toString('utf8');
  const ascii = clean.replace(/[^\x20-\x7E]/g, '_');
  const encoded = encodeURIComponent(clean).replace(
    /['()*]/g,
    (char) => '%' + char.charCodeAt(0).toString(16).toUpperCase(),
  );
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}

export function requestMeta(request: Request) {
  return {
    ip: request.ip || request.socket.remoteAddress || 'unknown',
    userAgent: (request.headers['user-agent'] ?? '').slice(0, 300),
  };
}

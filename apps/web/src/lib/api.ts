import type { GeneratedLetter } from './types';

export const API_BASE = (import.meta.env.VITE_API_URL ?? '/api').replace(/\/+$/, '');

export class ApiError extends Error {
  readonly status: number;
  readonly details: Record<string, string>;

  constructor(status: number, message: string, details: Record<string, string> = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
  }
}

interface ErrorBody {
  statusCode?: number;
  error?: string;
  message?: string | string[];
  details?: Record<string, unknown>;
}

let csrfToken: string | null = null;
let csrfPromise: Promise<string> | null = null;

export function setSessionCsrf(value: string | null) {
  csrfToken = value;
}

async function toApiError(response: Response): Promise<ApiError> {
  if (response.status === 401 && !response.url.endsWith('/auth/login')) {
    csrfToken = null;
    window.dispatchEvent(new Event('sipena:unauthorized'));
  }
  let message = `Permintaan gagal (${response.status})`;
  const details: Record<string, string> = {};
  try {
    const body = (await response.json()) as ErrorBody;
    if (typeof body.message === 'string' && body.message.trim()) {
      message = body.message;
    } else if (Array.isArray(body.message) && body.message.length > 0) {
      message = body.message.join(', ');
    } else if (typeof body.error === 'string' && body.error.trim()) {
      message = body.error;
    }
    if (body.details && typeof body.details === 'object') {
      for (const [key, value] of Object.entries(body.details)) {
        details[key] = String(value);
      }
    }
  } catch {
    /* respons bukan JSON */
  }
  return new ApiError(response.status, message, details);
}

export async function ensureCsrf(force = false): Promise<string> {
  if (!force && csrfToken) return csrfToken;
  if (!csrfPromise) {
    csrfPromise = fetch(`${API_BASE}/auth/csrf`, {
      credentials: 'include',
      headers: { Accept: 'application/json' },
    })
      .then(async (response) => {
        if (!response.ok) throw await toApiError(response);
        const data = (await response.json()) as { csrfToken: string };
        csrfToken = data.csrfToken;
        return csrfToken;
      })
      .finally(() => {
        csrfPromise = null;
      });
  }
  return csrfPromise;
}

function isCsrfFailure(error: ApiError): boolean {
  return error.status === 403 && /csrf/i.test(error.message);
}

interface RequestOptions {
  method?: string;
  body?: unknown;
  signal?: AbortSignal;
  headers?: Record<string, string>;
}

export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const method = (options.method ?? 'GET').toUpperCase();
  const mutating = !['GET', 'HEAD', 'OPTIONS'].includes(method);

  const send = async (): Promise<Response> => {
    const headers: Record<string, string> = {
      Accept: 'application/json',
      ...options.headers,
    };
    let body: BodyInit | undefined;
    if (options.body instanceof FormData) {
      body = options.body;
    } else if (options.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(options.body);
    }
    if (mutating) headers['X-CSRF-Token'] = await ensureCsrf();
    return fetch(`${API_BASE}${path}`, {
      method,
      headers,
      body,
      credentials: 'include',
      signal: options.signal,
    });
  };

  let response = await send();
  if (mutating && response.status === 403) {
    const error = await toApiError(response.clone());
    if (isCsrfFailure(error)) {
      await ensureCsrf(true);
      response = await send();
    } else {
      throw error;
    }
  }
  if (!response.ok) throw await toApiError(response);
  if (response.status === 204) return undefined as T;
  const text = await response.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

export function parseFilename(disposition: string | null, fallback: string): string {
  if (!disposition) return fallback;
  const encoded = /filename\*=UTF-8''([^;]+)/i.exec(disposition);
  if (encoded?.[1]) {
    try {
      return decodeURIComponent(encoded[1]);
    } catch {
      /* fallthrough */
    }
  }
  const plain = /filename="?([^";]+)"?/i.exec(disposition);
  return plain?.[1]?.trim() || fallback;
}

export function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export async function downloadFile(
  path: string,
  fallbackName = 'dokumen',
): Promise<{ blob: Blob; filename: string }> {
  const response = await fetch(`${API_BASE}${path}`, {
    credentials: 'include',
    headers: { Accept: '*/*' },
  });
  if (!response.ok) throw await toApiError(response);
  return {
    blob: await response.blob(),
    filename: parseFilename(response.headers.get('Content-Disposition'), fallbackName),
  };
}

export async function downloadAndSave(path: string, fallbackName = 'dokumen'): Promise<void> {
  const { blob, filename } = await downloadFile(path, fallbackName);
  saveBlob(blob, filename);
}

export type GenerateResult = GeneratedLetter;

export async function generateLetter(body: unknown): Promise<GenerateResult> {
  const send = async (): Promise<Response> =>
    fetch(`${API_BASE}/letters/generate`, {
      method: 'POST',
      credentials: 'include',
      headers: {
        Accept: '*/*',
        'Content-Type': 'application/json',
        'X-CSRF-Token': await ensureCsrf(),
      },
      body: JSON.stringify(body),
    });

  let response = await send();
  if (response.status === 403) {
    const error = await toApiError(response.clone());
    if (isCsrfFailure(error)) {
      await ensureCsrf(true);
      response = await send();
    } else {
      throw error;
    }
  }
  if (!response.ok) throw await toApiError(response);

  return {
    blob: await response.blob(),
    filename: parseFilename(response.headers.get('Content-Disposition'), 'surat.docx'),
    receipt: response.headers.get('X-Download-Receipt') ?? '',
    letterNumber: response.headers.get('X-Letter-Number') ?? '',
    letterId: response.headers.get('X-Letter-Id') ?? '',
  };
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof TypeError) return 'Permintaan gagal. Periksa koneksi lalu coba lagi.';
  return 'Terjadi kesalahan yang tidak terduga';
}

export function fieldErrors(error: unknown): Record<string, string> {
  return error instanceof ApiError ? error.details : {};
}

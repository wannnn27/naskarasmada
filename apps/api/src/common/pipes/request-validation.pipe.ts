import { ArgumentMetadata, BadRequestException, Injectable, ValidationPipe } from '@nestjs/common';
import { AppConfigService } from '../../config/app-config.service';
import { validateSafeText } from '../utils/text';

const ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/;
const PARAMETERS = new Map([
  ['id', ID],
  ['letterId', ID],
  ['versionId', ID],
  ['nip', /^\d{18}$/],
  ['value', /^\d{1,20}$/], // students/by-nis/:value
  ['kode', /^(?=.{1,40}$)\d+(?:\.\d+)*$/],
  ['format', /^(docx|pdf)$/],
]);

function isRecord(input: unknown): input is Record<string, unknown> {
  return input !== null && typeof input === 'object' && !Array.isArray(input);
}

function validKey(key: string): boolean {
  return /^[a-zA-Z][a-zA-Z0-9_]{0,49}$/.test(key) && !Object.hasOwn(Object.prototype, key);
}

// Verifikasi bentuk sebelum class-transformer memproses objek dari JSON dan multipart.
function validateShape(input: unknown, isQuery: boolean, maxQueryLength: number): void {
  if (!isRecord(input)) throw new BadRequestException('Objek input tidak valid');
  for (const [key, value] of Object.entries(input)) {
    if (!validKey(key) || value === null) throw new BadRequestException('Properti tidak valid');
    if (!isQuery && key === 'fields') {
      if (
        !isRecord(value) ||
        Object.keys(value).length > 30 ||
        Object.entries(value).some(([name, item]) => !validKey(name) || typeof item !== 'string')
      ) {
        throw new BadRequestException('Field surat harus berupa pasangan nama dan teks');
      }
    } else if (!isQuery && key === 'manualPeople') {
      if (
        !Array.isArray(value) ||
        value.length > 100 ||
        value.some(
          (row) =>
            !isRecord(row) ||
            Object.keys(row).length > 10 ||
            Object.entries(row).some(
              ([name, item]) => !validKey(name) || typeof item !== 'string' || item.length > 200,
            ),
        )
      )
        throw new BadRequestException('Isian identitas tidak valid');
    } else if (!isQuery && key === 'personIds') {
      if (
        !Array.isArray(value) ||
        value.length > 100 ||
        value.some((id) => typeof id !== 'string')
      ) {
        throw new BadRequestException('Daftar personel tidak valid');
      }
    } else if (typeof value === 'object') {
      throw new BadRequestException('Nilai tunggal diperlukan');
    } else if (typeof value === 'string' && !/password$/i.test(key)) {
      const maxLength = isQuery && key === 'q' ? maxQueryLength : 4000;
      if (value.length > maxLength || validateSafeText(value, { maxLength, allowEmpty: true })) {
        throw new BadRequestException('Teks input tidak valid atau terlalu panjang');
      }
    }
  }
}

@Injectable()
export class RequestValidationPipe extends ValidationPipe {
  constructor(private readonly config: AppConfigService) {
    super({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: false },
      validationError: { target: false, value: false },
    });
  }

  override async transform(value: unknown, metadata: ArgumentMetadata) {
    if (metadata.type === 'param' && metadata.data) {
      const pattern = PARAMETERS.get(metadata.data);
      if (pattern && (typeof value !== 'string' || !pattern.test(value))) {
        throw new BadRequestException('Parameter URL tidak valid');
      }
    } else if (metadata.type === 'body' || metadata.type === 'query') {
      validateShape(value, metadata.type === 'query', this.config.maxQueryLength);
    }
    return super.transform(value, metadata);
  }
}

import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination.dto';

export const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
export const ARCHIVE_CODE_PATTERN = /^\d+(?:\.\d+)*$/;
export const CUSTOM_NUMBER_PATTERN = /^[A-Za-z0-9][A-Za-z0-9./ _-]{2,99}$/;
export const REQUEST_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{7,63}$/;
export const PERSON_ID_PATTERN = /^\d{1,24}$/;

export class GenerateLetterDto {
  @IsString()
  @Matches(/^[a-z][a-z0-9_]{2,49}$/, { message: 'jenis surat tidak valid' })
  templateKey!: string;

  @IsString()
  @Matches(ISO_DATE_PATTERN, { message: 'gunakan format tanggal YYYY-MM-DD yang valid' })
  tanggalSurat!: string;

  @IsOptional()
  @Matches(ARCHIVE_CODE_PATTERN, { message: 'kode klasifikasi tidak valid' })
  kodeArsip?: string;

  @IsOptional()
  @Matches(CUSTOM_NUMBER_PATTERN, {
    message: 'gunakan 3-100 karakter berupa huruf, angka, spasi, titik, garis, atau slash',
  })
  nomorSuratCustom?: string;

  @IsOptional()
  @Matches(REQUEST_ID_PATTERN, { message: 'requestId harus 8-64 karakter aman' })
  requestId?: string;

  @IsOptional()
  @Matches(PERSON_ID_PATTERN, { message: 'identifier personel harus berupa angka' })
  personId?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @IsString({ each: true })
  @Matches(PERSON_ID_PATTERN, {
    each: true,
    message: 'setiap identifier personel harus berupa angka',
  })
  personIds?: string[];

  @IsObject()
  fields: Record<string, unknown> = {};

  @IsOptional()
  @IsIn(['docx', 'pdf'])
  output: 'docx' | 'pdf' = 'docx';
}

export class PreviewLetterDto {
  @IsString()
  @Matches(/^[a-z][a-z0-9_]{2,49}$/)
  templateKey!: string;

  @IsString()
  @Matches(ISO_DATE_PATTERN, { message: 'gunakan format tanggal YYYY-MM-DD yang valid' })
  tanggalSurat!: string;

  @IsOptional() @Matches(ARCHIVE_CODE_PATTERN) kodeArsip?: string;
  @IsOptional() @Matches(CUSTOM_NUMBER_PATTERN) nomorSuratCustom?: string;
  @IsOptional() @Matches(PERSON_ID_PATTERN) personId?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @IsString({ each: true })
  @Matches(PERSON_ID_PATTERN, { each: true })
  personIds?: string[];

  @IsObject()
  fields: Record<string, unknown> = {};
}

export class LetterHistoryQueryDto extends PaginationQueryDto {
  @IsOptional() @IsString() @MaxLength(100) q?: string;

  @IsOptional()
  @IsIn(['RENDERING', 'GENERATED', 'FAILED', 'CANCELLED'])
  status?: 'RENDERING' | 'GENERATED' | 'FAILED' | 'CANCELLED';

  @IsOptional()
  @Matches(/^[a-z][a-z0-9_]{2,49}$/)
  jenis?: string;

  @IsOptional() @IsString() @Matches(/^[A-Za-z0-9][A-Za-z0-9._-]{2,79}$/) operator?: string;

  @IsOptional()
  @IsIn(['GURU', 'MURID', 'UMUM'])
  category?: 'GURU' | 'MURID' | 'UMUM';

  @IsOptional() @Matches(ISO_DATE_PATTERN) start?: string;
  @IsOptional() @Matches(ISO_DATE_PATTERN) end?: string;

  @IsOptional()
  @Type(() => String)
  @IsIn(['asc', 'desc'])
  order: 'asc' | 'desc' = 'desc';
}

export class CancelLetterDto {
  @IsString()
  @MinLength(5, { message: 'alasan pembatalan minimal 5 karakter' })
  @MaxLength(300)
  reason!: string;
}

export class PublicSearchQueryDto {
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  q!: string;

  @IsIn(['guru', 'murid'])
  kategori!: 'guru' | 'murid';

  @IsOptional()
  @Type(() => Number)
  @IsIn([5, 10, 15, 20])
  limit: number = 15;
}

export class ArchiveDownloadQueryDto {
  @IsOptional()
  @IsIn(['docx', 'pdf'])
  format?: 'docx' | 'pdf';
}

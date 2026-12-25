import { ToBoolean, ToInteger } from '../../../common/dto/transforms';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class CreateLetterTemplateDto {
  @IsString()
  @Matches(/^[a-z][a-z0-9_]{2,49}$/, {
    message: 'key harus 3-50 karakter huruf kecil, angka, atau underscore',
  })
  key!: string;

  @IsString() @MinLength(3) @MaxLength(120) label!: string;
  @IsString() @MinLength(3) @MaxLength(300) description!: string;

  @IsIn(['GURU', 'MURID', 'UMUM'])
  category!: 'GURU' | 'MURID' | 'UMUM';

  @IsIn(['KEPSEK', 'PEMOHON', 'WALI'])
  signer!: 'KEPSEK' | 'PEMOHON' | 'WALI';

  @IsIn(['NONE', 'SINGLE', 'MULTIPLE'])
  personMode!: 'NONE' | 'SINGLE' | 'MULTIPLE';

  @IsOptional()
  @ToInteger()
  @IsInt()
  @Min(2)
  @Max(100)
  maxPeople?: number;

  @Matches(/^\d+(?:\.\d+)*$/) @MaxLength(40) defaultCode!: string;

  @IsOptional() @IsString() @MaxLength(40) icon?: string;
  @IsOptional() @IsString() @MaxLength(40) badge?: string;
}

export class UpdateLetterTemplateDto {
  @IsOptional() @IsString() @MinLength(3) @MaxLength(120) label?: string;
  @IsOptional() @IsString() @MinLength(3) @MaxLength(300) description?: string;
  @IsOptional() @Matches(/^\d+(?:\.\d+)*$/) @MaxLength(40) defaultCode?: string;
  @IsOptional() @IsString() @MaxLength(40) icon?: string;
  @IsOptional() @IsString() @MaxLength(40) badge?: string;

  @IsOptional()
  @ToBoolean()
  @IsBoolean()
  active?: boolean;
}

export class LetterTemplateQueryDto {
  @IsOptional()
  @ToBoolean()
  @IsBoolean()
  includeInactive?: boolean;

  @IsOptional()
  @IsIn(['GURU', 'MURID', 'UMUM'])
  category?: 'GURU' | 'MURID' | 'UMUM';
}

export class TemplateDownloadQueryDto {
  @IsOptional()
  @IsIn(['source', 'compiled'])
  kind?: 'source' | 'compiled';
}

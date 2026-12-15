import { Transform, Type } from 'class-transformer';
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

const booleanTransform = ({ value }: { value: unknown }) => {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value === 'boolean') return value;
  return ['1', 'true', 'yes'].includes(String(value).toLowerCase());
};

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
  @Type(() => Number)
  @IsInt()
  @Min(2)
  @Max(100)
  maxPeople?: number;

  @IsString() @MaxLength(40) defaultCode!: string;

  @IsOptional() @IsString() @MaxLength(40) icon?: string;
  @IsOptional() @IsString() @MaxLength(40) badge?: string;
}

export class UpdateLetterTemplateDto {
  @IsOptional() @IsString() @MinLength(3) @MaxLength(120) label?: string;
  @IsOptional() @IsString() @MinLength(3) @MaxLength(300) description?: string;
  @IsOptional() @IsString() @MaxLength(40) defaultCode?: string;
  @IsOptional() @IsString() @MaxLength(40) icon?: string;
  @IsOptional() @IsString() @MaxLength(40) badge?: string;

  @IsOptional()
  @Transform(booleanTransform)
  @IsBoolean()
  active?: boolean;
}

export class LetterTemplateQueryDto {
  @IsOptional()
  @Transform(booleanTransform)
  @IsBoolean()
  includeInactive?: boolean;

  @IsOptional()
  @IsIn(['GURU', 'MURID', 'UMUM'])
  category?: 'GURU' | 'MURID' | 'UMUM';
}

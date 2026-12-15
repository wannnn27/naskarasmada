import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination.dto';

const booleanTransform = ({ value }: { value: unknown }) => {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value === 'boolean') return value;
  return ['1', 'true', 'yes'].includes(String(value).toLowerCase());
};

export class CreateEmployeeDto {
  @IsString()
  @Matches(/^\d{18}$/, { message: 'NIP harus tepat 18 digit' })
  nip!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(200)
  nama!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(200)
  jabatan!: string;

  @IsOptional() @IsString() @MaxLength(40) golongan?: string;
  @IsOptional() @IsString() @MaxLength(200) ttl?: string;
  @IsOptional() @IsString() @MaxLength(60) statusPegawai?: string;
  @IsOptional() @IsString() @MaxLength(60) tmtGolongan?: string;
  @IsOptional() @IsString() @MaxLength(120) kedudukan?: string;

  @IsOptional()
  @Transform(booleanTransform)
  @IsBoolean()
  active?: boolean;
}

export class UpdateEmployeeDto {
  @IsOptional()
  @IsString()
  @Matches(/^\d{18}$/, { message: 'NIP harus tepat 18 digit' })
  nip?: string;

  @IsOptional() @IsString() @MinLength(2) @MaxLength(200) nama?: string;
  @IsOptional() @IsString() @MinLength(2) @MaxLength(200) jabatan?: string;
  @IsOptional() @IsString() @MaxLength(40) golongan?: string;
  @IsOptional() @IsString() @MaxLength(200) ttl?: string;
  @IsOptional() @IsString() @MaxLength(60) statusPegawai?: string;
  @IsOptional() @IsString() @MaxLength(60) tmtGolongan?: string;
  @IsOptional() @IsString() @MaxLength(120) kedudukan?: string;

  @IsOptional()
  @Transform(booleanTransform)
  @IsBoolean()
  active?: boolean;
}

export class EmployeeQueryDto extends PaginationQueryDto {
  @IsOptional() @IsString() @MaxLength(100) q?: string;

  @IsOptional()
  @Transform(booleanTransform)
  @IsBoolean()
  active?: boolean;

  @IsOptional()
  @IsIn(['nama', 'nip', 'jabatan', 'createdAt'])
  sortBy: 'nama' | 'nip' | 'jabatan' | 'createdAt' = 'nama';

  @IsOptional()
  @Type(() => String)
  @IsIn(['asc', 'desc'])
  order: 'asc' | 'desc' = 'asc';
}

import { ToBoolean } from '../../../common/dto/transforms';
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
  @ToBoolean()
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
  @ToBoolean()
  @IsBoolean()
  active?: boolean;
}

export class EmployeeQueryDto extends PaginationQueryDto {
  @IsOptional() @IsString() @MaxLength(100) q?: string;

  @IsOptional()
  @ToBoolean()
  @IsBoolean()
  active?: boolean;

  @IsOptional()
  @IsIn(['nama', 'nip', 'jabatan', 'createdAt'])
  sortBy: 'nama' | 'nip' | 'jabatan' | 'createdAt' = 'nama';

  @IsOptional()
  @IsIn(['asc', 'desc'])
  order: 'asc' | 'desc' = 'asc';
}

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

export class CreateStudentDto {
  @IsString()
  @Matches(/^\d{1,20}$/, { message: 'NIS harus berupa angka maksimal 20 digit' })
  nis!: string;

  @IsString()
  @Matches(/^\d{10}$/, { message: 'NISN harus tepat 10 digit' })
  nisn!: string;

  @IsString() @MinLength(2) @MaxLength(200) nama!: string;
  @IsString() @MinLength(1) @MaxLength(40) kelas!: string;
  @IsOptional() @IsString() @MaxLength(20) jenisKelamin?: string;
  @IsOptional() @IsString() @MaxLength(40) agama?: string;
  @IsOptional() @IsString() @MaxLength(80) mapelPilihan?: string;

  @IsOptional()
  @ToBoolean()
  @IsBoolean()
  active?: boolean;
}

export class UpdateStudentDto {
  @IsOptional()
  @IsString()
  @Matches(/^\d{1,20}$/, { message: 'NIS harus berupa angka maksimal 20 digit' })
  nis?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d{10}$/, { message: 'NISN harus tepat 10 digit' })
  nisn?: string;

  @IsOptional() @IsString() @MinLength(2) @MaxLength(200) nama?: string;
  @IsOptional() @IsString() @MinLength(1) @MaxLength(40) kelas?: string;
  @IsOptional() @IsString() @MaxLength(20) jenisKelamin?: string;
  @IsOptional() @IsString() @MaxLength(40) agama?: string;
  @IsOptional() @IsString() @MaxLength(80) mapelPilihan?: string;

  @IsOptional()
  @ToBoolean()
  @IsBoolean()
  active?: boolean;
}

export class StudentQueryDto extends PaginationQueryDto {
  @IsOptional() @IsString() @MaxLength(100) q?: string;
  @IsOptional() @IsString() @MaxLength(40) kelas?: string;

  @IsOptional()
  @ToBoolean()
  @IsBoolean()
  active?: boolean;

  @IsOptional()
  @IsIn(['nama', 'nis', 'nisn', 'kelas', 'createdAt'])
  sortBy: 'nama' | 'nis' | 'nisn' | 'kelas' | 'createdAt' = 'nama';

  @IsOptional()
  @IsIn(['asc', 'desc'])
  order: 'asc' | 'desc' = 'asc';
}

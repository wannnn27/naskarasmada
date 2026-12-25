import { ToBoolean } from '../../../common/dto/transforms';
import { IsBoolean, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination.dto';

export class CreateArchiveCodeDto {
  @IsString()
  @Matches(/^\d+(?:\.\d+)*$/, { message: 'kode harus angka dengan pemisah titik' })
  @MaxLength(40)
  kode!: string;

  @IsString() @MinLength(2) @MaxLength(300) keterangan!: string;

  @IsOptional()
  @ToBoolean()
  @IsBoolean()
  active?: boolean;
}

export class UpdateArchiveCodeDto {
  @IsOptional()
  @IsString()
  @Matches(/^\d+(?:\.\d+)*$/, { message: 'kode harus angka dengan pemisah titik' })
  @MaxLength(40)
  kode?: string;

  @IsOptional() @IsString() @MinLength(2) @MaxLength(300) keterangan?: string;

  @IsOptional()
  @ToBoolean()
  @IsBoolean()
  active?: boolean;
}

export class ArchiveCodeQueryDto extends PaginationQueryDto {
  @IsOptional() @IsString() @MaxLength(100) q?: string;

  @IsOptional()
  @ToBoolean()
  @IsBoolean()
  active?: boolean;
}

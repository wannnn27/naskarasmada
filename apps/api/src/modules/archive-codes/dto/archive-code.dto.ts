import { Transform } from 'class-transformer';
import {
  IsBoolean,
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

export class CreateArchiveCodeDto {
  @IsString()
  @Matches(/^\d+(?:\.\d+)*$/, { message: 'kode harus angka dengan pemisah titik' })
  @MaxLength(40)
  kode!: string;

  @IsString() @MinLength(2) @MaxLength(300) keterangan!: string;

  @IsOptional()
  @Transform(booleanTransform)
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
  @Transform(booleanTransform)
  @IsBoolean()
  active?: boolean;
}

export class ArchiveCodeQueryDto extends PaginationQueryDto {
  @IsOptional() @IsString() @MaxLength(100) q?: string;

  @IsOptional()
  @Transform(booleanTransform)
  @IsBoolean()
  active?: boolean;
}

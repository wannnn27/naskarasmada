import { Transform } from 'class-transformer';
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

export class CreateUserDto {
  @IsString()
  @Matches(/^[A-Za-z0-9][A-Za-z0-9._-]{2,79}$/, {
    message: 'username harus 3-80 karakter huruf, angka, titik, garis bawah, atau strip',
  })
  username!: string;

  @IsString()
  @MinLength(12, { message: 'password minimal 12 karakter' })
  @MaxLength(128)
  @Matches(/[A-Za-z]/, { message: 'password harus mengandung huruf' })
  @Matches(/\d/, { message: 'password harus mengandung angka' })
  password!: string;

  @IsIn(['ADMIN', 'OPERATOR'])
  role!: 'ADMIN' | 'OPERATOR';
}

export class UpdateUserDto {
  @IsOptional()
  @IsIn(['ADMIN', 'OPERATOR'])
  role?: 'ADMIN' | 'OPERATOR';

  @IsOptional()
  @Transform(booleanTransform)
  @IsBoolean()
  active?: boolean;
}

export class ResetPasswordDto {
  @IsOptional()
  @IsString()
  @MinLength(12, { message: 'password minimal 12 karakter' })
  @MaxLength(128)
  @Matches(/[A-Za-z]/, { message: 'password harus mengandung huruf' })
  @Matches(/\d/, { message: 'password harus mengandung angka' })
  password?: string;
}

export class UserQueryDto extends PaginationQueryDto {
  @IsOptional() @IsString() @MaxLength(80) q?: string;
  @IsOptional() @IsIn(['ADMIN', 'OPERATOR']) role?: 'ADMIN' | 'OPERATOR';

  @IsOptional()
  @Transform(booleanTransform)
  @IsBoolean()
  active?: boolean;
}

import { IsString, Matches, MaxLength, MinLength } from 'class-validator';

export class LoginDto {
  @IsString()
  @MinLength(3)
  @MaxLength(80)
  @Matches(/^[A-Za-z0-9][A-Za-z0-9._-]{2,79}$/, {
    message: 'username harus 3-80 karakter huruf, angka, titik, garis bawah, atau strip',
  })
  username!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(512)
  password!: string;
}

export class ChangePasswordDto {
  @IsString()
  @MinLength(1)
  @MaxLength(512)
  currentPassword!: string;

  @IsString()
  @MinLength(12, { message: 'password baru minimal 12 karakter' })
  @MaxLength(128)
  @Matches(/[A-Za-z]/, { message: 'password baru harus mengandung huruf' })
  @Matches(/\d/, { message: 'password baru harus mengandung angka' })
  newPassword!: string;
}

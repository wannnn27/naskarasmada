import { IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';

export class NeonAiChatDto {
  @IsString()
  @MinLength(1)
  @MaxLength(4000)
  prompt!: string;

  @IsOptional()
  @IsString()
  @Matches(/^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/, { message: 'ID model tidak valid' })
  model?: string;
}

export class NeonRealtimeQueryDto {
  @IsOptional()
  @IsString()
  @Matches(/^\d{1,2}$/, { message: 'limit harus berupa angka 1-50' })
  limit?: string;
}

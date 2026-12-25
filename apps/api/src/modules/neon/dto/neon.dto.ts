import { IsOptional, IsString, Matches, MaxLength } from 'class-validator';

export class NeonAiChatDto {
  @IsString()
  @Matches(/\S/)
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
  @Matches(/^(?:[1-9]|[1-4]\d|50)$/, { message: 'limit harus berupa angka 1-50' })
  limit?: string;
}

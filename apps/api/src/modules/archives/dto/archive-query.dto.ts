import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination.dto';

export class ArchiveQueryDto extends PaginationQueryDto {
  @IsOptional() @IsString() @MaxLength(100) q?: string;

  @IsOptional()
  @IsIn(['DOCX', 'PDF'])
  format?: 'DOCX' | 'PDF';
}

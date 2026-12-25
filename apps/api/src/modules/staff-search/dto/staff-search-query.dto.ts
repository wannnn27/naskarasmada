import { IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { ToInteger } from '../../../common/dto/transforms';

export class StaffSearchQueryDto {
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  q!: string;

  @IsIn(['guru', 'murid'])
  kategori!: 'guru' | 'murid';

  @IsOptional()
  @ToInteger()
  @IsIn([5, 10, 15, 20])
  limit: number = 15;
}

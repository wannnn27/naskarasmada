import {
  Controller,
  Get,
  Param,
  Query,
  Req,
  StreamableFile,
} from '@nestjs/common';
import { ApiBearerAuth, ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import { Type } from 'class-transformer';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { ArchivesService } from './archives.service';
import { LettersService } from '../letters/letters.service';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { Roles } from '../../common/decorators/auth.decorators';
import { CurrentUser } from '../../common/decorators/request.decorators';
import { AuthUser } from '../../common/types/auth-user';

class ArchiveQueryDto extends PaginationQueryDto {
  @IsOptional() @IsString() @MaxLength(100) q?: string;

  @IsOptional()
  @Type(() => String)
  @IsIn(['DOCX', 'PDF'])
  format?: 'DOCX' | 'PDF';
}

@ApiTags('Archives')
@ApiCookieAuth('esurat_session')
@ApiBearerAuth()
@Roles('ADMIN')
@Controller('archives')
export class ArchivesController {
  constructor(
    private readonly archives: ArchivesService,
    private readonly letters: LettersService,
  ) {}

  @Get()
  list(@Query() query: ArchiveQueryDto) {
    return this.archives.list(query);
  }

  @Get(':letterId/:format')
  async download(
    @Param('letterId') letterId: string,
    @Param('format') format: string,
    @CurrentUser() user: AuthUser,
    @Req() request: Request,
  ) {
    const file = await this.letters.download(
      letterId,
      format === 'pdf' ? 'pdf' : 'docx',
      user,
      {
        ip: request.ip || request.socket.remoteAddress || 'unknown',
        userAgent: String(request.headers['user-agent'] ?? '').slice(0, 300),
      },
    );
    const ascii = file.filename.replace(/[^\x20-\x7E]/g, '_').replace(/"/g, '');
    return new StreamableFile(file.buffer, {
      type: file.mimeType,
      disposition: `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(file.filename)}`,
    });
  }
}

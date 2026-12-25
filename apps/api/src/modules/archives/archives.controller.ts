import { Controller, Get, Param, Query, Req, StreamableFile } from '@nestjs/common';
import { ApiBearerAuth, ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import { ArchiveQueryDto } from './dto/archive-query.dto';
import { ArchivesService } from './archives.service';
import { LettersService } from '../letters/letters.service';
import { contentDisposition, requestMeta } from '../../common/http/request';
import { Roles } from '../../common/decorators/auth.decorators';
import { CurrentUser } from '../../common/decorators/request.decorators';
import { AuthUser } from '../../common/types/auth-user';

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
    @Param('format') format: 'docx' | 'pdf',
    @CurrentUser() user: AuthUser,
    @Req() request: Request,
  ) {
    const file = await this.letters.download(letterId, format, user, requestMeta(request));
    return new StreamableFile(file.buffer, {
      type: file.mimeType,
      disposition: contentDisposition(file.filename),
    });
  }
}

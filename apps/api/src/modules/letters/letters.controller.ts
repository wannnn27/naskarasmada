import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  Req,
  Res,
  StreamableFile,
} from '@nestjs/common';
import { ApiBearerAuth, ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Request, Response } from 'express';
import { LettersService } from './letters.service';
import {
  CancelLetterDto,
  GenerateLetterDto,
  LetterHistoryQueryDto,
  PreviewLetterDto,
  PublicSearchQueryDto,
} from './dto/letter.dto';
import { Public, Roles } from '../../common/decorators/auth.decorators';
import { CurrentUser } from '../../common/decorators/request.decorators';
import { AuthUser } from '../../common/types/auth-user';

function contentDisposition(filename: string): string {
  const ascii = filename.replace(/[^\x20-\x7E]/g, '_').replace(/"/g, '');
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
}

function requestMeta(request: Request): { ip: string; userAgent: string } {
  return {
    ip: request.ip || request.socket.remoteAddress || 'unknown',
    userAgent: String(request.headers['user-agent'] ?? '').slice(0, 300),
  };
}

@ApiTags('Letters')
@Controller('letters')
export class LettersController {
  constructor(private readonly service: LettersService) {}

  @Public()
  @Get('types')
  types(@CurrentUser() user: AuthUser | undefined) {
    return this.service.listTypes(user);
  }

  @Public()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post('preview')
  @HttpCode(200)
  preview(@Body() dto: PreviewLetterDto, @CurrentUser() user: AuthUser | undefined) {
    return this.service.preview(dto, user);
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('generate')
  @HttpCode(201)
  async generate(
    @Body() dto: GenerateLetterDto,
    @CurrentUser() user: AuthUser | undefined,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    const file = await this.service.generate(dto, user, requestMeta(request));
    response.set({
      'Content-Type': file.mimeType,
      'Content-Disposition': contentDisposition(file.filename),
      'Cache-Control': 'private, no-store',
      'X-Letter-Id': file.letterId,
      'X-Letter-Number': file.letterNumber,
      'X-Letter-Status': file.status,
      'Access-Control-Expose-Headers': 'X-Letter-Id, X-Letter-Number, X-Letter-Status, Content-Disposition',
    });
    return new StreamableFile(file.buffer);
  }

  @ApiCookieAuth('esurat_session')
  @ApiBearerAuth()
  @Roles('ADMIN', 'OPERATOR')
  @Get('history')
  history(@Query() query: LetterHistoryQueryDto) {
    return this.service.history(query);
  }

  @ApiCookieAuth('esurat_session')
  @ApiBearerAuth()
  @Roles('ADMIN', 'OPERATOR')
  @Get('history/export')
  async export(
    @Query() query: LetterHistoryQueryDto,
    @CurrentUser() user: AuthUser,
    @Req() request: Request,
  ) {
    const file = await this.service.exportHistory(query, user, requestMeta(request));
    return new StreamableFile(file.buffer, {
      type: 'text/csv; charset=utf-8',
      disposition: contentDisposition(file.filename),
    });
  }

  @ApiCookieAuth('esurat_session')
  @ApiBearerAuth()
  @Roles('ADMIN', 'OPERATOR')
  @Get('history/:id')
  detail(@Param('id') id: string) {
    return this.service.detail(id);
  }

  @ApiCookieAuth('esurat_session')
  @ApiBearerAuth()
  @Roles('ADMIN')
  @Post('history/:id/cancel')
  @HttpCode(200)
  cancel(
    @Param('id') id: string,
    @Body() dto: CancelLetterDto,
    @CurrentUser() user: AuthUser,
    @Req() request: Request,
  ) {
    return this.service.cancel(id, dto, user, requestMeta(request));
  }

  @ApiCookieAuth('esurat_session')
  @ApiBearerAuth()
  @Roles('ADMIN', 'OPERATOR')
  @Get(':id/download')
  async download(
    @Param('id') id: string,
    @Query('format') format: string,
    @CurrentUser() user: AuthUser,
    @Req() request: Request,
  ) {
    const mode = format === 'pdf' ? 'pdf' : 'docx';
    const file = await this.service.download(id, mode, user, requestMeta(request));
    return new StreamableFile(file.buffer, {
      type: file.mimeType,
      disposition: contentDisposition(file.filename),
    });
  }
}

@ApiTags('Public')
@Controller('public')
export class PublicController {
  constructor(private readonly service: LettersService) {}

  @Public()
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Get('search')
  search(@Query() query: PublicSearchQueryDto) {
    return this.service.search(query);
  }
}

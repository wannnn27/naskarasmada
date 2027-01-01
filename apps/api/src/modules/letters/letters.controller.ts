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
  ConfirmDownloadDto,
  GenerateLetterDto,
  LetterHistoryQueryDto,
  DocumentPreviewDto,
  ArchiveDownloadQueryDto,
} from './dto/letter.dto';
import { Public, Roles } from '../../common/decorators/auth.decorators';
import { CurrentUser } from '../../common/decorators/request.decorators';
import { AuthUser } from '../../common/types/auth-user';
import { contentDisposition, requestMeta } from '../../common/http/request';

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
  preview(@Body() dto: DocumentPreviewDto, @CurrentUser() user: AuthUser | undefined) {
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
      'X-Download-Receipt': file.receipt,
      'Access-Control-Expose-Headers':
        'X-Letter-Id, X-Letter-Number, X-Letter-Status, X-Download-Receipt, Content-Disposition',
    });
    return new StreamableFile(file.buffer);
  }

  @Public()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post(':id/confirm-download')
  @HttpCode(204)
  async confirmDownload(
    @Param('id') id: string,
    @Body() dto: ConfirmDownloadDto,
    @CurrentUser() user: AuthUser | undefined,
    @Req() request: Request,
  ) {
    await this.service.confirmDownload(id, dto.receipt, user, requestMeta(request));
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
    @Query() query: ArchiveDownloadQueryDto,
    @CurrentUser() user: AuthUser,
    @Req() request: Request,
  ) {
    const file = await this.service.download(
      id,
      query.format ?? 'docx',
      user,
      requestMeta(request),
    );
    return new StreamableFile(file.buffer, {
      type: file.mimeType,
      disposition: contentDisposition(file.filename),
    });
  }
}

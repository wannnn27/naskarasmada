import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiCookieAuth,
  ApiTags,
} from '@nestjs/swagger';
import { Response } from 'express';
import { LetterTemplatesService } from './letter-templates.service';
import {
  CreateLetterTemplateDto,
  LetterTemplateQueryDto,
  UpdateLetterTemplateDto,
} from './dto/letter-template.dto';
import { Roles } from '../../common/decorators/auth.decorators';
import { CurrentUser } from '../../common/decorators/request.decorators';
import { AuthUser } from '../../common/types/auth-user';

const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;

@ApiTags('Letter Templates')
@ApiCookieAuth('esurat_session')
@ApiBearerAuth()
@Roles('ADMIN', 'OPERATOR')
@Controller('letter-templates')
export class LetterTemplatesController {
  constructor(private readonly service: LetterTemplatesService) {}

  @Get()
  list(@Query() query: LetterTemplateQueryDto) {
    return this.service.list(query);
  }

  @Roles('ADMIN')
  @Post('sync-builtins')
  syncBuiltins(@CurrentUser() user: AuthUser) {
    return this.service.syncBuiltins(user);
  }

  @Get(':id')
  getById(@Param('id') id: string) {
    return this.service.getById(id);
  }

  @Roles('ADMIN')
  @Post()
  @ApiConsumes('multipart/form-data')
  @ApiBody({ type: CreateLetterTemplateDto })
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 } }))
  create(
    @Body() dto: CreateLetterTemplateDto,
    @UploadedFile() file: Express.Multer.File,
    @CurrentUser() user: AuthUser,
  ) {
    return this.service.createCustom(dto, file, user);
  }

  @Roles('ADMIN')
  @Post(':id/versions')
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 } }))
  addVersion(
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File,
    @CurrentUser() user: AuthUser,
  ) {
    return this.service.addVersion(id, file, user);
  }

  @Roles('ADMIN')
  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body() dto: UpdateLetterTemplateDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.service.update(id, dto, user);
  }

  @Roles('ADMIN')
  @Delete(':id')
  deactivate(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.service.deactivate(id, user);
  }
}

@ApiTags('Letter Templates')
@ApiCookieAuth('esurat_session')
@ApiBearerAuth()
@Roles('ADMIN', 'OPERATOR')
@Controller('letter-template-versions')
export class LetterTemplateVersionsController {
  constructor(private readonly service: LetterTemplatesService) {}

  @Get(':versionId/download')
  async download(
    @Param('versionId') versionId: string,
    @Query('kind') kind: string,
    @CurrentUser() user: AuthUser,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    const mode = kind === 'source' ? 'source' : 'compiled';
    const file = await this.service.downloadVersion(versionId, mode, user);
    response.set({
      'Content-Type': file.mimeType,
      'Content-Disposition': `attachment; filename="${file.filename.replace(/"/g, '')}"`,
      'Cache-Control': 'private, no-store',
    });
    return new StreamableFile(file.buffer);
  }
}

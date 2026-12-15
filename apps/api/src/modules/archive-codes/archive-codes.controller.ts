import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { ArchiveCodesService } from './archive-codes.service';
import {
  ArchiveCodeQueryDto,
  CreateArchiveCodeDto,
  UpdateArchiveCodeDto,
} from './dto/archive-code.dto';
import { Roles } from '../../common/decorators/auth.decorators';
import { CurrentUser } from '../../common/decorators/request.decorators';
import { AuthUser } from '../../common/types/auth-user';

@ApiTags('Archive Codes')
@ApiCookieAuth('esurat_session')
@ApiBearerAuth()
@Roles('ADMIN', 'OPERATOR')
@Controller('archive-codes')
export class ArchiveCodesController {
  constructor(private readonly service: ArchiveCodesService) {}

  @Get()
  list(@Query() query: ArchiveCodeQueryDto) {
    return this.service.list(query);
  }

  @Get('options')
  options() {
    return this.service.options();
  }

  @Get(':kode')
  findOne(@Param('kode') kode: string) {
    return this.service.findOne(kode);
  }

  @Roles('ADMIN')
  @Post()
  create(@Body() dto: CreateArchiveCodeDto, @CurrentUser() user: AuthUser) {
    return this.service.create(dto, user);
  }

  @Roles('ADMIN')
  @Patch(':kode')
  update(
    @Param('kode') kode: string,
    @Body() dto: UpdateArchiveCodeDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.service.update(kode, dto, user);
  }

  @Roles('ADMIN')
  @Delete(':kode')
  deactivate(@Param('kode') kode: string, @CurrentUser() user: AuthUser) {
    return this.service.deactivate(kode, user);
  }
}

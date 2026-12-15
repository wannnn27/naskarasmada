import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { AuditLogsService } from './audit-logs.service';
import { AuditLogQueryDto } from './dto/audit-log-query.dto';
import { Roles } from '../../common/decorators/auth.decorators';

@ApiTags('Audit Logs')
@ApiCookieAuth('esurat_session')
@ApiBearerAuth()
@Roles('ADMIN')
@Controller('audit-logs')
export class AuditLogsController {
  constructor(private readonly service: AuditLogsService) {}

  @Get()
  list(@Query() query: AuditLogQueryDto) {
    return this.service.list(query);
  }
}

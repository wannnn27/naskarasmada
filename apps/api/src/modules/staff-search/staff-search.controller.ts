import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Roles } from '../../common/decorators/auth.decorators';
import { StaffSearchQueryDto } from './dto/staff-search-query.dto';
import { StaffSearchService } from './staff-search.service';

@ApiTags('Staff Search')
@ApiCookieAuth('esurat_session')
@ApiBearerAuth()
@Roles('ADMIN', 'OPERATOR')
@Controller('public') // Pertahankan URL lama untuk klien yang sudah terpasang.
export class StaffSearchController {
  constructor(private readonly service: StaffSearchService) {}

  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Get('search')
  search(@Query() query: StaffSearchQueryDto) {
    return this.service.search(query);
  }
}

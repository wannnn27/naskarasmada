import { Controller, Get, SetMetadata, ServiceUnavailableException } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { promises as fs } from 'fs';
import { Public } from '../../common/decorators/auth.decorators';
import { PrismaService } from '../../database/prisma.service';
import { StorageService } from '../../storage/storage.service';

@ApiTags('Health')
@SetMetadata('skipSession', true)
@Controller('health')
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  @Public()
  @Get()
  check() {
    return { status: 'ok' };
  }

  @Public()
  @Get('ready')
  async ready() {
    try {
      await Promise.all([
        this.prisma.$queryRaw`SELECT 1`,
        fs.access(this.storage.getRoot(), fs.constants.R_OK | fs.constants.W_OK),
      ]);
      return { status: 'ok' };
    } catch {
      throw new ServiceUnavailableException('Layanan belum siap');
    }
  }
}

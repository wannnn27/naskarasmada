import { Controller, Get, HttpCode } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { promises as fs } from 'fs';
import { Public } from '../../common/decorators/auth.decorators';
import { PrismaService } from '../../database/prisma.service';
import { AppConfigService } from '../../config/app-config.service';
import { StorageService } from '../../storage/storage.service';
import { PdfService } from '../letters/pdf.service';

@ApiTags('Health')
@Controller('health')
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfigService,
    private readonly pdf: PdfService,
    private readonly storage: StorageService,
  ) {}

  @Public()
  @Get()
  @HttpCode(200)
  async check() {
    let database = 'up';
    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch {
      database = 'down';
    }

    let storage = 'up';
    try {
      await fs.access(this.storage.getRoot());
    } catch {
      storage = 'down';
    }

    return {
      status: database === 'up' && storage === 'up' ? 'ok' : 'degraded',
      database,
      storage,
      pdf: { available: await this.pdf.isAvailable() },
      environment: this.config.nodeEnv,
      timestamp: new Date().toISOString(),
    };
  }
}

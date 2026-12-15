import { Module } from '@nestjs/common';
import { ArchiveCodesController } from './archive-codes.controller';
import { ArchiveCodesService } from './archive-codes.service';

@Module({
  controllers: [ArchiveCodesController],
  providers: [ArchiveCodesService],
  exports: [ArchiveCodesService],
})
export class ArchiveCodesModule {}

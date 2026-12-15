import { Module } from '@nestjs/common';
import { NeonController } from './neon.controller';
import { NeonService } from './neon.service';

@Module({
  controllers: [NeonController],
  providers: [NeonService],
})
export class NeonModule {}

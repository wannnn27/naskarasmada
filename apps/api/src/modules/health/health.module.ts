import { Module } from '@nestjs/common';
import { HealthController } from './health.controller';
import { LettersModule } from '../letters/letters.module';

@Module({
  imports: [LettersModule],
  controllers: [HealthController],
})
export class HealthModule {}

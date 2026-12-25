import { Module } from '@nestjs/common';
import { MulterModule } from '@nestjs/platform-express';
import { AppConfigService } from '../../config/app-config.service';
import {
  LetterTemplateVersionsController,
  LetterTemplatesController,
} from './letter-templates.controller';
import { LetterTemplatesService } from './letter-templates.service';

@Module({
  imports: [
    MulterModule.registerAsync({
      inject: [AppConfigService],
      useFactory: (config: AppConfigService) => ({
        limits: {
          files: 1,
          fileSize: config.maxTemplateBytes,
          fields: 10,
          fieldNameSize: 50,
          fieldSize: 2048,
          parts: 12,
        },
      }),
    }),
  ],
  controllers: [LetterTemplatesController, LetterTemplateVersionsController],
  providers: [LetterTemplatesService],
  exports: [LetterTemplatesService],
})
export class LetterTemplatesModule {}

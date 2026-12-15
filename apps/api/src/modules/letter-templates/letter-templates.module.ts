import { Module } from '@nestjs/common';
import {
  LetterTemplateVersionsController,
  LetterTemplatesController,
} from './letter-templates.controller';
import { LetterTemplatesService } from './letter-templates.service';

@Module({
  controllers: [LetterTemplatesController, LetterTemplateVersionsController],
  providers: [LetterTemplatesService],
  exports: [LetterTemplatesService],
})
export class LetterTemplatesModule {}

import { Module } from '@nestjs/common';
import { LettersController } from './letters.controller';
import { LettersService } from './letters.service';
import { LetterContextService } from './letter-context.service';
import { NumberingService } from './numbering.service';
import { PdfService } from './pdf.service';
import { LetterTemplatesModule } from '../letter-templates/letter-templates.module';

@Module({
  imports: [LetterTemplatesModule],
  controllers: [LettersController],
  providers: [LettersService, LetterContextService, NumberingService, PdfService],
  exports: [LettersService, PdfService],
})
export class LettersModule {}

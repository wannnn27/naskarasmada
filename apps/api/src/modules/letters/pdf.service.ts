import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { PublicServiceUnavailableException } from '../../common/http/service-unavailable.exception';
import { Injectable, Logger } from '@nestjs/common';
import { execFile } from 'child_process';
import { promises as fs } from 'fs';
import os from 'os';
import path from 'path';
import { promisify } from 'util';
import { AppConfigService } from '../../config/app-config.service';

const execFileAsync = promisify(execFile);

/**
 * Konversi DOCX ke PDF memakai LibreOffice headless.
 *
 * LibreOffice bersifat opsional: bila tidak terpasang, DOCX tetap menjadi
 * keluaran utama dan permintaan PDF dijawab dengan pesan yang jelas
 * (503) alih-alih menggagalkan pembuatan surat.
 */
@Injectable()
export class PdfService {
  private readonly logger = new Logger(PdfService.name);

  constructor(private readonly config: AppConfigService) {}

  private binary(): string {
    return this.config.libreOfficePath || 'soffice';
  }

  private active?: { digest: string; result: Promise<Buffer> };

  async convert(docx: Buffer, baseName: string): Promise<Buffer> {
    const digest = createHash('sha256').update(docx).digest('hex');
    if (this.active) {
      if (this.active.digest === digest) return this.active.result;
      throw new PublicServiceUnavailableException('pdf_busy');
    }
    const result = this.runConversion(docx, baseName);
    this.active = { digest, result };
    try {
      return await result;
    } finally {
      this.active = undefined;
    }
  }

  private async runConversion(docx: Buffer, baseName: string): Promise<Buffer> {
    const workDir = await fs.mkdtemp(path.join(os.tmpdir(), 'esurat-pdf-'));
    const inputPath = path.join(workDir, 'surat.docx');
    const outputPath = path.join(workDir, 'surat.pdf');
    try {
      await fs.writeFile(inputPath, docx, { mode: 0o600 });
      await execFileAsync(
        this.binary(),
        [
          '--headless',
          '--norestore',
          '-env:UserInstallation=' + pathToFileURL(path.join(workDir, 'profile')).href,
          '--convert-to',
          'pdf:writer_pdf_Export',
          '--outdir',
          workDir,
          inputPath,
        ],
        { timeout: 90_000, windowsHide: true },
      );
      const pdf = await fs.readFile(outputPath);
      if (pdf.subarray(0, 5).toString() !== '%PDF-' || !pdf.subarray(-1024).includes('%%EOF')) {
        throw new Error('berkas hasil konversi bukan PDF yang valid');
      }
      return pdf;
    } catch (error) {
      if (
        (error as NodeJS.ErrnoException).code === 'ENOENT' &&
        (error as NodeJS.ErrnoException).syscall?.startsWith('spawn')
      ) {
        throw new PublicServiceUnavailableException('pdf_unavailable');
      }
      this.logger.error('Konversi PDF gagal untuk ' + baseName);
      throw new PublicServiceUnavailableException('pdf_failed');
    } finally {
      await fs
        .rm(workDir, { recursive: true, force: true, maxRetries: 3 })
        .catch(() => this.logger.warn('Direktori sementara PDF belum dapat dibersihkan'));
    }
  }
}

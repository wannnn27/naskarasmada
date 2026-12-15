import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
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
  private availability: { value: boolean; checkedAt: number } | null = null;

  constructor(private readonly config: AppConfigService) {}

  private binary(): string {
    return this.config.libreOfficePath || 'soffice';
  }

  async isAvailable(): Promise<boolean> {
    const now = Date.now();
    if (this.availability && now - this.availability.checkedAt < 5 * 60_000) {
      return this.availability.value;
    }
    let value = false;
    try {
      await execFileAsync(this.binary(), ['--version'], { timeout: 10_000, windowsHide: true });
      value = true;
    } catch {
      value = false;
    }
    this.availability = { value, checkedAt: now };
    return value;
  }

  async convert(docx: Buffer, baseName: string): Promise<Buffer> {
    if (!(await this.isAvailable())) {
      throw new ServiceUnavailableException(
        'Konversi PDF belum tersedia di server ini. Unduh dokumen DOCX, atau pasang LibreOffice dan atur LIBREOFFICE_PATH.',
      );
    }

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
          '--nodepath',
          `-env:UserInstallation=file:///${path.join(workDir, 'profile').replace(/\\/g, '/')}`,
          '--convert-to',
          'pdf:writer_pdf_Export',
          '--outdir',
          workDir,
          inputPath,
        ],
        { timeout: 90_000, windowsHide: true },
      );
      const pdf = await fs.readFile(outputPath);
      if (pdf.length < 5 || pdf.subarray(0, 5).toString() !== '%PDF-') {
        throw new Error('berkas hasil konversi bukan PDF yang valid');
      }
      return pdf;
    } catch (error) {
      this.logger.error(
        `Konversi PDF gagal untuk ${baseName}: ${error instanceof Error ? error.message : 'unknown'}`,
      );
      throw new ServiceUnavailableException(
        'Konversi PDF gagal. Dokumen DOCX tetap dapat diunduh.',
      );
    } finally {
      await fs.rm(workDir, { recursive: true, force: true }).catch(() => undefined);
    }
  }
}

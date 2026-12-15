import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { promises as fs } from 'fs';
import path from 'path';
import { AppConfigService } from '../config/app-config.service';

/**
 * Private file storage. Implementasi awal memakai filesystem di luar direktori
 * public aplikasi. Kontrak method dibuat kecil agar dapat diganti adapter
 * S3-compatible tanpa mengubah domain.
 */
@Injectable()
export class StorageService implements OnModuleInit {
  private readonly logger = new Logger(StorageService.name);
  private readonly root: string;

  constructor(private readonly config: AppConfigService) {
    this.root = path.resolve(process.cwd(), config.storageRoot);
  }

  async onModuleInit(): Promise<void> {
    await fs.mkdir(this.root, { recursive: true });
    this.logger.log(`Private storage siap di ${this.root}`);
  }

  getRoot(): string {
    return this.root;
  }

  private resolve(key: string): string {
    const normalized = key.replace(/\\/g, '/');
    if (
      !normalized ||
      normalized.startsWith('/') ||
      normalized.includes('..') ||
      !/^[A-Za-z0-9][A-Za-z0-9/_.-]*$/.test(normalized)
    ) {
      throw new Error('Storage key tidak valid');
    }
    const target = path.resolve(this.root, normalized);
    if (!target.startsWith(this.root + path.sep)) {
      throw new Error('Storage key keluar dari direktori penyimpanan');
    }
    return target;
  }

  async put(key: string, content: Buffer): Promise<void> {
    const target = this.resolve(key);
    await fs.mkdir(path.dirname(target), { recursive: true });
    const temporary = `${target}.${process.pid}.${Date.now()}.tmp`;
    await fs.writeFile(temporary, content, { mode: 0o600 });
    await fs.rename(temporary, target);
  }

  async get(key: string): Promise<Buffer> {
    return fs.readFile(this.resolve(key));
  }

  async exists(key: string): Promise<boolean> {
    try {
      await fs.access(this.resolve(key));
      return true;
    } catch {
      return false;
    }
  }

  async delete(key: string): Promise<void> {
    try {
      await fs.unlink(this.resolve(key));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
  }

  buildTemplateSourceKey(templateId: string, version: number): string {
    return `templates/${templateId}/v${version}/source.docx`;
  }

  buildTemplateCompiledKey(templateId: string, version: number): string {
    return `templates/${templateId}/v${version}/compiled.docx`;
  }

  buildLetterKey(letterId: string, sha256: string, format: 'docx' | 'pdf'): string {
    return `letters/${letterId}/${sha256.slice(0, 16)}.${format}`;
  }
}

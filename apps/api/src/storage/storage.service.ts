import { randomUUID } from 'node:crypto';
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

  constructor(config: AppConfigService) {
    this.root = path.resolve(process.cwd(), config.storageRoot);
  }

  async onModuleInit(): Promise<void> {
    await fs.mkdir(this.root, { recursive: true, mode: 0o700 });
    this.logger.log('Penyimpanan privat siap');
  }

  getRoot(): string {
    return this.root;
  }

  private async resolve(key: string): Promise<string> {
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
    // Tolak symlink, termasuk pada direktori induk yang sudah ada.
    let current = this.root;
    for (const part of normalized.split('/')) {
      current = path.join(current, part);
      try {
        if ((await fs.lstat(current)).isSymbolicLink()) throw new Error('Symlink tidak diizinkan');
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') break;
        throw error;
      }
    }
    return target;
  }

  async put(key: string, content: Buffer): Promise<void> {
    const target = await this.resolve(key);
    await fs.mkdir(path.dirname(target), { recursive: true, mode: 0o700 });
    const temporary = target + '.' + randomUUID() + '.tmp';
    try {
      await fs.writeFile(temporary, content, { mode: 0o600, flag: 'wx' });
      await fs.rename(temporary, target);
    } catch (error) {
      await fs
        .rm(temporary, { force: true })
        .catch(() => this.logger.warn('Berkas sementara belum dibersihkan'));
      throw error;
    }
  }

  async get(key: string): Promise<Buffer> {
    return fs.readFile(await this.resolve(key));
  }

  async delete(key: string): Promise<void> {
    try {
      await fs.unlink(await this.resolve(key));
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

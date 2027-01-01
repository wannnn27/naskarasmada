import { PrismaService } from '../database/prisma.service';
import { randomUUID } from 'node:crypto';
import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { promises as fs } from 'fs';
import path from 'path';
import { AppConfigService } from '../config/app-config.service';

@Injectable()
export class StorageService implements OnModuleInit {
  private readonly logger = new Logger(StorageService.name);
  private readonly root: string;

  private readonly files?: PrismaService['privateFile'];

  constructor(config: AppConfigService, prisma?: PrismaService) {
    if (config.storageDriver === 'postgres') {
      if (!prisma?.privateFile) throw new Error('Storage PostgreSQL tidak tersedia');
      this.files = prisma.privateFile;
    }
    this.root = path.resolve(process.cwd(), config.storageRoot);
  }

  async onModuleInit(): Promise<void> {
    if (this.files) {
      await this.files.findFirst({ select: { key: true } });
      return;
    }
    await fs.mkdir(this.root, { recursive: true, mode: 0o700 });
    this.logger.log('Penyimpanan privat siap');
  }

  async checkReady(): Promise<void> {
    if (this.files) {
      await this.files.findFirst({ select: { key: true } });
      return;
    }
    await fs.access(this.root, fs.constants.R_OK | fs.constants.W_OK);
  }

  private normalize(key: string): string {
    const normalized = key.replace(/\\/g, '/');
    if (
      !normalized ||
      normalized.startsWith('/') ||
      normalized.includes('..') ||
      !/^[A-Za-z0-9][A-Za-z0-9/_.-]*$/.test(normalized)
    ) {
      throw new Error('Storage key tidak valid');
    }
    return normalized;
  }

  private async resolve(key: string): Promise<string> {
    const normalized = this.normalize(key);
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

  async put(
    key: string,
    content: Buffer,
    transaction?: Pick<PrismaService, 'privateFile'>,
  ): Promise<void> {
    if (this.files) {
      key = this.normalize(key);
      const bytes = new Uint8Array(content);
      const files = transaction?.privateFile ?? this.files;
      await files.upsert({
        where: { key },
        create: { key, content: bytes },
        update: { content: bytes },
      });
      return;
    }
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
    if (this.files) {
      const row = await this.files.findUnique({
        where: { key: this.normalize(key) },
      });
      if (!row)
        throw Object.assign(new Error('Berkas tidak ditemukan'), {
          code: 'ENOENT',
        });
      return Buffer.from(row.content);
    }
    return fs.readFile(await this.resolve(key));
  }

  async delete(key: string): Promise<void> {
    if (this.files) {
      await this.files.deleteMany({ where: { key: this.normalize(key) } });
      return;
    }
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

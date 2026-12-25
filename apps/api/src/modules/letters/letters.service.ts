import { Readable } from 'node:stream';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import Docxtemplater from 'docxtemplater';
import PizZip from 'pizzip';
import { createHash, randomUUID } from 'crypto';
import { PrismaService } from '../../database/prisma.service';
import { AppConfigService } from '../../config/app-config.service';
import { StorageService } from '../../storage/storage.service';
import { AuditService } from '../audit-logs/audit.service';
import { AUDIT_ACTIONS } from '../audit-logs/audit-actions';
import { AuthUser } from '../../common/types/auth-user';
import { paginated } from '../../common/dto/pagination.dto';
import {
  formatIndonesianDate,
  formatWibTimestamp,
  normalizeText,
  wibDayRange,
  wibToday,
} from '../../common/utils/date';
import { csvCell, sanitizeFilename } from '../../common/utils/text';
import { LetterContextService, PreparedLetter } from './letter-context.service';
import { NumberingService } from './numbering.service';
import { PdfService } from './pdf.service';
import {
  CancelLetterDto,
  GenerateLetterDto,
  LetterHistoryQueryDto,
  PreviewLetterDto,
} from './dto/letter.dto';
import { LetterTemplatesService } from '../letter-templates/letter-templates.service';

const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const PDF_MIME = 'application/pdf';

interface ActorMeta {
  ip: string;
  userAgent: string;
}

interface RenderedFile {
  buffer: Buffer;
  filename: string;
  mimeType: string;
  letterNumber: string;
  letterId: string;
  status: string;
}

@Injectable()
export class LettersService {
  private readonly logger = new Logger(LettersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfigService,
    private readonly storage: StorageService,
    private readonly audit: AuditService,
    private readonly context: LetterContextService,
    private readonly numbering: NumberingService,
    private readonly pdf: PdfService,
    private readonly templates: LetterTemplatesService,
  ) {}

  private sha256(buffer: Buffer): string {
    return createHash('sha256').update(buffer).digest('hex');
  }

  private advisoryKey(value: string): bigint {
    const digest = createHash('sha256').update(value).digest();
    return BigInt.asIntN(64, digest.readBigUInt64BE(0));
  }

  private renderDocx(compiled: Buffer, context: Record<string, unknown>): Buffer {
    let doc: Docxtemplater;
    try {
      doc = new Docxtemplater(new PizZip(compiled), {
        paragraphLoop: true,
        linebreaks: true,
        delimiters: { start: '{{', end: '}}' },
        nullGetter: () => '',
        errorLogging: false,
      });
      doc.render(context);
    } catch {
      this.logger.error('Render DOCX gagal');
      throw new Error('Template gagal dirender');
    }
    return doc.getZip().generate({ type: 'nodebuffer', compression: 'DEFLATE' }) as Buffer;
  }

  private buildFilename(prepared: PreparedLetter, format: 'docx' | 'pdf'): string {
    const subject =
      prepared.primary?.name ||
      prepared.normalizedFields.penerima ||
      prepared.normalizedFields.tujuan ||
      prepared.template.label;
    let safe = sanitizeFilename(subject, 'surat');
    if (prepared.people.length > 1) {
      const noun = prepared.template.category === 'MURID' ? 'siswa' : 'orang';
      safe = `${safe}-dan-${prepared.people.length - 1}-${noun}`;
    }
    const extension = format === 'pdf' ? '.pdf' : '.docx';
    const base = `${prepared.template.key}_${safe}`;
    return `${base.slice(0, 180 - extension.length)}${extension}`;
  }

  private numberKeyFor(number: string, manual: boolean): string {
    return `${manual ? 'M' : 'A'}:${number.toUpperCase()}`;
  }

  private async readVerified(file: { storageKey: string; sha256: string }) {
    const data = await this.storage.get(file.storageKey);
    if (this.sha256(data) !== file.sha256)
      throw new InternalServerErrorException('Dokumen arsip gagal diverifikasi');
    return data;
  }

  private async persistArtifact(
    letterId: string,
    buffer: Buffer,
    format: 'docx' | 'pdf',
    filename: string,
  ) {
    const sha256 = this.sha256(buffer);
    const storageKey = this.storage.buildLetterKey(letterId, sha256, format);
    // Serialize only publication, never hold a DB lock while running LibreOffice.
    return this.prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM "Letter" WHERE id=${letterId} FOR UPDATE`;
        const prior = await tx.archiveFile.findUnique({
          where: { letterId_format: { letterId, format: format === 'pdf' ? 'PDF' : 'DOCX' } },
        });
        if (prior && (format === 'pdf' || prior.sha256 === sha256)) return prior;
        await this.storage.put(storageKey, buffer);
        return tx.archiveFile.upsert({
          where: { letterId_format: { letterId, format: format === 'pdf' ? 'PDF' : 'DOCX' } },
          create: {
            letterId,
            format: format === 'pdf' ? 'PDF' : 'DOCX',
            filename,
            mimeType: format === 'pdf' ? PDF_MIME : DOCX_MIME,
            size: buffer.length,
            sha256,
            storageKey,
          },
          update: {
            filename,
            mimeType: format === 'pdf' ? PDF_MIME : DOCX_MIME,
            size: buffer.length,
            sha256,
            storageKey,
          },
        });
      },
      { timeout: 15000 },
    );
  }

  /**
   * Buat surat: alokasikan nomor, simpan metadata, render DOCX, arsipkan.
   * Idempoten terhadap `requestId` + `payloadHash` + versi template.
   */
  async generate(
    dto: GenerateLetterDto,
    actor: AuthUser | undefined,
    meta: ActorMeta,
  ): Promise<RenderedFile> {
    const prepared = await this.context.prepare(dto, actor);
    const compiled = await this.readVerified({
      storageKey: prepared.version.compiledStorageKey,
      sha256: prepared.version.compiledSha256,
    });
    const requestId = normalizeText(dto.requestId) || randomUUID();
    const actorName = actor?.username ?? 'public';
    const actorRole = actor?.role ?? 'PUBLIC';

    const { letter } = await this.prisma
      .$transaction(
        async (tx) => {
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(${this.advisoryKey(requestId)})`;

          const existing = await tx.letter.findUnique({ where: { requestId } });
          if (existing) {
            if (existing.actorName !== actorName || existing.actorRole !== actorRole) {
              throw new ForbiddenException({
                message: 'Permintaan ini milik pengguna lain. Mulai surat baru.',
                details: { requestId: 'permintaan milik pengguna lain' },
              });
            }
            if (existing.payloadHash !== prepared.payloadHash) {
              throw new ConflictException({
                message: 'Data surat atau data master telah berubah sejak permintaan pertama.',
                details: { requestId: 'isi surat tidak lagi sama' },
              });
            }
            if (existing.templateSha256 !== prepared.version.compiledSha256) {
              throw new ConflictException({
                message: 'Template surat telah berubah sejak permintaan pertama.',
                details: { requestId: 'versi template berubah' },
              });
            }
            if (
              existing.status === 'RENDERING' &&
              Date.now() - existing.updatedAt.getTime() < 10 * 60_000
            ) {
              throw new ConflictException({
                message: 'Permintaan yang sama masih sedang diproses.',
                details: { requestId: 'sedang diproses' },
              });
            }
            if (existing.status === 'CANCELLED') {
              throw new ConflictException({
                message: 'Surat dengan permintaan ini sudah dibatalkan.',
                details: { requestId: 'sudah dibatalkan' },
              });
            }
            if (existing.status !== 'GENERATED') {
              const claimed = await tx.letter.update({
                where: { id: existing.id, status: existing.status, updatedAt: existing.updatedAt },
                data: { status: 'RENDERING', updatedAt: new Date(), failedAt: null, error: null },
              });
              return { letter: claimed, created: false };
            }
            return { letter: existing, created: false };
          }

          let letterNumber: string;
          let numberKey: string;
          const manual = !!prepared.customNumber;
          const isTaken = async (number: string, key: string) => {
            // Nomor manual dapat sama dengan hasil counter otomatis.
            const canonical = number.toUpperCase();
            await tx.$executeRaw`SELECT pg_advisory_xact_lock(${this.advisoryKey('number:' + canonical)})`;
            return tx.letter.findFirst({
              where: {
                OR: [
                  { numberKey: { in: [key, 'M:' + canonical, 'A:' + canonical] } },
                  { letterNumber: { equals: number, mode: 'insensitive' } },
                ],
              },
              select: { id: true },
            });
          };

          if (manual) {
            letterNumber = prepared.customNumber;
            numberKey = this.numberKeyFor(letterNumber, true);
            if (await isTaken(letterNumber, numberKey)) {
              throw new ConflictException({
                message: 'Nomor surat sudah digunakan',
                details: { nomorSuratCustom: 'nomor harus unik' },
              });
            }
          } else {
            // Nomor lama (termasuk duplikat warisan) tidak memiliki numberKey,
            // sehingga pengecekan juga membandingkan letterNumber apa adanya.
            let allocated: { letterNumber: string; sequence: number } | null = null;
            for (let attempt = 0; attempt < 100; attempt += 1) {
              const candidate = await this.numbering.allocate(
                tx,
                prepared.archiveCode,
                prepared.year,
              );
              const key = this.numberKeyFor(candidate.letterNumber, false);
              if (!(await isTaken(candidate.letterNumber, key))) {
                allocated = candidate;
                break;
              }
            }
            if (!allocated) {
              throw new InternalServerErrorException(
                'Nomor surat otomatis tidak dapat dialokasikan. Hubungi admin TU.',
              );
            }
            letterNumber = allocated.letterNumber;
            numberKey = this.numberKeyFor(letterNumber, false);
          }

          const finalContext = { ...prepared.context, nomor_surat: letterNumber };
          const recipients = prepared.people.map((person, index) => ({
            kind: person.kind,
            employeeId: person.kind === 'EMPLOYEE' ? person.recordId : null,
            studentId: person.kind === 'STUDENT' ? person.recordId : null,
            name: person.name,
            identifier: person.identifier,
            position: index + 1,
            snapshot: person.fields as Prisma.InputJsonValue,
          }));

          const createdLetter = await tx.letter.create({
            data: {
              requestId,
              numberKey,
              letterNumber,
              status: 'RENDERING',
              letterTypeKey: prepared.template.key,
              letterTypeLabel: prepared.template.label,
              category: prepared.template.category,
              templateId: prepared.template.id,
              templateVersionId: prepared.version.id,
              templateVersion: prepared.version.version,
              templateSha256: prepared.version.compiledSha256,
              archiveCode: prepared.archiveCode,
              letterDate: new Date(`${prepared.letterDate}T00:00:00.000Z`),
              applicantName: prepared.applicantName,
              applicantIdentifier: prepared.applicantIdentifier || null,
              purpose: prepared.purpose.slice(0, 500) || null,
              payload: prepared.payload as Prisma.InputJsonValue,
              payloadSnapshot: {
                ...prepared.payload,
                number: letterNumber,
                context: finalContext,
              } as Prisma.InputJsonValue,
              templateSnapshot: {
                id: prepared.template.id,
                key: prepared.template.key,
                label: prepared.template.label,
                version: prepared.version.version,
                sha256: prepared.version.compiledSha256,
                originalFilename: prepared.version.originalFilename,
              } as Prisma.InputJsonValue,
              payloadHash: prepared.payloadHash,
              createdById: actor?.id ?? null,
              actorName,
              actorRole,
              primaryEmployeeId:
                prepared.primary?.kind === 'EMPLOYEE' ? prepared.primary.recordId : null,
              primaryStudentId:
                prepared.primary?.kind === 'STUDENT' ? prepared.primary.recordId : null,
              recipients: { create: recipients },
            },
          });

          return { letter: createdLetter, created: true };
        },
        { timeout: 20_000 },
      )
      .catch((error: unknown) => {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
          throw new ConflictException('Nomor atau permintaan surat sudah digunakan');
        }
        throw error;
      });

    try {
      return await this.renderAndStore(letter, prepared, compiled, actor, meta, dto.output);
    } catch (error) {
      // Pertahankan DOCX yang sudah terbit bila konversi PDF gagal.
      await this.prisma.letter.updateMany({
        where: { id: letter.id, status: 'RENDERING', updatedAt: letter.updatedAt },
        data: { status: 'FAILED', failedAt: new Date(), error: 'Penyimpanan surat gagal' },
      });
      throw error;
    }
  }

  private async renderAndStore(
    letter: {
      updatedAt: Date;
      id: string;
      letterNumber: string | null;
      status: string;
      payloadSnapshot: Prisma.JsonValue;
    },
    prepared: PreparedLetter,
    compiled: Buffer,
    actor: AuthUser | undefined,
    meta: ActorMeta,
    requestedFormat: 'docx' | 'pdf',
  ): Promise<RenderedFile> {
    const existing = await this.prisma.archiveFile.findFirst({
      where: { letterId: letter.id, format: 'DOCX' },
    });
    let docx: Buffer;
    let filename = this.buildFilename(prepared, 'docx');

    if (letter.status === 'GENERATED' && existing) {
      docx = await this.readVerified(existing);
      filename = existing.filename;
    } else {
      const snapshot = (letter.payloadSnapshot ?? {}) as { context?: Record<string, unknown> };
      const context = {
        ...prepared.context,
        ...(snapshot.context ?? {}),
        nomor_surat: letter.letterNumber || prepared.customNumber,
      };
      try {
        docx = this.renderDocx(compiled, context);
      } catch {
        await this.prisma.letter.update({
          where: { id: letter.id, status: 'RENDERING', updatedAt: letter.updatedAt },
          data: {
            status: 'FAILED',
            failedAt: new Date(),
            error: 'Render dokumen gagal',
          },
        });
        await this.audit.record({
          actor,
          action: AUDIT_ACTIONS.LETTER_FAILED,
          entityType: 'letter',
          entityId: letter.id,
          metadata: { letterTypeKey: prepared.template.key },
          ipAddress: meta.ip,
          userAgent: meta.userAgent,
        });
        throw new InternalServerErrorException({
          message: 'Dokumen gagal dibuat. Hubungi admin TU.',
        });
      }

      await this.persistArtifact(letter.id, docx, 'docx', filename);
      await this.prisma.letter.update({
        where: { id: letter.id, status: 'RENDERING', updatedAt: letter.updatedAt },
        data: {
          status: 'GENERATED',
          generatedAt: new Date(),
          failedAt: null,
          error: null,
        },
      });
      await this.audit.record({
        actor,
        action: AUDIT_ACTIONS.LETTER_GENERATED,
        entityType: 'letter',
        entityId: letter.id,
        metadata: {
          letterTypeKey: prepared.template.key,
          archiveCode: prepared.archiveCode,
          templateVersion: prepared.version.version,
        },
        ipAddress: meta.ip,
        userAgent: meta.userAgent,
      });
    }

    if (requestedFormat === 'pdf') {
      const stored =
        existing &&
        (await this.prisma.archiveFile.findUnique({
          where: { letterId_format: { letterId: letter.id, format: 'PDF' } },
        }));
      if (stored)
        return {
          buffer: await this.readVerified(stored),
          filename: stored.filename,
          mimeType: PDF_MIME,
          letterNumber: letter.letterNumber ?? '',
          letterId: letter.id,
          status: 'GENERATED',
        };
      const pdf = await this.pdf.convert(docx, prepared.template.key);
      const pdfFilename = this.buildFilename(prepared, 'pdf');
      const published = await this.persistArtifact(letter.id, pdf, 'pdf', pdfFilename);
      return {
        buffer: await this.readVerified(published),
        filename: published.filename,
        mimeType: PDF_MIME,
        letterNumber: letter.letterNumber ?? '',
        letterId: letter.id,
        status: 'GENERATED',
      };
    }

    return {
      buffer: docx,
      filename,
      mimeType: DOCX_MIME,
      letterNumber: letter.letterNumber ?? '',
      letterId: letter.id,
      status: 'GENERATED',
    };
  }

  preview(dto: PreviewLetterDto, actor: AuthUser | undefined) {
    return this.context
      .prepare(dto, actor)
      .then((prepared) => this.context.toPreview(prepared, actor?.role ?? 'PUBLIC'));
  }

  async listTypes(actor: AuthUser | undefined) {
    const role = actor?.role ?? 'PUBLIC';
    const items = await this.templates.listForRole(role);
    const codes =
      role === 'PUBLIC'
        ? []
        : await this.prisma.archiveCode.findMany({
            where: { active: true },
            select: { kode: true, keterangan: true },
            orderBy: { kode: 'asc' },
          });
    return {
      items: items.map((item) => ({
        ...item,
        fields: item.fields.map((field) =>
          field.name === 'kode_arsip'
            ? { ...field, options: codes.map((code) => `${code.kode} - ${code.keterangan}`) }
            : field,
        ),
      })),
      publicGenerationEnabled: this.config.publicLettersEnabled,
    };
  }

  private historyWhere(query: LetterHistoryQueryDto): Prisma.LetterWhereInput {
    const where: Prisma.LetterWhereInput = {};
    const q = normalizeText(query.q);
    if (q) {
      where.OR = [
        { letterNumber: { contains: q, mode: 'insensitive' } },
        { applicantName: { contains: q, mode: 'insensitive' } },
        { applicantIdentifier: { contains: q } },
        { purpose: { contains: q, mode: 'insensitive' } },
        { letterTypeLabel: { contains: q, mode: 'insensitive' } },
      ];
    }
    if (query.status) where.status = query.status;
    if (query.jenis) where.letterTypeKey = query.jenis;
    if (query.category) where.category = query.category;
    if (query.operator) where.actorName = query.operator;
    if (query.start || query.end) {
      const start = query.start ?? '2000-01-01';
      const end = query.end ?? wibToday();
      if (start > end) {
        throw new BadRequestException({
          message: 'Rentang tanggal tidak valid',
          details: { end: 'tanggal awal harus sebelum tanggal akhir' },
        });
      }
      try {
        const range = wibDayRange(start, end);
        where.createdAt = { gte: range.start, lt: range.end };
      } catch {
        throw new BadRequestException({
          message: 'Tanggal filter tidak valid',
          details: { start: 'gunakan tanggal YYYY-MM-DD yang valid' },
        });
      }
    }
    return where;
  }

  async recoverStale() {
    return this.prisma.letter.updateMany({
      where: { status: 'RENDERING', updatedAt: { lt: new Date(Date.now() - 10 * 60_000) } },
      data: {
        status: 'FAILED',
        failedAt: new Date(),
        error: 'Pemrosesan melewati 10 menit. Periksa arsip sebelum mengulang.',
      },
    });
  }

  async onModuleInit() {
    await this.recoverStale();
  }

  async history(query: LetterHistoryQueryDto) {
    await this.recoverStale();
    const where = this.historyWhere(query);
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.letter.count({ where }),
      this.prisma.letter.findMany({
        where,
        orderBy: [{ createdAt: query.order }, { id: query.order }],
        skip: (query.page - 1) * query.perPage,
        take: query.perPage,
        select: {
          id: true,
          letterNumber: true,
          letterTypeKey: true,
          letterTypeLabel: true,
          category: true,
          status: true,
          applicantName: true,
          applicantIdentifier: true,
          purpose: true,
          actorName: true,
          actorRole: true,
          createdAt: true,
          createdById: true,
          letterDate: true,
          files: { select: { format: true } },
          recipients: { select: { name: true, position: true } },
        },
      }),
    ]);

    return paginated(
      rows.map((row) => ({
        id: row.id,
        letterNumber: row.letterNumber,
        letterTypeKey: row.letterTypeKey,
        letterTypeLabel: row.letterTypeLabel,
        category: row.category,
        status: row.status,
        applicantName: row.applicantName,
        applicantIdentifier: row.applicantIdentifier,
        purpose: row.purpose,
        actorName: row.actorName,
        actorRole: row.actorRole,
        createdAt: row.createdAt.toISOString(),
        createdAtDisplay: formatWibTimestamp(row.createdAt),
        letterDate: row.letterDate.toISOString().slice(0, 10),
        recipients: row.recipients.sort((a, b) => a.position - b.position).map((item) => item.name),
        formats: row.files.map((file) => file.format),
      })),
      total,
      query.page,
      query.perPage,
    );
  }

  async detail(id: string) {
    const letter = await this.prisma.letter.findUnique({
      where: { id },
      include: {
        files: true,
        recipients: { orderBy: { position: 'asc' } },
        cancelledByUser: { select: { username: true } },
      },
    });
    if (!letter) throw new NotFoundException('Riwayat surat tidak ditemukan');

    return {
      id: letter.id,
      letterNumber: letter.letterNumber,
      requestId: letter.requestId,
      letterTypeKey: letter.letterTypeKey,
      letterTypeLabel: letter.letterTypeLabel,
      category: letter.category,
      status: letter.status,
      archiveCode: letter.archiveCode,
      letterDate: letter.letterDate.toISOString().slice(0, 10),
      letterDateDisplay: formatIndonesianDate(letter.letterDate),
      applicantName: letter.applicantName,
      applicantIdentifier: letter.applicantIdentifier,
      purpose: letter.purpose,
      actorName: letter.actorName,
      actorRole: letter.actorRole,
      createdAt: letter.createdAt.toISOString(),
      createdAtDisplay: formatWibTimestamp(letter.createdAt),
      updatedAt: letter.updatedAt.toISOString(),
      generatedAt: letter.generatedAt?.toISOString() ?? null,
      error: letter.error ? 'Pembuatan surat gagal. Hubungi admin TU.' : null,
      template: letter.templateSnapshot,
      templateVersion: letter.templateVersion,
      payload: letter.payload,
      recipients: letter.recipients.map((item) => ({
        position: item.position,
        name: item.name,
        identifier: item.identifier,
        kind: item.kind,
        snapshot: item.snapshot,
      })),
      files: letter.files.map((file) => ({
        format: file.format,
        filename: file.filename,
        size: file.size,
        sha256: file.sha256,
        createdAt: file.createdAt.toISOString(),
      })),
      cancellation: letter.cancelledAt
        ? {
            cancelledAt: letter.cancelledAt.toISOString(),
            cancelledAtDisplay: formatWibTimestamp(letter.cancelledAt),
            cancelledBy: letter.cancelledBy,
            reason: letter.cancelReason,
          }
        : null,
    };
  }

  async cancel(id: string, dto: CancelLetterDto, actor: AuthUser, meta: ActorMeta) {
    const letter = await this.prisma.letter.findUnique({ where: { id } });
    if (!letter) throw new NotFoundException('Riwayat surat tidak ditemukan');
    if (letter.status === 'CANCELLED') {
      throw new ConflictException('Surat sudah dibatalkan sebelumnya');
    }
    const reason = normalizeText(dto.reason);
    if (reason.length < 5) {
      throw new UnprocessableEntityException({
        message: 'Alasan pembatalan belum valid',
        details: { reason: 'minimal 5 karakter' },
      });
    }

    const updated = await this.prisma.letter
      .update({
        where: { id, status: letter.status, updatedAt: letter.updatedAt },
        data: {
          status: 'CANCELLED',
          cancelledAt: new Date(),
          cancelledById: actor.id,
          cancelledBy: actor.username,
          cancelReason: reason.slice(0, 300),
        },
      })
      .catch((error: unknown) => {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025')
          throw new ConflictException('Status berubah, periksa kembali riwayat surat.');
        throw error;
      });

    await this.audit.record({
      actor,
      action: AUDIT_ACTIONS.LETTER_CANCELLED,
      entityType: 'letter',
      entityId: id,
      metadata: { letterTypeKey: letter.letterTypeKey },
      ipAddress: meta.ip,
      userAgent: meta.userAgent,
    });

    return {
      id: updated.id,
      status: updated.status,
      cancelledAt: updated.cancelledAt?.toISOString() ?? null,
      cancelledBy: updated.cancelledBy,
      reason: updated.cancelReason,
    };
  }

  async download(
    id: string,
    format: 'docx' | 'pdf',
    actor: AuthUser,
    meta: ActorMeta,
  ): Promise<{ buffer: Buffer; filename: string; mimeType: string }> {
    const letter = await this.prisma.letter.findUnique({
      where: { id },
      include: { files: true },
    });
    if (!letter) throw new NotFoundException('Riwayat surat tidak ditemukan');

    const docxFile = letter.files.find((file) => file.format === 'DOCX');
    if (!docxFile) {
      throw new NotFoundException('Dokumen sumber belum tersedia untuk surat ini');
    }

    let file = letter.files.find((item) => item.format === (format === 'pdf' ? 'PDF' : 'DOCX'));
    if (!file && format === 'pdf') {
      const docx = await this.readVerified(docxFile);
      const pdf = await this.pdf.convert(docx, letter.letterTypeKey);
      const filename = docxFile.filename.replace(/\.docx$/i, '.pdf');
      file = await this.persistArtifact(letter.id, pdf, 'pdf', filename);
    }
    if (!file) throw new NotFoundException('Format dokumen tidak tersedia');

    const buffer = await this.readVerified(file);

    await this.audit.record({
      actor,
      action: AUDIT_ACTIONS.ARCHIVE_DOWNLOADED,
      entityType: 'letter',
      entityId: letter.id,
      metadata: { format: file.format },
      ipAddress: meta.ip,
      userAgent: meta.userAgent,
    });

    return {
      buffer,
      filename: file.filename,
      mimeType: file.format === 'PDF' ? PDF_MIME : DOCX_MIME,
    };
  }

  async exportHistory(
    query: LetterHistoryQueryDto,
    actor: AuthUser,
    meta: ActorMeta,
  ): Promise<{ buffer: Readable; filename: string }> {
    const file = await this.exportCsv(query);
    await this.audit.record({
      actor,
      action: AUDIT_ACTIONS.LETTER_EXPORTED,
      entityType: 'letter',
      metadata: { format: 'csv' },
      ipAddress: meta.ip,
      userAgent: meta.userAgent,
    });
    return file;
  }

  async exportCsv(query: LetterHistoryQueryDto): Promise<{ buffer: Readable; filename: string }> {
    const where = this.historyWhere(query);
    const buffer = Readable.from(this.csvRows(where, query.order), { objectMode: false });
    return { buffer, filename: 'riwayat-surat-' + wibToday() + '.csv' };
  }

  private async *csvRows(where: Prisma.LetterWhereInput, order: 'asc' | 'desc') {
    const header = [
      'nomor_surat',
      'dibuat',
      'jenis',
      'pemohon',
      'identitas',
      'kategori',
      'keperluan',
      'status',
      'operator',
      'versi_template',
    ];
    yield '\uFEFF' + header.join(',');
    let cursor: string | undefined;
    while (true) {
      const rows = await this.prisma.letter.findMany({
        where,
        orderBy: [{ createdAt: order }, { id: order }],
        take: 500,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
        select: {
          id: true,
          letterNumber: true,
          createdAt: true,
          letterTypeLabel: true,
          applicantName: true,
          applicantIdentifier: true,
          category: true,
          purpose: true,
          status: true,
          actorName: true,
          templateVersion: true,
        },
      });
      for (const row of rows) {
        yield (
          '\r\n' +
          [
            row.letterNumber ?? '',
            formatWibTimestamp(row.createdAt),
            row.letterTypeLabel,
            row.applicantName,
            row.applicantIdentifier ?? '',
            row.category,
            row.purpose ?? '',
            row.status,
            row.actorName,
            row.templateVersion ?? '',
          ]
            .map((value) => csvCell(value))
            .map((value) => `"${String(value).replace(/"/g, '""')}"`)
            .join(',')
        );
      }
      if (rows.length < 500) return;
      cursor = rows.at(-1)?.id;
    }
  }
}

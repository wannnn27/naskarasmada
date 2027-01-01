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
import { Letter, Prisma } from '@prisma/client';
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
import { LetterContextService, PreparedLetter, PREVIEW_NUMBER } from './letter-context.service';
import { PublicServiceUnavailableException } from '../../common/http/service-unavailable.exception';
import { PreviewCache } from './preview-cache';
import { documentPreview } from './document-preview';
import { identityFields } from './manual-people';
import { NumberingService } from './numbering.service';
import { PdfService } from './pdf.service';
import {
  CancelLetterDto,
  GenerateLetterDto,
  LetterHistoryQueryDto,
  DocumentPreviewDto,
} from './dto/letter.dto';
import { LetterTemplatesService } from '../letter-templates/letter-templates.service';

const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const PDF_MIME = 'application/pdf';

interface ActorMeta {
  ip: string;
  userAgent: string;
}

interface RenderedFile {
  receipt: string;
  buffer: Buffer;
  filename: string;
  mimeType: string;
  letterNumber: string;
  letterId: string;
  status: string;
}

@Injectable()
export class LettersService {
  private readonly previews = new PreviewCache();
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

  private previewHash(prepared: PreparedLetter, number: string) {
    return this.sha256(
      Buffer.from(
        JSON.stringify([
          prepared.version.id,
          prepared.version.compiledSha256,
          prepared.payloadHash,
          number,
        ]),
      ),
    );
  }

  private checkPreview(dto: GenerateLetterDto, prepared: PreparedLetter, number: string) {
    if (dto.previewHash && dto.previewHash !== this.previewHash(prepared, number)) {
      throw new ConflictException({
        message: 'Nomor, data, atau template telah berubah. Perbarui pratinjau sebelum mengunduh.',
        details: { previewHash: 'Pratinjau kedaluwarsa' },
      });
    }
  }

  // Revisions are separate records. Serialize finalization on the source so two
  // admins cannot confirm competing corrections to the same archived version.
  private async revisionSource(
    db: Prisma.TransactionClient,
    id: string,
    key: string,
    currentId?: string,
  ) {
    const source = await db.letter.findFirst({
      where: {
        id,
        letterTypeKey: key,
        status: 'GENERATED',
        files: { some: {} },
        revisions: {
          none: {
            status: 'GENERATED',
            files: { some: {} },
            ...(currentId ? { id: { not: currentId } } : {}),
          },
        },
      },
      select: { letterNumber: true },
    });
    if (!source)
      throw new ConflictException('Buka versi terbaru dari surat yang masih aktif di Arsip.');
    return source;
  }

  // The same receipt becomes the archive ID. A lost acknowledgement response
  // can be retried safely, even from another server instance.
  async confirmDownload(id: string, receipt: string, actor: AuthUser | undefined, meta: ActorMeta) {
    const format = await this.prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM "Letter" WHERE id=${id} FOR UPDATE`;
        const letter = await tx.letter.findUnique({ where: { id } });
        if (
          !letter ||
          letter.createdById !== (actor?.id ?? null) ||
          letter.actorRole !== (actor?.role ?? 'PUBLIC')
        ) {
          throw new NotFoundException('Unduhan tidak ditemukan');
        }
        if (
          await tx.archiveFile.findFirst({
            where: { id: receipt, letterId: id },
          })
        )
          return null;
        if (letter.status !== 'GENERATED')
          throw new ConflictException('Surat belum siap diarsipkan');
        const file = await tx.pendingDownload.findFirst({
          where: { id: receipt, letterId: id },
        });
        if (!file) throw new NotFoundException('Unduhan kedaluwarsa. Unduh kembali surat ini.');
        if (letter.revisionOfId && !(await tx.archiveFile.count({ where: { letterId: id } }))) {
          await tx.$queryRaw`SELECT id FROM "Letter" WHERE id=${letter.revisionOfId} FOR UPDATE`;
          await this.revisionSource(tx, letter.revisionOfId, letter.letterTypeKey, id);
        }
        const buffer = Buffer.from(file.content);
        const sha256 = this.sha256(buffer);
        const pdf = file.format === 'PDF';
        const storageKey = this.storage.buildLetterKey(id, sha256, pdf ? 'pdf' : 'docx');
        await this.storage.put(storageKey, buffer, tx);
        await tx.archiveFile.create({
          data: {
            id: receipt,
            letterId: id,
            format: file.format,
            filename: file.filename,
            mimeType: pdf ? PDF_MIME : DOCX_MIME,
            size: buffer.length,
            sha256,
            storageKey,
          },
        });
        await tx.pendingDownload.delete({ where: { id: receipt } });
        return file.format;
      },
      { timeout: 15000 },
    );
    if (format)
      await this.audit.record({
        actor,
        action: AUDIT_ACTIONS.ARCHIVE_DOWNLOADED,
        entityType: 'letter',
        entityId: id,
        metadata: { format },
        ipAddress: meta.ip,
        userAgent: meta.userAgent,
      });
  }

  /** Allocate only on download. A preview never consumes a number. */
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
    await this.cleanPendingDownloads();
    const requestId = normalizeText(dto.requestId) || randomUUID();
    const actorName = actor?.username ?? 'public';
    const actorRole = actor?.role ?? 'PUBLIC';

    const letter = await this.prisma
      .$transaction(
        async (tx) => {
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(${this.advisoryKey(requestId)})`;

          const existing = await tx.letter.findUnique({ where: { requestId } });
          if (existing) {
            if (
              existing.createdById !== (actor?.id ?? null) ||
              existing.actorName !== actorName ||
              existing.actorRole !== actorRole
            ) {
              throw new ForbiddenException({
                message: 'Permintaan ini milik pengguna lain. Mulai surat baru.',
                details: { requestId: 'permintaan milik pengguna lain' },
              });
            }
            this.checkPreview(
              dto,
              prepared,
              actor ? (existing.letterNumber ?? '') : PREVIEW_NUMBER,
            );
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
                where: {
                  id: existing.id,
                  status: existing.status,
                  updatedAt: existing.updatedAt,
                },
                data: {
                  status: 'RENDERING',
                  updatedAt: new Date(),
                  failedAt: null,
                  error: null,
                },
              });
              return claimed;
            }
            return existing;
          }

          let letterNumber: string;
          let numberKey: string | null;
          const source = dto.revisionOfId
            ? await this.revisionSource(tx, dto.revisionOfId, dto.templateKey)
            : null;
          const manual = !!prepared.customNumber;
          const isTaken = async (number: string, key: string) => {
            // Nomor manual dapat sama dengan hasil counter otomatis.
            const canonical = number.toUpperCase();
            await tx.$executeRaw`SELECT pg_advisory_xact_lock(${this.advisoryKey('number:' + canonical)})`;
            return tx.letter.findFirst({
              where: {
                OR: [
                  {
                    numberKey: {
                      in: [key, 'M:' + canonical, 'A:' + canonical],
                    },
                  },
                  { letterNumber: { equals: number, mode: 'insensitive' } },
                ],
              },
              select: { id: true },
            });
          };

          if (manual) {
            letterNumber = prepared.customNumber;
            // Only a linked revision may use its parent's exact number.
            numberKey =
              source?.letterNumber === letterNumber ? null : this.numberKeyFor(letterNumber, true);
            if (numberKey && (await isTaken(letterNumber, numberKey))) {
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

          // Roll back the counter as well if another user took the previewed number.
          this.checkPreview(dto, prepared, actor ? letterNumber : PREVIEW_NUMBER);
          const finalContext = {
            ...prepared.context,
            nomor_surat: letterNumber,
          };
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
              revisionOfId: dto.revisionOfId,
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

          return createdLetter;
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
      return await this.prepareDownload(letter, prepared, compiled, actor, meta, dto.output);
    } catch (error) {
      // A failed conversion never publishes the intermediate Word document.
      await this.prisma.letter.updateMany({
        where: {
          id: letter.id,
          status: 'RENDERING',
          updatedAt: letter.updatedAt,
        },
        data: {
          status: 'FAILED',
          failedAt: new Date(),
          error: 'Penyimpanan surat gagal',
        },
      });
      throw error;
    }
  }

  private async prepareDownload(
    letter: Letter,
    prepared: PreparedLetter,
    compiled: Buffer,
    actor: AuthUser | undefined,
    meta: ActorMeta,
    output: 'docx' | 'pdf',
  ): Promise<RenderedFile> {
    const format = output === 'pdf' ? 'PDF' : 'DOCX';
    const where = { letterId_format: { letterId: letter.id, format } } as const;
    const metadata = {
      letterId: letter.id,
      letterNumber: letter.letterNumber ?? '',
      status: 'GENERATED',
      mimeType: output === 'pdf' ? PDF_MIME : DOCX_MIME,
    };
    if (letter.status === 'GENERATED') {
      const saved = await this.prisma.archiveFile.findUnique({ where });
      if (saved)
        return {
          ...metadata,
          receipt: saved.id,
          filename: saved.filename,
          buffer: await this.readVerified(saved),
        };
      const pending = await this.prisma.pendingDownload.findUnique({ where });
      if (pending)
        return {
          ...metadata,
          receipt: pending.id,
          filename: pending.filename,
          buffer: Buffer.from(pending.content),
        };
    }

    // Derive this key from validated data and the number actually allocated.
    // A client-supplied hash cannot select files belonging to another draft.
    const key = this.previewHash(prepared, letter.letterNumber ?? '');
    const cached = this.previews.get(key);
    const snapshot = letter.payloadSnapshot as {
      context: Record<string, unknown>;
    };
    let docx: Buffer;
    try {
      docx = cached?.docx ?? this.renderDocx(compiled, snapshot.context);
    } catch {
      await this.audit.record({
        actor,
        action: AUDIT_ACTIONS.LETTER_FAILED,
        entityType: 'letter',
        entityId: letter.id,
        metadata: { letterTypeKey: prepared.template.key },
        ipAddress: meta.ip,
        userAgent: meta.userAgent,
      });
      throw new InternalServerErrorException('Dokumen gagal dibuat. Hubungi admin TU.');
    }
    const buffer =
      output === 'pdf'
        ? (cached?.pdf ?? (await this.pdf.convert(docx, prepared.template.key)))
        : docx;
    if (!cached && output === 'pdf') this.previews.set(key, { docx, pdf: buffer });
    const filename = this.buildFilename(prepared, output);

    // Conversion runs outside the lock. Recheck under lock so concurrent
    // retries always serve the very same bytes, including PDF timestamps.
    const file = await this.prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM "Letter" WHERE id=${letter.id} FOR UPDATE`;
        if (letter.status === 'RENDERING') {
          await tx.letter.update({
            where: {
              id: letter.id,
              status: 'RENDERING',
              updatedAt: letter.updatedAt,
            },
            data: {
              status: 'GENERATED',
              generatedAt: new Date(),
              failedAt: null,
              error: null,
            },
          });
        } else {
          const current = await tx.letter.findUniqueOrThrow({
            where: { id: letter.id },
          });
          if (current.status !== 'GENERATED')
            throw new ConflictException('Status surat telah berubah.');
          const saved = await tx.archiveFile.findUnique({ where });
          if (saved) return saved;
        }
        return tx.pendingDownload.upsert({
          where,
          create: {
            letterId: letter.id,
            format,
            filename,
            content: new Uint8Array(buffer),
          },
          update: {},
        });
      },
      { timeout: 15000 },
    );

    if (letter.status === 'RENDERING')
      await this.audit.record({
        actor,
        action: AUDIT_ACTIONS.LETTER_GENERATED,
        entityType: 'letter',
        entityId: letter.id,
        metadata: {
          letterTypeKey: prepared.template.key,
          archiveCode: prepared.archiveCode,
          templateVersion: prepared.version.version,
          ...(letter.revisionOfId ? { revisionOfId: letter.revisionOfId } : {}),
        },
        ipAddress: meta.ip,
        userAgent: meta.userAgent,
      });
    return {
      ...metadata,
      receipt: file.id,
      filename: file.filename,
      buffer: 'content' in file ? Buffer.from(file.content) : await this.readVerified(file),
    };
  }

  async preview(dto: DocumentPreviewDto, actor: AuthUser | undefined) {
    const prepared = await this.context.prepare(dto, actor);
    if (dto.revisionOfId) await this.revisionSource(this.prisma, dto.revisionOfId, dto.templateKey);
    const summary = this.context.toPreview(prepared, actor?.role ?? 'PUBLIC');
    let number = summary.number;
    // Public drafts hide internal numbering. Only replace the placeholder
    // after the same request and payload have a confirmed Word download.
    let confirmedWord: Buffer | undefined;
    if (!actor && dto.confirmedRequestId) {
      const letter = await this.prisma.letter.findUnique({
        where: { requestId: dto.confirmedRequestId },
        select: {
          actorRole: true,
          status: true,
          payloadHash: true,
          templateVersionId: true,
          letterNumber: true,
          files: {
            where: { format: 'DOCX' },
            select: { storageKey: true, sha256: true },
          },
        },
      });
      if (
        letter?.actorRole !== 'PUBLIC' ||
        letter.status !== 'GENERATED' ||
        letter.payloadHash !== prepared.payloadHash ||
        letter.templateVersionId !== prepared.version.id ||
        !letter.letterNumber ||
        !letter.files[0]
      ) {
        throw new NotFoundException('Unduhan tidak ditemukan');
      }
      number = letter.letterNumber;
      confirmedWord = await this.readVerified(letter.files[0]);
    }
    if (actor && !prepared.customNumber) {
      const { archiveCode: code, year } = prepared;
      const counter = await this.prisma.numberCounter.findUnique({
        where: { code_year: { code, year } },
      });
      const candidates = Array.from({ length: 100 }, (_, i) =>
        this.numbering.format(code, (counter?.lastSeq ?? 0) + i + 1, year),
      );
      const taken = await this.prisma.letter.findMany({
        where: { letterNumber: { in: candidates, mode: 'insensitive' } },
        select: { letterNumber: true },
      });
      const used = new Set(taken.map((item) => item.letterNumber?.toUpperCase()));
      const next = candidates.find((candidate) => !used.has(candidate.toUpperCase()));
      if (!next) throw new ConflictException('Nomor otomatis belum tersedia. Hubungi admin TU.');
      number = next;
    }
    const previewHash = this.previewHash(prepared, number);
    const cached = this.previews.get(previewHash);
    const docx =
      confirmedWord ??
      cached?.docx ??
      this.renderDocx(
        await this.readVerified({
          storageKey: prepared.version.compiledStorageKey,
          sha256: prepared.version.compiledSha256,
        }),
        {
          ...prepared.context,
          nomor_surat: number,
          ...(!actor ? { kode_arsip: '' } : {}),
        },
      );
    let pdf = cached?.pdf;
    if (!pdf) {
      try {
        pdf = await this.pdf.convert(docx, prepared.template.key);
        this.previews.set(previewHash, { docx, pdf });
      } catch (error) {
        // Word remains available if the optional converter is missing or busy.
        if (!(error instanceof PublicServiceUnavailableException)) throw error;
      }
    }
    return {
      ...summary,
      number,
      previewHash,
      pdfBase64: pdf?.toString('base64'),
      document: documentPreview(docx),
    };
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
      items: items.map(({ identityTags, ...item }) => ({
        ...item,
        identityFields:
          item.personMode === 'NONE' ? [] : identityFields(item.category, identityTags),
        fields: item.fields.map((field) =>
          field.name === 'kode_arsip'
            ? {
                ...field,
                options: codes.map((code) => `${code.kode} - ${code.keterangan}`),
              }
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

  private async cleanPendingDownloads() {
    await this.prisma.pendingDownload.deleteMany({
      where: { createdAt: { lt: new Date(Date.now() - 24 * 60 * 60_000) } },
    });
  }

  async recoverStale() {
    return this.prisma.letter.updateMany({
      where: {
        status: 'RENDERING',
        updatedAt: { lt: new Date(Date.now() - 10 * 60_000) },
      },
      data: {
        status: 'FAILED',
        failedAt: new Date(),
        error: 'Pemrosesan melewati 10 menit. Periksa arsip sebelum mengulang.',
      },
    });
  }

  async onModuleInit() {
    await this.recoverStale();
    await this.cleanPendingDownloads();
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
        revisionOf: { select: { id: true, letterNumber: true } },
        revisions: {
          where: { status: 'GENERATED', files: { some: {} } },
          select: { id: true, letterNumber: true },
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
        cancelledByUser: { select: { username: true } },
      },
    });
    if (!letter) throw new NotFoundException('Riwayat surat tidak ditemukan');

    return {
      id: letter.id,
      letterNumber: letter.letterNumber,
      requestId: letter.requestId,
      revisionOf: letter.revisionOf,
      latestRevision: letter.revisions[0] ?? null,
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

    const requested = format === 'pdf' ? 'PDF' : 'DOCX';
    const file = letter.files.find((item) => item.format === requested);
    let buffer: Buffer;
    let filename: string;
    if (file) {
      buffer = await this.readVerified(file);
      filename = file.filename;
    } else {
      // A PDF preview from history must not create an extra archive.
      const source = letter.files.find((item) => item.format === 'DOCX');
      if (!source || format !== 'pdf') throw new NotFoundException('Format dokumen tidak tersedia');
      buffer = await this.pdf.convert(await this.readVerified(source), letter.letterTypeKey);
      filename = source.filename.replace(/\.docx$/i, '.pdf');
    }

    await this.audit.record({
      actor,
      action: AUDIT_ACTIONS.ARCHIVE_DOWNLOADED,
      entityType: 'letter',
      entityId: letter.id,
      metadata: { format: requested },
      ipAddress: meta.ip,
      userAgent: meta.userAgent,
    });

    return {
      buffer,
      filename,
      mimeType: requested === 'PDF' ? PDF_MIME : DOCX_MIME,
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
    const buffer = Readable.from(this.csvRows(where, query.order), {
      objectMode: false,
    });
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

import {
  BadRequestException,
  ConflictException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createHash } from 'crypto';
import { promises as fs } from 'fs';
import path from 'path';
import { AuditService } from '../audit-logs/audit.service';
import { AUDIT_ACTIONS } from '../audit-logs/audit-actions';
import { AuthUser } from '../../common/types/auth-user';
import { AppConfigService } from '../../config/app-config.service';
import { PrismaService } from '../../database/prisma.service';
import { StorageService } from '../../storage/storage.service';
import { normalizeText, formatWibTimestamp, wibToday } from '../../common/utils/date';
import { sanitizeFilename, validateSafeText } from '../../common/utils/text';
import { throwValidation } from '../../common/utils/validation';
import {
  BUILTIN_TEMPLATES,
  BuiltinTemplateDefinition,
  LetterFieldDefinition,
  SYSTEM_TEMPLATE_VARIABLES,
} from './builtin-registry';
import { compileTemplate, TemplateConversionError } from './template-converter';
import {
  DocxValidationError,
  inspectTemplate,
  PERSON_FIELDS,
  TemplateInspection,
} from './template-inspector';
import {
  CreateLetterTemplateDto,
  LetterTemplateQueryDto,
  UpdateLetterTemplateDto,
} from './dto/letter-template.dto';

const CUSTOM_FIELD_RE = /^[a-z][a-z0-9_]{0,49}$/;
const MAX_CUSTOM_FIELDS = 30;
const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

const DEFAULT_ARCHIVE_CODES: Record<string, string> = {
  '000': 'Umum / Surat Pengantar dan Undangan',
  '400.3.8.6': 'Rekomendasi Siswa',
  '400.3.8.8': 'Surat Keterangan Kehilangan',
  '400.3.8.9': 'Izin Siswa',
  '400.3.8.10': 'Dispensasi Siswa',
  '800.1.11': 'Kepegawaian / Izin dan Keterangan Guru',
  '800.1.11.1': 'Surat Tugas Guru dan Staf',
  '800.1.11.2': 'Izin Sakit Guru dan Staf',
  '800.1.11.4': 'Cuti Guru dan Staf',
};

export interface TemplateListItem {
  id: string;
  key: string;
  label: string;
  description: string;
  category: 'GURU' | 'MURID' | 'UMUM';
  signer: 'KEPSEK' | 'PEMOHON' | 'WALI';
  personMode: 'NONE' | 'SINGLE' | 'MULTIPLE';
  maxPeople: number | null;
  icon: string | null;
  badge: string | null;
  defaultCode: string;
  isBuiltin: boolean;
  active: boolean;
  version: number | null;
  versionId: string | null;
  versionCreatedAt: string | null;
  fields: LetterFieldDefinition[];
  sourceFilename: string | null;
}

export function titleizeField(name: string): string {
  const abbreviations: Record<string, string> = { nip: 'NIP', nis: 'NIS', nisn: 'NISN' };
  return name
    .split('_')
    .map((part) => abbreviations[part] ?? part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export function deriveFields(variables: string[]): LetterFieldDefinition[] {
  return variables
    .filter((name) => !SYSTEM_TEMPLATE_VARIABLES.has(name))
    .map((name) => ({
      name,
      label: titleizeField(name),
      type: name.startsWith('tanggal_') ? 'date' : 'text',
      required: true,
      maxLength: 500,
    }));
}

function asFieldList(value: Prisma.JsonValue | null): LetterFieldDefinition[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter(
      (item): item is Prisma.JsonObject =>
        !!item && typeof item === 'object' && !Array.isArray(item),
    )
    .map((item) => ({
      name: String(item.name ?? ''),
      label: String(item.label ?? item.name ?? ''),
      type: (['text', 'textarea', 'date', 'select'].includes(String(item.type))
        ? String(item.type)
        : 'text') as LetterFieldDefinition['type'],
      required: item.required === undefined ? true : Boolean(item.required),
      ...(item.default !== undefined ? { default: String(item.default) } : {}),
      ...(item.maxLength !== undefined ? { maxLength: Number(item.maxLength) } : {}),
      ...(Array.isArray(item.options) ? { options: item.options.map(String) } : {}),
      ...(item.rows !== undefined ? { rows: Number(item.rows) } : {}),
      ...(item.placeholder !== undefined ? { placeholder: String(item.placeholder) } : {}),
    }))
    .filter(
      (item) => CUSTOM_FIELD_RE.test(item.name) && !Object.hasOwn(Object.prototype, item.name),
    );
}

@Injectable()
export class LetterTemplatesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly audit: AuditService,
    private readonly config: AppConfigService,
  ) {}

  private sha256(buffer: Buffer): string {
    return createHash('sha256').update(buffer).digest('hex');
  }

  private builtinByKey(key: string): BuiltinTemplateDefinition | undefined {
    return BUILTIN_TEMPLATES.find((item) => item.key === key);
  }

  private async ensureArchiveCode(kode: string): Promise<void> {
    const existing = await this.prisma.archiveCode.findUnique({ where: { kode } });
    if (existing) return;
    await this.prisma.archiveCode.create({
      data: {
        kode,
        keterangan: DEFAULT_ARCHIVE_CODES[kode] ?? 'Klasifikasi arsip surat',
      },
    });
  }

  /**
   * Validasi kontrak template: placeholder wajib, batas field kustom, dan
   * field personel di dalam loop. Mengembalikan daftar field untuk form.
   */
  private assertPolicy(
    meta: {
      key: string;
      signer: 'KEPSEK' | 'PEMOHON' | 'WALI';
      personMode: 'NONE' | 'SINGLE' | 'MULTIPLE';
      category: 'GURU' | 'MURID' | 'UMUM';
    },
    inspection: TemplateInspection,
  ): { fields: LetterFieldDefinition[]; customVariables: string[] } {
    const errors: Record<string, string> = {};
    const present = new Set([
      ...inspection.variables,
      ...inspection.personFields,
      ...inspection.loops,
    ]);

    const required = ['nomor_surat', 'tanggal_surat'];
    if (meta.personMode === 'SINGLE') required.push('nama');
    if (meta.personMode === 'MULTIPLE') required.push('people');
    const missing = required.filter((name) => !present.has(name));
    if (missing.length > 0) {
      errors.template_file = `placeholder wajib belum ada: ${missing.join(', ')}`;
    }

    if (inspection.loops.includes('students')) {
      errors.template_file = 'loop students tidak didukung; gunakan people untuk multi-personel';
    }

    const customVariables = inspection.variables.filter(
      (name) => !SYSTEM_TEMPLATE_VARIABLES.has(name),
    );
    if (customVariables.length > MAX_CUSTOM_FIELDS) {
      errors.template_file = `maksimal ${MAX_CUSTOM_FIELDS} field tambahan`;
    } else {
      const invalid = customVariables.filter(
        (name) => !CUSTOM_FIELD_RE.test(name) || Object.hasOwn(Object.prototype, name),
      );
      if (invalid.length > 0) {
        errors.template_file = `nama field tambahan tidak valid: ${invalid.join(', ')}`;
      }
    }

    const unknownPersonFields = inspection.personFields.filter((name) => !PERSON_FIELDS.has(name));
    if (unknownPersonFields.length > 0) {
      errors.template_file = `field personel tidak dikenal di dalam loop: ${unknownPersonFields.join(', ')}`;
    }

    if (meta.signer === 'WALI' && !present.has('nama_wali')) {
      errors.template_file = 'penandatangan wali memerlukan placeholder {{ nama_wali }}';
    }
    if (meta.signer === 'PEMOHON' && meta.personMode === 'NONE') {
      errors.signer = 'penandatangan pemohon memerlukan pilihan personel';
    }
    if (meta.category === 'UMUM' && meta.personMode !== 'NONE') {
      errors.personMode = 'kategori umum harus memakai mode tanpa personel';
    }
    if (meta.category !== 'UMUM' && meta.personMode === 'NONE') {
      errors.personMode = 'kategori guru atau murid harus memilih personel';
    }

    throwValidation('Template belum valid', errors);

    const builtin = this.builtinByKey(meta.key);
    return {
      fields: builtin ? builtin.fields : deriveFields(inspection.variables),
      customVariables,
    };
  }

  private async createVersion(
    templateId: string,
    source: Buffer,
    originalFilename: string,
    actorId: string | null,
    meta: {
      key: string;
      signer: 'KEPSEK' | 'PEMOHON' | 'WALI';
      personMode: 'NONE' | 'SINGLE' | 'MULTIPLE';
      category: 'GURU' | 'MURID' | 'UMUM';
    },
    notes?: string,
  ) {
    let compiled: ReturnType<typeof compileTemplate>;
    try {
      compiled = compileTemplate(source);
    } catch (error) {
      if (error instanceof TemplateConversionError) {
        throw new BadRequestException({
          message: 'Template belum valid',
          details: { template_file: error.message.slice(0, 300) },
        });
      }
      throw error;
    }

    let inspection: TemplateInspection;
    try {
      inspection = inspectTemplate(compiled.buffer);
    } catch (error) {
      if (error instanceof DocxValidationError) {
        throw new BadRequestException({
          message: 'Template belum valid',
          details: { template_file: error.message.slice(0, 300) },
        });
      }
      throw error;
    }

    const { fields } = this.assertPolicy(meta, inspection);

    const originalSha256 = this.sha256(source);
    const compiledSha256 = this.sha256(compiled.buffer);
    const record = await this.prisma.$transaction(
      async (tx) => {
        // Serialize version allocation and both writes for one template only.
        await tx.$queryRaw`SELECT id FROM "LetterTemplate" WHERE id=${templateId} FOR UPDATE`;
        const maxVersion = await tx.letterTemplateVersion.aggregate({
          where: { templateId },
          _max: { version: true },
        });
        const version = (maxVersion._max.version ?? 0) + 1;

        const sourceKey = this.storage.buildTemplateSourceKey(templateId, version);
        const compiledKey = this.storage.buildTemplateCompiledKey(templateId, version);
        await this.storage.put(sourceKey, source);
        await this.storage.put(compiledKey, compiled.buffer);

        const created = await tx.letterTemplateVersion.create({
          data: {
            templateId,
            version,
            originalFilename: sanitizeFilename(originalFilename, `${meta.key}.docx`),
            originalMimeType: DOCX_MIME,
            originalSize: source.length,
            originalSha256,
            originalStorageKey: sourceKey,
            compiledFilename: `${meta.key}-v${version}.docx`,
            compiledStorageKey: compiledKey,
            compiledSha256,
            fields: fields as unknown as Prisma.InputJsonValue,
            notes: notes ?? null,
            createdById: actorId,
          },
        });
        await tx.letterTemplate.update({
          where: { id: templateId },
          data: { currentVersionId: created.id },
        });
        await tx.letterTemplateVersion.updateMany({
          where: { templateId, id: { not: created.id }, status: 'ACTIVE' },
          data: { status: 'ARCHIVED' },
        });
        return created;
      },
      { timeout: 20000 },
    );

    return { record, fields, conversionNotes: compiled.notes, inspection };
  }

  /** Sinkronisasi 13 template bawaan dari aset ke database (idempoten). */
  async syncBuiltins(actor?: AuthUser | null): Promise<{
    created: string[];
    updated: string[];
    skipped: string[];
  }> {
    const created: string[] = [];
    const updated: string[] = [];
    const skipped: string[] = [];

    for (const definition of BUILTIN_TEMPLATES) {
      await this.ensureArchiveCode(definition.defaultCode);
      const existing = await this.prisma.letterTemplate.findUnique({
        where: { key: definition.key },
        include: { currentVersion: true },
      });

      if (existing?.currentVersion) {
        // Seed rutin hanya memperbarui versi bawaan. Pertahankan unggahan sekolah.
        if (
          !actor &&
          !['Template bawaan versi awal', 'Sinkronisasi aset template bawaan'].includes(
            existing.currentVersion.notes ?? '',
          )
        ) {
          skipped.push(definition.key);
          continue;
        }
        const assetPath = path.resolve(
          process.cwd(),
          'assets',
          'templates',
          definition.templateFile,
        );
        const asset = await fs.readFile(assetPath);
        const sha = this.sha256(asset);
        if (sha !== existing.currentVersion.originalSha256) {
          await this.createVersion(
            existing.id,
            asset,
            definition.templateFile,
            actor?.id ?? null,
            definition,
            'Sinkronisasi aset template bawaan',
          );
          updated.push(definition.key);
        } else {
          skipped.push(definition.key);
        }
        continue;
      }

      const assetPath = path.resolve(process.cwd(), 'assets', 'templates', definition.templateFile);
      const asset = await fs.readFile(assetPath);
      const template = existing
        ? existing
        : await this.prisma.letterTemplate.create({
            data: {
              key: definition.key,
              label: definition.label,
              description: definition.description,
              category: definition.category,
              signer: definition.signer,
              personMode: definition.personMode,
              maxPeople: definition.maxPeople ?? null,
              icon: definition.icon,
              badge: definition.badge,
              defaultCode: definition.defaultCode,
              contextDefaults: (definition.contextDefaults ?? undefined) as
                Prisma.InputJsonValue | undefined,
              isBuiltin: true,
              active: true,
            },
          });

      await this.createVersion(
        template.id,
        asset,
        definition.templateFile,
        actor?.id ?? null,
        definition,
        'Template bawaan versi awal',
      );
      created.push(definition.key);
    }

    return { created, updated, skipped };
  }

  private mapTemplate(template: {
    id: string;
    key: string;
    label: string;
    description: string;
    category: 'GURU' | 'MURID' | 'UMUM';
    signer: 'KEPSEK' | 'PEMOHON' | 'WALI';
    personMode: 'NONE' | 'SINGLE' | 'MULTIPLE';
    maxPeople: number | null;
    icon: string | null;
    badge: string | null;
    defaultCode: string;
    isBuiltin: boolean;
    active: boolean;
    currentVersion: {
      id: string;
      version: number;
      fields: Prisma.JsonValue;
      originalFilename: string;
      createdAt: Date;
    } | null;
  }): TemplateListItem {
    return {
      id: template.id,
      key: template.key,
      label: template.label,
      description: template.description,
      category: template.category,
      signer: template.signer,
      personMode: template.personMode,
      maxPeople: template.maxPeople,
      icon: template.icon,
      badge: template.badge,
      defaultCode: template.defaultCode,
      isBuiltin: template.isBuiltin,
      active: template.active,
      version: template.currentVersion?.version ?? null,
      versionId: template.currentVersion?.id ?? null,
      versionCreatedAt: template.currentVersion
        ? formatWibTimestamp(template.currentVersion.createdAt)
        : null,
      fields: asFieldList(template.currentVersion?.fields ?? null),
      sourceFilename: template.currentVersion?.originalFilename ?? null,
    };
  }

  private findTemplates(query: LetterTemplateQueryDto) {
    return this.prisma.letterTemplate.findMany({
      where: {
        ...(query.category ? { category: query.category } : {}),
        ...(query.includeInactive ? {} : { active: true }),
      },
      include: { currentVersion: true },
      orderBy: [{ category: 'asc' }, { label: 'asc' }],
    });
  }

  async list(query: LetterTemplateQueryDto) {
    const templates = await this.findTemplates(query);
    return {
      maxTemplateBytes: this.config.maxTemplateBytes,
      items: templates.map((template) => this.mapTemplate(template)),
    };
  }

  async findActiveByKey(key: string) {
    const template = await this.prisma.letterTemplate.findUnique({
      where: { key: normalizeText(key) },
      include: { currentVersion: true },
    });
    if (!template || !template.active || !template.currentVersion) {
      throw new NotFoundException('Jenis surat tidak tersedia atau tidak aktif');
    }
    return {
      template,
      version: template.currentVersion,
      fields: asFieldList(template.currentVersion.fields),
      defaults: (template.contextDefaults ?? null) as Record<string, string> | null,
    };
  }

  // Only ask for optional personal information used by this DOCX version.
  private readonly identityTags = new Map<string, string[]>();
  async getIdentityTags(version: { compiledStorageKey: string; compiledSha256: string }) {
    const key = version.compiledSha256;
    const known = this.identityTags.get(key);
    if (known) return known;
    const file = await this.storage.get(version.compiledStorageKey);
    if (this.sha256(file) !== key)
      throw new InternalServerErrorException('Template gagal diverifikasi.');
    const inspection = inspectTemplate(file);
    const tags = [
      ...new Set(
        [...inspection.variables, ...inspection.personFields, ...inspection.conditions].filter(
          (tag) => PERSON_FIELDS.has(tag),
        ),
      ),
    ];
    if (this.identityTags.size >= 256) this.identityTags.clear();
    this.identityTags.set(key, tags);
    return tags;
  }

  async listForRole(role: 'PUBLIC' | 'OPERATOR' | 'ADMIN') {
    const templates = await this.findTemplates({});
    const items = await Promise.all(
      templates.map(async (template) => ({
        ...this.mapTemplate(template),
        identityTags:
          template.personMode !== 'NONE' && template.currentVersion
            ? await this.getIdentityTags(template.currentVersion)
            : [],
      })),
    );
    return items
      .filter((item) => item.versionId)
      .map((item) => ({
        ...item,
        ...(role === 'PUBLIC'
          ? { sourceFilename: undefined, versionId: undefined, versionCreatedAt: undefined }
          : {}),
        defaultCode: role === 'PUBLIC' ? undefined : item.defaultCode,
        fields: [
          {
            name: 'tanggal_surat',
            label: 'Tanggal Surat',
            type: 'date' as const,
            required: true,
            default: wibToday(),
          },
          ...(role === 'PUBLIC'
            ? []
            : [
                {
                  name: 'kode_arsip',
                  label: 'Kode Klasifikasi Arsip',
                  type: 'select' as const,
                  required: true,
                  default: item.defaultCode,
                  options: [] as string[],
                },
              ]),
          ...(role === 'ADMIN'
            ? [
                {
                  name: 'nomor_surat_custom',
                  label: 'Nomor Surat Manual (Opsional)',
                  type: 'text' as const,
                  required: false,
                  maxLength: 100,
                },
              ]
            : []),
          ...item.fields,
        ],
      }));
  }

  async createCustom(
    dto: CreateLetterTemplateDto,
    file: { buffer: Buffer; originalname: string; mimetype: string; size: number },
    actor: AuthUser,
  ) {
    const errors: Record<string, string> = {};
    const labelError = validateSafeText(dto.label, { maxLength: 120 });
    if (labelError) errors.label = labelError;
    const descriptionError = validateSafeText(dto.description, { maxLength: 300 });
    if (descriptionError) errors.description = descriptionError;
    if (!file || !file.buffer?.length) {
      errors.template_file = 'file DOCX wajib dipilih';
    } else if (!/\.docx$/i.test(file.originalname)) {
      errors.template_file = 'Pilih berkas .docx';
    } else if (file.size > this.config.maxTemplateBytes) {
      errors.template_file = `ukuran template maksimal ${Math.round(
        this.config.maxTemplateBytes / (1024 * 1024),
      )} MB`;
    }
    if (dto.maxPeople !== undefined && dto.personMode !== 'MULTIPLE') {
      errors.maxPeople = 'batas hanya berlaku untuk mode banyak personel';
    }
    const code = await this.prisma.archiveCode.findUnique({ where: { kode: dto.defaultCode } });
    if (!code) errors.defaultCode = 'kode klasifikasi tidak terdaftar';
    throwValidation('Template belum valid', errors);

    const duplicate = await this.prisma.letterTemplate.findUnique({ where: { key: dto.key } });
    if (duplicate) throw new ConflictException('Key template sudah digunakan');

    const template = await this.prisma.letterTemplate.create({
      data: {
        key: dto.key,
        label: normalizeText(dto.label),
        description: normalizeText(dto.description),
        category: dto.category,
        signer: dto.signer,
        personMode: dto.personMode,
        maxPeople: dto.personMode === 'MULTIPLE' ? (dto.maxPeople ?? null) : null,
        icon: normalizeText(dto.icon) || 'file-text',
        badge: normalizeText(dto.badge) || 'Template Admin',
        defaultCode: dto.defaultCode,
        isBuiltin: false,
        active: true,
      },
    });

    try {
      await this.createVersion(
        template.id,
        file.buffer,
        file.originalname,
        actor.id,
        {
          key: template.key,
          signer: template.signer,
          personMode: template.personMode,
          category: template.category,
        },
        'Unggahan template kustom',
      );
    } catch (error) {
      await this.prisma.letterTemplate
        .delete({ where: { id: template.id } })
        .catch(() => undefined);
      throw error;
    }

    await this.audit.record({
      actor,
      action: AUDIT_ACTIONS.TEMPLATE_CREATED,
      entityType: 'letter_template',
      entityId: template.id,
      metadata: { key: template.key, category: template.category },
    });

    return this.getById(template.id);
  }

  async addVersion(id: string, file: { buffer: Buffer; originalname: string }, actor: AuthUser) {
    const template = await this.prisma.letterTemplate.findUnique({ where: { id } });
    if (!template) throw new NotFoundException('Template tidak ditemukan');
    if (!file?.buffer?.length) throw new BadRequestException('file DOCX wajib dipilih');
    if (!/\.docx$/i.test(file.originalname)) throw new BadRequestException('Pilih berkas .docx');
    if (file.buffer.length > this.config.maxTemplateBytes) {
      throw new BadRequestException(
        `ukuran template maksimal ${Math.round(this.config.maxTemplateBytes / (1024 * 1024))} MB`,
      );
    }

    await this.createVersion(template.id, file.buffer, file.originalname, actor.id, {
      key: template.key,
      signer: template.signer,
      personMode: template.personMode,
      category: template.category,
    });

    await this.audit.record({
      actor,
      action: AUDIT_ACTIONS.TEMPLATE_VERSION_CREATED,
      entityType: 'letter_template',
      entityId: template.id,
      metadata: { key: template.key },
    });

    return this.getById(template.id);
  }

  async versions(id: string) {
    const versions = await this.prisma.letterTemplateVersion.findMany({
      where: { templateId: id },
      orderBy: { version: 'desc' },
      select: { id: true, version: true, originalFilename: true, createdAt: true },
    });
    return versions.map((row) => ({ ...row, createdAt: formatWibTimestamp(row.createdAt) }));
  }

  async getById(id: string) {
    const template = await this.prisma.letterTemplate.findUnique({
      where: { id },
      include: { currentVersion: true },
    });
    if (!template) throw new NotFoundException('Template tidak ditemukan');
    return this.mapTemplate(template);
  }

  async update(id: string, dto: UpdateLetterTemplateDto, actor: AuthUser) {
    const template = await this.prisma.letterTemplate.findUnique({ where: { id } });
    if (!template) throw new NotFoundException('Template tidak ditemukan');

    if (dto.defaultCode && dto.defaultCode !== template.defaultCode) {
      const code = await this.prisma.archiveCode.findUnique({ where: { kode: dto.defaultCode } });
      if (!code) throw new BadRequestException('kode klasifikasi tidak terdaftar');
    }
    if (dto.description !== undefined && validateSafeText(dto.description, { maxLength: 300 })) {
      throw new BadRequestException('Deskripsi template tidak valid');
    }
    const labelError =
      dto.label !== undefined ? validateSafeText(dto.label, { maxLength: 120 }) : null;
    if (labelError)
      throw new BadRequestException({
        message: 'Template belum valid',
        details: { label: labelError },
      });

    const updated = await this.prisma.letterTemplate.update({
      where: { id },
      data: {
        ...(dto.label !== undefined ? { label: normalizeText(dto.label) } : {}),
        ...(dto.description !== undefined ? { description: normalizeText(dto.description) } : {}),
        ...(dto.defaultCode !== undefined ? { defaultCode: dto.defaultCode } : {}),
        ...(dto.icon !== undefined ? { icon: normalizeText(dto.icon) || null } : {}),
        ...(dto.badge !== undefined ? { badge: normalizeText(dto.badge) || null } : {}),
        ...(dto.active !== undefined ? { active: dto.active } : {}),
      },
    });

    if (dto.active !== undefined) {
      await this.audit.record({
        actor,
        action: dto.active ? AUDIT_ACTIONS.TEMPLATE_ACTIVATED : AUDIT_ACTIONS.TEMPLATE_DEACTIVATED,
        entityType: 'letter_template',
        entityId: updated.id,
        metadata: { key: updated.key },
      });
    }

    return this.getById(id);
  }

  async deactivate(id: string, actor: AuthUser) {
    return this.update(id, { active: false }, actor);
  }

  async downloadVersion(
    versionId: string,
    kind: 'source' | 'compiled',
    actor: AuthUser,
  ): Promise<{ buffer: Buffer; filename: string; mimeType: string }> {
    const version = await this.prisma.letterTemplateVersion.findUnique({
      where: { id: versionId },
      include: { template: { select: { key: true } } },
    });
    if (!version) throw new NotFoundException('Versi template tidak ditemukan');
    const key = kind === 'compiled' ? version.compiledStorageKey : version.originalStorageKey;
    const filename =
      kind === 'compiled'
        ? version.compiledFilename
        : `${version.template.key}-v${version.version}-sumber.docx`;
    const buffer = await this.storage.get(key);
    if (
      this.sha256(buffer) !==
      (kind === 'compiled' ? version.compiledSha256 : version.originalSha256)
    ) {
      throw new InternalServerErrorException('Berkas template tidak sesuai dengan versi tersimpan');
    }
    await this.audit.record({
      actor,
      action: AUDIT_ACTIONS.TEMPLATE_DOWNLOADED,
      entityType: 'letter_template_version',
      entityId: version.id,
      metadata: { kind },
    });
    return { buffer, filename, mimeType: DOCX_MIME };
  }
}

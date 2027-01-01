import { ForbiddenException, Injectable, UnprocessableEntityException } from '@nestjs/common';
import { createHash } from 'crypto';
import { isEmail } from 'class-validator';
import { LetterTemplate, LetterTemplateVersion } from '@prisma/client';
import { AppConfigService } from '../../config/app-config.service';
import { PrismaService } from '../../database/prisma.service';
import { AuthUser } from '../../common/types/auth-user';
import { LetterTemplatesService } from '../letter-templates/letter-templates.service';
import { LetterFieldDefinition } from '../letter-templates/builtin-registry';
import { formatIndonesianDate, isValidIsoDate, normalizeText } from '../../common/utils/date';
import { validateSafeText } from '../../common/utils/text';
import { manualPeople } from './manual-people';
import { GenerateLetterDto, PreviewLetterDto } from './dto/letter.dto';

export interface LetterPerson {
  kind: 'EMPLOYEE' | 'STUDENT';
  recordId: string | null;
  name: string;
  identifier: string;
  fields: Record<string, string>;
}

export interface LetterSigner {
  name: string;
  nip: string;
  jabatan: string;
  role: string;
}

export interface PreparedLetter {
  template: LetterTemplate;
  version: LetterTemplateVersion;
  fields: LetterFieldDefinition[];
  letterDate: string;
  year: number;
  archiveCode: string;
  archiveCodeLabel: string;
  customNumber: string;
  people: LetterPerson[];
  primary: LetterPerson | null;
  signer: LetterSigner;
  context: Record<string, unknown>;
  normalizedFields: Record<string, string>;
  fieldValues: Array<{ name: string; label: string; value: string }>;
  purpose: string;
  applicantName: string;
  applicantIdentifier: string;
  payload: Record<string, unknown>;
  payloadHash: string;
}

export const PREVIEW_NUMBER = 'Otomatis saat unduh';

const LEGACY_EMPTY_KEYS = [
  'nip',
  'nis',
  'nisn',
  'kelas',
  'jabatan',
  'golongan',
  'ttl',
  'jk',
  'agama',
  'keperluan',
  'nama_wali',
] as const;

const PURPOSE_FIELDS = [
  'keperluan',
  'acara',
  'nama_kegiatan',
  'latar_kegiatan',
  'keterangan_pengantar',
  'jenis_barang',
  'keterangan',
];

const PROTECTED_FIELDS = new Set([
  'nomor_surat',
  'nomor_surat_custom',
  'tanggal_surat',
  'tanggal_surat_iso',
  'kode_arsip',
  'penandatangan',
  'penandatangan_id',
  'penandatangan_nama',
  'penandatangan_jabatan',
  'penandatangan_id_label',
  'nama_kepsek',
  'nip_kepsek',
  'people',
  'students',
  'nama_penandatangan',
  'nip_penandatangan',
  'jabatan_penandatangan',
  'peran_penandatangan',
]);

function unprocessable(message: string, details: Record<string, string>): never {
  throw new UnprocessableEntityException({ message, details });
}

function sortDeep(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortDeep);
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(record).sort()) {
      sorted[key] = sortDeep(record[key]);
    }
    return sorted;
  }
  return value;
}

function stablePayloadHash(
  payload: Record<string, unknown>,
  context: Record<string, unknown>,
): string {
  const material = JSON.stringify(sortDeep({ payload, context }));
  return `v1:${createHash('sha256').update(material).digest('hex')}`;
}

@Injectable()
export class LetterContextService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly templates: LetterTemplatesService,
    private readonly config: AppConfigService,
  ) {}

  private async loadPeople(kind: 'GURU' | 'MURID', ids: string[]) {
    const result = new Map<string, LetterPerson>();
    if (kind === 'GURU') {
      const employees = await this.prisma.employee.findMany({
        where: { active: true, nip: { in: ids } },
      });
      for (const employee of employees)
        result.set(employee.nip, {
          kind: 'EMPLOYEE',
          recordId: employee.id,
          name: employee.nama,
          identifier: employee.nip,
          fields: {
            nama: employee.nama,
            nip: employee.nip,
            jabatan: employee.jabatan,
            golongan: employee.golongan ?? '',
            ttl: employee.ttl ?? '',
            status_pegawai: employee.statusPegawai ?? '',
            tmt_golongan: employee.tmtGolongan ?? '',
            kedudukan: employee.kedudukan ?? '',
          },
        });
      return result;
    }

    const students = await this.prisma.student.findMany({
      where: { active: true, OR: [{ nis: { in: ids } }, { nisn: { in: ids } }] },
    });
    for (const student of students) {
      const person: LetterPerson = {
        kind: 'STUDENT',
        recordId: student.id,
        name: student.nama,
        identifier: student.nis,
        fields: {
          nama: student.nama,
          nis: student.nis,
          nisn: student.nisn,
          kelas: student.kelas,
          jk: student.jenisKelamin ?? '',
          agama: student.agama ?? '',
          mapel_pilihan: student.mapelPilihan ?? '',
        },
      };
      result.set(student.nis, person);
      if (student.nisn && !result.has(student.nisn)) result.set(student.nisn, person);
    }
    return result;
  }

  private async resolveHeadmaster(): Promise<LetterSigner | null> {
    const nip = normalizeText(this.config.headmasterNip);
    let employee = nip
      ? await this.prisma.employee.findFirst({ where: { nip, active: true } })
      : null;
    if (!employee) {
      employee = await this.prisma.employee.findFirst({
        where: {
          active: true,
          OR: [
            { kedudukan: { contains: 'Kepala Sekolah', mode: 'insensitive' } },
            { jabatan: { contains: 'Kepala Sekolah', mode: 'insensitive' } },
          ],
        },
        orderBy: { updatedAt: 'desc' },
      });
    }
    if (!employee) return null;
    return {
      name: employee.nama,
      nip: employee.nip,
      jabatan: employee.jabatan,
      role: 'Kepala Sekolah',
    };
  }

  async prepare(
    dto: GenerateLetterDto | PreviewLetterDto,
    actor: AuthUser | undefined,
  ): Promise<PreparedLetter> {
    if (!actor && !this.config.publicLettersEnabled) {
      unprocessable('Pembuatan surat publik sedang dinonaktifkan', {
        _form: 'Hubungi Tata Usaha untuk mengajukan surat.',
      });
    }

    const { template, version, fields, defaults } = await this.templates.findActiveByKey(
      dto.templateKey,
    );
    if (dto.revisionOfId && actor?.role !== 'ADMIN') {
      throw new ForbiddenException('Hanya admin TU yang dapat memperbaiki arsip.');
    }
    if (!actor && (dto.personId || dto.personIds)) {
      unprocessable('Masukkan identitas secara mandiri.', {
        person: 'Data master hanya tersedia bagi petugas TU.',
      });
    }
    const role = actor ? actor.role : 'PUBLIC';
    const errors: Record<string, string> = {};

    // ---- Tanggal surat -------------------------------------------------
    const letterDate = normalizeText(dto.tanggalSurat);
    if (!isValidIsoDate(letterDate)) {
      errors.tanggalSurat = 'gunakan format tanggal YYYY-MM-DD yang valid';
    }

    // ---- Kode klasifikasi ----------------------------------------------
    const postedCode = normalizeText(dto.kodeArsip);
    let archiveCode = template.defaultCode;
    if (postedCode) {
      if (role === 'PUBLIC') {
        errors.kodeArsip = 'kode klasifikasi ditentukan otomatis oleh sistem';
      } else {
        archiveCode = postedCode;
      }
    }
    const codeRecord = await this.prisma.archiveCode.findUnique({ where: { kode: archiveCode } });
    if (!codeRecord || !codeRecord.active) {
      errors.kodeArsip = 'kode klasifikasi tidak terdaftar pada master arsip';
    }

    // ---- Nomor manual ---------------------------------------------------
    const customNumber = normalizeText(dto.nomorSuratCustom);
    if (customNumber) {
      if (role !== 'ADMIN') {
        errors.nomorSuratCustom = 'nomor manual hanya dapat diisi oleh admin';
      } else if (!/^[A-Za-z0-9][A-Za-z0-9./ _-]{2,99}$/.test(customNumber)) {
        errors.nomorSuratCustom =
          'gunakan 3-100 karakter berupa huruf, angka, spasi, titik, garis, atau slash';
      }
    }

    // ---- Field dinamis --------------------------------------------------
    const postedFields = dto.fields ?? {};
    const allowedFields = new Set(fields.map((field) => field.name));
    for (const key of Object.keys(postedFields)) {
      if (PROTECTED_FIELDS.has(key)) {
        errors[key] = 'nilai ini dikelola oleh sistem';
      } else if (!allowedFields.has(key) || typeof postedFields[key] !== 'string') {
        errors.fields = 'field tidak dikenal atau nilainya bukan teks';
      }
    }

    if (Object.keys(errors).length) unprocessable('Data surat belum valid', errors);

    const normalizedFields: Record<string, string> = {};
    const fieldValues: Array<{ name: string; label: string; value: string }> = [];
    const dateValues: Record<string, string> = {};

    for (const definition of fields) {
      const rawValue = normalizeText(postedFields[definition.name] ?? definition.default ?? '');
      const required = definition.required !== false;
      const errorKey = `fields.${definition.name}`;

      if (definition.type === 'date') {
        if (!rawValue) {
          if (required) errors[errorKey] = 'tanggal wajib diisi';
          normalizedFields[definition.name] = '';
          continue;
        }
        if (!isValidIsoDate(rawValue)) {
          errors[errorKey] = 'gunakan format tanggal YYYY-MM-DD yang valid';
          continue;
        }
        dateValues[definition.name] = rawValue;
        normalizedFields[definition.name] = rawValue;
        fieldValues.push({
          name: definition.name,
          label: definition.label,
          value: formatIndonesianDate(rawValue),
        });
        continue;
      }

      if (definition.type === 'select') {
        if (!(definition.options ?? []).includes(rawValue)) {
          errors[errorKey] = 'pilihan tidak valid';
          continue;
        }
        normalizedFields[definition.name] = rawValue;
        fieldValues.push({ name: definition.name, label: definition.label, value: rawValue });
        continue;
      }

      const safeTextError = validateSafeText(rawValue, {
        maxLength: definition.maxLength ?? 500,
        allowEmpty: !required,
      });
      if (rawValue && template.key === 'surat_rekomendasi_murid') {
        if (definition.name === 'nip_guru_pendamping' && !/^\d{18}$/.test(rawValue)) {
          errors[errorKey] = 'NIP harus tepat 18 digit';
        }
        if (definition.name === 'email_guru_pendamping' && !isEmail(rawValue)) {
          errors[errorKey] = 'alamat email tidak valid';
        }
        if (
          definition.name === 'telepon_guru_pendamping' &&
          !/^\+?\d{7,15}$/.test(rawValue.replace(/[ ().-]/g, ''))
        ) {
          errors[errorKey] = 'nomor telepon tidak valid';
        }
      }
      if (safeTextError) {
        errors[errorKey] = safeTextError;
        continue;
      }
      normalizedFields[definition.name] = rawValue;
      fieldValues.push({ name: definition.name, label: definition.label, value: rawValue });
    }

    if (
      dateValues.tanggal_mulai &&
      dateValues.tanggal_selesai &&
      dateValues.tanggal_selesai < dateValues.tanggal_mulai
    ) {
      errors['fields.tanggal_selesai'] = 'tidak boleh lebih awal dari tanggal mulai';
    }

    // ---- Personel -------------------------------------------------------
    const mode = template.personMode;
    const people: LetterPerson[] = [];
    if (mode === 'NONE' && (dto.personId || dto.personIds?.length)) {
      errors.personId = 'jenis surat ini tidak menerima data personel';
    }
    if (
      (mode === 'SINGLE' &&
        ((dto.personIds?.length ?? 0) > 1 || (dto.personId && dto.personIds))) ||
      (mode === 'MULTIPLE' && dto.personId)
    ) {
      errors.personId = 'pilihan personel tidak sesuai dengan jenis surat';
    }
    if (dto.manualPeople) {
      if (mode === 'NONE' || dto.personId || dto.personIds || (actor && !dto.revisionOfId))
        unprocessable('Data personel tidak sesuai.', {
          person: 'Gunakan satu sumber identitas yang sesuai.',
        });
      people.push(
        ...manualPeople(
          dto.manualPeople,
          template.category,
          mode === 'SINGLE' ? 1 : (template.maxPeople ?? 100),
          await this.templates.getIdentityTags(version),
        ),
      );
    } else if (mode !== 'NONE' && !actor) {
      errors.person = 'Lengkapi identitas pemohon.';
    } else if (mode !== 'NONE') {
      const identifiers =
        mode === 'MULTIPLE'
          ? (dto.personIds ?? []).map((item) => normalizeText(item)).filter(Boolean)
          : [normalizeText(dto.personId ?? dto.personIds?.[0] ?? '')].filter(Boolean);
      const errorKey = mode === 'MULTIPLE' ? 'personIds' : 'personId';

      if (identifiers.length === 0) {
        errors[errorKey] = 'pilih minimal satu personel';
      } else if (template.maxPeople && identifiers.length > template.maxPeople) {
        errors[errorKey] = `maksimal ${template.maxPeople} personel dalam satu surat`;
      } else if (new Set(identifiers).size !== identifiers.length) {
        errors[errorKey] = 'personel yang sama tidak boleh dipilih dua kali';
      } else if (identifiers.some((id) => !/^\d{1,24}$/.test(id))) {
        errors[errorKey] = 'setiap identifier personel harus berupa angka';
      } else {
        const records = await this.loadPeople(
          template.category === 'GURU' ? 'GURU' : 'MURID',
          identifiers,
        );
        const seen = new Set<string>();
        for (const identifier of identifiers) {
          const person = records.get(identifier);
          if (!person?.recordId) {
            errors[errorKey] = 'data personel tidak ditemukan';
            break;
          }
          if (seen.has(person.recordId)) {
            errors[errorKey] = 'personel yang sama tidak boleh dipilih dua kali';
            break;
          }
          seen.add(person.recordId);
          people.push(person);
        }
      }
    }

    if (Object.keys(errors).length > 0) {
      unprocessable('Data surat belum valid', errors);
    }

    // ---- Penandatangan --------------------------------------------------
    let signer: LetterSigner | null;
    if (template.signer === 'PEMOHON') {
      const person = people[0];
      signer = person
        ? {
            name: person.name,
            nip: person.fields.nip ?? '',
            jabatan: person.fields.jabatan ?? 'Pemohon',
            role: 'Pemohon',
          }
        : null;
    } else if (template.signer === 'WALI') {
      signer = {
        name: normalizedFields.nama_wali ?? '',
        nip: '',
        jabatan: 'Orang Tua / Wali',
        role: 'Orang Tua / Wali',
      };
    } else {
      signer = await this.resolveHeadmaster();
      if (signer && !actor) signer.nip = '';
    }

    if (!signer) {
      unprocessable('Penandatangan surat belum tersedia', {
        _form:
          template.signer === 'KEPSEK'
            ? 'Data kepala sekolah belum tersedia pada master pegawai. Hubungi admin.'
            : 'Pilih personel penandatangan terlebih dahulu',
      });
    }

    // ---- Konteks template ----------------------------------------------
    const primary = people[0] ?? null;
    const context: Record<string, unknown> = { ...(primary?.fields ?? {}) };
    for (const key of LEGACY_EMPTY_KEYS) {
      if (context[key] === undefined) context[key] = '';
    }
    context.people = people.map((person, index) => ({
      ...person.fields,
      index: index + 1,
      index0: index,
      revindex: people.length - index,
      revindex0: people.length - index - 1,
    }));
    context.students = people
      .filter((person) => person.kind === 'STUDENT')
      .map((person) => ({
        nama: person.fields.nama,
        nis: person.fields.nis,
        nisn: person.fields.nisn,
        kelas: person.fields.kelas,
      }));
    if (defaults) {
      for (const [key, value] of Object.entries(defaults)) {
        context[key] = String(value);
      }
    }
    for (const [name, value] of Object.entries(normalizedFields)) {
      context[name] = dateValues[name] ? formatIndonesianDate(value) : value;
    }
    context.tanggal_surat = isValidIsoDate(letterDate) ? formatIndonesianDate(letterDate) : '';
    context.tanggal_surat_iso = letterDate;
    context.kode_arsip = archiveCode;
    context.nomor_surat_custom = customNumber;
    context.nomor_surat = customNumber || PREVIEW_NUMBER;
    context.penandatangan = {
      nama: signer.name,
      nip: signer.nip,
      jabatan: signer.jabatan,
      peran: signer.role,
    };
    context.nama_penandatangan = signer.name;
    context.nip_penandatangan = signer.nip;
    context.jabatan_penandatangan = signer.jabatan;
    context.peran_penandatangan = signer.role;
    context.penandatangan_nama = signer.name;
    context.penandatangan_jabatan = signer.role;
    context.penandatangan_id = signer.nip;
    context.penandatangan_id_label = signer.nip ? 'NIP.' : '';
    context.nama_kepsek = signer.name;
    context.nip_kepsek = signer.nip;

    const purpose =
      PURPOSE_FIELDS.map((name) => normalizedFields[name]).find((value) => !!value) ?? '';
    const applicantName =
      primary?.name || normalizedFields.penerima || normalizedFields.tujuan || template.label;
    const applicantIdentifier = primary?.identifier ?? '';

    const payload: Record<string, unknown> = {
      templateKey: template.key,
      tanggalSurat: letterDate,
      kodeArsip: archiveCode,
      nomorSuratCustom: customNumber,
      ...(dto.revisionOfId ? { revisionOfId: dto.revisionOfId } : {}),
      ...(dto.manualPeople
        ? { manualPeople: people.map((person) => person.fields) }
        : { personIds: people.map((person) => person.identifier) }),
      fields: normalizedFields,
    };

    return {
      template,
      version,
      fields,
      letterDate,
      year: Number(letterDate.slice(0, 4)),
      archiveCode,
      archiveCodeLabel: codeRecord?.keterangan ?? '',
      customNumber,
      people,
      primary,
      signer,
      context,
      normalizedFields,
      fieldValues,
      purpose,
      applicantName,
      applicantIdentifier,
      payload,
      payloadHash: stablePayloadHash(payload, context),
    };
  }

  /** Ringkasan aman untuk pratinjau tanpa menyimpan/mengalokasikan nomor. */
  toPreview(prepared: PreparedLetter, role: 'PUBLIC' | 'OPERATOR' | 'ADMIN' = 'PUBLIC') {
    // Pengguna publik tidak boleh melihat kode klasifikasi internal sekolah.
    const canSeeArchiveCode = role !== 'PUBLIC';
    return {
      templateKey: prepared.template.key,
      templateLabel: prepared.template.label,
      category: prepared.template.category,
      letterDate: prepared.letterDate,
      letterDateDisplay: formatIndonesianDate(prepared.letterDate),
      ...(canSeeArchiveCode
        ? {
            archiveCode: prepared.archiveCode,
            archiveCodeLabel: prepared.archiveCodeLabel,
          }
        : {}),
      number: prepared.customNumber || PREVIEW_NUMBER,
      fields: prepared.fieldValues,
      recipients: prepared.people.map((person, index) => ({
        position: index + 1,
        name: person.name,
        identifier: person.identifier,
        kind: person.kind,
      })),
      signer: {
        name: prepared.signer.name,
        nip: canSeeArchiveCode ? prepared.signer.nip : '',
        role: prepared.signer.role,
        jabatan: prepared.signer.jabatan,
      },
    };
  }
}

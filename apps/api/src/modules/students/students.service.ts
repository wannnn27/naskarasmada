import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit-logs/audit.service';
import { AUDIT_ACTIONS } from '../audit-logs/audit-actions';
import { AuthUser } from '../../common/types/auth-user';
import { paginated } from '../../common/dto/pagination.dto';
import { normalizeText } from '../../common/utils/date';
import { validateSafeText } from '../../common/utils/text';
import { throwValidation, uniqueFieldMessage } from '../../common/utils/validation';
import { CreateStudentDto, StudentQueryDto, UpdateStudentDto } from './dto/student.dto';

const SORT_FIELDS = {
  nama: 'nama',
  nis: 'nis',
  nisn: 'nisn',
  kelas: 'kelas',
  createdAt: 'createdAt',
} as const;

@Injectable()
export class StudentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private validate(dto: CreateStudentDto | UpdateStudentDto): void {
    const errors: Record<string, string> = {};
    const fields: Array<[keyof UpdateStudentDto, number]> = [
      ['nama', 200],
      ['kelas', 40],
      ['jenisKelamin', 20],
      ['agama', 40],
      ['mapelPilihan', 80],
    ];
    for (const [field, maxLength] of fields) {
      const value = dto[field];
      if (value === undefined) continue;
      const error = validateSafeText(value, {
        maxLength,
        allowEmpty: !['nama', 'kelas'].includes(field),
      });
      if (error) errors[field] = error;
    }
    throwValidation('Data siswa belum valid', errors);
  }

  async list(query: StudentQueryDto) {
    const q = normalizeText(query.q);
    const kelas = normalizeText(query.kelas);
    const where: Prisma.StudentWhereInput = {};
    if (query.active !== undefined) where.active = query.active;
    if (kelas) where.kelas = { contains: kelas, mode: 'insensitive' };
    if (q) {
      where.OR = [
        { nama: { contains: q, mode: 'insensitive' } },
        { nis: { contains: q } },
        { nisn: { contains: q } },
        { kelas: { contains: q, mode: 'insensitive' } },
      ];
    }
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.student.count({ where }),
      this.prisma.student.findMany({
        where,
        orderBy: [{ kelas: 'asc' }, { [SORT_FIELDS[query.sortBy]]: query.order }],
        skip: (query.page - 1) * query.perPage,
        take: query.perPage,
      }),
    ]);
    return paginated(rows, total, query.page, query.perPage);
  }

  async findOne(id: string) {
    const student = await this.prisma.student.findUnique({ where: { id } });
    if (!student) throw new NotFoundException('Data siswa tidak ditemukan');
    return student;
  }

  async findByNis(value: string) {
    const identifier = normalizeText(value);
    const student = await this.prisma.student.findFirst({
      where: { OR: [{ nis: identifier }, { nisn: identifier }] },
    });
    if (!student) throw new NotFoundException('NIS/NISN tidak ditemukan pada data siswa');
    return student;
  }

  async create(dto: CreateStudentDto, actor: AuthUser) {
    this.validate(dto);
    try {
      const student = await this.prisma.student.create({
        data: {
          nis: normalizeText(dto.nis),
          nisn: normalizeText(dto.nisn),
          nama: normalizeText(dto.nama),
          kelas: normalizeText(dto.kelas),
          jenisKelamin: normalizeText(dto.jenisKelamin) || null,
          agama: normalizeText(dto.agama) || null,
          mapelPilihan: normalizeText(dto.mapelPilihan) || null,
          active: dto.active ?? true,
        },
      });
      await this.audit.record({
        actor,
        action: AUDIT_ACTIONS.STUDENT_CREATED,
        entityType: 'student',
        entityId: student.id,
        metadata: { active: student.active },
      });
      return student;
    } catch (error) {
      uniqueFieldMessage(error, { nis: 'NIS', nisn: 'NISN' });
    }
  }

  async update(id: string, dto: UpdateStudentDto, actor: AuthUser) {
    this.validate(dto);
    await this.findOne(id);
    const data: Prisma.StudentUpdateInput = {};
    if (dto.nis !== undefined) data.nis = normalizeText(dto.nis);
    if (dto.nisn !== undefined) data.nisn = normalizeText(dto.nisn);
    if (dto.nama !== undefined) data.nama = normalizeText(dto.nama);
    if (dto.kelas !== undefined) data.kelas = normalizeText(dto.kelas);
    for (const field of ['jenisKelamin', 'agama', 'mapelPilihan'] as const) {
      if (dto[field] !== undefined) data[field] = normalizeText(dto[field]) || null;
    }
    if (dto.active !== undefined) data.active = dto.active;
    try {
      const student = await this.prisma.student.update({ where: { id }, data });
      await this.audit.record({
        actor,
        action: AUDIT_ACTIONS.STUDENT_UPDATED,
        entityType: 'student',
        entityId: student.id,
        metadata: { active: student.active },
      });
      return student;
    } catch (error) {
      uniqueFieldMessage(error, { nis: 'NIS', nisn: 'NISN' });
    }
  }

  async deactivate(id: string, actor: AuthUser) {
    await this.findOne(id);
    const student = await this.prisma.student.update({
      where: { id },
      data: { active: false },
    });
    await this.audit.record({
      actor,
      action: AUDIT_ACTIONS.STUDENT_UPDATED,
      entityType: 'student',
      entityId: student.id,
      metadata: { active: false, operation: 'deactivate' },
    });
    return student;
  }

  async searchPublic(rawQuery: string, limit = 15) {
    const q = normalizeText(rawQuery);
    if (q.length < 2) return [];
    return this.prisma.student.findMany({
      where: {
        active: true,
        OR: [
          { nama: { contains: q, mode: 'insensitive' } },
          { nis: { contains: q } },
          { nisn: { contains: q } },
        ],
      },
      select: { nis: true, nisn: true, nama: true, kelas: true },
      orderBy: [{ kelas: 'asc' }, { nama: 'asc' }],
      take: limit,
    });
  }
}

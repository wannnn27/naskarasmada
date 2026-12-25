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
import { CreateEmployeeDto, EmployeeQueryDto, UpdateEmployeeDto } from './dto/employee.dto';

const SORT_FIELDS = {
  nama: 'nama',
  nip: 'nip',
  jabatan: 'jabatan',
  createdAt: 'createdAt',
} as const;

@Injectable()
export class EmployeesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private validate(dto: CreateEmployeeDto | UpdateEmployeeDto): void {
    const errors: Record<string, string> = {};
    const fields: Array<[keyof UpdateEmployeeDto, number]> = [
      ['nama', 200],
      ['jabatan', 200],
      ['golongan', 40],
      ['ttl', 200],
      ['statusPegawai', 60],
      ['tmtGolongan', 60],
      ['kedudukan', 120],
    ];
    for (const [field, maxLength] of fields) {
      const value = dto[field];
      if (value === undefined) continue;
      const error = validateSafeText(value, {
        maxLength,
        allowEmpty: field !== 'nama' && field !== 'jabatan',
      });
      if (error) errors[field] = error;
    }
    throwValidation('Data pegawai belum valid', errors);
  }

  async list(query: EmployeeQueryDto) {
    const q = normalizeText(query.q);
    const where: Prisma.EmployeeWhereInput = {};
    if (query.active !== undefined) where.active = query.active;
    if (q) {
      where.OR = [
        { nama: { contains: q, mode: 'insensitive' } },
        { nip: { contains: q } },
        { jabatan: { contains: q, mode: 'insensitive' } },
      ];
    }
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.employee.count({ where }),
      this.prisma.employee.findMany({
        where,
        orderBy: { [SORT_FIELDS[query.sortBy]]: query.order },
        skip: (query.page - 1) * query.perPage,
        take: query.perPage,
      }),
    ]);
    return paginated(rows, total, query.page, query.perPage);
  }

  async findOne(id: string) {
    const employee = await this.prisma.employee.findUnique({ where: { id } });
    if (!employee) throw new NotFoundException('Data pegawai tidak ditemukan');
    return employee;
  }

  async findByNip(nip: string) {
    const employee = await this.prisma.employee.findUnique({
      where: { nip: normalizeText(nip) },
    });
    if (!employee) throw new NotFoundException('NIP tidak ditemukan pada data pegawai');
    return employee;
  }

  async create(dto: CreateEmployeeDto, actor: AuthUser) {
    this.validate(dto);
    try {
      const employee = await this.prisma.employee.create({
        data: {
          nip: normalizeText(dto.nip),
          nama: normalizeText(dto.nama),
          jabatan: normalizeText(dto.jabatan),
          golongan: normalizeText(dto.golongan) || null,
          ttl: normalizeText(dto.ttl) || null,
          statusPegawai: normalizeText(dto.statusPegawai) || null,
          tmtGolongan: normalizeText(dto.tmtGolongan) || null,
          kedudukan: normalizeText(dto.kedudukan) || null,
          active: dto.active ?? true,
        },
      });
      await this.audit.record({
        actor,
        action: AUDIT_ACTIONS.EMPLOYEE_CREATED,
        entityType: 'employee',
        entityId: employee.id,
        metadata: { active: employee.active },
      });
      return employee;
    } catch (error) {
      uniqueFieldMessage(error, { nip: 'NIP' });
    }
  }

  async update(id: string, dto: UpdateEmployeeDto, actor: AuthUser) {
    this.validate(dto);
    await this.findOne(id);
    const data: Prisma.EmployeeUpdateInput = {};
    if (dto.nip !== undefined) data.nip = normalizeText(dto.nip);
    if (dto.nama !== undefined) data.nama = normalizeText(dto.nama);
    if (dto.jabatan !== undefined) data.jabatan = normalizeText(dto.jabatan);
    for (const field of ['golongan', 'ttl', 'statusPegawai', 'tmtGolongan', 'kedudukan'] as const) {
      if (dto[field] !== undefined) data[field] = normalizeText(dto[field]) || null;
    }
    if (dto.active !== undefined) data.active = dto.active;
    try {
      const employee = await this.prisma.employee.update({ where: { id }, data });
      await this.audit.record({
        actor,
        action: AUDIT_ACTIONS.EMPLOYEE_UPDATED,
        entityType: 'employee',
        entityId: employee.id,
        metadata: { active: employee.active },
      });
      return employee;
    } catch (error) {
      uniqueFieldMessage(error, { nip: 'NIP' });
    }
  }

  async deactivate(id: string, actor: AuthUser) {
    await this.findOne(id);
    const employee = await this.prisma.employee.update({
      where: { id },
      data: { active: false },
    });
    await this.audit.record({
      actor,
      action: AUDIT_ACTIONS.EMPLOYEE_UPDATED,
      entityType: 'employee',
      entityId: employee.id,
      metadata: { active: false, operation: 'deactivate' },
    });
    return employee;
  }

  async searchActive(rawQuery: string, limit = 15) {
    const q = normalizeText(rawQuery);
    if (q.length < 2) return [];
    const rows = await this.prisma.employee.findMany({
      where: {
        active: true,
        OR: [
          { nama: { contains: q, mode: 'insensitive' } },
          { nip: { contains: q } },
        ],
      },
      select: { nip: true, nama: true, jabatan: true },
      orderBy: { nama: 'asc' },
      take: limit,
    });
    return rows;
  }
}

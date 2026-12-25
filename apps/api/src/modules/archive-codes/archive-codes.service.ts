import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit-logs/audit.service';
import { AUDIT_ACTIONS } from '../audit-logs/audit-actions';
import { AuthUser } from '../../common/types/auth-user';
import { paginated } from '../../common/dto/pagination.dto';
import { normalizeText } from '../../common/utils/date';
import { validateSafeText } from '../../common/utils/text';
import { throwValidation } from '../../common/utils/validation';
import {
  ArchiveCodeQueryDto,
  CreateArchiveCodeDto,
  UpdateArchiveCodeDto,
} from './dto/archive-code.dto';

@Injectable()
export class ArchiveCodesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private validate(dto: CreateArchiveCodeDto | UpdateArchiveCodeDto): void {
    const errors: Record<string, string> = {};
    if (dto.keterangan !== undefined) {
      const error = validateSafeText(dto.keterangan, { maxLength: 300 });
      if (error) errors.keterangan = error;
    }
    throwValidation('Kode arsip belum valid', errors);
  }

  async list(query: ArchiveCodeQueryDto) {
    const q = normalizeText(query.q);
    const where: Prisma.ArchiveCodeWhereInput = {};
    if (query.active !== undefined) where.active = query.active;
    if (q) {
      where.OR = [{ kode: { contains: q } }, { keterangan: { contains: q, mode: 'insensitive' } }];
    }
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.archiveCode.count({ where }),
      this.prisma.archiveCode.findMany({
        where,
        orderBy: { kode: 'asc' },
        skip: (query.page - 1) * query.perPage,
        take: query.perPage,
      }),
    ]);
    return paginated(rows, total, query.page, query.perPage);
  }

  async options() {
    return this.prisma.archiveCode.findMany({
      where: { active: true },
      select: { kode: true, keterangan: true },
      orderBy: { kode: 'asc' },
    });
  }

  async findOne(kode: string) {
    const code = await this.prisma.archiveCode.findUnique({ where: { kode } });
    if (!code) throw new NotFoundException('Kode arsip tidak ditemukan');
    return code;
  }

  async create(dto: CreateArchiveCodeDto, actor: AuthUser) {
    this.validate(dto);
    try {
      const code = await this.prisma.archiveCode.create({
        data: {
          kode: normalizeText(dto.kode),
          keterangan: normalizeText(dto.keterangan),
          active: dto.active ?? true,
        },
      });
      await this.audit.record({
        actor,
        action: AUDIT_ACTIONS.ARCHIVE_CODE_CREATED,
        entityType: 'archive_code',
        entityId: code.kode,
      });
      return code;
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Kode arsip sudah digunakan');
      }
      throw error;
    }
  }

  async update(kode: string, dto: UpdateArchiveCodeDto, actor: AuthUser) {
    this.validate(dto);
    await this.findOne(kode);
    if (dto.kode !== undefined && normalizeText(dto.kode) !== kode) {
      throw new ConflictException(
        'Kode arsip bersifat tetap. Buat kode baru dan nonaktifkan kode lama.',
      );
    }
    try {
      const code = await this.prisma.archiveCode.update({
        where: { kode },
        data: {
          ...(dto.kode !== undefined ? { kode: normalizeText(dto.kode) } : {}),
          ...(dto.keterangan !== undefined ? { keterangan: normalizeText(dto.keterangan) } : {}),
          ...(dto.active !== undefined ? { active: dto.active } : {}),
        },
      });
      await this.audit.record({
        actor,
        action: AUDIT_ACTIONS.ARCHIVE_CODE_UPDATED,
        entityType: 'archive_code',
        entityId: code.kode,
        metadata: { active: code.active },
      });
      return code;
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Kode arsip sudah digunakan');
      }
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2003') {
        throw new ConflictException('Kode arsip masih dipakai template atau surat');
      }
      throw error;
    }
  }

  async deactivate(kode: string, actor: AuthUser) {
    await this.findOne(kode);
    const code = await this.prisma.archiveCode.update({
      where: { kode },
      data: { active: false },
    });
    await this.audit.record({
      actor,
      action: AUDIT_ACTIONS.ARCHIVE_CODE_UPDATED,
      entityType: 'archive_code',
      entityId: code.kode,
      metadata: { active: false, operation: 'deactivate' },
    });
    return code;
  }
}

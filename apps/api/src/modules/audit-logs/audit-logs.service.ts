import { wibToday } from '../../common/utils/date';
import { Injectable, BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { AuditLogQueryDto } from './dto/audit-log-query.dto';
import { paginated } from '../../common/dto/pagination.dto';
import { formatWibTimestamp, normalizeText, wibDayRange } from '../../common/utils/date';

@Injectable()
export class AuditLogsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(query: AuditLogQueryDto) {
    const where: Prisma.AuditLogWhereInput = {};
    const action = normalizeText(query.action);
    const actor = normalizeText(query.actor);
    const entityType = normalizeText(query.entityType);
    if (action) where.action = action;
    if (actor) where.actorName = { contains: actor, mode: 'insensitive' };
    if (entityType) where.entityType = entityType;
    if (query.start || query.end) {
      const start = query.start?.slice(0, 10) ?? '2000-01-01';
      const end = query.end?.slice(0, 10) ?? wibToday();
      try {
        if (start > end) throw new BadRequestException('Tanggal awal melebihi tanggal akhir');
        const range = wibDayRange(start, end);
        where.createdAt = { gte: range.start, lt: range.end };
      } catch {
        throw new BadRequestException('Rentang tanggal audit tidak valid');
      }
    }

    const [total, rows] = await this.prisma.$transaction([
      this.prisma.auditLog.count({ where }),
      this.prisma.auditLog.findMany({
        where,
        orderBy: [{ createdAt: query.order }, { id: query.order }],
        skip: (query.page - 1) * query.perPage,
        take: query.perPage,
      }),
    ]);

    return paginated(
      rows.map((row) => ({
        id: row.id,
        actorName: row.actorName,
        actorRole: row.actorRole,
        action: row.action,
        entityType: row.entityType,
        entityId: row.entityId,
        metadata: row.metadata,
        ipAddress: row.ipAddress,
        userAgent: row.userAgent,
        createdAt: row.createdAt.toISOString(),
        createdAtDisplay: formatWibTimestamp(row.createdAt),
      })),
      total,
      query.page,
      query.perPage,
    );
  }
}

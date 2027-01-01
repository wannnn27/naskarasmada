import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { ArchiveQueryDto } from './dto/archive-query.dto';
import { paginated } from '../../common/dto/pagination.dto';
import { formatWibTimestamp, normalizeText } from '../../common/utils/date';

@Injectable()
export class ArchivesService {
  constructor(private readonly prisma: PrismaService) {}

  async list(query: ArchiveQueryDto) {
    const where: Prisma.ArchiveFileWhereInput = {};
    const q = normalizeText(query.q);
    if (query.format) where.format = query.format;
    if (q) {
      where.letter = {
        OR: [
          { letterNumber: { contains: q, mode: 'insensitive' } },
          { applicantName: { contains: q, mode: 'insensitive' } },
          { letterTypeLabel: { contains: q, mode: 'insensitive' } },
        ],
      };
    }

    const [total, rows, aggregate] = await this.prisma.$transaction([
      this.prisma.archiveFile.count({ where }),
      this.prisma.archiveFile.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (query.page - 1) * query.perPage,
        take: query.perPage,
        include: {
          letter: {
            select: {
              id: true,
              letterNumber: true,
              applicantName: true,
              letterTypeLabel: true,
              category: true,
              status: true,
              revisionOfId: true,
              revisions: {
                where: { status: 'GENERATED', files: { some: {} } },
                select: { id: true },
                take: 1,
              },
            },
          },
        },
      }),
      this.prisma.archiveFile.aggregate({ _count: { _all: true }, _sum: { size: true } }),
    ]);

    return {
      ...paginated(
        rows.map((row) => ({
          id: row.id,
          letterId: row.letterId,
          format: row.format,
          filename: row.filename,
          mimeType: row.mimeType,
          size: row.size,
          sha256: row.sha256,
          createdAt: row.createdAt.toISOString(),
          createdAtDisplay: formatWibTimestamp(row.createdAt),
          letterNumber: row.letter.letterNumber,
          applicantName: row.letter.applicantName,
          letterTypeLabel: row.letter.letterTypeLabel,
          category: row.letter.category,
          status: row.letter.status,
          revisionOfId: row.letter.revisionOfId,
          latestRevisionId: row.letter.revisions[0]?.id ?? null,
        })),
        total,
        query.page,
        query.perPage,
      ),
      summary: {
        files: aggregate._count._all,
        bytes: aggregate._sum.size ?? 0,
      },
    };
  }
}

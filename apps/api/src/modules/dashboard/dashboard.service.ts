import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { formatWibTimestamp } from '../../common/utils/date';

function wibMonthRange(now: Date, offsetMonths: number): { start: Date; end: Date } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(now);
  const year = Number(parts.find((part) => part.type === 'year')?.value ?? now.getUTCFullYear());
  const month = Number(parts.find((part) => part.type === 'month')?.value ?? now.getUTCMonth() + 1);
  const start = new Date(Date.UTC(year, month - 1 + offsetMonths, 1) - 7 * 3_600_000);
  const end = new Date(Date.UTC(year, month + offsetMonths, 1) - 7 * 3_600_000);
  return { start, end };
}

function wibDayKey(value: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(value);
}

@Injectable()
export class DashboardService {
  constructor(private readonly prisma: PrismaService) {}

  async overview() {
    const now = new Date();
    const currentMonth = wibMonthRange(now, 0);
    const previousMonth = wibMonthRange(now, -1);
    const trendStart = new Date(now.getTime() - 29 * 86_400_000);

    const [
      totalLetters,
      statusGroups,
      currentMonthTotal,
      previousMonthTotal,
      generatedThisMonth,
      cancelledThisMonth,
      recent,
      byType,
      trendRows,
      archiveTotals,
      versionTotals,
      employees,
      students,
      archiveCodes,
    ] = await Promise.all([
      this.prisma.letter.count(),
      this.prisma.letter.groupBy({ by: ['status'], _count: { _all: true } }),
      this.prisma.letter.count({
        where: { createdAt: { gte: currentMonth.start, lt: currentMonth.end } },
      }),
      this.prisma.letter.count({
        where: { createdAt: { gte: previousMonth.start, lt: previousMonth.end } },
      }),
      this.prisma.letter.count({
        where: {
          status: 'GENERATED',
          createdAt: { gte: currentMonth.start, lt: currentMonth.end },
        },
      }),
      this.prisma.letter.count({
        where: {
          status: 'CANCELLED',
          createdAt: { gte: currentMonth.start, lt: currentMonth.end },
        },
      }),
      this.prisma.letter.findMany({
        orderBy: { createdAt: 'desc' },
        take: 8,
        select: {
          id: true,
          letterNumber: true,
          applicantName: true,
          letterTypeLabel: true,
          status: true,
          createdAt: true,
        },
      }),
      this.prisma.letter.groupBy({
        by: ['letterTypeKey', 'letterTypeLabel'],
        _count: { _all: true },
        orderBy: { _count: { letterTypeKey: 'desc' } },
        take: 8,
      }),
      this.prisma.letter.findMany({
        where: { createdAt: { gte: trendStart } },
        select: { createdAt: true, status: true },
      }),
      this.prisma.archiveFile.aggregate({ _count: { _all: true }, _sum: { size: true } }),
      this.prisma.letterTemplateVersion.count(),
      this.prisma.employee.count({ where: { active: true } }),
      this.prisma.student.count({ where: { active: true } }),
      this.prisma.archiveCode.count({ where: { active: true } }),
    ]);

    const statusCounts = { RENDERING: 0, GENERATED: 0, FAILED: 0, CANCELLED: 0 };
    for (const row of statusGroups) {
      statusCounts[row.status] = row._count._all;
    }

    const buckets = new Map<string, { total: number; generated: number }>();
    for (let index = 29; index >= 0; index -= 1) {
      const day = wibDayKey(new Date(now.getTime() - index * 86_400_000));
      buckets.set(day, { total: 0, generated: 0 });
    }
    for (const row of trendRows) {
      const key = wibDayKey(row.createdAt);
      const bucket = buckets.get(key);
      if (!bucket) continue;
      bucket.total += 1;
      if (row.status === 'GENERATED') bucket.generated += 1;
    }

    const monthDelta = previousMonthTotal === 0
      ? null
      : Math.round(((currentMonthTotal - previousMonthTotal) / previousMonthTotal) * 100);

    return {
      metrics: {
        activityThisMonth: currentMonthTotal,
        previousMonthTotal,
        monthDeltaPercent: monthDelta,
        totalLetters,
        generatedThisMonth,
        cancelledThisMonth,
        needsAttention: statusCounts.FAILED + statusCounts.RENDERING,
        statusCounts,
      },
      trend: [...buckets.entries()].map(([date, value]) => ({ date, ...value })),
      byType: byType.map((row) => ({
        key: row.letterTypeKey,
        label: row.letterTypeLabel,
        total: row._count._all,
      })),
      recent: recent.map((row) => ({
        id: row.id,
        letterNumber: row.letterNumber,
        applicantName: row.applicantName,
        letterTypeLabel: row.letterTypeLabel,
        status: row.status,
        createdAtDisplay: formatWibTimestamp(row.createdAt),
      })),
      master: {
        employees,
        students,
        archiveCodes,
      },
      archive: {
        files: archiveTotals._count._all,
        bytes: archiveTotals._sum.size ?? 0,
      },
      templateVersions: versionTotals,
    };
  }
}

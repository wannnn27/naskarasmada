import type { DashboardOverview, LetterStatus } from '@/lib/types';
import { todayIso } from '@/lib/format';
import { demoCatalog, demoPeople } from '../public/portfolio';

export const catalog = demoCatalog().items;
export const people = [...demoPeople('guru', '').items, ...demoPeople('murid', '').items];
export const codes = [...new Set(catalog.map((t) => t.defaultCode).filter(Boolean))];
const today = new Date(todayIso());
export const history = Array.from({ length: 42 }, (_, i) => {
  const date = new Date(today);
  date.setUTCDate(today.getUTCDate() - Math.floor((i * i) / 60));
  const template = catalog[i % catalog.length];
  const status: LetterStatus =
    i === 1 ? 'RENDERING' : i === 3 ? 'FAILED' : i === 9 ? 'CANCELLED' : 'GENERATED';
  return {
    id: String(i + 1),
    letterNumber: 'DEMO / ' + String(42 - i).padStart(3, '0'),
    status,
    applicantName: demoPeople(template.category.toLowerCase(), '').items[i % 3].name,
    letterTypeLabel: template.label,
    date: date.toISOString().slice(0, 10),
    createdAtDisplay: date.toLocaleDateString('id-ID', { dateStyle: 'medium', timeZone: 'UTC' }),
  };
});

export function overview(): DashboardOverview {
  const month = history.filter((h) => h.date.startsWith(todayIso().slice(0, 7)));
  const count = (status: LetterStatus) => history.filter((h) => h.status === status).length;
  return {
    metrics: {
      activityThisMonth: month.length,
      previousMonthTotal: history.length - month.length,
      monthDeltaPercent: null,
      totalLetters: history.length,
      generatedThisMonth: month.filter((h) => h.status === 'GENERATED').length,
      cancelledThisMonth: month.filter((h) => h.status === 'CANCELLED').length,
      needsAttention: 2,
      statusCounts: {
        GENERATED: count('GENERATED'),
        RENDERING: count('RENDERING'),
        FAILED: count('FAILED'),
        CANCELLED: count('CANCELLED'),
      },
    },
    trend: Array.from({ length: 30 }, (_, i) => {
      const day = new Date(today);
      day.setUTCDate(today.getUTCDate() - 29 + i);
      const date = day.toISOString().slice(0, 10);
      const rows = history.filter((h) => h.date === date);
      return {
        date,
        total: rows.length,
        generated: rows.filter((h) => h.status === 'GENERATED').length,
      };
    }),
    byType: catalog
      .map((t) => ({
        key: t.key,
        label: t.label,
        total: history.filter((h) => h.letterTypeLabel === t.label).length,
      }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 8),
    recent: history.slice(0, 5),
    master: { employees: 3, students: 3, archiveCodes: codes.length },
    archive: { files: count('GENERATED'), bytes: count('GENERATED') * 48321 },
    templateVersions: catalog.length,
  };
}

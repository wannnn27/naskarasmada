import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  Archive,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Database,
  FileCheck2,
  FilePlus2,
  Files,
  TriangleAlert,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { ErrorBlock, LoadingBlock, StatusBadge } from '@/components/status-badges';
import { PageHeader, StatCard } from '@/components/page-header';
import { TrendChart } from '@/components/trend-chart';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { request } from '@/lib/api';
import { formatBytes, formatNumber } from '@/lib/format';
import type { DashboardOverview } from '@/lib/types';
import { useSession } from '@/providers/session';

export function DashboardPage() {
  const { isAdmin } = useSession();
  const query = useQuery({
    queryKey: ['dashboard'],
    queryFn: () => request<DashboardOverview>('/dashboard/overview'),
  });

  if (query.isLoading) {
    return (
      <div>
        <PageHeader eyebrow="Ruang Kerja TU" title="Dashboard" />
        <LoadingBlock label="Memuat ringkasan dashboard..." />
      </div>
    );
  }

  if (query.isError || !query.data) {
    return (
      <div>
        <PageHeader eyebrow="Ruang Kerja TU" title="Dashboard" />
        <ErrorBlock
          message="Ringkasan dashboard belum dapat dimuat."
          onRetry={() => void query.refetch()}
        />
      </div>
    );
  }

  const data = query.data;
  const delta = data.metrics.monthDeltaPercent;

  return (
    <div>
      <PageHeader
        eyebrow="Ruang Kerja TU"
        title="Dashboard"
        description="Pantau aktivitas persuratan, arsip digital, dan data master sekolah dalam satu tampilan."
        actions={
          <>
            <Button variant="secondary" asChild>
              <Link to="/admin/riwayat">
                <Files className="h-4 w-4" /> Riwayat Surat
              </Link>
            </Button>
            <Button asChild>
              <Link to="/">
                <FilePlus2 className="h-4 w-4" /> Buat Surat
              </Link>
            </Button>
          </>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Aktivitas bulan ini"
          value={formatNumber(data.metrics.activityThisMonth)}
          hint={
            delta === null
              ? `Bulan lalu ${formatNumber(data.metrics.previousMonthTotal)} surat`
              : `${delta >= 0 ? '+' : ''}${delta}% dibanding bulan lalu`
          }
          icon={<Activity className="h-5 w-5" />}
        />
        <StatCard
          label="Surat terbit bulan ini"
          value={formatNumber(data.metrics.generatedThisMonth)}
          hint={`${formatNumber(data.metrics.cancelledThisMonth)} dibatalkan bulan ini`}
          icon={<FileCheck2 className="h-5 w-5" />}
          tone="success"
        />
        <StatCard
          label="Perlu perhatian"
          value={formatNumber(data.metrics.needsAttention)}
          hint="Status gagal atau masih diproses"
          icon={<TriangleAlert className="h-5 w-5" />}
          tone={data.metrics.needsAttention > 0 ? 'warning' : 'brand'}
        />
        <StatCard
          label="Total surat tercatat"
          value={formatNumber(data.metrics.totalLetters)}
          hint={`${formatNumber(data.archive.files)} berkas arsip`}
          icon={<Archive className="h-5 w-5" />}
          tone="violet"
        />
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Aktivitas 30 Hari Terakhir</CardTitle>
              <p className="mt-0.5 text-[13px] text-ink-muted">
                Jumlah surat dibuat dan surat yang berhasil diterbitkan per hari (WIB).
              </p>
            </div>
            <span className="rounded-full border border-line bg-subtle px-2.5 py-1 text-[11px] font-bold text-ink-secondary">
              {formatNumber(data.trend.reduce((sum, item) => sum + item.total, 0))} surat
            </span>
          </CardHeader>
          <CardContent>
            <TrendChart data={data.trend} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Jenis Surat Terbanyak</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {data.byType.length === 0 ? (
              <p className="text-[13px] text-ink-muted">Belum ada surat yang tercatat.</p>
            ) : (
              data.byType.map((item) => {
                const max = Math.max(1, ...data.byType.map((row) => row.total));
                return (
                  <div key={item.key}>
                    <div className="flex items-center justify-between gap-2 text-[12.5px]">
                      <span className="truncate font-semibold text-ink-secondary">{item.label}</span>
                      <span className="tabular-nums text-ink-muted">{formatNumber(item.total)}</span>
                    </div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full rounded-full bg-brand"
                        style={{ width: `${Math.max(4, (item.total / max) * 100)}%` }}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader>
            <CardTitle>Surat Terbaru</CardTitle>
            <Button variant="ghost" size="sm" asChild>
              <Link to="/admin/riwayat">
                Lihat semua <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </Button>
          </CardHeader>
          {data.recent.length === 0 ? (
            <CardContent>
              <p className="text-[13px] text-ink-muted">Belum ada surat yang dibuat.</p>
            </CardContent>
          ) : (
            <ul className="divide-y divide-line">
              {data.recent.map((item) => (
                <li key={item.id}>
                  <Link
                    to={`/admin/riwayat/${item.id}`}
                    className="flex items-center justify-between gap-3 px-5 py-3 transition-colors hover:bg-subtle"
                  >
                    <span className="min-w-0">
                      <strong className="block truncate text-[13px] text-ink">
                        {item.letterNumber ?? 'Nomor belum dialokasikan'}
                      </strong>
                      <span className="block truncate text-xs text-ink-muted">
                        {item.applicantName} · {item.letterTypeLabel}
                      </span>
                    </span>
                    <span className="flex shrink-0 items-center gap-3">
                      <span className="hidden text-[11px] text-ink-muted sm:inline">
                        {item.createdAtDisplay}
                      </span>
                      <StatusBadge status={item.status} />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Data Master Aktif</CardTitle>
              <Database className="h-4 w-4 text-ink-muted" />
            </CardHeader>
            <CardContent className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-lg border border-line bg-subtle px-2 py-2.5">
                <strong className="block text-lg font-extrabold tabular-nums text-ink">
                  {formatNumber(data.master.employees)}
                </strong>
                <span className="text-[11px] text-ink-muted">Guru/Staf</span>
              </div>
              <div className="rounded-lg border border-line bg-subtle px-2 py-2.5">
                <strong className="block text-lg font-extrabold tabular-nums text-ink">
                  {formatNumber(data.master.students)}
                </strong>
                <span className="text-[11px] text-ink-muted">Siswa</span>
              </div>
              <div className="rounded-lg border border-line bg-subtle px-2 py-2.5">
                <strong className="block text-lg font-extrabold tabular-nums text-ink">
                  {formatNumber(data.master.archiveCodes)}
                </strong>
                <span className="text-[11px] text-ink-muted">Kode Arsip</span>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Arsip Digital</CardTitle>
              <Archive className="h-4 w-4 text-ink-muted" />
            </CardHeader>
            <CardContent className="space-y-2 text-[13px]">
              <div className="flex items-center justify-between">
                <span className="text-ink-muted">Berkas tersimpan</span>
                <strong className="tabular-nums text-ink">{formatNumber(data.archive.files)}</strong>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-ink-muted">Ukuran total</span>
                <strong className="tabular-nums text-ink">{formatBytes(data.archive.bytes)}</strong>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-ink-muted">Versi template</span>
                <strong className="tabular-nums text-ink">{formatNumber(data.templateVersions)}</strong>
              </div>
              {isAdmin ? (
                <Button variant="secondary" size="sm" className="mt-1 w-full" asChild>
                  <Link to="/admin/arsip">
                    Kelola arsip <ArrowUpRight className="h-3.5 w-3.5" />
                  </Link>
                </Button>
              ) : null}
            </CardContent>
          </Card>
        </div>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <Link
          to="/admin/riwayat?status=FAILED"
          className="group flex items-center justify-between gap-3 rounded-xl border border-line bg-card px-4 py-3 shadow-card transition-colors hover:border-crimson-border"
        >
          <span>
            <strong className="block text-[13px] text-ink">Tinjau surat gagal</strong>
            <span className="text-xs text-ink-muted">Periksa penyebab kegagalan render</span>
          </span>
          <ArrowDownRight className="h-4 w-4 text-crimson" />
        </Link>
        <Link
          to="/admin/riwayat"
          className="group flex items-center justify-between gap-3 rounded-xl border border-line bg-card px-4 py-3 shadow-card transition-colors hover:border-brand-border"
        >
          <span>
            <strong className="block text-[13px] text-ink">Riwayat &amp; unduh ulang</strong>
            <span className="text-xs text-ink-muted">Akses dokumen final yang sudah terbit</span>
          </span>
          <ArrowRight className="h-4 w-4 text-brand" />
        </Link>
        <Link
          to="/admin/master"
          className="group flex items-center justify-between gap-3 rounded-xl border border-line bg-card px-4 py-3 shadow-card transition-colors hover:border-brand-border"
        >
          <span>
            <strong className="block text-[13px] text-ink">Data master</strong>
            <span className="text-xs text-ink-muted">Guru, siswa, dan kode klasifikasi arsip</span>
          </span>
          <Database className="h-4 w-4 text-violet" />
        </Link>
      </div>
    </div>
  );
}

import { lazy } from 'react';
import { cloudDemo } from '@/lib/cloud-demo';
import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  ChartBar,
  ChartPie,
  CalendarDays,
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
import { formatBytes, formatNumber, statusLabel } from '@/lib/format';
import type { DashboardOverview } from '@/lib/types';
import { TemplateDashboard } from './template-dashboard';
import { useSession } from '@/providers/session';

const DemoArchives = lazy(() => import('../public/demo-archives'));

export function DashboardPage() {
  const { isAdmin } = useSession();
  if (!isAdmin) return <LetterOverview isAdmin={false} />;
  return (
    <>
      <TemplateDashboard />
      {cloudDemo ? <DemoArchives /> : <LetterOverview isAdmin />}
    </>
  );
}

function LetterOverview({ isAdmin }: { isAdmin: boolean }) {
  const query = useQuery({
    queryKey: ['dashboard'],
    refetchInterval: 60_000,
    queryFn: async () => import.meta.env.MODE === 'preview'
      ? (await import('./demo-data')).overview()
      : request<DashboardOverview>('/dashboard/overview'),
  });

  if (query.isLoading) {
    return (
      <div>
        {!isAdmin && <PageHeader eyebrow="Ruang Kerja TU" title="Dashboard" />}
        <LoadingBlock label="Memuat ringkasan dashboard..." />
      </div>
    );
  }

  if (query.isError || !query.data) {
    return (
      <div>
        {!isAdmin && <PageHeader eyebrow="Ruang Kerja TU" title="Dashboard" />}
        <ErrorBlock
          message="Ringkasan dashboard belum dapat dimuat."
          onRetry={() => void query.refetch()}
        />
      </div>
    );
  }

  const data = query.data;
  const delta = data.metrics.monthDeltaPercent;
  const trendTotal = data.trend.reduce((sum, item) => sum + item.total, 0);
  const maxType = Math.max(1, ...data.byType.map((item) => item.total));
  const statuses = [
    ['GENERATED', 'bg-emerald'],
    ['RENDERING', 'bg-brand'],
    ['FAILED', 'bg-crimson'],
    ['CANCELLED', 'bg-amber'],
  ] as const;

  return (
    <div>
      {!isAdmin && (
        <PageHeader
          eyebrow="Ruang Kerja TU"
          title="Dashboard"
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
      )}

      {!isAdmin && (
        <section
          aria-label="Aktivitas hari ini dan tindak lanjut"
          className="sipena-blue relative isolate mb-4 overflow-hidden rounded-2xl px-5 py-4 text-white sm:px-7 lg:pr-[35%]"
        >
          <img src={import.meta.env.BASE_URL + 'sekolah.svg'} alt="" className="absolute inset-y-0 right-[2%] -z-10 hidden h-full w-[33%] object-contain object-bottom lg:block" />
          <p className="flex items-center gap-2 text-sm text-blue-100">
            <CalendarDays className="size-4" />
            {new Intl.DateTimeFormat('id-ID', { dateStyle: 'full', timeZone: 'Asia/Jakarta' }).format(new Date())}
          </p>
          <p className="my-1 text-xl font-bold tracking-tight sm:text-2xl">
            {formatNumber(data.trend.at(-1)?.total ?? 0)} surat dibuat hari ini
          </p>
          <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm font-semibold">
            <Link className="flex items-center gap-1.5 hover:underline" to="/admin/riwayat?status=FAILED">
              <span className="size-2 rounded-full bg-rose-300" />
              {data.metrics.statusCounts.FAILED} gagal <ArrowRight className="size-4" />
            </Link>
            <Link className="flex items-center gap-1.5 hover:underline" to="/admin/riwayat?status=RENDERING">
              <span className="size-2 rounded-full bg-amber-300" />
              {data.metrics.statusCounts.RENDERING} diproses <ArrowRight className="size-4" />
            </Link>
          </div>
        </section>
      )}
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <StatCard
          label="Dibuat bulan ini"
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
          hint={`${data.metrics.statusCounts.FAILED} gagal · ${data.metrics.statusCounts.RENDERING} diproses`}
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

      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader>
            <div>
              <CardTitle><Activity /> Aktivitas 30 Hari Terakhir</CardTitle>
              <p className="mt-0.5 text-sm text-ink-muted">
                Jumlah surat dibuat dan surat yang berhasil diterbitkan per hari (WIB).
              </p>
            </div>
            <span className="rounded-full border border-line bg-subtle px-2.5 py-1 text-xs font-bold text-ink-secondary">
              {formatNumber(trendTotal)} surat
            </span>
          </CardHeader>
          <CardContent>
            {trendTotal > 0 ? (
              <TrendChart data={data.trend} />
            ) : (
              <p className="grid min-h-36 place-items-center rounded-lg bg-subtle px-4 text-center text-sm text-ink-muted">Belum ada aktivitas surat dalam 30 hari terakhir.</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle><ChartPie /> Status Surat</CardTitle>
            <span className="text-xs text-ink-muted">Semua periode</span>
          </CardHeader>
          <CardContent>
            {data.metrics.totalLetters > 0 && (
              <div aria-hidden="true" className="mb-3 flex h-3 overflow-hidden rounded-full bg-muted">
                {statuses.map(([status, color]) => (
                  <span key={status} className={color} style={{ flexGrow: data.metrics.statusCounts[status] }} />
                ))}
              </div>
            )}
            <ul className="divide-y divide-line">
              {statuses.map(([status, color]) => (
                <li key={status}>
                  <Link className="flex items-center gap-2 py-2 text-sm hover:text-brand hover:underline" to={'/admin/riwayat?status=' + status}>
                    <span className={'size-2 rounded-full ' + color} />
                    {statusLabel(status)}
                    <strong className="ml-auto tabular-nums">{formatNumber(data.metrics.statusCounts[status])}</strong>
                    <ArrowRight className="size-4 text-ink-muted" />
                  </Link>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>

      <div className="mt-4 grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader>
            <CardTitle><Files /> Surat Terbaru</CardTitle>
            <Button variant="ghost" size="sm" asChild>
              <Link to="/admin/riwayat">
                Lihat semua <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </Button>
          </CardHeader>
          {data.recent.length === 0 ? (
            <CardContent>
              <p className="text-sm text-ink-muted">Belum ada surat yang dibuat.</p>
            </CardContent>
          ) : (
            <ul className="divide-y divide-line">
              {data.recent.map((item) => (
                <li key={item.id}>
                  <Link
                    to={`/admin/riwayat/${item.id}`}
                    className="flex flex-col gap-2 px-4 py-3 transition-colors hover:bg-subtle sm:flex-row sm:items-center sm:justify-between"
                  >
                    <span className="min-w-0">
                      <strong className="block truncate text-sm text-ink">
                        {item.letterTypeLabel}
                      </strong>
                      <span className="block truncate text-xs text-ink-muted">
                        {item.letterNumber ?? 'Belum bernomor'} · {item.applicantName}
                      </span>
                    </span>
                    <span className="flex shrink-0 flex-wrap items-center justify-between gap-1 sm:flex-col-reverse sm:items-end">
                      <span className="text-xs text-ink-muted">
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

        <Card>
          <CardHeader>
            <CardTitle><ChartBar /> Jenis Surat Terbanyak</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-xs text-ink-muted">Hingga 8 jenis surat sepanjang waktu</p>
            {data.byType.length === 0 ? (
              <p className="text-sm text-ink-muted">Belum ada surat yang tercatat.</p>
            ) : (
              data.byType.map((item) => {
                return (
                  <div key={item.key + item.label}>
                    <div className="flex items-center justify-between gap-2 text-sm">
                      <span className="truncate font-semibold text-ink-secondary">
                        {item.label}
                      </span>
                      <span className="tabular-nums text-ink-muted">
                        {formatNumber(item.total)}
                      </span>
                    </div>
                    <div className="mt-1 h-2 overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-brand to-blue-400"
                        style={{ width: `${(item.total / maxType) * 100}%` }}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>
      </div>
      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle><Database /> Data Master Aktif</CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-lg border border-line bg-subtle px-2 py-2.5">
                <strong className="block text-lg font-extrabold tabular-nums text-ink">
                  {formatNumber(data.master.employees)}
                </strong>
                <span className="text-xs text-ink-muted">Guru/Staf</span>
              </div>
              <div className="rounded-lg border border-line bg-subtle px-2 py-2.5">
                <strong className="block text-lg font-extrabold tabular-nums text-ink">
                  {formatNumber(data.master.students)}
                </strong>
                <span className="text-xs text-ink-muted">Siswa</span>
              </div>
              <div className="rounded-lg border border-line bg-subtle px-2 py-2.5">
                <strong className="block text-lg font-extrabold tabular-nums text-ink">
                  {formatNumber(data.master.archiveCodes)}
                </strong>
                <span className="text-xs text-ink-muted">Kode Arsip</span>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle><Archive /> Arsip Digital</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-ink-muted">Berkas tersimpan</span>
                <strong className="tabular-nums text-ink">
                  {formatNumber(data.archive.files)}
                </strong>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-ink-muted">Ukuran total</span>
                <strong className="tabular-nums text-ink">{formatBytes(data.archive.bytes)}</strong>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-ink-muted">Versi template</span>
                <strong className="tabular-nums text-ink">
                  {formatNumber(data.templateVersions)}
                </strong>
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

      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <Link
          to="/admin/riwayat?status=FAILED"
          className="group flex items-center justify-between gap-3 rounded-xl border border-line bg-card px-4 py-3 shadow-card transition-colors hover:border-crimson-border"
        >
          <span>
            <strong className="block text-sm text-ink">Tinjau surat gagal</strong>
            <span className="text-xs text-ink-muted">Periksa penyebab kegagalan render</span>
          </span>
          <ArrowDownRight className="h-4 w-4 text-crimson" />
        </Link>
        <Link
          to="/admin/riwayat"
          className="group flex items-center justify-between gap-3 rounded-xl border border-line bg-card px-4 py-3 shadow-card transition-colors hover:border-brand-border"
        >
          <span>
            <strong className="block text-sm text-ink">Riwayat &amp; unduh ulang</strong>
            <span className="text-xs text-ink-muted">Akses dokumen final yang sudah terbit</span>
          </span>
          <ArrowRight className="h-4 w-4 text-brand" />
        </Link>
        <Link
          to="/admin/master"
          className="group flex items-center justify-between gap-3 rounded-xl border border-line bg-card px-4 py-3 shadow-card transition-colors hover:border-brand-border"
        >
          <span>
            <strong className="block text-sm text-ink">Data master</strong>
            <span className="text-xs text-ink-muted">Guru, siswa, dan kode klasifikasi arsip</span>
          </span>
          <Database className="h-4 w-4 text-violet" />
        </Link>
      </div>
    </div>
  );
}

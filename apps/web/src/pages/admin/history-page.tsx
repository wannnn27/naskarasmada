import { useSession } from '@/providers/session';
import { useQuery } from '@tanstack/react-query';
import { Download, FileDown, FilterX, Search, SlidersHorizontal } from 'lucide-react';
import * as React from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { ErrorBlock, LoadingBlock, StatusBadge } from '@/components/status-badges';
import { PageHeader } from '@/components/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FieldError, Input, Label, Select } from '@/components/ui/input';
import { EmptyState, Pagination, Spinner } from '@/components/ui/misc';
import { TBody, TD, TH, THead, TR, Table, TableWrapper } from '@/components/ui/table';
import { downloadAndSave, errorMessage, request } from '@/lib/api';
import { categoryLabel, formatDateOnly, todayIso } from '@/lib/format';
import { toQuery, useDebouncedValue } from '@/lib/query';
import type {
  LetterHistoryItem,
  LetterStatus,
  LetterTemplate,
  LetterTypesResponse,
  Paginated,
} from '@/lib/types';

const STATUS_OPTIONS: Array<{ value: '' | LetterStatus; label: string }> = [
  { value: '', label: 'Semua status' },
  { value: 'GENERATED', label: 'Terbit' },
  { value: 'RENDERING', label: 'Diproses' },
  { value: 'FAILED', label: 'Gagal' },
  { value: 'CANCELLED', label: 'Dibatalkan' },
];

export function HistoryPage() {
  const { isAdmin } = useSession();
  const [searchParams, setSearchParams] = useSearchParams();
  const [page, setPage] = React.useState(1);
  const [q, setQ] = React.useState('');
  const [status, setStatus] = React.useState<'' | LetterStatus>(
    (searchParams.get('status') as LetterStatus | null) ?? '',
  );
  const [category, setCategory] = React.useState<'' | 'GURU' | 'MURID' | 'UMUM'>('');
  const [jenis, setJenis] = React.useState('');
  const [start, setStart] = React.useState('');
  const [end, setEnd] = React.useState('');
  const [order, setOrder] = React.useState<'desc' | 'asc'>('desc');
  const [downloading, setDownloading] = React.useState<string | null>(null);
  const [exporting, setExporting] = React.useState(false);
  const [expanded, setExpanded] = React.useState(false);
  const debouncedQ = useDebouncedValue(q);

  React.useEffect(() => {
    setPage(1);
  }, [debouncedQ, status, category, jenis, start, end, order]);

  const filters = { q: debouncedQ, status, category, jenis, start, end, order };
  const dateInvalid = !!start && !!end && start > end;

  const query = useQuery({
    refetchInterval: 30000,
    refetchOnWindowFocus: true,
    queryKey: ['letter-history', page, filters],
    queryFn: () =>
      request<Paginated<LetterHistoryItem>>(
        `/letters/history${toQuery({ ...filters, page, perPage: 20 })}`,
      ),
    enabled: !dateInvalid,
  });

  const typesQuery = useQuery({
    queryKey: ['letter-templates', 'history-filter'],
    queryFn: () => request<LetterTypesResponse>('/letters/types'),
    staleTime: 5 * 60_000,
  });

  const resetFilters = () => {
    setQ('');
    setStatus('');
    setCategory('');
    setJenis('');
    setStart('');
    setEnd('');
    setOrder('desc');
    setSearchParams({}, { replace: true });
  };

  const download = async (item: LetterHistoryItem, format: 'docx' | 'pdf') => {
    const key = `${item.id}-${format}`;
    setDownloading(key);
    try {
      await downloadAndSave(
        `/letters/${item.id}/download?format=${format}`,
        `surat-${item.letterNumber ?? item.id}.${format}`,
      );
      toast.success(`Dokumen ${format.toUpperCase()} berhasil diunduh.`);
    } catch (error) {
      toast.error('Dokumen belum dapat diunduh.', { description: errorMessage(error) });
    } finally {
      setDownloading(null);
    }
  };

  const exportCsv = async () => {
    setExporting(true);
    try {
      await downloadAndSave(
        `/letters/history/export${toQuery({ ...filters, page: undefined, perPage: undefined })}`,
        'riwayat-surat.csv',
      );
      toast.success('Riwayat surat diekspor sebagai CSV.');
    } catch (error) {
      toast.error('Ekspor CSV gagal.', { description: errorMessage(error) });
    } finally {
      setExporting(false);
    }
  };

  const templates: LetterTemplate[] = typesQuery.data?.items ?? [];
  const hasFilters = !!(q || status || category || jenis || start || end || order !== 'desc');

  return (
    <div>
      <PageHeader
        eyebrow="Ruang Kerja TU"
        title="Riwayat Surat"
        description="Telusuri seluruh surat yang pernah dibuat, periksa status, dan unduh kembali dokumen final."
        actions={
          <Button
            variant="secondary"
            onClick={() => void exportCsv()}
            disabled={exporting || dateInvalid || q !== debouncedQ}
          >
            {exporting ? <Spinner /> : <FileDown className="h-4 w-4" />}
            {exporting ? 'Mengekspor...' : 'Ekspor CSV'}
          </Button>
        }
      />

      <Card className="mb-4 p-4">
        <div className="mb-3 flex items-center justify-between gap-2 lg:hidden">
          <Button
            variant="secondary"
            size="sm"
            aria-expanded={expanded}
            aria-controls="history-options"
            onClick={() => setExpanded((v) => !v)}
          >
            <SlidersHorizontal className="h-4 w-4" />
            {expanded ? 'Tutup filter' : 'Filter dan urutan'}
          </Button>
          {hasFilters && (
            <Button size="sm" variant="ghost" onClick={resetFilters}>
              Reset
            </Button>
          )}
        </div>
        <div className="mb-4 flex flex-wrap items-center gap-3 text-sm">
          <span className="hidden font-semibold lg:inline">Tanggal pembuatan (WIB)</span>
          <Button
            size="sm"
            aria-pressed={start === todayIso() && end === todayIso()}
            variant={start === todayIso() && end === todayIso() ? 'primary' : 'secondary'}
            onClick={() => {
              setStart(todayIso());
              setEnd(todayIso());
            }}
          >
            Hari ini
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setStart('');
              setEnd('');
            }}
          >
            Semua tanggal
          </Button>
          <span className="ml-auto text-ink-secondary" role="status">
            {query.isFetching
              ? 'Mencari…'
              : query.data && !dateInvalid
                ? query.data.total + ' surat ditemukan'
                : ''}
          </span>
        </div>
        <div
          id="history-options"
          className={
            expanded
              ? 'grid gap-3 sm:grid-cols-2 lg:grid-cols-12'
              : 'grid gap-3 sm:grid-cols-2 lg:grid-cols-12 max-lg:[&>div:nth-child(n+3)]:hidden'
          }
        >
          <div className="lg:col-span-4">
            <Label htmlFor="history-q">Pencarian</Label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
              <Input
                id="history-q"
                value={q}
                onChange={(event) => setQ(event.target.value)}
                placeholder="Nomor surat, nama pemohon, keperluan..."
                className="pl-9"
                maxLength={100}
              />
            </div>
          </div>
          <div className="lg:col-span-2">
            <Label htmlFor="history-status">Status</Label>
            <Select
              id="history-status"
              value={status}
              onChange={(event) => setStatus(event.target.value as '' | LetterStatus)}
            >
              {STATUS_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          </div>
          <div className="lg:col-span-2">
            <Label htmlFor="history-category">Kategori</Label>
            <Select
              id="history-category"
              value={category}
              onChange={(event) =>
                setCategory(event.target.value as '' | 'GURU' | 'MURID' | 'UMUM')
              }
            >
              <option value="">Semua kategori</option>
              <option value="GURU">Guru &amp; Staf</option>
              <option value="MURID">Siswa / Murid</option>
              <option value="UMUM">Umum / Eksternal</option>
            </Select>
          </div>
          <div className="lg:col-span-4">
            <Label htmlFor="history-jenis">Jenis Surat</Label>
            <Select
              id="history-jenis"
              value={jenis}
              onChange={(event) => setJenis(event.target.value)}
            >
              <option value="">Semua jenis surat</option>
              {templates.map((template) => (
                <option key={template.key} value={template.key}>
                  {template.label}
                </option>
              ))}
            </Select>
          </div>
          <div className="lg:col-span-2">
            <Label htmlFor="history-start">Dari Tanggal</Label>
            <Input
              id="history-start"
              type="date"
              value={start}
              onChange={(event) => setStart(event.target.value)}
            />
          </div>
          <div className="lg:col-span-2">
            <Label htmlFor="history-end">Sampai Tanggal</Label>
            <Input
              id="history-end"
              min={start || undefined}
              aria-invalid={dateInvalid}
              type="date"
              value={end}
              onChange={(event) => setEnd(event.target.value)}
            />
          </div>
          <div className="lg:col-span-2">
            <Label htmlFor="history-order">Urutan</Label>
            <Select
              id="history-order"
              value={order}
              onChange={(event) => setOrder(event.target.value as 'asc' | 'desc')}
            >
              <option value="desc">Terbaru dahulu</option>
              <option value="asc">Terlama dahulu</option>
            </Select>
          </div>
          <div className="flex items-end lg:col-span-2">
            <Button
              variant="secondary"
              className="w-full"
              onClick={resetFilters}
              disabled={!hasFilters}
            >
              <FilterX className="h-4 w-4" /> Reset
            </Button>
          </div>
        </div>
        {!expanded && (category || jenis || start || end || order !== 'desc') && (
          <p className="mt-3 text-xs text-ink-secondary lg:hidden">
            {[
              category && categoryLabel(category),
              templates.find((t) => t.key === jenis)?.label,
              start && 'Dari ' + start,
              end && 'Sampai ' + end,
              order === 'asc' && 'Terlama dahulu',
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
        )}
        <FieldError>
          {dateInvalid ? 'Tanggal awal tidak boleh melebihi tanggal akhir.' : undefined}
        </FieldError>
      </Card>

      <Card>
        {query.isLoading ? (
          <div className="p-4">
            <LoadingBlock label="Memuat riwayat surat..." />
          </div>
        ) : query.isError ? (
          <div className="p-4">
            <ErrorBlock
              message="Riwayat surat belum dapat dimuat."
              onRetry={() => void query.refetch()}
            />
          </div>
        ) : !query.data || query.data.items.length === 0 ? (
          <EmptyState
            title="Tidak ada surat yang cocok"
            description="Ubah kata kunci atau filter tanggal untuk melihat riwayat lain."
            action={
              hasFilters ? (
                <Button variant="secondary" size="sm" onClick={resetFilters}>
                  <FilterX className="h-4 w-4" /> Hapus filter
                </Button>
              ) : (
                <Button size="sm" asChild>
                  {isAdmin ? (
                    <Link to="/admin/template">Kelola template</Link>
                  ) : (
                    <Link to="/">Buat surat pertama</Link>
                  )}
                </Button>
              )
            }
          />
        ) : (
          <>
            <TableWrapper>
              <Table>
                <THead>
                  <TR>
                    <TH>Nomor Surat</TH>
                    <TH>Jenis Surat</TH>
                    <TH>Pemohon</TH>
                    <TH>Status</TH>
                    <TH>Tanggal Surat</TH>
                    <TH>Dibuat</TH>
                    <TH>Format</TH>
                    <TH className="text-right">Aksi</TH>
                  </TR>
                </THead>
                <TBody>
                  {query.data.items.map((item) => (
                    <TR key={item.id}>
                      <TD data-label="Nomor Surat">
                        <Link
                          to={`/admin/riwayat/${item.id}`}
                          className="font-semibold text-brand underline-offset-4 hover:underline"
                        >
                          {item.letterNumber ?? '—'}
                        </Link>
                        <span className="mt-0.5 block text-[11px] text-ink-muted">
                          {categoryLabel(item.category)}
                        </span>
                      </TD>
                      <TD data-label="Jenis Surat" className="max-w-[220px]">
                        <span className="block truncate font-medium text-ink-secondary">
                          {item.letterTypeLabel}
                        </span>
                      </TD>
                      <TD data-label="Pemohon" className="max-w-[220px]">
                        <span className="block truncate text-ink">{item.applicantName}</span>
                        {item.recipients.length > 1 ? (
                          <span className="mt-0.5 block text-[11px] text-ink-muted">
                            {item.recipients.length} personel
                          </span>
                        ) : item.applicantIdentifier ? (
                          <span className="mt-0.5 block text-[11px] text-ink-muted">
                            {item.applicantIdentifier}
                          </span>
                        ) : null}
                      </TD>
                      <TD data-label="Status">
                        <StatusBadge status={item.status} />
                      </TD>
                      <TD data-label="Tanggal Surat" className="whitespace-nowrap text-sm">
                        {formatDateOnly(item.letterDate)}
                      </TD>
                      <TD
                        data-label="Dibuat"
                        className="whitespace-nowrap text-[12px] text-ink-muted"
                      >
                        {item.createdAtDisplay}
                        <span className="mt-0.5 block text-[11px]">oleh {item.actorName}</span>
                      </TD>
                      <TD data-label="Format">
                        <div className="flex flex-wrap gap-1">
                          {item.formats.length === 0 ? (
                            <span className="text-[11px] text-ink-muted">—</span>
                          ) : (
                            item.formats.map((format) => (
                              <Badge key={format} variant={format === 'PDF' ? 'violet' : 'neutral'}>
                                {format}
                              </Badge>
                            ))
                          )}
                        </div>
                      </TD>
                      <TD data-label="Aksi">
                        <div className="flex items-center justify-end gap-1">
                          <Button variant="ghost" size="sm" asChild>
                            <Link to={`/admin/riwayat/${item.id}`}>Detail</Link>
                          </Button>
                          {item.formats.includes('DOCX') ? (
                            <Button
                              variant="secondary"
                              size="icon"
                              onClick={() => void download(item, 'docx')}
                              disabled={downloading === `${item.id}-docx`}
                              aria-label="Unduh Word"
                              title="Unduh Word"
                            >
                              {downloading === `${item.id}-docx` ? (
                                <Spinner />
                              ) : (
                                <Download className="h-4 w-4" />
                              )}
                            </Button>
                          ) : null}
                          {item.formats.includes('DOCX') || item.formats.includes('PDF') ? (
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => void download(item, 'pdf')}
                              disabled={downloading === `${item.id}-pdf`}
                              title="Unduh PDF"
                            >
                              {downloading === `${item.id}-pdf` ? <Spinner /> : 'PDF'}
                            </Button>
                          ) : null}
                        </div>
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </TableWrapper>
            <Pagination
              page={query.data.page}
              pages={query.data.pages}
              total={query.data.total}
              perPage={query.data.perPage}
              onPageChange={setPage}
              label="surat"
            />
          </>
        )}
      </Card>
    </div>
  );
}

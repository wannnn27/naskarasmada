import { useQuery } from '@tanstack/react-query';
import { Archive, Download, FilterX, HardDrive, Search } from 'lucide-react';
import * as React from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { ErrorBlock, LoadingBlock, StatusBadge } from '@/components/status-badges';
import { PageHeader, StatCard } from '@/components/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input, Label, Select } from '@/components/ui/input';
import { EmptyState, Pagination, Spinner } from '@/components/ui/misc';
import { TBody, TD, TH, THead, TR, Table, TableWrapper } from '@/components/ui/table';
import { downloadAndSave, errorMessage, request } from '@/lib/api';
import { formatBytes, formatNumber } from '@/lib/format';
import { toQuery, useDebouncedValue } from '@/lib/query';
import type { ArchiveFileItem, ArchiveListResponse } from '@/lib/types';

export function ArchivesPage() {
  const [page, setPage] = React.useState(1);
  const [q, setQ] = React.useState('');
  const [format, setFormat] = React.useState<'' | 'DOCX' | 'PDF'>('');
  const [downloading, setDownloading] = React.useState<string | null>(null);
  const debouncedQ = useDebouncedValue(q);

  React.useEffect(() => {
    setPage(1);
  }, [debouncedQ, format]);

  const query = useQuery({
    refetchInterval: 30000,
    refetchOnWindowFocus: true,
    queryKey: ['archives', page, debouncedQ, format],
    queryFn: () =>
      request<ArchiveListResponse>(
        `/archives${toQuery({ q: debouncedQ, format, page, perPage: 20 })}`,
      ),
  });

  const download = async (item: ArchiveFileItem) => {
    const key = `${item.id}-${item.format}`;
    setDownloading(key);
    try {
      await downloadAndSave(
        `/letters/${item.letterId}/download?format=${item.format.toLowerCase()}`,
        item.filename,
      );
      toast.success(`Berkas ${item.format} berhasil diunduh.`);
    } catch (error) {
      toast.error('Berkas belum dapat diunduh.', { description: errorMessage(error) });
    } finally {
      setDownloading(null);
    }
  };

  const hasFilters = !!(q || format);

  return (
    <div>
      <PageHeader
        eyebrow="Panel Administrator"
        title="Arsip Surat"
        description="Berkas final yang tersimpan di penyimpanan privat. Setiap unduhan diverifikasi checksum dan dicatat pada log audit."
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard
          label="Berkas tersimpan"
          value={query.data ? formatNumber(query.data?.summary.files ?? 0) : '—'}
          hint="Word dan PDF final"
          icon={<Archive className="h-5 w-5" />}
        />
        <StatCard
          label="Ukuran penyimpanan"
          value={query.data ? formatBytes(query.data?.summary.bytes ?? 0) : '—'}
          hint="Penyimpanan privat di luar direktori publik"
          icon={<HardDrive className="h-5 w-5" />}
          tone="violet"
        />
        <StatCard
          label="Hasil filter"
          value={query.data ? formatNumber(query.data?.total ?? 0) : '—'}
          hint="Berkas pada filter saat ini"
          icon={<Search className="h-5 w-5" />}
          tone="success"
        />
      </div>

      <Card className="mt-4 mb-4 p-4">
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_200px_auto]">
          <div>
            <Label htmlFor="archive-q">Pencarian arsip</Label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
              <Input
                id="archive-q"
                value={q}
                onChange={(event) => setQ(event.target.value)}
                placeholder="Nomor surat, pemohon, jenis surat..."
                className="pl-9"
                maxLength={100}
              />
            </div>
          </div>
          <div>
            <Label htmlFor="archive-format">Format</Label>
            <Select
              id="archive-format"
              value={format}
              onChange={(event) => setFormat(event.target.value as '' | 'DOCX' | 'PDF')}
            >
              <option value="">Semua format</option>
              <option value="DOCX">Word (DOCX)</option>
              <option value="PDF">PDF</option>
            </Select>
          </div>
          <div className="flex items-end">
            <Button
              variant="secondary"
              onClick={() => {
                setQ('');
                setFormat('');
              }}
              disabled={!hasFilters}
            >
              <FilterX className="h-4 w-4" /> Reset
            </Button>
          </div>
        </div>
      </Card>

      <Card>
        {query.isLoading ? (
          <div className="p-4">
            <LoadingBlock label="Memuat arsip surat..." />
          </div>
        ) : query.isError ? (
          <div className="p-4">
            <ErrorBlock
              message="Arsip surat belum dapat dimuat."
              onRetry={() => void query.refetch()}
            />
          </div>
        ) : !query.data || query.data.items.length === 0 ? (
          <EmptyState
            title="Arsip belum tersedia"
            description={
              hasFilters
                ? 'Tidak ada berkas yang cocok dengan filter saat ini.'
                : 'Berkas akan muncul setelah unduhan surat final dikonfirmasi.'
            }
          />
        ) : (
          <>
            <TableWrapper>
              <Table>
                <THead>
                  <TR>
                    <TH>Berkas</TH>
                    <TH>Nomor Surat</TH>
                    <TH>Jenis Surat</TH>
                    <TH>Pemohon</TH>
                    <TH>Status</TH>
                    <TH>Ukuran</TH>
                    <TH>Tersimpan</TH>
                    <TH className="text-right">Aksi</TH>
                  </TR>
                </THead>
                <TBody>
                  {query.data.items.map((item) => (
                    <TR key={item.id}>
                      <TD data-label="Berkas">
                        <div className="flex items-center gap-2">
                          <Badge variant={item.format === 'PDF' ? 'violet' : 'brand'}>
                            {item.format}
                          </Badge>
                          <span
                            className="max-w-[220px] truncate text-[12px] text-ink-muted"
                            title={item.filename}
                          >
                            {item.filename}
                          </span>
                        </div>
                      </TD>
                      <TD
                        data-label="Nomor Surat"
                        className="whitespace-nowrap font-semibold text-ink"
                      >
                        {item.letterNumber ? (
                          <Link
                            to={`/admin/riwayat/${item.letterId}`}
                            className="hover:text-brand hover:underline"
                          >
                            {item.letterNumber}
                          </Link>
                        ) : (
                          '—'
                        )}
                      </TD>
                      <TD data-label="Jenis Surat" className="max-w-[220px]">
                        <span className="block truncate">{item.letterTypeLabel}</span>
                      </TD>
                      <TD data-label="Pemohon" className="max-w-[180px]">
                        <span className="block truncate">{item.applicantName}</span>
                      </TD>
                      <TD data-label="Status">
                        <StatusBadge status={item.status} />
                        {item.latestRevisionId ? (
                          <Badge variant="neutral">Versi lama</Badge>
                        ) : item.revisionOfId ? (
                          <Badge variant="brand">Revisi</Badge>
                        ) : null}
                      </TD>
                      <TD data-label="Ukuran" className="whitespace-nowrap tabular-nums">
                        {formatBytes(item.size)}
                      </TD>
                      <TD
                        data-label="Tersimpan"
                        className="whitespace-nowrap text-[12px] text-ink-muted"
                      >
                        {item.createdAtDisplay}
                      </TD>
                      <TD data-label="Aksi">
                        <div className="flex items-center justify-end gap-1">
                          {item.status === 'GENERATED' && !item.latestRevisionId && (
                            <Button variant="secondary" size="sm" asChild>
                              <Link to={'/perbaiki/' + item.letterId}>Perbaiki</Link>
                            </Button>
                          )}
                          <Button variant="ghost" size="sm" asChild>
                            <Link to={'/admin/riwayat/' + item.letterId}>Detail</Link>
                          </Button>
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => void download(item)}
                            disabled={downloading === `${item.id}-${item.format}`}
                          >
                            {downloading === `${item.id}-${item.format}` ? (
                              <Spinner />
                            ) : (
                              <Download className="h-4 w-4" />
                            )}
                            Unduh
                          </Button>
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
              label="berkas"
            />
          </>
        )}
      </Card>
    </div>
  );
}

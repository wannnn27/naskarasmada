import { useQuery } from '@tanstack/react-query';
import { ChevronDown, FilterX, ScrollText, Search } from 'lucide-react';
import * as React from 'react';
import { ErrorBlock, LoadingBlock } from '@/components/status-badges';
import { PageHeader } from '@/components/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input, Label, Select } from '@/components/ui/input';
import { EmptyState, Pagination } from '@/components/ui/misc';
import { TBody, TD, TH, THead, TR, Table, TableWrapper } from '@/components/ui/table';
import { request } from '@/lib/api';
import { toQuery, useDebouncedValue } from '@/lib/query';
import type { AuditLogEntry, Paginated } from '@/lib/types';

const ACTIONS: Record<string, string> = {
  AUTH_LOGIN_SUCCEEDED: 'Login berhasil',
  AUTH_LOGIN_FAILED: 'Login gagal',
  AUTH_LOGOUT: 'Keluar',
  AUTH_PASSWORD_CHANGED: 'Password diubah',
  USER_CREATED: 'Akun dibuat',
  USER_UPDATED: 'Akun diubah',
  USER_PASSWORD_RESET: 'Password direset',
  EMPLOYEE_CREATED: 'Pegawai ditambah',
  EMPLOYEE_UPDATED: 'Pegawai diubah',
  STUDENT_CREATED: 'Siswa ditambah',
  STUDENT_UPDATED: 'Siswa diubah',
  ARCHIVE_CODE_CREATED: 'Kode arsip dibuat',
  ARCHIVE_CODE_UPDATED: 'Kode arsip diubah',
  TEMPLATE_CREATED: 'Template dibuat',
  TEMPLATE_VERSION_CREATED: 'Versi baru',
  TEMPLATE_ACTIVATED: 'Template aktif',
  TEMPLATE_DEACTIVATED: 'Template nonaktif',
  TEMPLATE_DOWNLOADED: 'Template diunduh',
  LETTER_GENERATED: 'Surat terbit',
  LETTER_FAILED: 'Surat gagal',
  LETTER_CANCELLED: 'Surat dibatalkan',
  LETTER_EXPORTED: 'Riwayat diekspor',
  ARCHIVE_DOWNLOADED: 'Arsip diunduh',
  MIGRATION_RUN: 'Migrasi',
};

const ENTITY_TYPES = [
  'letter',
  'user',
  'employee',
  'student',
  'archive_code',
  'letter_template',
  'letter_template_version',
];

function actionVariant(action: string) {
  if (/FAILED|CANCELLED/.test(action)) return 'danger' as const;
  if (/LOGIN_SUCCEEDED|GENERATED|CREATED/.test(action)) return 'success' as const;
  if (/PASSWORD|UPDATED/.test(action)) return 'warning' as const;
  return 'neutral' as const;
}

export function AuditLogsPage() {
  const [page, setPage] = React.useState(1);
  const [action, setAction] = React.useState('');
  const [actor, setActor] = React.useState('');
  const [entityType, setEntityType] = React.useState('');
  const [start, setStart] = React.useState('');
  const [end, setEnd] = React.useState('');
  const [order, setOrder] = React.useState<'desc' | 'asc'>('desc');
  const debouncedActor = useDebouncedValue(actor);
  const dateInvalid = !!start && !!end && start > end;

  React.useEffect(() => {
    setPage(1);
  }, [action, debouncedActor, entityType, start, end, order]);

  const filters = { action, actor: debouncedActor, entityType, start, end, order };

  const query = useQuery({
    queryKey: ['audit-logs', page, filters],
    queryFn: () =>
      request<Paginated<AuditLogEntry>>(`/audit-logs${toQuery({ ...filters, page, perPage: 25 })}`),
    enabled: !dateInvalid,
  });

  const reset = () => {
    setAction('');
    setActor('');
    setEntityType('');
    setStart('');
    setEnd('');
    setOrder('desc');
  };

  const hasFilters = !!(action || actor || entityType || start || end || order !== 'desc');

  return (
    <div>
      <PageHeader
        eyebrow="Panel Administrator"
        title="Log Audit"
        description="Telusuri akses akun dan perubahan data berdasarkan pengguna, jenis tindakan, dan tanggal (WIB)."
      />

      <Card className="mb-4 p-4">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          <div className="min-w-0">
            <Label htmlFor="audit-action">Aksi</Label>
            <Select
              id="audit-action"
              value={action}
              onChange={(event) => setAction(event.target.value)}
            >
              <option value="">Semua aksi</option>
              {Object.keys(ACTIONS).map((item) => (
                <option key={item} value={item}>
                  {ACTIONS[item]}
                </option>
              ))}
            </Select>
          </div>
          <div className="min-w-0">
            <Label htmlFor="audit-actor">Aktor</Label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
              <Input
                id="audit-actor"
                value={actor}
                onChange={(event) => setActor(event.target.value)}
                placeholder="Username..."
                className="pl-9"
                maxLength={80}
              />
            </div>
          </div>
          <div className="min-w-0">
            <Label htmlFor="audit-entity">Entitas</Label>
            <Select
              id="audit-entity"
              value={entityType}
              onChange={(event) => setEntityType(event.target.value)}
            >
              <option value="">Semua entitas</option>
              {ENTITY_TYPES.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </Select>
          </div>
          <div className="min-w-0">
            <Label htmlFor="audit-start">Dari Tanggal</Label>
            <Input
              id="audit-start"
              type="date"
              value={start}
              onChange={(event) => setStart(event.target.value)}
            />
          </div>
          <div className="min-w-0">
            <Label htmlFor="audit-end">Sampai Tanggal</Label>
            <Input
              id="audit-end"
              min={start || undefined}
              aria-invalid={dateInvalid}
              type="date"
              value={end}
              onChange={(event) => setEnd(event.target.value)}
            />
          </div>
          <div className="min-w-0">
            <Label htmlFor="audit-order">Urutan</Label>
            <Select
              id="audit-order"
              value={order}
              onChange={(event) => setOrder(event.target.value as 'desc' | 'asc')}
            >
              <option value="desc">Baru</option>
              <option value="asc">Lama</option>
            </Select>
          </div>
        </div>
        {dateInvalid ? (
          <p className="mt-2 text-xs font-medium text-crimson">
            Tanggal awal tidak boleh melebihi tanggal akhir.
          </p>
        ) : null}
        <div className="mt-3 flex justify-end">
          <Button variant="secondary" size="sm" onClick={reset} disabled={!hasFilters}>
            <FilterX className="h-4 w-4" /> Reset filter
          </Button>
        </div>
      </Card>

      <Card>
        {query.isLoading ? (
          <div className="p-4">
            <LoadingBlock label="Memuat log audit..." />
          </div>
        ) : query.isError ? (
          <div className="p-4">
            <ErrorBlock
              message="Log audit belum dapat dimuat."
              onRetry={() => void query.refetch()}
            />
          </div>
        ) : !query.data || query.data.items.length === 0 ? (
          <EmptyState
            icon={<ScrollText className="h-6 w-6" />}
            title="Tidak ada catatan audit"
            description="Ubah filter untuk melihat aktivitas lain."
          />
        ) : (
          <>
            <TableWrapper>
              <Table>
                <THead>
                  <TR>
                    <TH>Waktu</TH>
                    <TH>Aktor</TH>
                    <TH>Aksi</TH>
                    <TH>Entitas</TH>
                    <TH>Detail</TH>
                    <TH>IP</TH>
                  </TR>
                </THead>
                <TBody>
                  {query.data.items.map((entry) => (
                    <TR key={entry.id} className="align-top">
                      <TD
                        data-label="Waktu"
                        className="whitespace-nowrap text-[12px] text-ink-muted"
                      >
                        {entry.createdAtDisplay}
                      </TD>
                      <TD data-label="Aktor">
                        <span className="block font-semibold text-ink">{entry.actorName}</span>
                        <span className="text-[11px] text-ink-muted">{entry.actorRole}</span>
                      </TD>
                      <TD data-label="Aksi">
                        <Badge title={entry.action} variant={actionVariant(entry.action)}>
                          {ACTIONS[entry.action] ?? entry.action}
                        </Badge>
                      </TD>
                      <TD data-label="Entitas" className="text-[12px]">
                        <span className="block font-medium text-ink-secondary">
                          {entry.entityType}
                        </span>
                        {entry.entityId ? (
                          <span className="block break-all font-mono text-[10.5px] text-ink-muted">
                            {entry.entityId}
                          </span>
                        ) : null}
                      </TD>
                      <TD data-label="Detail" className="max-w-[320px]">
                        {entry.metadata && Object.keys(entry.metadata).length > 0 ? (
                          <details className="group">
                            <summary className="inline-flex cursor-pointer list-none items-center gap-1 rounded-md bg-brand-soft px-2 py-1 text-xs font-semibold text-brand hover:underline">
                              <ChevronDown className="h-3 w-3 transition-transform group-open:rotate-180" />
                              Lihat detail
                            </summary>
                            <dl className="mt-2 divide-y divide-line rounded-lg border border-line bg-subtle px-3 text-xs [overflow-wrap:anywhere]">
                              {Object.entries(entry.metadata).map(([key, value]) => (
                                <div key={key} className="py-2">
                                  <dt className="font-semibold text-brand-dark">{key}</dt>
                                  <dd className="mt-1 whitespace-pre-wrap text-ink">
                                    {typeof value === 'string' ? value : JSON.stringify(value, null, 2)}
                                  </dd>
                                </div>
                              ))}
                            </dl>
                          </details>
                        ) : (
                          <span className="text-[11px] text-ink-muted">—</span>
                        )}
                      </TD>
                      <TD
                        data-label="IP"
                        className="whitespace-nowrap font-mono text-[11px] text-ink-muted"
                      >
                        {entry.ipAddress ?? '—'}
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
              label="catatan"
            />
          </>
        )}
      </Card>
    </div>
  );
}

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

const ACTIONS = [
  'AUTH_LOGIN_SUCCEEDED',
  'AUTH_LOGIN_FAILED',
  'AUTH_LOGOUT',
  'AUTH_PASSWORD_CHANGED',
  'USER_CREATED',
  'USER_UPDATED',
  'USER_PASSWORD_RESET',
  'EMPLOYEE_CREATED',
  'EMPLOYEE_UPDATED',
  'STUDENT_CREATED',
  'STUDENT_UPDATED',
  'ARCHIVE_CODE_CREATED',
  'ARCHIVE_CODE_UPDATED',
  'TEMPLATE_CREATED',
  'TEMPLATE_VERSION_CREATED',
  'TEMPLATE_ACTIVATED',
  'TEMPLATE_DEACTIVATED',
  'TEMPLATE_DOWNLOADED',
  'LETTER_GENERATED',
  'LETTER_FAILED',
  'LETTER_CANCELLED',
  'LETTER_EXPORTED',
  'ARCHIVE_DOWNLOADED',
  'MIGRATION_RUN',
];

const ENTITY_TYPES = ['letter', 'user', 'employee', 'student', 'archive_code', 'letter_template', 'letter_template_version'];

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
        description="Jejak aktivitas keamanan dan operasional: login, perubahan data, pembuatan surat, pembatalan, dan unduhan arsip. Data sensitif tidak dicatat di log."
      />

      <Card className="mb-4 p-4">
        <div className="grid gap-3 lg:grid-cols-12">
          <div className="lg:col-span-3">
            <Label htmlFor="audit-action">Aksi</Label>
            <Select id="audit-action" value={action} onChange={(event) => setAction(event.target.value)}>
              <option value="">Semua aksi</option>
              {ACTIONS.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </Select>
          </div>
          <div className="lg:col-span-2">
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
          <div className="lg:col-span-2">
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
          <div className="lg:col-span-2">
            <Label htmlFor="audit-start">Dari Tanggal</Label>
            <Input
              id="audit-start"
              type="date"
              value={start}
              onChange={(event) => setStart(event.target.value)}
            />
          </div>
          <div className="lg:col-span-2">
            <Label htmlFor="audit-end">Sampai Tanggal</Label>
            <Input id="audit-end" type="date" value={end} onChange={(event) => setEnd(event.target.value)} />
          </div>
          <div className="lg:col-span-1">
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
            <ErrorBlock message="Log audit belum dapat dimuat." onRetry={() => void query.refetch()} />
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
                      <TD className="whitespace-nowrap text-[12px] text-ink-muted">
                        {entry.createdAtDisplay}
                      </TD>
                      <TD>
                        <span className="block font-semibold text-ink">{entry.actorName}</span>
                        <span className="text-[11px] text-ink-muted">{entry.actorRole}</span>
                      </TD>
                      <TD>
                        <Badge variant={actionVariant(entry.action)}>{entry.action}</Badge>
                      </TD>
                      <TD className="text-[12px]">
                        <span className="block font-medium text-ink-secondary">{entry.entityType}</span>
                        {entry.entityId ? (
                          <span className="block break-all font-mono text-[10.5px] text-ink-muted">
                            {entry.entityId}
                          </span>
                        ) : null}
                      </TD>
                      <TD className="max-w-[320px]">
                        {entry.metadata && Object.keys(entry.metadata).length > 0 ? (
                          <details className="group">
                            <summary className="inline-flex cursor-pointer list-none items-center gap-1 rounded-md border border-line bg-subtle px-2 py-1 text-[11px] font-semibold text-ink-secondary hover:border-line-strong">
                              <ChevronDown className="h-3 w-3 transition-transform group-open:rotate-180" />
                              Lihat detail
                            </summary>
                            <pre className="mt-1.5 overflow-x-auto rounded-lg border border-line bg-subtle p-2 font-mono text-[10.5px] leading-relaxed text-ink-secondary">
                              {JSON.stringify(entry.metadata, null, 2)}
                            </pre>
                          </details>
                        ) : (
                          <span className="text-[11px] text-ink-muted">—</span>
                        )}
                      </TD>
                      <TD className="whitespace-nowrap font-mono text-[11px] text-ink-muted">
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

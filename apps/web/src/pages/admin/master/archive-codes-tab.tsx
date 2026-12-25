import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Search, Tags } from 'lucide-react';
import * as React from 'react';
import { toast } from 'sonner';
import { ErrorBlock, LoadingBlock } from '@/components/status-badges';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  ConfirmDialog,
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { FieldError, FieldHint, Input, Label, Select } from '@/components/ui/input';
import { EmptyState, Pagination, Spinner } from '@/components/ui/misc';
import { TBody, TD, TH, THead, TR, Table, TableWrapper } from '@/components/ui/table';
import { errorMessage, fieldErrors, request } from '@/lib/api';
import { toQuery, useDebouncedValue } from '@/lib/query';
import type { ArchiveCode, Paginated } from '@/lib/types';

interface CodeForm {
  kode: string;
  keterangan: string;
  active: boolean;
}

const EMPTY: CodeForm = { kode: '', keterangan: '', active: true };

export function ArchiveCodesTab({ canEdit }: { canEdit: boolean }) {
  const queryClient = useQueryClient();
  const [page, setPage] = React.useState(1);
  const [q, setQ] = React.useState('');
  const [active, setActive] = React.useState<'' | 'true' | 'false'>('');
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<ArchiveCode | null>(null);
  const [form, setForm] = React.useState<CodeForm>(EMPTY);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [serverError, setServerError] = React.useState<string | null>(null);
  const [deactivateTarget, setDeactivateTarget] = React.useState<ArchiveCode | null>(null);
  const debouncedQ = useDebouncedValue(q);

  React.useEffect(() => {
    setPage(1);
  }, [debouncedQ, active]);

  const query = useQuery({
    queryKey: ['archive-codes', page, debouncedQ, active],
    queryFn: () =>
      request<Paginated<ArchiveCode>>(
        `/archive-codes${toQuery({ q: debouncedQ, active: active || undefined, page, perPage: 20 })}`,
      ),
  });

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['archive-codes'] });
    void queryClient.invalidateQueries({ queryKey: ['letter-types'] });
    void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
  };

  const save = useMutation({
    mutationFn: (payload: CodeForm) => {
      const body = {
        kode: payload.kode.trim(),
        keterangan: payload.keterangan.trim(),
        active: payload.active,
      };
      return editing
        ? request(`/archive-codes/${encodeURIComponent(editing.kode)}`, { method: 'PATCH', body })
        : request('/archive-codes', { method: 'POST', body });
    },
    onSuccess: () => {
      toast.success(editing ? 'Kode arsip diperbarui.' : 'Kode arsip ditambahkan.');
      setDialogOpen(false);
      setEditing(null);
      invalidate();
    },
    onError: (error) => {
      setErrors(fieldErrors(error));
      setServerError(errorMessage(error));
    },
  });

  const deactivate = useMutation({
    mutationFn: (code: ArchiveCode) =>
      request(`/archive-codes/${encodeURIComponent(code.kode)}`, { method: 'DELETE' }),
    onSuccess: () => {
      toast.success('Kode arsip dinonaktifkan.');
      setDeactivateTarget(null);
      invalidate();
    },
    onError: (error) =>
      toast.error('Gagal menonaktifkan kode arsip.', { description: errorMessage(error) }),
  });

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY);
    setErrors({});
    setServerError(null);
    setDialogOpen(true);
  };

  const openEdit = (code: ArchiveCode) => {
    setEditing(code);
    setForm({ kode: code.kode, keterangan: code.keterangan, active: code.active });
    setErrors({});
    setServerError(null);
    setDialogOpen(true);
  };

  const set = (key: keyof CodeForm, value: string | boolean) => {
    setForm((current) => ({ ...current, [key]: value }));
    setErrors((current) => {
      const next = { ...current };
      delete next[key];
      return next;
    });
    setServerError(null);
  };

  const submit = () => {
    const next: Record<string, string> = {};
    if (!/^\d+(?:\.\d+)*$/.test(form.kode.trim())) {
      next.kode = 'Kode harus berupa angka dengan pemisah titik, mis. 000 atau 00.1.2.';
    }
    if (form.keterangan.trim().length < 2) next.keterangan = 'Keterangan minimal 2 karakter.';
    if (Object.keys(next).length > 0) {
      setErrors(next);
      return;
    }
    setErrors({});
    setServerError(null);
    save.mutate(form);
  };

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-end gap-3">
        <div className="min-w-[220px] flex-1">
          <Label htmlFor="code-q">Cari kode arsip</Label>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
            <Input
              id="code-q"
              value={q}
              onChange={(event) => setQ(event.target.value)}
              placeholder="Kode atau keterangan..."
              className="pl-9"
              maxLength={100}
            />
          </div>
        </div>
        <div className="w-[170px]">
          <Label htmlFor="code-active">Status</Label>
          <Select
            id="code-active"
            value={active}
            onChange={(event) => setActive(event.target.value as '' | 'true' | 'false')}
          >
            <option value="">Semua status</option>
            <option value="true">Aktif</option>
            <option value="false">Nonaktif</option>
          </Select>
        </div>
        {canEdit ? (
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" /> Tambah Kode
          </Button>
        ) : null}
      </div>

      <Card>
        {query.isLoading ? (
          <div className="p-4">
            <LoadingBlock label="Memuat kode arsip..." />
          </div>
        ) : query.isError ? (
          <div className="p-4">
            <ErrorBlock
              message="Kode arsip belum dapat dimuat."
              onRetry={() => void query.refetch()}
            />
          </div>
        ) : !query.data || query.data.items.length === 0 ? (
          <EmptyState
            icon={<Tags className="h-6 w-6" />}
            title="Belum ada kode arsip"
            description="Kode klasifikasi arsip menentukan penomoran surat dan pengarsipan."
          />
        ) : (
          <>
            <TableWrapper>
              <Table>
                <THead>
                  <TR>
                    <TH>Kode</TH>
                    <TH>Keterangan</TH>
                    <TH>Status</TH>
                    {canEdit ? <TH className="text-right">Aksi</TH> : null}
                  </TR>
                </THead>
                <TBody>
                  {query.data.items.map((code) => (
                    <TR key={code.kode}>
                      <TD
                        data-label="Kode"
                        className="whitespace-nowrap font-mono font-semibold text-ink"
                      >
                        {code.kode}
                      </TD>
                      <TD data-label="Keterangan">{code.keterangan}</TD>
                      <TD data-label="Status">
                        <Badge variant={code.active ? 'success' : 'warning'}>
                          {code.active ? 'Aktif' : 'Nonaktif'}
                        </Badge>
                      </TD>
                      {canEdit ? (
                        <TD data-label="Aksi">
                          <div className="flex items-center justify-end gap-1">
                            <Button variant="secondary" size="sm" onClick={() => openEdit(code)}>
                              <Pencil className="h-3.5 w-3.5" /> Ubah
                            </Button>
                            {code.active ? (
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => setDeactivateTarget(code)}
                              >
                                Nonaktifkan
                              </Button>
                            ) : null}
                          </div>
                        </TD>
                      ) : null}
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
              label="kode arsip"
            />
          </>
        )}
      </Card>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing ? 'Ubah Kode Arsip' : 'Tambah Kode Arsip'}</DialogTitle>
            <DialogDescription>
              Kode arsip dipakai sebagai kode klasifikasi surat dan bagian dari nomor surat.
            </DialogDescription>
          </DialogHeader>
          <DialogBody className="space-y-4">
            {serverError ? (
              <p
                role="alert"
                className="rounded-lg border border-crimson-border bg-crimson-soft px-3 py-2 text-[13px] text-crimson"
              >
                {serverError}
              </p>
            ) : null}
            <div>
              <Label htmlFor="code-kode" required>
                Kode
              </Label>
              <Input
                id="code-kode"
                readOnly={!!editing}
                value={form.kode}
                maxLength={40}
                placeholder="000 atau 00.1.2"
                onChange={(event) => set('kode', event.target.value)}
              />
              <FieldHint>
                Angka dengan pemisah titik. Kode tersimpan bersifat tetap. Untuk penggantian, buat
                kode baru.
              </FieldHint>
              <FieldError>{errors.kode}</FieldError>
            </div>
            <div>
              <Label htmlFor="code-keterangan" required>
                Keterangan
              </Label>
              <Input
                id="code-keterangan"
                value={form.keterangan}
                maxLength={300}
                onChange={(event) => set('keterangan', event.target.value)}
              />
              <FieldError>{errors.keterangan}</FieldError>
            </div>
            <label className="flex items-center gap-2 rounded-lg border border-line bg-subtle px-3 py-2.5 text-[13px] font-semibold text-ink-secondary">
              <input
                type="checkbox"
                className="h-4 w-4 accent-[#1d4ed8]"
                checked={form.active}
                onChange={(event) => set('active', event.target.checked)}
              />
              Kode aktif dan tersedia untuk template serta pembuatan surat
            </label>
          </DialogBody>
          <DialogFooter>
            <Button
              variant="secondary"
              onClick={() => setDialogOpen(false)}
              disabled={save.isPending}
            >
              Batal
            </Button>
            <Button onClick={submit} disabled={save.isPending}>
              {save.isPending ? <Spinner /> : null}
              {save.isPending ? 'Menyimpan...' : 'Simpan'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!deactivateTarget}
        onOpenChange={(open) => {
          if (!open) setDeactivateTarget(null);
        }}
        title="Nonaktifkan kode arsip?"
        description={
          <>
            Kode <strong>{deactivateTarget?.kode}</strong> tidak akan tersedia untuk surat baru.
            Surat lama tetap utuh.
          </>
        }
        confirmLabel="Nonaktifkan"
        destructive
        loading={deactivate.isPending}
        onConfirm={() => deactivateTarget && deactivate.mutate(deactivateTarget)}
      />
    </div>
  );
}

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Search, UserX } from 'lucide-react';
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
import { FieldError, Input, Label, Select } from '@/components/ui/input';
import { EmptyState, Pagination, Spinner } from '@/components/ui/misc';
import { TBody, TD, TH, THead, TR, Table, TableWrapper } from '@/components/ui/table';
import { errorMessage, fieldErrors, request } from '@/lib/api';
import { toQuery, useDebouncedValue } from '@/lib/query';
import type { Employee, Paginated } from '@/lib/types';

interface EmployeeForm {
  nip: string;
  nama: string;
  jabatan: string;
  golongan: string;
  ttl: string;
  statusPegawai: string;
  tmtGolongan: string;
  kedudukan: string;
  active: boolean;
}

const EMPTY: EmployeeForm = {
  nip: '',
  nama: '',
  jabatan: '',
  golongan: '',
  ttl: '',
  statusPegawai: '',
  tmtGolongan: '',
  kedudukan: '',
  active: true,
};

export function EmployeesTab({ canEdit }: { canEdit: boolean }) {
  const queryClient = useQueryClient();
  const [page, setPage] = React.useState(1);
  const [q, setQ] = React.useState('');
  const [active, setActive] = React.useState<'' | 'true' | 'false'>('');
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<Employee | null>(null);
  const [form, setForm] = React.useState<EmployeeForm>(EMPTY);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [serverError, setServerError] = React.useState<string | null>(null);
  const [deactivateTarget, setDeactivateTarget] = React.useState<Employee | null>(null);
  const debouncedQ = useDebouncedValue(q);

  React.useEffect(() => {
    setPage(1);
  }, [debouncedQ, active]);

  const query = useQuery({
    queryKey: ['employees', page, debouncedQ, active],
    queryFn: () =>
      request<Paginated<Employee>>(
        `/employees${toQuery({
          q: debouncedQ,
          active: active || undefined,
          page,
          perPage: 20,
          sortBy: 'nama',
          order: 'asc',
        })}`,
      ),
  });

  const save = useMutation({
    mutationFn: (payload: EmployeeForm) => {
      const body = {
        nip: payload.nip.trim(),
        nama: payload.nama.trim(),
        jabatan: payload.jabatan.trim(),
        golongan: payload.golongan.trim(),
        ttl: payload.ttl.trim(),
        statusPegawai: payload.statusPegawai.trim(),
        tmtGolongan: payload.tmtGolongan.trim(),
        kedudukan: payload.kedudukan.trim(),
        active: payload.active,
      };
      return editing
        ? request(`/employees/${editing.id}`, { method: 'PATCH', body })
        : request('/employees', { method: 'POST', body });
    },
    onSuccess: () => {
      toast.success(editing ? 'Data pegawai diperbarui.' : 'Data pegawai ditambahkan.');
      setDialogOpen(false);
      setEditing(null);
      void queryClient.invalidateQueries({ queryKey: ['employees'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (error) => {
      setErrors(fieldErrors(error));
      setServerError(errorMessage(error));
    },
  });

  const deactivate = useMutation({
    mutationFn: (employee: Employee) => request(`/employees/${employee.id}`, { method: 'DELETE' }),
    onSuccess: () => {
      toast.success('Data pegawai dinonaktifkan.');
      setDeactivateTarget(null);
      void queryClient.invalidateQueries({ queryKey: ['employees'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (error) =>
      toast.error('Gagal menonaktifkan pegawai.', { description: errorMessage(error) }),
  });

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY);
    setErrors({});
    setServerError(null);
    setDialogOpen(true);
  };

  const openEdit = (employee: Employee) => {
    setEditing(employee);
    setForm({
      nip: employee.nip,
      nama: employee.nama,
      jabatan: employee.jabatan,
      golongan: employee.golongan ?? '',
      ttl: employee.ttl ?? '',
      statusPegawai: employee.statusPegawai ?? '',
      tmtGolongan: employee.tmtGolongan ?? '',
      kedudukan: employee.kedudukan ?? '',
      active: employee.active,
    });
    setErrors({});
    setServerError(null);
    setDialogOpen(true);
  };

  const set = (key: keyof EmployeeForm, value: string | boolean) => {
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
    if (!/^\d{18}$/.test(form.nip.trim())) next.nip = 'NIP harus tepat 18 digit angka.';
    if (form.nama.trim().length < 2) next.nama = 'Nama minimal 2 karakter.';
    if (form.jabatan.trim().length < 2) next.jabatan = 'Jabatan minimal 2 karakter.';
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
          <Label htmlFor="employee-q">Cari guru/staf</Label>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
            <Input
              id="employee-q"
              value={q}
              onChange={(event) => setQ(event.target.value)}
              placeholder="Nama, NIP, atau jabatan..."
              className="pl-9"
              maxLength={100}
            />
          </div>
        </div>
        <div className="w-[170px]">
          <Label htmlFor="employee-active">Status</Label>
          <Select
            id="employee-active"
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
            <Plus className="h-4 w-4" /> Tambah Pegawai
          </Button>
        ) : null}
      </div>

      <Card>
        {query.isLoading ? (
          <div className="p-4">
            <LoadingBlock label="Memuat data pegawai..." />
          </div>
        ) : query.isError ? (
          <div className="p-4">
            <ErrorBlock
              message="Data pegawai belum dapat dimuat."
              onRetry={() => void query.refetch()}
            />
          </div>
        ) : !query.data || query.data.items.length === 0 ? (
          <EmptyState
            title="Belum ada data pegawai"
            description="Tambahkan data guru/staf resmi agar dapat dipakai pada pembuatan surat."
          />
        ) : (
          <>
            <TableWrapper>
              <Table>
                <THead>
                  <TR>
                    <TH>NIP</TH>
                    <TH>Nama</TH>
                    <TH>Jabatan</TH>
                    <TH>Golongan</TH>
                    <TH>Status</TH>
                    {canEdit ? <TH className="text-right">Aksi</TH> : null}
                  </TR>
                </THead>
                <TBody>
                  {query.data.items.map((employee) => (
                    <TR key={employee.id}>
                      <TD data-label="NIP" className="whitespace-nowrap font-mono text-[12px]">
                        {employee.nip}
                      </TD>
                      <TD data-label="Nama">
                        <span className="font-semibold text-ink">{employee.nama}</span>
                        {employee.ttl ? (
                          <span className="mt-0.5 block text-[11px] text-ink-muted">
                            {employee.ttl}
                          </span>
                        ) : null}
                      </TD>
                      <TD data-label="Jabatan" className="max-w-[240px]">
                        <span className="block truncate">{employee.jabatan}</span>
                        {employee.kedudukan ? (
                          <span className="mt-0.5 block text-[11px] text-ink-muted">
                            {employee.kedudukan}
                          </span>
                        ) : null}
                      </TD>
                      <TD data-label="Golongan" className="whitespace-nowrap text-[12px]">
                        {employee.golongan || '—'}
                        {employee.tmtGolongan ? (
                          <span className="mt-0.5 block text-[11px] text-ink-muted">
                            TMT {employee.tmtGolongan}
                          </span>
                        ) : null}
                      </TD>
                      <TD data-label="Status">
                        <Badge variant={employee.active ? 'success' : 'warning'}>
                          {employee.active ? 'Aktif' : 'Nonaktif'}
                        </Badge>
                      </TD>
                      {canEdit ? (
                        <TD data-label="Aksi">
                          <div className="flex items-center justify-end gap-1">
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => openEdit(employee)}
                            >
                              <Pencil className="h-3.5 w-3.5" /> Ubah
                            </Button>
                            {employee.active ? (
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => setDeactivateTarget(employee)}
                              >
                                <UserX className="h-3.5 w-3.5" /> Nonaktifkan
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
              label="pegawai"
            />
          </>
        )}
      </Card>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{editing ? 'Ubah Data Pegawai' : 'Tambah Data Pegawai'}</DialogTitle>
            <DialogDescription>
              Data ini menjadi sumber resmi untuk personel dan penandatangan surat.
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
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="employee-nip" required>
                  NIP
                </Label>
                <Input
                  id="employee-nip"
                  value={form.nip}
                  inputMode="numeric"
                  maxLength={18}
                  onChange={(event) => set('nip', event.target.value)}
                />
                <FieldError>{errors.nip}</FieldError>
              </div>
              <div>
                <Label htmlFor="employee-nama" required>
                  Nama Lengkap
                </Label>
                <Input
                  id="employee-nama"
                  value={form.nama}
                  maxLength={200}
                  onChange={(event) => set('nama', event.target.value)}
                />
                <FieldError>{errors.nama}</FieldError>
              </div>
              <div className="sm:col-span-2">
                <Label htmlFor="employee-jabatan" required>
                  Jabatan
                </Label>
                <Input
                  id="employee-jabatan"
                  value={form.jabatan}
                  maxLength={200}
                  onChange={(event) => set('jabatan', event.target.value)}
                />
                <FieldError>{errors.jabatan}</FieldError>
              </div>
              <div>
                <Label htmlFor="employee-golongan">Golongan</Label>
                <Input
                  id="employee-golongan"
                  value={form.golongan}
                  maxLength={40}
                  onChange={(event) => set('golongan', event.target.value)}
                />
                <FieldError>{errors.golongan}</FieldError>
              </div>
              <div>
                <Label htmlFor="employee-tmt">TMT Golongan</Label>
                <Input
                  id="employee-tmt"
                  value={form.tmtGolongan}
                  maxLength={60}
                  onChange={(event) => set('tmtGolongan', event.target.value)}
                />
                <FieldError>{errors.tmtGolongan}</FieldError>
              </div>
              <div>
                <Label htmlFor="employee-ttl">Tempat, Tanggal Lahir</Label>
                <Input
                  id="employee-ttl"
                  value={form.ttl}
                  maxLength={200}
                  onChange={(event) => set('ttl', event.target.value)}
                />
                <FieldError>{errors.ttl}</FieldError>
              </div>
              <div>
                <Label htmlFor="employee-status">Status Pegawai</Label>
                <Input
                  id="employee-status"
                  value={form.statusPegawai}
                  maxLength={60}
                  onChange={(event) => set('statusPegawai', event.target.value)}
                />
                <FieldError>{errors.statusPegawai}</FieldError>
              </div>
              <div className="sm:col-span-2">
                <Label htmlFor="employee-kedudukan">Kedudukan</Label>
                <Input
                  id="employee-kedudukan"
                  value={form.kedudukan}
                  maxLength={120}
                  onChange={(event) => set('kedudukan', event.target.value)}
                />
                <FieldError>{errors.kedudukan}</FieldError>
              </div>
              <label className="flex items-center gap-2 self-end rounded-lg border border-line bg-subtle px-3 py-2.5 text-[13px] font-semibold text-ink-secondary sm:col-span-2">
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-[#1d4ed8]"
                  checked={form.active}
                  onChange={(event) => set('active', event.target.checked)}
                />
                Data aktif dan dapat dipilih pada pembuatan surat
              </label>
            </div>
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
        title="Nonaktifkan data pegawai?"
        description={
          <>
            <strong>{deactivateTarget?.nama}</strong> tidak akan muncul pada pencarian personel.
            Riwayat surat lama tetap utuh.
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

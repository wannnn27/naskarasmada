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
import type { Paginated, Student } from '@/lib/types';

interface StudentForm {
  nis: string;
  nisn: string;
  nama: string;
  kelas: string;
  jenisKelamin: string;
  agama: string;
  mapelPilihan: string;
  active: boolean;
}

const EMPTY: StudentForm = {
  nis: '',
  nisn: '',
  nama: '',
  kelas: '',
  jenisKelamin: '',
  agama: '',
  mapelPilihan: '',
  active: true,
};

export function StudentsTab({ canEdit }: { canEdit: boolean }) {
  const queryClient = useQueryClient();
  const [page, setPage] = React.useState(1);
  const [q, setQ] = React.useState('');
  const [active, setActive] = React.useState<'' | 'true' | 'false'>('');
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<Student | null>(null);
  const [form, setForm] = React.useState<StudentForm>(EMPTY);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [serverError, setServerError] = React.useState<string | null>(null);
  const [deactivateTarget, setDeactivateTarget] = React.useState<Student | null>(null);
  const debouncedQ = useDebouncedValue(q);

  React.useEffect(() => {
    setPage(1);
  }, [debouncedQ, active]);

  const query = useQuery({
    queryKey: ['students', page, debouncedQ, active],
    queryFn: () =>
      request<Paginated<Student>>(
        `/students${toQuery({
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
    mutationFn: (payload: StudentForm) => {
      const body = {
        nis: payload.nis.trim(),
        nisn: payload.nisn.trim(),
        nama: payload.nama.trim(),
        kelas: payload.kelas.trim(),
        jenisKelamin: payload.jenisKelamin.trim(),
        agama: payload.agama.trim(),
        mapelPilihan: payload.mapelPilihan.trim(),
        active: payload.active,
      };
      return editing
        ? request(`/students/${editing.id}`, { method: 'PATCH', body })
        : request('/students', { method: 'POST', body });
    },
    onSuccess: () => {
      toast.success(editing ? 'Data siswa diperbarui.' : 'Data siswa ditambahkan.');
      setDialogOpen(false);
      setEditing(null);
      void queryClient.invalidateQueries({ queryKey: ['students'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (error) => {
      setErrors(fieldErrors(error));
      setServerError(errorMessage(error));
    },
  });

  const deactivate = useMutation({
    mutationFn: (student: Student) => request(`/students/${student.id}`, { method: 'DELETE' }),
    onSuccess: () => {
      toast.success('Data siswa dinonaktifkan.');
      setDeactivateTarget(null);
      void queryClient.invalidateQueries({ queryKey: ['students'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (error) =>
      toast.error('Gagal menonaktifkan siswa.', { description: errorMessage(error) }),
  });

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY);
    setErrors({});
    setServerError(null);
    setDialogOpen(true);
  };

  const openEdit = (student: Student) => {
    setEditing(student);
    setForm({
      nis: student.nis,
      nisn: student.nisn,
      nama: student.nama,
      kelas: student.kelas,
      jenisKelamin: student.jenisKelamin ?? '',
      agama: student.agama ?? '',
      mapelPilihan: student.mapelPilihan ?? '',
      active: student.active,
    });
    setErrors({});
    setServerError(null);
    setDialogOpen(true);
  };

  const set = (key: keyof StudentForm, value: string | boolean) => {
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
    if (!/^\d{1,20}$/.test(form.nis.trim())) next.nis = 'NIS harus berupa angka maksimal 20 digit.';
    if (!/^\d{10}$/.test(form.nisn.trim())) next.nisn = 'NISN harus tepat 10 digit angka.';
    if (form.nama.trim().length < 2) next.nama = 'Nama minimal 2 karakter.';
    if (form.kelas.trim().length < 1) next.kelas = 'Kelas wajib diisi.';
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
          <Label htmlFor="student-q">Cari siswa</Label>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
            <Input
              id="student-q"
              value={q}
              onChange={(event) => setQ(event.target.value)}
              placeholder="Nama, NIS, NISN, atau kelas..."
              className="pl-9"
              maxLength={100}
            />
          </div>
        </div>
        <div className="w-[170px]">
          <Label htmlFor="student-active">Status</Label>
          <Select
            id="student-active"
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
            <Plus className="h-4 w-4" /> Tambah Siswa
          </Button>
        ) : null}
      </div>

      <Card>
        {query.isLoading ? (
          <div className="p-4">
            <LoadingBlock label="Memuat data siswa..." />
          </div>
        ) : query.isError ? (
          <div className="p-4">
            <ErrorBlock
              message="Data siswa belum dapat dimuat."
              onRetry={() => void query.refetch()}
            />
          </div>
        ) : !query.data || query.data.items.length === 0 ? (
          <EmptyState
            title="Belum ada data siswa"
            description="Tambahkan data siswa resmi agar dapat dipakai pada pembuatan surat."
          />
        ) : (
          <>
            <TableWrapper>
              <Table>
                <THead>
                  <TR>
                    <TH>NIS / NISN</TH>
                    <TH>Nama</TH>
                    <TH>Kelas</TH>
                    <TH>Jenis Kelamin</TH>
                    <TH>Status</TH>
                    {canEdit ? <TH className="text-right">Aksi</TH> : null}
                  </TR>
                </THead>
                <TBody>
                  {query.data.items.map((student) => (
                    <TR key={student.id}>
                      <TD data-label="NIS / NISN" className="whitespace-nowrap text-[12px]">
                        <span className="block font-mono font-semibold text-ink">
                          {student.nis}
                        </span>
                        <span className="block font-mono text-[11px] text-ink-muted">
                          {student.nisn}
                        </span>
                      </TD>
                      <TD data-label="Nama">
                        <span className="font-semibold text-ink">{student.nama}</span>
                        {student.mapelPilihan ? (
                          <span className="mt-0.5 block text-[11px] text-ink-muted">
                            Mapel pilihan: {student.mapelPilihan}
                          </span>
                        ) : null}
                      </TD>
                      <TD data-label="Kelas" className="whitespace-nowrap">
                        {student.kelas}
                      </TD>
                      <TD data-label="Jenis Kelamin" className="text-[12px]">
                        {student.jenisKelamin || '—'}
                      </TD>
                      <TD data-label="Status">
                        <Badge variant={student.active ? 'success' : 'warning'}>
                          {student.active ? 'Aktif' : 'Nonaktif'}
                        </Badge>
                      </TD>
                      {canEdit ? (
                        <TD data-label="Aksi">
                          <div className="flex items-center justify-end gap-1">
                            <Button variant="secondary" size="sm" onClick={() => openEdit(student)}>
                              <Pencil className="h-3.5 w-3.5" /> Ubah
                            </Button>
                            {student.active ? (
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => setDeactivateTarget(student)}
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
              label="siswa"
            />
          </>
        )}
      </Card>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>{editing ? 'Ubah Data Siswa' : 'Tambah Data Siswa'}</DialogTitle>
            <DialogDescription>
              Data ini menjadi sumber resmi untuk personel siswa pada surat.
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
                <Label htmlFor="student-nis" required>
                  NIS
                </Label>
                <Input
                  id="student-nis"
                  value={form.nis}
                  inputMode="numeric"
                  maxLength={20}
                  onChange={(event) => set('nis', event.target.value)}
                />
                <FieldError>{errors.nis}</FieldError>
              </div>
              <div>
                <Label htmlFor="student-nisn" required>
                  NISN
                </Label>
                <Input
                  id="student-nisn"
                  value={form.nisn}
                  inputMode="numeric"
                  maxLength={10}
                  onChange={(event) => set('nisn', event.target.value)}
                />
                <FieldError>{errors.nisn}</FieldError>
              </div>
              <div className="sm:col-span-2">
                <Label htmlFor="student-nama" required>
                  Nama Lengkap
                </Label>
                <Input
                  id="student-nama"
                  value={form.nama}
                  maxLength={200}
                  onChange={(event) => set('nama', event.target.value)}
                />
                <FieldError>{errors.nama}</FieldError>
              </div>
              <div>
                <Label htmlFor="student-kelas" required>
                  Kelas
                </Label>
                <Input
                  id="student-kelas"
                  value={form.kelas}
                  maxLength={40}
                  onChange={(event) => set('kelas', event.target.value)}
                />
                <FieldError>{errors.kelas}</FieldError>
              </div>
              <div>
                <Label htmlFor="student-gender">Jenis Kelamin</Label>
                <Select
                  id="student-gender"
                  value={form.jenisKelamin}
                  onChange={(event) => set('jenisKelamin', event.target.value)}
                >
                  <option value="">Tidak diisi</option>
                  <option value="L">Laki-laki</option>
                  <option value="P">Perempuan</option>
                </Select>
                <FieldError>{errors.jenisKelamin}</FieldError>
              </div>
              <div>
                <Label htmlFor="student-agama">Agama</Label>
                <Input
                  id="student-agama"
                  value={form.agama}
                  maxLength={40}
                  onChange={(event) => set('agama', event.target.value)}
                />
                <FieldError>{errors.agama}</FieldError>
              </div>
              <div>
                <Label htmlFor="student-mapel">Mapel Pilihan</Label>
                <Input
                  id="student-mapel"
                  value={form.mapelPilihan}
                  maxLength={80}
                  onChange={(event) => set('mapelPilihan', event.target.value)}
                />
                <FieldError>{errors.mapelPilihan}</FieldError>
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
        title="Nonaktifkan data siswa?"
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

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, KeyRound, Pencil, Plus, Search, UserX } from 'lucide-react';
import * as React from 'react';
import { toast } from 'sonner';
import { ErrorBlock, LoadingBlock, RoleBadge } from '@/components/status-badges';
import { PageHeader } from '@/components/page-header';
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
import type { Paginated, Role, UserAccount } from '@/lib/types';
import { useSession } from '@/providers/session';

function generatePassword(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  const bytes = new Uint32Array(16);
  crypto.getRandomValues(bytes);
  let out = '';
  for (const byte of bytes) out += alphabet[byte % alphabet.length];
  return `${out}A1`;
}

export function UsersPage() {
  const queryClient = useQueryClient();
  const { user: currentUser } = useSession();
  const [page, setPage] = React.useState(1);
  const [q, setQ] = React.useState('');
  const [roleFilter, setRoleFilter] = React.useState<'' | Role>('');
  const [activeFilter, setActiveFilter] = React.useState<'' | 'true' | 'false'>('');
  const debouncedQ = useDebouncedValue(q);

  const [createOpen, setCreateOpen] = React.useState(false);
  const [createForm, setCreateForm] = React.useState<{
    username: string;
    password: string;
    role: Role;
  }>({
    username: '',
    password: '',
    role: 'OPERATOR',
  });
  const [createErrors, setCreateErrors] = React.useState<Record<string, string>>({});
  const [createServerError, setCreateServerError] = React.useState<string | null>(null);

  const [editTarget, setEditTarget] = React.useState<UserAccount | null>(null);
  const [editForm, setEditForm] = React.useState<{ role: Role; active: boolean }>({
    role: 'OPERATOR',
    active: true,
  });
  const [editError, setEditError] = React.useState<string | null>(null);

  const [resetTarget, setResetTarget] = React.useState<UserAccount | null>(null);
  const [resetPassword, setResetPassword] = React.useState('');
  const [resetError, setResetError] = React.useState<string | null>(null);
  const [temporaryResult, setTemporaryResult] = React.useState<{
    username: string;
    password: string;
  } | null>(null);

  const [deactivateTarget, setDeactivateTarget] = React.useState<UserAccount | null>(null);

  React.useEffect(() => {
    setPage(1);
  }, [debouncedQ, roleFilter, activeFilter]);

  const query = useQuery({
    queryKey: ['users', page, debouncedQ, roleFilter, activeFilter],
    queryFn: () =>
      request<Paginated<UserAccount>>(
        `/users${toQuery({
          q: debouncedQ,
          role: roleFilter || undefined,
          active: activeFilter || undefined,
          page,
          perPage: 20,
        })}`,
      ),
  });

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['users'] });
    void queryClient.invalidateQueries({ queryKey: ['audit-logs'] });
  };

  const createMutation = useMutation({
    mutationFn: (body: { username: string; password: string; role: Role }) =>
      request('/users', { method: 'POST', body }),
    onSuccess: () => {
      toast.success('Akun pengguna dibuat. Password sementara wajib diganti saat login pertama.');
      setCreateOpen(false);
      invalidate();
    },
    onError: (error) => {
      setCreateErrors(fieldErrors(error));
      setCreateServerError(errorMessage(error));
    },
  });

  const updateMutation = useMutation({
    mutationFn: (payload: { id: string; role: Role; active: boolean }) =>
      request(`/users/${payload.id}`, {
        method: 'PATCH',
        body: { role: payload.role, active: payload.active },
      }),
    onSuccess: () => {
      toast.success('Akun pengguna diperbarui.');
      setEditTarget(null);
      invalidate();
    },
    onError: (error) => setEditError(errorMessage(error)),
  });

  const resetMutation = useMutation({
    mutationFn: (payload: { id: string; password?: string }) =>
      request<{ user: UserAccount; temporaryPassword?: string }>(
        `/users/${payload.id}/reset-password`,
        { method: 'POST', body: payload.password ? { password: payload.password } : {} },
      ),
    onSuccess: (result, variables) => {
      setResetTarget(null);
      setResetPassword('');
      invalidate();
      if (result.temporaryPassword) {
        setTemporaryResult({
          username: result.user.username,
          password: result.temporaryPassword,
        });
      } else {
        toast.success('Password pengguna direset. Pengguna wajib mengganti password saat login.');
        void variables;
      }
    },
    onError: (error) => setResetError(errorMessage(error)),
  });

  const deactivateMutation = useMutation({
    mutationFn: (target: UserAccount) => request(`/users/${target.id}`, { method: 'DELETE' }),
    onSuccess: () => {
      toast.success('Akun pengguna dinonaktifkan.');
      setDeactivateTarget(null);
      invalidate();
    },
    onError: (error) =>
      toast.error('Gagal menonaktifkan akun.', { description: errorMessage(error) }),
  });

  const openCreate = () => {
    setCreateForm({ username: '', password: generatePassword(), role: 'OPERATOR' });
    setCreateErrors({});
    setCreateServerError(null);
    setCreateOpen(true);
  };

  const submitCreate = () => {
    const next: Record<string, string> = {};
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]{2,79}$/.test(createForm.username.trim())) {
      next.username = 'Username 3-80 karakter: huruf, angka, titik, garis bawah, atau strip.';
    }
    if (
      createForm.password.length < 12 ||
      !/[A-Za-z]/.test(createForm.password) ||
      !/\d/.test(createForm.password)
    ) {
      next.password = 'Password minimal 12 karakter dan mengandung huruf serta angka.';
    }
    if (Object.keys(next).length > 0) {
      setCreateErrors(next);
      return;
    }
    setCreateErrors({});
    createMutation.mutate({
      username: createForm.username.trim(),
      password: createForm.password,
      role: createForm.role,
    });
  };

  const openEdit = (account: UserAccount) => {
    setEditTarget(account);
    setEditForm({ role: account.role, active: account.active });
    setEditError(null);
  };

  const openReset = (account: UserAccount) => {
    setResetTarget(account);
    setResetPassword('');
    setResetError(null);
  };

  const copyText = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(`${label} disalin.`);
    } catch {
      toast.error('Gagal menyalin otomatis. Salin secara manual.');
    }
  };

  const isSelf = (account: UserAccount) => account.id === currentUser?.id;

  return (
    <div>
      <PageHeader
        eyebrow="Panel Administrator"
        title="Pengguna"
        description="Kelola akun administrator dan operator Tata Usaha. Setiap akun baru wajib mengganti password sementara saat login pertama."
        actions={
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" /> Tambah Pengguna
          </Button>
        }
      />

      <Card className="mb-4 p-4">
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_180px_180px]">
          <div>
            <Label htmlFor="user-q">Cari pengguna</Label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
              <Input
                id="user-q"
                value={q}
                onChange={(event) => setQ(event.target.value)}
                placeholder="Username..."
                className="pl-9"
                maxLength={80}
              />
            </div>
          </div>
          <div>
            <Label htmlFor="user-role">Peran</Label>
            <Select
              id="user-role"
              value={roleFilter}
              onChange={(event) => setRoleFilter(event.target.value as '' | Role)}
            >
              <option value="">Semua peran</option>
              <option value="ADMIN">Administrator</option>
              <option value="OPERATOR">Operator TU</option>
            </Select>
          </div>
          <div>
            <Label htmlFor="user-active">Status</Label>
            <Select
              id="user-active"
              value={activeFilter}
              onChange={(event) => setActiveFilter(event.target.value as '' | 'true' | 'false')}
            >
              <option value="">Semua status</option>
              <option value="true">Aktif</option>
              <option value="false">Nonaktif</option>
            </Select>
          </div>
        </div>
      </Card>

      <Card>
        {query.isLoading ? (
          <div className="p-4">
            <LoadingBlock label="Memuat data pengguna..." />
          </div>
        ) : query.isError ? (
          <div className="p-4">
            <ErrorBlock
              message="Data pengguna belum dapat dimuat."
              onRetry={() => void query.refetch()}
            />
          </div>
        ) : !query.data || query.data.items.length === 0 ? (
          <EmptyState
            title="Belum ada pengguna"
            description="Tambahkan akun administrator atau operator."
          />
        ) : (
          <>
            <TableWrapper>
              <Table>
                <THead>
                  <TR>
                    <TH>Username</TH>
                    <TH>Peran</TH>
                    <TH>Status</TH>
                    <TH>Login Terakhir</TH>
                    <TH>Dibuat</TH>
                    <TH className="text-right">Aksi</TH>
                  </TR>
                </THead>
                <TBody>
                  {query.data.items.map((account) => (
                    <TR key={account.id}>
                      <TD data-label="Username">
                        <span className="inline-flex max-w-full items-center gap-2 align-middle font-semibold text-ink">
                          <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-full bg-brand-soft text-xs font-bold text-brand">
                            {account.username.slice(0, 2).toUpperCase()}
                          </span>
                          <span className="[overflow-wrap:anywhere]">{account.username}</span>
                        </span>
                        {isSelf(account) ? (
                          <span className="ml-2 rounded bg-brand-soft px-1.5 py-0.5 text-[10px] font-bold text-brand">
                            Anda
                          </span>
                        ) : null}
                      </TD>
                      <TD data-label="Peran">
                        <RoleBadge role={account.role} />
                      </TD>
                      <TD data-label="Status">
                        <div className="flex flex-wrap gap-1">
                          <Badge variant={account.active ? 'success' : 'warning'}>
                            {account.active ? 'Aktif' : 'Nonaktif'}
                          </Badge>
                          {account.mustChangePassword ? (
                            <Badge variant="danger">Wajib ganti password</Badge>
                          ) : null}
                        </div>
                      </TD>
                      <TD
                        data-label="Login Terakhir"
                        className="whitespace-nowrap text-[12px] text-ink-muted"
                      >
                        {account.lastLoginDisplay ?? 'Belum pernah'}
                      </TD>
                      <TD
                        data-label="Dibuat"
                        className="whitespace-nowrap text-[12px] text-ink-muted"
                      >
                        {new Date(account.createdAt).toLocaleDateString('id-ID', {
                          dateStyle: 'medium',
                          timeZone: 'Asia/Jakarta',
                        })}
                      </TD>
                      <TD data-label="Aksi">
                        <div className="flex flex-wrap items-center justify-end gap-1">
                          <Button variant="secondary" size="sm" onClick={() => openEdit(account)}>
                            <Pencil className="h-3.5 w-3.5" /> Ubah
                          </Button>
                          <Button variant="secondary" size="sm" onClick={() => openReset(account)}>
                            <KeyRound className="h-3.5 w-3.5" /> Reset
                          </Button>
                          {account.active && !isSelf(account) ? (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => setDeactivateTarget(account)}
                            >
                              <UserX className="h-3.5 w-3.5" /> Nonaktifkan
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
              label="pengguna"
            />
          </>
        )}
      </Card>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Tambah Pengguna</DialogTitle>
            <DialogDescription>
              Serahkan username dan password sementara kepada pengguna melalui saluran yang aman.
            </DialogDescription>
          </DialogHeader>
          <DialogBody className="space-y-4">
            {createServerError ? (
              <p
                role="alert"
                className="rounded-lg border border-crimson-border bg-crimson-soft px-3 py-2 text-[13px] text-crimson"
              >
                {createServerError}
              </p>
            ) : null}
            <div>
              <Label htmlFor="new-username" required>
                Username
              </Label>
              <Input
                id="new-username"
                value={createForm.username}
                autoCapitalize="none"
                spellCheck={false}
                maxLength={80}
                onChange={(event) => {
                  setCreateForm((current) => ({ ...current, username: event.target.value }));
                  setCreateErrors((current) => ({ ...current, username: '' }));
                }}
              />
              <FieldError>{createErrors.username}</FieldError>
            </div>
            <div>
              <Label htmlFor="new-password" required>
                Password Sementara
              </Label>
              <div className="flex gap-2">
                <Input
                  id="new-password"
                  value={createForm.password}
                  maxLength={128}
                  spellCheck={false}
                  autoComplete="new-password"
                  onChange={(event) => {
                    setCreateForm((current) => ({ ...current, password: event.target.value }));
                    setCreateErrors((current) => ({ ...current, password: '' }));
                  }}
                />
                <Button
                  variant="secondary"
                  type="button"
                  onClick={() =>
                    setCreateForm((current) => ({ ...current, password: generatePassword() }))
                  }
                >
                  Acak
                </Button>
              </div>
              <FieldHint>
                Minimal 12 karakter, mengandung huruf dan angka. Wajib diganti saat login pertama.
              </FieldHint>
              <FieldError>{createErrors.password}</FieldError>
            </div>
            <div>
              <p className="text-sm text-ink-secondary">
                Operator membuat dan meninjau surat. Administrator juga mengelola pengguna,
                template, arsip, pembatalan dan log audit.
              </p>
              <Label htmlFor="new-role" required>
                Peran
              </Label>
              <Select
                id="new-role"
                value={createForm.role}
                onChange={(event) =>
                  setCreateForm((current) => ({ ...current, role: event.target.value as Role }))
                }
              >
                <option value="OPERATOR">Operator TU</option>
                <option value="ADMIN">Administrator</option>
              </Select>
            </div>
          </DialogBody>
          <DialogFooter>
            <Button
              variant="secondary"
              onClick={() => setCreateOpen(false)}
              disabled={createMutation.isPending}
            >
              Batal
            </Button>
            <Button onClick={submitCreate} disabled={createMutation.isPending}>
              {createMutation.isPending ? <Spinner /> : <Plus className="h-4 w-4" />}
              {createMutation.isPending ? 'Menyimpan...' : 'Buat Akun'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={!!editTarget}
        onOpenChange={(open) => {
          if (!open) setEditTarget(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Ubah Pengguna</DialogTitle>
            <DialogDescription>
              {editTarget ? `Akun ${editTarget.username}` : ''}. Perubahan peran atau penonaktifan
              langsung mengakhiri sesi pengguna.
            </DialogDescription>
          </DialogHeader>
          <DialogBody className="space-y-4">
            {editError ? (
              <p
                role="alert"
                className="rounded-lg border border-crimson-border bg-crimson-soft px-3 py-2 text-[13px] text-crimson"
              >
                {editError}
              </p>
            ) : null}
            <div>
              <Label htmlFor="edit-role">Peran</Label>
              <Select
                id="edit-role"
                value={editForm.role}
                disabled={editTarget ? isSelf(editTarget) : false}
                onChange={(event) =>
                  setEditForm((current) => ({ ...current, role: event.target.value as Role }))
                }
              >
                <option value="OPERATOR">Operator TU</option>
                <option value="ADMIN">Administrator</option>
              </Select>
              {editTarget && isSelf(editTarget) ? (
                <FieldHint>Peran akun sendiri tidak dapat diubah.</FieldHint>
              ) : null}
            </div>
            <label className="flex items-center gap-2 rounded-lg border border-line bg-subtle px-3 py-2.5 text-[13px] font-semibold text-ink-secondary">
              <input
                type="checkbox"
                className="h-4 w-4 accent-[#1d4ed8]"
                checked={editForm.active}
                disabled={editTarget ? isSelf(editTarget) : false}
                onChange={(event) =>
                  setEditForm((current) => ({ ...current, active: event.target.checked }))
                }
              />
              Akun aktif dapat masuk ke ruang kerja
            </label>
          </DialogBody>
          <DialogFooter>
            <Button variant="secondary" onClick={() => setEditTarget(null)}>
              Batal
            </Button>
            <Button
              disabled={updateMutation.isPending}
              onClick={() => {
                if (!editTarget) return;
                if (
                  (editTarget.role !== editForm.role || (editTarget.active && !editForm.active)) &&
                  !window.confirm(
                    'Ubah akses ' +
                      editTarget.username +
                      ' menjadi ' +
                      editForm.role +
                      ' (' +
                      (editForm.active ? 'aktif' : 'nonaktif') +
                      ')? Semua sesi akun ini akan berakhir.',
                  )
                )
                  return;
                setEditError(null);
                updateMutation.mutate({
                  id: editTarget.id,
                  role: editForm.role,
                  active: editForm.active,
                });
              }}
            >
              {updateMutation.isPending ? <Spinner /> : null}
              {updateMutation.isPending ? 'Menyimpan...' : 'Simpan'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={!!resetTarget}
        onOpenChange={(open) => {
          if (!open) setResetTarget(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reset Password</DialogTitle>
            <DialogDescription>
              {resetTarget ? `Akun ${resetTarget.username}` : ''}. Kosongkan isian untuk membuat
              password sementara acak yang ditampilkan satu kali.
            </DialogDescription>
          </DialogHeader>
          <DialogBody className="space-y-3">
            <div>
              <Label htmlFor="reset-password">Password Baru (Opsional)</Label>
              <div className="flex gap-2">
                <Input
                  id="reset-password"
                  value={resetPassword}
                  maxLength={128}
                  spellCheck={false}
                  autoComplete="new-password"
                  placeholder="Kosongkan untuk password acak"
                  onChange={(event) => setResetPassword(event.target.value)}
                />
                <Button
                  variant="secondary"
                  type="button"
                  onClick={() => setResetPassword(generatePassword())}
                >
                  Acak
                </Button>
              </div>
              <FieldHint>Minimal 12 karakter, mengandung huruf dan angka.</FieldHint>
              <FieldError>{resetError}</FieldError>
            </div>
            <p className="rounded-lg border border-amber-border bg-amber-soft px-3 py-2 text-xs text-amber">
              Reset password mengakhiri semua sesi aktif pengguna dan mewajibkan ganti password saat
              login berikutnya.
            </p>
          </DialogBody>
          <DialogFooter>
            <Button variant="secondary" onClick={() => setResetTarget(null)}>
              Batal
            </Button>
            <Button
              variant="danger"
              disabled={resetMutation.isPending}
              onClick={() => {
                if (!resetTarget) return;
                const value = resetPassword.trim();
                if (value && (value.length < 12 || !/[A-Za-z]/.test(value) || !/\d/.test(value))) {
                  setResetError('Password minimal 12 karakter dan mengandung huruf serta angka.');
                  return;
                }
                setResetError(null);
                resetMutation.mutate({ id: resetTarget.id, password: value || undefined });
              }}
            >
              {resetMutation.isPending ? <Spinner /> : <KeyRound className="h-4 w-4" />}
              {resetMutation.isPending ? 'Mereset...' : 'Reset Password'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={!!temporaryResult}
        onOpenChange={(open) => {
          if (!open) setTemporaryResult(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Password Sementara Baru</DialogTitle>
            <DialogDescription>
              Password ini hanya ditampilkan satu kali. Salin dan serahkan kepada pengguna melalui
              saluran aman.
            </DialogDescription>
          </DialogHeader>
          <DialogBody className="space-y-3">
            {temporaryResult ? (
              <>
                <div className="rounded-lg border border-line bg-subtle px-3 py-2 text-[13px]">
                  <span className="block text-[11px] font-bold uppercase tracking-wide text-ink-muted">
                    Username
                  </span>
                  <strong className="font-mono text-ink">{temporaryResult.username}</strong>
                </div>
                <div className="rounded-lg border border-emerald-border bg-emerald-soft px-3 py-2 text-[13px]">
                  <span className="block text-[11px] font-bold uppercase tracking-wide text-emerald">
                    Password sementara
                  </span>
                  <strong className="break-all font-mono text-ink">
                    {temporaryResult.password}
                  </strong>
                </div>
              </>
            ) : null}
          </DialogBody>
          <DialogFooter>
            <Button
              variant="secondary"
              onClick={() => temporaryResult && void copyText(temporaryResult.password, 'Password')}
            >
              <Copy className="h-4 w-4" /> Salin Password
            </Button>
            <Button onClick={() => setTemporaryResult(null)}>Selesai</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!deactivateTarget}
        onOpenChange={(open) => {
          if (!open) setDeactivateTarget(null);
        }}
        title="Nonaktifkan akun pengguna?"
        description={
          <>
            Akun <strong>{deactivateTarget?.username}</strong> tidak dapat masuk lagi dan semua
            sesinya berakhir. Riwayat aktivitas tetap tersimpan.
          </>
        }
        confirmLabel="Nonaktifkan"
        destructive
        loading={deactivateMutation.isPending}
        onConfirm={() => deactivateTarget && deactivateMutation.mutate(deactivateTarget)}
      />
    </div>
  );
}

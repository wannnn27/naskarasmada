import { zodResolver } from '@hookform/resolvers/zod';
import { KeyRound, ShieldCheck } from 'lucide-react';
import * as React from 'react';
import { useForm } from 'react-hook-form';
import { useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { BrandLogo } from '@/components/brand-logo';
import { Button } from '@/components/ui/button';
import { FieldError, FieldHint, Input, Label } from '@/components/ui/input';
import { errorMessage, fieldErrors, request } from '@/lib/api';
import { useSession } from '@/providers/session';

const schema = z
  .object({
    currentPassword: z.string().min(1, 'Password saat ini wajib diisi').max(512),
    newPassword: z
      .string()
      .min(12, 'Password baru minimal 12 karakter')
      .max(128, 'Password baru maksimal 128 karakter')
      .regex(/[A-Za-z]/, 'Password baru harus mengandung huruf')
      .regex(/\d/, 'Password baru harus mengandung angka'),
    confirmPassword: z.string().min(1, 'Konfirmasi password wajib diisi'),
  })
  .refine((values) => values.newPassword === values.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Konfirmasi password tidak sama',
  });

type FormValues = z.infer<typeof schema>;

export function ChangePasswordPage() {
  const { user, setUser, logout } = useSession();
  const navigate = useNavigate();
  const [serverError, setServerError] = React.useState<string | null>(null);
  const [errors, setErrors] = React.useState<Record<string, string>>({});

  const {
    register,
    handleSubmit,
    formState: { errors: formErrors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { currentPassword: '', newPassword: '', confirmPassword: '' },
  });

  const onSubmit = async (values: FormValues) => {
    setServerError(null);
    setErrors({});
    try {
      await request('/auth/change-password', {
        method: 'POST',
        body: { currentPassword: values.currentPassword, newPassword: values.newPassword },
      });
      setUser(null);
      navigate('/login', {
        replace: true,
        state: {
          notice: 'Password berhasil diperbarui. Silakan masuk kembali dengan password baru.',
        },
      });
    } catch (error) {
      setErrors(fieldErrors(error));
      setServerError(errorMessage(error));
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-page px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-5 flex items-center justify-center gap-3">
          <BrandLogo />
          <span className="leading-tight">
            <strong className="block text-base font-extrabold tracking-wide text-ink">
              SIPENA
            </strong>
            <small className="block text-xs text-ink-muted">SMAN 2 Wonosari</small>
          </span>
        </div>

        <div className="rounded-2xl border border-line bg-card p-6 shadow-float sm:p-8">
          <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-amber-soft text-amber">
            <KeyRound className="h-5 w-5" />
          </span>
          <h1 className="mt-3 text-xl font-extrabold tracking-tight text-ink">Ganti Password</h1>
          <p className="mt-1 text-[13px] text-ink-muted">
            <strong className="text-ink-secondary">{user?.username}</strong> ·{' '}
            {user?.mustChangePassword
              ? 'Ganti password sementara sebelum melanjutkan.'
              : 'Gunakan password yang berbeda dari sebelumnya.'}{' '}
            Setelah berhasil, Anda akan diminta masuk kembali.
          </p>

          {serverError ? (
            <p
              role="alert"
              className="mt-4 rounded-lg border border-crimson-border bg-crimson-soft px-3 py-2 text-[13px] font-medium text-crimson"
            >
              {serverError}
            </p>
          ) : null}

          <form className="mt-5 space-y-4" onSubmit={handleSubmit(onSubmit)} noValidate>
            <div>
              <Label htmlFor="currentPassword" required>
                {user?.mustChangePassword ? 'Password Sementara' : 'Password Saat Ini'}
              </Label>
              <Input
                id="currentPassword"
                type="password"
                autoComplete="current-password"
                {...register('currentPassword')}
              />
              <FieldError>
                {formErrors.currentPassword?.message ?? errors.currentPassword}
              </FieldError>
            </div>
            <div>
              <Label htmlFor="newPassword" required>
                Password Baru
              </Label>
              <Input
                id="newPassword"
                type="password"
                autoComplete="new-password"
                {...register('newPassword')}
              />
              <FieldHint>Minimal 12 karakter, mengandung huruf dan angka.</FieldHint>
              <FieldError>{formErrors.newPassword?.message ?? errors.newPassword}</FieldError>
            </div>
            <div>
              <Label htmlFor="confirmPassword" required>
                Ulangi Password Baru
              </Label>
              <Input
                id="confirmPassword"
                type="password"
                autoComplete="new-password"
                {...register('confirmPassword')}
              />
              <FieldError>{formErrors.confirmPassword?.message}</FieldError>
            </div>

            <Button type="submit" className="w-full" size="lg" disabled={isSubmitting}>
              <ShieldCheck className="h-4 w-4" />
              {isSubmitting ? 'Menyimpan...' : 'Simpan Password Baru'}
            </Button>
          </form>
          <Button
            variant="ghost"
            className="mt-2 w-full"
            onClick={() => (user?.mustChangePassword ? void logout() : navigate('/admin'))}
          >
            {user?.mustChangePassword ? 'Keluar dari akun' : 'Kembali ke ruang kerja'}
          </Button>
        </div>
      </div>
    </main>
  );
}

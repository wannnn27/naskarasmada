import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowLeft, ArrowRight, Eye, EyeOff, Lock, UserRound } from 'lucide-react';
import * as React from 'react';
import { useForm } from 'react-hook-form';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { BrandLogo } from '@/components/brand-logo';
import { Button } from '@/components/ui/button';
import { FieldError, Input, Label } from '@/components/ui/input';
import { ApiError, errorMessage, request, setSessionCsrf } from '@/lib/api';
import type { SessionUser } from '@/lib/types';
import { useSession } from '@/providers/session';

const schema = z.object({
  username: z
    .string()
    .min(3, 'Username minimal 3 karakter')
    .max(80, 'Username maksimal 80 karakter')
    .regex(/^[A-Za-z0-9][A-Za-z0-9._-]{2,79}$/, 'Format username tidak valid'),
  password: z.string().min(1, 'Password wajib diisi').max(512),
});

type FormValues = z.infer<typeof schema>;

export function LoginPage() {
  const { user, setUser } = useSession();
  const navigate = useNavigate();
  const location = useLocation();
  const recovery = new URLSearchParams(location.search).get('reset') === '1';
  const [showPassword, setShowPassword] = React.useState(false);
  const [serverError, setServerError] = React.useState<string | null>(null);
  const notice = (location.state as { notice?: string } | null)?.notice;
  const from = (location.state as { from?: string } | null)?.from;

  const {
    register,
    resetField,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { username: '', password: '' },
  });

  if (user) {
    return <Navigate to={user.mustChangePassword ? '/ubah-password' : '/admin'} replace />;
  }

  const onSubmit = async (values: FormValues) => {
    setServerError(null);
    setShowPassword(false);
    try {
      const result = await request<{ user: SessionUser; csrfToken: string }>('/auth/login', {
        method: 'POST',
        body: values,
      });
      setSessionCsrf(result.csrfToken);
      setUser(result.user);
      if (recovery || result.user.mustChangePassword) {
        navigate('/ubah-password', { replace: true });
      } else {
        navigate(
          typeof from === 'string' && /^\/admin(?:[/?]|$)/.test(from) && !from.includes('\\')
            ? from
            : '/admin',
          { replace: true },
        );
      }
    } catch (error) {
      setServerError(
        error instanceof ApiError && error.status === 401
          ? 'Username atau password salah.'
          : (error instanceof ApiError && error.status >= 500) || error instanceof TypeError
            ? 'Layanan masuk sedang tidak tersedia. Coba lagi beberapa saat lagi.'
            : errorMessage(error),
      );
    }
  };

  return (
    <main className="grid min-h-dvh place-items-center bg-page px-4 py-6 sm:px-8">
      <div className="grid w-full max-w-lg lg:max-w-[64rem] overflow-hidden rounded-2xl border border-line bg-card shadow-panel lg:grid-cols-[0.95fr_1.05fr]">
        <section className="sipena-blue flex flex-col justify-between gap-6 px-6 py-4 text-white lg:p-10">
          <Link to="/" className="flex w-fit items-center gap-3 focus-visible:outline-white">
            <BrandLogo />
            <span className="leading-tight">
              <strong className="block text-lg tracking-tight">SIPENA</strong>
              <span className="text-sm text-blue-100">SMAN 2 Wonosari</span>
            </span>
          </Link>
          <img src={import.meta.env.BASE_URL + 'surat.svg'} alt="" className="hidden w-full lg:block" />
          <div className="hidden lg:block">
            <p className="text-3xl font-bold tracking-tight">Ruang kerja Tata Usaha</p>
            <p className="mt-3 text-base leading-relaxed text-blue-50">
              Kelola template, periksa riwayat, dan temukan arsip surat sekolah di satu tempat.
            </p>
          </div>
        </section>

        <section className="mx-auto w-full max-w-[32rem] px-5 py-7 sm:p-9 xl:p-12">
          <Link to="/" className="mb-6 inline-flex items-center gap-2 text-sm font-semibold text-brand hover:underline">
            <ArrowLeft className="h-4 w-4" /> Kembali ke portal
          </Link>
          {import.meta.env.MODE === 'preview' ? (
            <div className="space-y-5">
              <h1 className="text-3xl font-bold tracking-tight">Demo Administrator</h1>
              <p className="text-ink-secondary">Jelajahi dashboard, template surat, dan arsip dengan data fiktif. Tidak perlu akun atau kata sandi.</p>
              <Button className="w-full" size="lg" onClick={() => {
                setUser({ id: 'demo', username: 'admin.demo', role: 'ADMIN', mustChangePassword: false });
                navigate('/admin', { replace: true });
              }}>Masuk sebagai Admin <ArrowRight className="h-4 w-4" /></Button>
            </div>
          ) : (
          <div>
            <h1 className="text-3xl font-bold tracking-tight">
              {recovery ? 'Reset password' : 'Masuk sebagai staf'}
            </h1>
            <p className="mb-6 mt-2 text-sm text-ink-muted">
              {recovery
                ? 'Minta password sementara kepada administrator lain atau pengelola sistem. Masukkan di sini untuk memverifikasi akun, lalu buat password baru.'
                : 'Gunakan akun administrator atau operator TU.'}
            </p>

            {notice ? (
              <p className="mb-4 rounded-lg border border-emerald-border bg-emerald-soft px-3 py-2 text-sm font-medium text-emerald">
                {notice}
              </p>
            ) : null}

            {serverError ? (
              <p
                role="alert"
                className="mb-4 rounded-lg border border-crimson-border bg-crimson-soft px-3 py-2 text-sm font-medium text-crimson"
              >
                {serverError}
              </p>
            ) : null}

            <form className="space-y-4" onSubmit={handleSubmit(onSubmit)} noValidate>
              <div>
                <Label htmlFor="username" required>
                  Username
                </Label>
                <div className="relative">
                  <UserRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
                  <Input
                    id="username"
                    autoComplete="username"
                    autoCapitalize="none"
                    spellCheck={false}
                    placeholder="Masukkan username"
                    className="pl-9"
                    aria-invalid={!!errors.username}
                    {...register('username')}
                  />
                </div>
                <FieldError>{errors.username?.message}</FieldError>
              </div>

              <div>
                <div className="flex flex-wrap items-baseline justify-between gap-1">
                  <Label htmlFor="password" required>
                    {recovery ? 'Password sementara' : 'Password'}
                  </Label>
                  <button
                    type="button"
                    disabled={isSubmitting}
                    className="text-sm font-semibold text-brand hover:underline"
                    onClick={() => {
                      resetField('password');
                      setShowPassword(false);
                      setServerError(null);
                      navigate(recovery ? '/login' : '/login?reset=1', { replace: true });
                    }}
                  >
                    {recovery ? 'Kembali ke login' : 'Lupa password?'}
                  </button>
                </div>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
                  <Input
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    placeholder={recovery ? 'Masukkan password sementara' : 'Masukkan password'}
                    className="pl-9 pr-10"
                    aria-invalid={!!errors.password}
                    {...register('password')}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((value) => !value)}
                    className="absolute right-2 top-1/2 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-ink-muted hover:bg-muted hover:text-ink"
                    aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                    aria-pressed={showPassword}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                <FieldError>{errors.password?.message}</FieldError>
              </div>

              <Button type="submit" className="w-full text-base" size="lg" disabled={isSubmitting}>
                {isSubmitting ? 'Memeriksa akun...' : recovery ? 'Lanjut ke reset password' : 'Masuk ke ruang kerja'}
                {!isSubmitting ? <ArrowRight className="h-4 w-4" /> : null}
              </Button>
            </form>

            <p className="mt-5 text-sm text-ink-muted">
              Sesi berlaku maksimal 8 jam. Keluar dari akun setelah selesai.
            </p>
          </div>
          )}
        </section>
      </div>
    </main>
  );
}

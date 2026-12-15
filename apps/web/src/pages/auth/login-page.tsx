import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowLeft, ArrowRight, Eye, EyeOff, Lock, ShieldCheck, UserRound } from 'lucide-react';
import * as React from 'react';
import { useForm } from 'react-hook-form';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { BrandLogo } from '@/components/brand-logo';
import { Button } from '@/components/ui/button';
import { FieldError, Input, Label } from '@/components/ui/input';
import { ApiError, errorMessage, request } from '@/lib/api';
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
  const [showPassword, setShowPassword] = React.useState(false);
  const [serverError, setServerError] = React.useState<string | null>(null);
  const notice = (location.state as { notice?: string } | null)?.notice;
  const from = (location.state as { from?: string } | null)?.from;

  const {
    register,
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
    try {
      const result = await request<{ user: SessionUser; csrfToken: string }>('/auth/login', {
        method: 'POST',
        body: values,
      });
      setUser(result.user);
      if (result.user.mustChangePassword) {
        navigate('/ubah-password', { replace: true });
      } else {
        navigate(from && from.startsWith('/') ? from : '/admin', { replace: true });
      }
    } catch (error) {
      setServerError(
        error instanceof ApiError && error.status === 401
          ? 'Username atau password salah.'
          : errorMessage(error),
      );
    }
  };

  return (
    <main className="grid min-h-screen bg-page lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
      <section className="relative hidden overflow-hidden bg-[linear-gradient(168deg,#0f1e33_0%,#163159_56%,#1d4ed8_100%)] p-10 text-white lg:flex lg:flex-col lg:justify-between">
        <div
          className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-blue-400/25 blur-2xl"
          aria-hidden="true"
        />
        <Link to="/" className="relative flex items-center gap-3" aria-label="Buka portal SIPENA">
          <BrandLogo />
          <span className="leading-tight">
            <strong className="block text-base font-extrabold tracking-wide">SIPENA</strong>
            <small className="block text-xs text-blue-200">SMAN 2 Wonosari</small>
          </span>
        </Link>

        <div className="relative max-w-md">
          <span className="inline-flex items-center gap-2 rounded-full border border-white/25 bg-white/10 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.14em] text-blue-100">
            <ShieldCheck className="h-3.5 w-3.5" /> Sistem Persuratan Resmi
          </span>
          <h1 className="mt-4 text-3xl font-extrabold leading-tight tracking-tight">
            Kelola persuratan sekolah dengan lebih tertata.
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-blue-100">
            Satu ruang kerja Tata Usaha untuk memantau riwayat, mengelola arsip digital, dan mengatur
            template surat resmi.
          </p>
          <ul className="mt-7 space-y-4 text-sm">
            <li className="flex gap-3">
              <span className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/12">
                <ArrowRight className="h-4 w-4" />
              </span>
              <span>
                <strong className="block">Template terpusat</strong>
                <span className="text-blue-100">Kelola format surat DOCX yang tersedia bagi pengguna.</span>
              </span>
            </li>
            <li className="flex gap-3">
              <span className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/12">
                <ArrowLeft className="h-4 w-4" />
              </span>
              <span>
                <strong className="block">Riwayat &amp; arsip terdokumentasi</strong>
                <span className="text-blue-100">Pantau nomor surat, status pembuatan, dan berkas final.</span>
              </span>
            </li>
          </ul>
        </div>

        <p className="relative flex items-center gap-2 text-xs text-blue-200">
          <span className="h-2 w-2 rounded-full bg-emerald-300" aria-hidden="true" />
          Akses ruang kerja Tata Usaha
        </p>
      </section>

      <section className="flex items-center justify-center px-4 py-10 sm:px-8">
        <div className="w-full max-w-md">
          <Link to="/" className="mb-6 inline-flex items-center gap-2 text-[13px] font-semibold text-ink-secondary hover:text-brand">
            <ArrowLeft className="h-4 w-4" /> Buka Portal SIPENA
          </Link>

          <div className="rounded-2xl border border-line bg-card p-6 shadow-float sm:p-8">
            <div className="mb-6">
              <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-brand-soft text-brand">
                <UserRound className="h-5 w-5" />
              </span>
              <p className="mt-3 text-[11px] font-bold uppercase tracking-[0.16em] text-brand">
                Ruang Kerja Tata Usaha
              </p>
              <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-ink">Portal Login Administrator</h2>
              <p className="mt-1 text-[13px] text-ink-muted">
                Masukkan akun administrator atau operator TU untuk mengelola template, data, arsip, dan
                riwayat surat.
              </p>
            </div>

            {notice ? (
              <p className="mb-4 rounded-lg border border-emerald-border bg-emerald-soft px-3 py-2 text-[13px] font-medium text-emerald">
                {notice}
              </p>
            ) : null}

            {serverError ? (
              <p role="alert" className="mb-4 rounded-lg border border-crimson-border bg-crimson-soft px-3 py-2 text-[13px] font-medium text-crimson">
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
                <Label htmlFor="password" required>
                  Password
                </Label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
                  <Input
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    placeholder="Masukkan password"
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

              <Button type="submit" className="w-full" size="lg" disabled={isSubmitting}>
                {isSubmitting ? 'Memeriksa akun...' : 'Masuk ke ruang kerja'}
                {!isSubmitting ? <ArrowRight className="h-4 w-4" /> : null}
              </Button>
            </form>

            <p className="mt-5 flex gap-2 rounded-lg border border-line bg-subtle px-3 py-2 text-xs text-ink-muted">
              <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              Sesi berakhir paling lambat 8 jam setelah login. Selalu keluar dari akun setelah pekerjaan
              selesai.
            </p>

            <p className="mt-4 text-center text-xs text-ink-muted">
              Pengguna umum tidak memerlukan akun.{' '}
              <Link to="/" className="font-semibold text-brand hover:underline">
                Buat surat tanpa login
              </Link>
            </p>
          </div>
        </div>
      </section>
    </main>
  );
}

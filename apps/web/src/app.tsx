import { cloudDemo } from '@/lib/cloud-demo';
import { Component, lazy, Suspense, type ReactNode } from 'react';
import { Route, Routes } from 'react-router-dom';
import { AdminLayout } from '@/components/layout/admin-layout';
import { RequireAdmin, RequireAuth } from '@/components/layout/guards';
import { PublicLayout } from '@/components/layout/public-layout';
import { LetterWizardPage, RevisionPage } from '@/pages/public/letter-wizard-page';
import { NotFoundPage } from '@/pages/not-found-page';

const demo = import.meta.env.MODE === 'preview';
const DemoTemplates = cloudDemo ? lazy(() => import('@/pages/admin/demo-templates')) : () => null;
const DemoArchives = cloudDemo ? lazy(() => import('@/pages/public/demo-archives')) : () => null;
const DemoList = demo ? lazy(() => import('@/pages/admin/demo-list')) : () => null;
const ChangePasswordPage = lazy(() =>
  import('@/pages/auth/change-password-page').then((module) => ({
    default: module.ChangePasswordPage,
  })),
);
const LoginPage = lazy(() =>
  import('@/pages/auth/login-page').then((module) => ({
    default: module.LoginPage,
  })),
);
const ArchivesPage = lazy(() =>
  import('@/pages/admin/archives-page').then((module) => ({
    default: module.ArchivesPage,
  })),
);
const AuditLogsPage = lazy(() =>
  import('@/pages/admin/audit-logs-page').then((module) => ({
    default: module.AuditLogsPage,
  })),
);
const DashboardPage = lazy(() =>
  import('@/pages/admin/dashboard-page').then((module) => ({
    default: module.DashboardPage,
  })),
);
const GuidePage = lazy(() =>
  import('@/pages/admin/guide-page').then((module) => ({
    default: module.GuidePage,
  })),
);
const HistoryPage = lazy(() =>
  import('@/pages/admin/history-page').then((module) => ({
    default: module.HistoryPage,
  })),
);
const LetterDetailPage = lazy(() =>
  import('@/pages/admin/letter-detail-page').then((module) => ({
    default: module.LetterDetailPage,
  })),
);
const MasterDataPage = lazy(() =>
  import('@/pages/admin/master-data-page').then((module) => ({
    default: module.MasterDataPage,
  })),
);
const TemplatesPage = lazy(() =>
  import('@/pages/admin/templates-page').then((module) => ({
    default: module.TemplatesPage,
  })),
);
const UsersPage = lazy(() =>
  import('@/pages/admin/users-page').then((module) => ({
    default: module.UsersPage,
  })),
);

class PageBoundary extends Component<{ children: ReactNode }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main role="alert" className="mx-auto max-w-lg p-8">
        <h1 className="text-xl font-bold">Halaman tidak dapat dibuka</h1>
        <p className="my-4">
          Periksa koneksi lalu muat ulang halaman. Jika masalah berlanjut, hubungi administrator TU.
        </p>
        <button
          className="rounded-lg bg-brand px-4 py-2 text-white"
          onClick={() => window.location.reload()}
        >
          Muat ulang
        </button>
      </main>
    );
  }
}

export function App() {
  return (
    <PageBoundary>
      <Suspense
        fallback={
          <p role="status" className="p-6 text-center">
            Memuat halaman…
          </p>
        }
      >
        <Routes>
          <Route element={<PublicLayout />}>
            {(!demo || cloudDemo) && (
              <Route
                path="perbaiki/:id"
                element={
                  <RequireAuth>
                    <RequireAdmin>
                      <RevisionPage />
                    </RequireAdmin>
                  </RequireAuth>
                }
              />
            )}
            <Route index element={<LetterWizardPage />} />
            {cloudDemo && <Route path="arsip" element={<DemoArchives />} />}
            <Route path="panduan" element={<GuidePage />} />
          </Route>

          <Route path="login" element={<LoginPage />} />
          <Route
            path="ubah-password"
            element={<RequireAuth>{demo ? <LoginPage /> : <ChangePasswordPage />}</RequireAuth>}
          />

          <Route
            path="admin"
            element={
              <RequireAuth>
                <AdminLayout />
              </RequireAuth>
            }
          >
            <Route index element={<DashboardPage />} />
            <Route
              path="riwayat"
              element={cloudDemo ? <DemoArchives /> : demo ? <DemoList /> : <HistoryPage />}
            />
            <Route
              path="riwayat/:id"
              element={cloudDemo ? <DemoArchives /> : demo ? <DemoList /> : <LetterDetailPage />}
            />
            <Route path="master" element={demo ? <DemoList /> : <MasterDataPage />} />
            <Route path="panduan" element={<GuidePage />} />
            <Route
              path="arsip"
              element={
                <RequireAdmin>
                  {cloudDemo ? <DemoArchives /> : demo ? <DemoList /> : <ArchivesPage />}
                </RequireAdmin>
              }
            />
            <Route
              path="template"
              element={
                <RequireAdmin>
                  {cloudDemo ? <DemoTemplates /> : demo ? <DemoList /> : <TemplatesPage />}
                </RequireAdmin>
              }
            />
            <Route
              path="pengguna"
              element={<RequireAdmin>{demo ? <DemoList /> : <UsersPage />}</RequireAdmin>}
            />
            <Route
              path="audit"
              element={<RequireAdmin>{demo ? <DemoList /> : <AuditLogsPage />}</RequireAdmin>}
            />
          </Route>

          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </Suspense>
    </PageBoundary>
  );
}

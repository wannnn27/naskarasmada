import { Route, Routes } from 'react-router-dom';
import { AdminLayout } from '@/components/layout/admin-layout';
import { RequireAdmin, RequireAuth } from '@/components/layout/guards';
import { PublicLayout } from '@/components/layout/public-layout';
import { ChangePasswordPage } from '@/pages/auth/change-password-page';
import { LoginPage } from '@/pages/auth/login-page';
import { ArchivesPage } from '@/pages/admin/archives-page';
import { AuditLogsPage } from '@/pages/admin/audit-logs-page';
import { DashboardPage } from '@/pages/admin/dashboard-page';
import { GuidePage } from '@/pages/admin/guide-page';
import { HistoryPage } from '@/pages/admin/history-page';
import { LetterDetailPage } from '@/pages/admin/letter-detail-page';
import { MasterDataPage } from '@/pages/admin/master-data-page';
import { TemplatesPage } from '@/pages/admin/templates-page';
import { UsersPage } from '@/pages/admin/users-page';
import { LetterWizardPage } from '@/pages/public/letter-wizard-page';
import { NotFoundPage } from '@/pages/not-found-page';

export function App() {
  return (
    <Routes>
      <Route element={<PublicLayout />}>
        <Route index element={<LetterWizardPage />} />
        <Route path="panduan" element={<GuidePage />} />
      </Route>

      <Route path="login" element={<LoginPage />} />
      <Route
        path="ubah-password"
        element={
          <RequireAuth>
            <ChangePasswordPage />
          </RequireAuth>
        }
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
        <Route path="riwayat" element={<HistoryPage />} />
        <Route path="riwayat/:id" element={<LetterDetailPage />} />
        <Route path="master" element={<MasterDataPage />} />
        <Route path="panduan" element={<GuidePage />} />
        <Route
          path="arsip"
          element={
            <RequireAdmin>
              <ArchivesPage />
            </RequireAdmin>
          }
        />
        <Route
          path="template"
          element={
            <RequireAdmin>
              <TemplatesPage />
            </RequireAdmin>
          }
        />
        <Route
          path="pengguna"
          element={
            <RequireAdmin>
              <UsersPage />
            </RequireAdmin>
          }
        />
        <Route
          path="audit"
          element={
            <RequireAdmin>
              <AuditLogsPage />
            </RequireAdmin>
          }
        />
      </Route>

      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}

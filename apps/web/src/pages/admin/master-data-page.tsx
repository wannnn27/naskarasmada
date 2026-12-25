import { Presentation, GraduationCap, FolderTree, Lock } from 'lucide-react';
import { PageHeader } from '@/components/page-header';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useSession } from '@/providers/session';
import { ArchiveCodesTab } from './master/archive-codes-tab';
import { EmployeesTab } from './master/employees-tab';
import { StudentsTab } from './master/students-tab';

export function MasterDataPage() {
  const { isAdmin } = useSession();

  return (
    <div>
      <PageHeader
        eyebrow="Ruang Kerja TU"
        title="Data Master"
        description="Sumber data resmi sekolah untuk guru/staf, siswa, dan kode klasifikasi arsip yang dipakai saat membuat surat."
      />

      {!isAdmin ? (
        <p className="mb-4 flex items-start gap-2 rounded-xl border border-amber-border bg-amber-soft px-4 py-3 text-[13px] text-amber">
          <Lock className="mt-0.5 h-4 w-4 shrink-0" />
          Mode baca saja. Hanya administrator yang dapat menambah, mengubah, atau menonaktifkan data master.
        </p>
      ) : null}

      <Tabs defaultValue="employees">
        <TabsList>
          <TabsTrigger value="employees">
            <Presentation className="h-4 w-4" /> Guru &amp; Staf
          </TabsTrigger>
          <TabsTrigger value="students"><GraduationCap className="size-4" /> Siswa / Murid</TabsTrigger>
          <TabsTrigger value="codes"><FolderTree className="size-4" /> Kode Klasifikasi Arsip</TabsTrigger>
        </TabsList>
        <TabsContent value="employees">
          <EmployeesTab canEdit={isAdmin} />
        </TabsContent>
        <TabsContent value="students">
          <StudentsTab canEdit={isAdmin} />
        </TabsContent>
        <TabsContent value="codes">
          <ArchiveCodesTab canEdit={isAdmin} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

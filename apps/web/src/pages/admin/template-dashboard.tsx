import { cloudDemo } from '@/lib/cloud-demo';
import { useQuery } from '@tanstack/react-query';
import { FilePlus2, Files, ArrowRight } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { PageHeader } from '@/components/page-header';
import { ErrorBlock, LoadingBlock } from '@/components/status-badges';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/input';
import { categoryLabel } from '@/lib/format';
import { adminTemplates } from './template-query';

export function TemplateDashboard() {
  const query = useQuery(adminTemplates);
  const [selectedId, setSelectedId] = useState('');
  const templates = query.data?.items ?? [];
  const selected = templates.find((item) => item.id === selectedId);
  const active = templates.filter((item) => item.active).length;

  return (
    <>
      <PageHeader
        eyebrow="Panel Administrator"
        title="Dashboard"
        actions={
          <>
            <Button variant="secondary" asChild>
              <Link to="/admin/riwayat"><Files className="size-4" /> Riwayat Surat</Link>
            </Button>
            <Button asChild>
              {!cloudDemo && import.meta.env.MODE === 'preview'
                ? <Link to="/"><FilePlus2 className="size-4" /> Buat Surat</Link>
                : <Link to="/admin/template?baru=1"><FilePlus2 className="size-4" /> Tambah Template</Link>}
            </Button>
          </>
        }
      />
      {query.isLoading && <LoadingBlock label="Memuat template..." />}
      {query.isError && (
        <ErrorBlock message="Daftar template belum dapat dimuat." onRetry={() => void query.refetch()} />
      )}
      {query.data && (
        <section className="sipena-blue mb-4 flex flex-wrap items-center justify-between gap-4 rounded-xl p-5 text-white">
          <div>
            <h2 className="text-lg font-bold">
              <Link className="inline-flex items-center gap-2 hover:underline" to="/admin/template">
                Kelola template surat <ArrowRight className="size-4" />
              </Link>
            </h2>
            <p className="text-sm text-blue-50">{active} aktif · {templates.length - active} nonaktif</p>
          </div>
          {import.meta.env.MODE !== 'preview' && templates.length > 0 && (
            <div className="flex min-w-0 flex-1 basis-80 flex-wrap items-end gap-2 xl:max-w-[32rem]">
              <div className="min-w-0 flex-1 basis-48">
                <label htmlFor="version-target" className="mb-1 block text-xs font-semibold">
                  Perbarui format DOCX {selected?.version ? '(versi saat ini ' + selected.version + ')' : ''}
                </label>
                <Select className="bg-white! text-ink" id="version-target" value={selected?.id ?? ''} onChange={(event) => setSelectedId(event.target.value)}>
                  <option value="">Pilih template</option>
                  {templates.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.label} ({categoryLabel(item.category)}){item.active ? '' : ' – Nonaktif'}
                    </option>
                  ))}
                </Select>
              </div>
              {selected ? (
                <Button variant="secondary" asChild>
                  <Link to={'/admin/template?versi=' + encodeURIComponent(selected.id)}>Unggah Versi Baru</Link>
                </Button>
              ) : <Button variant="secondary" disabled>Unggah Versi Baru</Button>}
            </div>
          )}
        </section>
      )}
    </>
  );
}

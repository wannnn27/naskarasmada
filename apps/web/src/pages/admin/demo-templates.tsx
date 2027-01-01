import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, ArrowRight } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/page-header';
import { ErrorBlock, LoadingBlock } from '@/components/status-badges';
import { Button } from '@/components/ui/button';
import { Input, Label, Textarea, Select, FieldHint } from '@/components/ui/input';
import { categoryLabel } from '@/lib/format';
import { request, errorMessage } from '@/lib/api';
import { adminTemplates } from './template-query';

const example = {
  label: 'Surat Pemberitahuan Kegiatan',
  category: 'UMUM',
  description: 'Pemberitahuan kegiatan sekolah kepada orang tua siswa.',
  body: `SURAT PEMBERITAHUAN KEGIATAN
Nomor: {{nomor_surat}}

Yth. {{tujuan}}
Dengan hormat,
Kami mengundang Bapak/Ibu untuk menghadiri {{acara}} di {{tempat}}.
Terima kasih atas perhatian Bapak/Ibu.

Wonosari, {{tanggal_surat}}
{{penandatangan_jabatan}}


{{penandatangan_nama}}`,
};

// Read only bounded document text in the browser. Never transmit the Word file.
async function readParagraphs(file: File) {
  if (!file.name.toLowerCase().endsWith('.docx') || file.size > 1048576) throw Error();
  const { unzipSync, strFromU8 } = await import('fflate');
  let found = false;
  const files = unzipSync(new Uint8Array(await file.arrayBuffer()), {
    filter: (entry) => {
      if (entry.name !== 'word/document.xml') return false;
      if (found || entry.originalSize > 262144 || entry.size > 1048576) throw Error();
      found = true;
      return true;
    },
  });
  const xml = strFromU8(files['word/document.xml']);
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw Error();
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.querySelector('parsererror')) throw Error();
  const text = Array.from(doc.getElementsByTagNameNS('*', 'p'), (p) =>
    Array.from(p.getElementsByTagNameNS('*', 't'), (r) => r.textContent).join(''),
  )
    .join('\n')
    .trim();
  if (!text || text.length > 3200) throw Error();
  return text;
}

export default function DemoTemplates() {
  const [params, setParams] = useSearchParams();
  const adding = params.has('baru');
  const client = useQueryClient();
  const query = useQuery({ ...adminTemplates, refetchOnMount: 'always' });
  const [draft, setDraft] = useState(example);
  const [reading, setReading] = useState(false);
  const save = useMutation({
    mutationFn: ({ key, active }: { key?: string; active?: boolean }) =>
      request('/letter-templates' + (key ? '/' + key + '/toggle' : ''), {
        method: 'POST',
        body: key ? { active } : draft,
      }),
    onSuccess: async (_, { key }) => {
      await Promise.all(
        ['letter-templates', 'letter-types'].map((k) =>
          client.invalidateQueries({ queryKey: [k] }),
        ),
      );
      if (!key) {
        setParams({});
        setDraft(example);
      }
      toast.success(
        key ? 'Status template diperbarui.' : 'Template terbit di katalog browser ini.',
      );
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <>
      <PageHeader
        eyebrow="Tata Usaha · Demo"
        title={adding ? 'Tambah Template' : 'Template Surat'}
        description="Gunakan data fiktif. Perubahan hanya berlaku di browser ini selama 24 jam."
        actions={
          !adding && (
            <>
              <Button asChild variant="secondary">
                <Link to="/">
                  Lihat katalog <ArrowRight className="size-4" />
                </Link>
              </Button>
              <Button onClick={() => setParams({ baru: '1' })}>
                <Plus className="size-4" />
                Tambah Template
              </Button>
            </>
          )
        }
      />
      {adding ? (
        <form
          className="max-w-3xl space-y-4 rounded-xl border border-line bg-white p-5 shadow-card"
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate({});
          }}
        >
          <div className="rounded-lg bg-brand-soft p-3 text-sm text-brand-dark">
            Coba langsung dengan contoh ini atau impor teks DOCX fiktif. Demo memakai kop dan tata
            letak standar. Gambar, format, dan tabel asli tidak ikut diimpor.
          </div>
          <div>
            <Label htmlFor="word">Impor teks DOCX (opsional, maksimal 1 MB)</Label>
            <Input
              type="file"
              id="word"
              className="py-2"
              accept=".docx"
              disabled={reading || save.isPending}
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                e.target.value = '';
                setReading(true);
                try {
                  const body = await readParagraphs(file);
                  setDraft((d) => ({
                    ...d,
                    body,
                    label: body.split('\n')[0].slice(0, 90),
                    description: '',
                  }));
                } catch {
                  toast.error(
                    'DOCX tidak dapat dibaca. Gunakan dokumen sederhana hingga 3.200 karakter.',
                  );
                } finally {
                  setReading(false);
                }
              }}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-[2fr_1fr]">
            <div>
              <Label htmlFor="name" required>
                Nama template
              </Label>
              <Input
                id="name"
                required
                maxLength={90}
                value={draft.label}
                onChange={(e) => setDraft({ ...draft, label: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="category">Kategori</Label>
              <Select
                id="category"
                value={draft.category}
                onChange={(e) => setDraft({ ...draft, category: e.target.value })}
              >
                <option value="UMUM">Umum / Eksternal</option>
                <option value="GURU">Guru &amp; Staf</option>
                <option value="MURID">Siswa / Murid</option>
              </Select>
            </div>
          </div>
          <div>
            <Label htmlFor="desc">Deskripsi</Label>
            <Input
              id="desc"
              maxLength={180}
              value={draft.description}
              onChange={(e) => setDraft({ ...draft, description: e.target.value })}
            />
          </div>
          <div>
            <Label htmlFor="body" required>
              Isi surat
            </Label>
            <Textarea
              id="body"
              required
              rows={12}
              maxLength={3200}
              value={draft.body}
              onChange={(e) => setDraft({ ...draft, body: e.target.value })}
            />
            <FieldHint>
              {
                'Penanda seperti {{acara}} akan menjadi isian formulir. Nomor, tanggal, dan penanda tangan terisi otomatis.'
              }
              {draft.category !== 'UMUM' && ' Gunakan {{nama}} untuk mencantumkan identitas.'}
            </FieldHint>
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setParams({})}>
              Batal
            </Button>
            <Button type="submit" disabled={reading || save.isPending}>
              Simpan dan terbitkan
            </Button>
          </div>
        </form>
      ) : query.isPending ? (
        <LoadingBlock label="Memuat template…" />
      ) : query.isError ? (
        <ErrorBlock message="Gagal memuat template." onRetry={() => void query.refetch()} />
      ) : (
        <section className="divide-y divide-line rounded-xl border border-line bg-white shadow-card">
          {query.data.items.map((t) => (
            <article key={t.key} className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div className="min-w-0 [overflow-wrap:anywhere]">
                <h2 className="font-bold">{t.label}</h2>
                <p className="text-sm text-ink-secondary">
                  {categoryLabel(t.category)} · {t.isBuiltin ? 'Bawaan' : 'Tambahan TU'} ·{' '}
                  {t.active ? 'Aktif' : 'Nonaktif'}
                </p>
              </div>
              <Button
                variant="outline"
                size="sm"
                disabled={save.isPending}
                onClick={() => save.mutate({ key: t.key, active: !t.active })}
              >
                {t.active ? 'Nonaktifkan' : 'Aktifkan'}
              </Button>
            </article>
          ))}
        </section>
      )}
    </>
  );
}

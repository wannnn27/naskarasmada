import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Download,
  FileUp,
  Pencil,
  Plus,
  Power,
  PowerOff,
  RefreshCw,
  Search,
  Upload,
} from 'lucide-react';
import * as React from 'react';
import { useSearchParams } from 'react-router-dom';
import { adminTemplates } from './template-query';
import { toast } from 'sonner';
import { ErrorBlock, LoadingBlock } from '@/components/status-badges';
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
import { FieldError, FieldHint, Input, Label, Select, Textarea } from '@/components/ui/input';
import { EmptyState, Pagination, Spinner } from '@/components/ui/misc';
import { TBody, TD, TH, THead, TR, Table, TableWrapper } from '@/components/ui/table';
import { downloadAndSave, errorMessage, fieldErrors, request } from '@/lib/api';
import { categoryLabel, personModeLabel, signerLabel } from '@/lib/format';
import type { Category, LetterTemplate, PersonMode, SignerType } from '@/lib/types';

interface ArchiveCodeOption {
  kode: string;
  keterangan: string;
}

interface EditorValues {
  key: string;
  label: string;
  description: string;
  category: Category;
  signer: SignerType;
  personMode: PersonMode;
  maxPeople: string;
  defaultCode: string;
  icon: string;
  badge: string;
  active: boolean;
}

const EMPTY_VALUES: EditorValues = {
  key: '',
  label: '',
  description: '',
  category: 'GURU',
  signer: 'KEPSEK',
  personMode: 'SINGLE',
  maxPeople: '',
  defaultCode: '',
  icon: 'file-text',
  badge: 'Template Admin',
  active: true,
};

function valuesFrom(template: LetterTemplate | null, codes: ArchiveCodeOption[]): EditorValues {
  if (!template) {
    return { ...EMPTY_VALUES, defaultCode: codes[0]?.kode ?? '' };
  }
  return {
    key: template.key,
    label: template.label,
    description: template.description,
    category: template.category,
    signer: template.signer,
    personMode: template.personMode,
    maxPeople: template.maxPeople ? String(template.maxPeople) : '',
    defaultCode: template.defaultCode ?? '',
    icon: template.icon ?? '',
    badge: template.badge ?? '',
    active: template.active,
  };
}

function TemplateEditorDialog({
  maxBytes,
  open,
  onOpenChange,
  template,
  codes,
  onSaved,
}: {
  maxBytes: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  template: LetterTemplate | null;
  codes: ArchiveCodeOption[];
  onSaved: () => void;
}) {
  const isEdit = !!template;
  const [values, setValues] = React.useState<EditorValues>(EMPTY_VALUES);
  const [file, setFile] = React.useState<File | null>(null);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [serverError, setServerError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    setValues(valuesFrom(template, codes));
    setFile(null);
    setErrors({});
    setServerError(null);
  }, [open, template, codes]);

  const set = <K extends keyof EditorValues>(key: K, value: EditorValues[K]) => {
    setValues((current) => {
      const next = { ...current, [key]: value };
      if (key === 'category') {
        if (value === 'UMUM') next.personMode = 'NONE';
        else if (next.personMode === 'NONE') next.personMode = 'SINGLE';
      }
      if (key === 'personMode' && value !== 'MULTIPLE') next.maxPeople = '';
      return next;
    });
    setErrors((current) => {
      const next = { ...current };
      delete next[key];
      return next;
    });
    setServerError(null);
  };

  const validate = (): Record<string, string> => {
    const next: Record<string, string> = {};
    if (!isEdit && !/^[a-z][a-z0-9_]{2,49}$/.test(values.key)) {
      next.key = 'Key 3-50 karakter: huruf kecil, angka, atau garis bawah.';
    }
    if (values.label.trim().length < 3) next.label = 'Label minimal 3 karakter.';
    if (values.description.trim().length < 3) next.description = 'Deskripsi minimal 3 karakter.';
    if (!values.defaultCode) next.defaultCode = 'Pilih kode klasifikasi arsip.';
    if (values.personMode === 'MULTIPLE' && values.maxPeople) {
      const max = Number(values.maxPeople);
      if (!Number.isInteger(max) || max < 2 || max > 100) {
        next.maxPeople = 'Batas personel 2-100.';
      }
    }
    if (!isEdit && !file) next.file = 'Pilih berkas template DOCX.';
    if (file && !/\.docx$/i.test(file.name)) next.file = 'Berkas harus berformat .docx';
    if (file && file.size > maxBytes)
      next.file = 'Ukuran berkas maksimal ' + maxBytes / 1048576 + ' MB.';
    return next;
  };

  const submit = async () => {
    const issues = validate();
    if (Object.keys(issues).length > 0) {
      setErrors(issues);
      return;
    }
    setSaving(true);
    setServerError(null);
    try {
      if (isEdit && template) {
        await request(`/letter-templates/${template.id}`, {
          method: 'PATCH',
          body: {
            label: values.label.trim(),
            description: values.description.trim(),
            defaultCode: values.defaultCode,
            icon: values.icon.trim() || undefined,
            badge: values.badge.trim() || undefined,
            active: values.active,
          },
        });
        toast.success('Template diperbarui.');
      } else {
        const form = new FormData();
        form.set('key', values.key.trim());
        form.set('label', values.label.trim());
        form.set('description', values.description.trim());
        form.set('category', values.category);
        form.set('signer', values.signer);
        form.set('personMode', values.personMode);
        if (values.personMode === 'MULTIPLE' && values.maxPeople) {
          form.set('maxPeople', values.maxPeople);
        }
        form.set('defaultCode', values.defaultCode);
        if (values.icon.trim()) form.set('icon', values.icon.trim());
        if (values.badge.trim()) form.set('badge', values.badge.trim());
        if (file) form.set('file', file);
        await request('/letter-templates', { method: 'POST', body: form });
        toast.success('Template aktif dan tersedia di katalog surat.');
      }
      onSaved();
      onOpenChange(false);
    } catch (error) {
      setErrors(fieldErrors(error));
      setServerError(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{isEdit ? 'Ubah Template' : 'Template Kustom Baru'}</DialogTitle>
          <DialogDescription>
            {isEdit
              ? 'Perubahan metadata tidak mengubah dokumen historis. Unggah versi baru untuk memperbarui format.'
              : 'Unggah DOCX dengan placeholder Docxtemplater. Hapus data pribadi dari dokumen. Setelah validasi, template langsung tampil di katalog layanan aktif.'}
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
            {!isEdit ? (
              <div>
                <Label htmlFor="template-key" required>
                  Key Template
                </Label>
                <Input
                  id="template-key"
                  value={values.key}
                  placeholder="surat_keterangan_kustom"
                  onChange={(event) => set('key', event.target.value)}
                />
                <FieldHint>Huruf kecil, angka, garis bawah.</FieldHint>
                <FieldError>{errors.key}</FieldError>
              </div>
            ) : null}

            <div className={isEdit ? 'sm:col-span-2' : ''}>
              <Label htmlFor="template-label" required>
                Label Surat
              </Label>
              <Input
                id="template-label"
                value={values.label}
                maxLength={120}
                onChange={(event) => set('label', event.target.value)}
              />
              <FieldError>{errors.label}</FieldError>
            </div>

            <div className="sm:col-span-2">
              <Label htmlFor="template-description" required>
                Deskripsi
              </Label>
              <Textarea
                id="template-description"
                rows={2}
                value={values.description}
                maxLength={300}
                onChange={(event) => set('description', event.target.value)}
              />
              <FieldError>{errors.description}</FieldError>
            </div>

            {!isEdit ? (
              <>
                <div>
                  <Label htmlFor="template-category" required>
                    Kategori
                  </Label>
                  <Select
                    id="template-category"
                    value={values.category}
                    onChange={(event) => set('category', event.target.value as Category)}
                  >
                    <option value="GURU">Guru &amp; Staf</option>
                    <option value="MURID">Siswa / Murid</option>
                    <option value="UMUM">Umum / Eksternal</option>
                  </Select>
                </div>
                <div>
                  <Label htmlFor="template-signer" required>
                    Penandatangan
                  </Label>
                  <Select
                    id="template-signer"
                    value={values.signer}
                    onChange={(event) => set('signer', event.target.value as SignerType)}
                  >
                    <option value="KEPSEK">Kepala Sekolah</option>
                    <option value="PEMOHON">Pemohon</option>
                    <option value="WALI">Orang Tua / Wali</option>
                  </Select>
                </div>
                <div>
                  <Label htmlFor="template-person-mode" required>
                    Mode Personel
                  </Label>
                  <Select
                    id="template-person-mode"
                    value={values.personMode}
                    onChange={(event) => set('personMode', event.target.value as PersonMode)}
                  >
                    <option value="SINGLE">Satu personel</option>
                    <option value="MULTIPLE">Banyak personel</option>
                    <option value="NONE" disabled={values.category !== 'UMUM'}>
                      Tanpa personel
                    </option>
                  </Select>
                  <FieldHint>Kategori umum wajib tanpa personel.</FieldHint>
                </div>
                <div>
                  <Label htmlFor="template-max-people">Batas Personel</Label>
                  <Input
                    id="template-max-people"
                    type="number"
                    min={2}
                    max={100}
                    value={values.maxPeople}
                    disabled={values.personMode !== 'MULTIPLE'}
                    onChange={(event) => set('maxPeople', event.target.value)}
                  />
                  <FieldError>{errors.maxPeople}</FieldError>
                </div>
              </>
            ) : null}

            <div>
              <Label htmlFor="template-code" required>
                Kode Klasifikasi
              </Label>
              <Select
                id="template-code"
                value={values.defaultCode}
                onChange={(event) => set('defaultCode', event.target.value)}
              >
                <option value="">Pilih kode...</option>
                {codes.map((code) => (
                  <option key={code.kode} value={code.kode}>
                    {code.kode} - {code.keterangan}
                  </option>
                ))}
              </Select>
              <FieldError>{errors.defaultCode}</FieldError>
            </div>

            <div>
              <Label htmlFor="template-icon">Ikon</Label>
              <Input
                id="template-icon"
                value={values.icon}
                maxLength={40}
                placeholder="file-text"
                onChange={(event) => set('icon', event.target.value)}
              />
              <FieldHint>Nama ikon Lucide, mis. file-text.</FieldHint>
            </div>

            <div>
              <Label htmlFor="template-badge">Badge</Label>
              <Input
                id="template-badge"
                value={values.badge}
                maxLength={40}
                onChange={(event) => set('badge', event.target.value)}
              />
            </div>

            {isEdit ? (
              <label className="flex items-center gap-2 self-end rounded-lg border border-line bg-subtle px-3 py-2.5 text-[13px] font-semibold text-ink-secondary sm:col-span-2">
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-[#1d4ed8]"
                  checked={values.active}
                  onChange={(event) => set('active', event.target.checked)}
                />
                Template aktif dan dapat dipakai membuat surat
              </label>
            ) : (
              <div className="sm:col-span-2">
                <Label htmlFor="template-file" required>
                  Berkas Template DOCX
                </Label>
                <Input
                  id="template-file"
                  type="file"
                  accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                  onChange={(event) => setFile(event.target.files?.[0] ?? null)}
                />
                <FieldHint>
                  Maksimal {maxBytes / 1048576} MB. Placeholder wajib: nomor_surat, tanggal_surat.
                </FieldHint>
                <FieldError>{errors.file ?? errors.template_file}</FieldError>
              </div>
            )}
          </div>
        </DialogBody>
        <DialogFooter>
          <Button variant="secondary" onClick={() => onOpenChange(false)} disabled={saving}>
            Batal
          </Button>
          <Button onClick={() => void submit()} disabled={saving}>
            {saving ? (
              <Spinner />
            ) : isEdit ? (
              <Pencil className="h-4 w-4" />
            ) : (
              <Plus className="h-4 w-4" />
            )}
            {saving ? 'Menyimpan...' : isEdit ? 'Simpan Perubahan' : 'Buat Template'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function VersionUploadDialog({
  maxBytes,
  open,
  onOpenChange,
  template,
  onSaved,
}: {
  maxBytes: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  template: LetterTemplate | null;
  onSaved: () => void;
}) {
  const [file, setFile] = React.useState<File | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    setFile(null);
    setError(null);
  }, [open]);

  const submit = async () => {
    if (!template) return;
    if (!file) {
      setError('Pilih berkas DOCX terlebih dahulu.');
      return;
    }
    if (!/\.docx$/i.test(file.name)) {
      setError('Berkas harus berformat .docx');
      return;
    }
    if (file.size > maxBytes) {
      setError('Ukuran berkas maksimal ' + maxBytes / 1048576 + ' MB.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const form = new FormData();
      form.set('file', file);
      await request(`/letter-templates/${template.id}/versions`, { method: 'POST', body: form });
      toast.success('Versi template baru disimpan.');
      onSaved();
      onOpenChange(false);
    } catch (err) {
      setError(fieldErrors(err).template_file ?? errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Unggah Versi Baru</DialogTitle>
          <DialogDescription>
            {template ? `${template.label} · versi saat ini ${template.version ?? '-'}` : ''}. Surat
            lama tetap memakai versi template saat dibuat.
          </DialogDescription>
        </DialogHeader>
        <DialogBody className="space-y-3">
          <div>
            <Label htmlFor="version-file" required>
              Berkas DOCX
            </Label>
            <Input
              id="version-file"
              type="file"
              accept=".docx"
              onChange={(event) => setFile(event.target.files?.[0] ?? null)}
            />
            <FieldHint>Placeholder divalidasi ulang sebelum versi diaktifkan.</FieldHint>
            <FieldError>{error}</FieldError>
          </div>
        </DialogBody>
        <DialogFooter>
          <Button variant="secondary" onClick={() => onOpenChange(false)} disabled={saving}>
            Batal
          </Button>
          <Button onClick={() => void submit()} disabled={saving}>
            {saving ? <Spinner /> : <Upload className="h-4 w-4" />}
            {saving ? 'Mengunggah...' : 'Unggah Versi'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function TemplatesPage() {
  const queryClient = useQueryClient();
  const [q, setQ] = React.useState('');
  const [category, setCategory] = React.useState<'' | Category>('');
  const [editorOpen, setEditorOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<LetterTemplate | null>(null);
  const [versionFor, setVersionFor] = React.useState<LetterTemplate | null>(null);
  const [deactivateTarget, setDeactivateTarget] = React.useState<LetterTemplate | null>(null);
  const [deactivating, setDeactivating] = React.useState(false);
  const [downloading, setDownloading] = React.useState<string | null>(null);
  const [syncing, setSyncing] = React.useState(false);

  const [history, setHistory] = React.useState<LetterTemplate | null>(null);
  const versions = useQuery({
    queryKey: ['letter-templates', 'versions', history?.id],
    enabled: !!history,
    queryFn: () =>
      request<Array<{ id: string; version: number; originalFilename: string; createdAt: string }>>(
        '/letter-templates/' + history?.id + '/versions',
      ),
  });
  const templatesQuery = useQuery(adminTemplates);
  const [params, setParams] = useSearchParams();
  const requestedVersion = params.get('versi');
  const requestedTemplate = templatesQuery.data?.items.find((item) => item.id === requestedVersion);
  const clearShortcut = () => {
    if (params.has('baru') || params.has('versi')) setParams({}, { replace: true });
  };

  const codesQuery = useQuery({
    queryKey: ['archive-codes', 'options'],
    queryFn: () => request<ArchiveCodeOption[]>('/archive-codes/options'),
  });

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['letter-templates'] });
    void queryClient.invalidateQueries({ queryKey: ['letter-types'] });
    void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
  };

  const toggleActive = async (template: LetterTemplate) => {
    try {
      await request(`/letter-templates/${template.id}`, {
        method: 'PATCH',
        body: { active: !template.active },
      });
      toast.success(template.active ? 'Template dinonaktifkan.' : 'Template diaktifkan.');
      refresh();
    } catch (error) {
      toast.error('Status template gagal diubah.', { description: errorMessage(error) });
    }
  };

  const deactivate = async () => {
    if (!deactivateTarget) return;
    setDeactivating(true);
    try {
      await request(`/letter-templates/${deactivateTarget.id}`, { method: 'DELETE' });
      toast.success('Template dinonaktifkan.');
      setDeactivateTarget(null);
      refresh();
    } catch (error) {
      toast.error('Template gagal dinonaktifkan.', { description: errorMessage(error) });
    } finally {
      setDeactivating(false);
    }
  };

  const syncBuiltins = async () => {
    setSyncing(true);
    try {
      const result = await request<{ created: string[]; updated: string[]; skipped: string[] }>(
        '/letter-templates/sync-builtins',
        { method: 'POST' },
      );
      toast.success('Sinkronisasi template bawaan selesai.', {
        description: `${result.created.length} dibuat, ${result.updated.length} diperbarui, ${result.skipped.length} tidak berubah.`,
      });
      refresh();
    } catch (error) {
      toast.error('Sinkronisasi gagal.', { description: errorMessage(error) });
    } finally {
      setSyncing(false);
    }
  };

  const downloadVersion = async (template: LetterTemplate, kind: 'source' | 'compiled') => {
    if (!template.versionId) return;
    const key = `${template.id}-${kind}`;
    setDownloading(key);
    try {
      await downloadAndSave(
        `/letter-template-versions/${template.versionId}/download?kind=${kind}`,
        `${template.key}-${kind}.docx`,
      );
    } catch (error) {
      toast.error('Berkas template gagal diunduh.', { description: errorMessage(error) });
    } finally {
      setDownloading(null);
    }
  };

  const [page, setPage] = React.useState(1);
  const term = q.trim().toLowerCase();
  const items = (templatesQuery.data?.items ?? []).filter(
    (template) =>
      (!category || template.category === category) &&
      (!term ||
        template.label.toLowerCase().includes(term) ||
        template.key.toLowerCase().includes(term) ||
        template.description.toLowerCase().includes(term)),
  );

  const pages = Math.max(1, Math.ceil(items.length / 10));
  const currentPage = Math.min(page, pages);
  return (
    <div>
      <PageHeader
        eyebrow="Panel Administrator"
        title="Template Surat"
        description="Template aktif otomatis muncul di katalog saat layanan publik dibuka. Menonaktifkan template tidak mengubah arsip."
        actions={
          <>
            <Button variant="secondary" onClick={() => void syncBuiltins()} disabled={syncing}>
              {syncing ? <Spinner /> : <RefreshCw className="h-4 w-4" />}
              {syncing ? 'Menyinkronkan...' : 'Sinkronkan Bawaan'}
            </Button>
            <Button
              onClick={() => {
                setEditing(null);
                setEditorOpen(true);
              }}
            >
              <Plus className="h-4 w-4" /> Template Baru
            </Button>
          </>
        }
      />

      {requestedVersion && templatesQuery.isSuccess && !requestedTemplate && (
        <p role="alert" className="mb-4 text-sm text-crimson">
          Template tidak ditemukan. Pilih template lain dari daftar.
        </p>
      )}
      <Card className="mb-4 p-4">
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_220px]">
          <div>
            <Label htmlFor="template-search">Pencarian</Label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
              <Input
                id="template-search"
                value={q}
                onChange={(event) => {
                  setPage(1);
                  setQ(event.target.value);
                }}
                placeholder="Nama, key, atau deskripsi template..."
                className="pl-9"
                maxLength={80}
              />
            </div>
          </div>
          <div>
            <Label htmlFor="template-category-filter">Kategori</Label>
            <Select
              id="template-category-filter"
              value={category}
              onChange={(event) => {
                setPage(1);
                setCategory(event.target.value as '' | Category);
              }}
            >
              <option value="">Semua kategori</option>
              <option value="GURU">Guru &amp; Staf</option>
              <option value="MURID">Siswa / Murid</option>
              <option value="UMUM">Umum / Eksternal</option>
            </Select>
          </div>
        </div>
      </Card>

      <Card>
        {templatesQuery.isLoading ? (
          <div className="p-4">
            <LoadingBlock label="Memuat template..." />
          </div>
        ) : templatesQuery.isError ? (
          <div className="p-4">
            <ErrorBlock
              message="Template belum dapat dimuat."
              onRetry={() => void templatesQuery.refetch()}
            />
          </div>
        ) : items.length === 0 ? (
          <EmptyState
            title="Tidak ada template yang cocok"
            description="Ubah filter atau buat template kustom baru."
          />
        ) : (
          <TableWrapper>
            <Table>
              <THead>
                <TR>
                  <TH>Template</TH>
                  <TH>Kategori</TH>
                  <TH>Penandatangan</TH>
                  <TH>Versi</TH>
                  <TH>Status</TH>
                  <TH className="text-right">Aksi</TH>
                </TR>
              </THead>
              <TBody>
                {items.slice((currentPage - 1) * 10, currentPage * 10).map((template) => (
                  <TR key={template.id}>
                    <TD data-label="Template" className="max-w-[320px]">
                      <span className="flex flex-wrap items-center gap-1.5">
                        <strong className="text-sm text-ink">{template.label}</strong>
                        {template.isBuiltin ? (
                          <Badge variant="neutral">Bawaan</Badge>
                        ) : (
                          <Badge variant="violet">Kustom</Badge>
                        )}
                      </span>
                      <span className="mt-0.5 block font-mono text-[11px] text-ink-muted">
                        {template.key}
                      </span>
                      <span className="mt-0.5 line-clamp-2 block text-[12px] text-ink-muted">
                        {template.description}
                      </span>
                      <details className="mt-2 text-xs">
                        <summary className="cursor-pointer font-semibold text-brand">
                          Lihat isian ({template.fields.length})
                        </summary>
                        <ul className="mt-2 space-y-1 rounded-lg border border-line bg-subtle p-3">
                          {template.fields.map((field) => (
                            <li key={field.name}>
                              {field.label}
                              {field.required ? ' · wajib' : ''}
                            </li>
                          ))}
                        </ul>
                      </details>
                    </TD>
                    <TD data-label="Kategori">
                      <Badge
                        variant={
                          template.category === 'GURU'
                            ? 'brand'
                            : template.category === 'MURID'
                              ? 'violet'
                              : 'neutral'
                        }
                      >
                        {categoryLabel(template.category)}
                      </Badge>
                    </TD>
                    <TD data-label="Penandatangan" className="text-[12px]">
                      <span className="block font-medium text-ink-secondary">
                        {signerLabel(template.signer)}
                      </span>
                      <span className="block text-ink-muted">
                        {personModeLabel(template.personMode)}
                      </span>
                    </TD>
                    <TD data-label="Versi" className="text-[12px]">
                      <span className="block font-semibold tabular-nums text-ink">
                        v{template.version ?? '-'}
                      </span>
                      <Button size="sm" variant="ghost" onClick={() => setHistory(template)}>
                        Riwayat versi
                      </Button>
                      {template.versionCreatedAt ? (
                        <span className="block text-[11px] text-ink-muted">
                          {template.versionCreatedAt}
                        </span>
                      ) : null}
                      {template.versionId ? (
                        <div className="mt-1 flex gap-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => void downloadVersion(template, 'source')}
                            disabled={downloading === `${template.id}-source`}
                            title="Unduh berkas sumber"
                          >
                            <Download className="h-3.5 w-3.5" /> Sumber
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => void downloadVersion(template, 'compiled')}
                            disabled={downloading === `${template.id}-compiled`}
                            title="Unduh template terkompilasi"
                          >
                            <Download className="h-3.5 w-3.5" /> Kompilasi
                          </Button>
                        </div>
                      ) : null}
                    </TD>
                    <TD data-label="Status">
                      {template.active ? (
                        <Badge variant="success">Aktif</Badge>
                      ) : (
                        <Badge variant="warning">Nonaktif</Badge>
                      )}
                    </TD>
                    <TD data-label="Aksi">
                      <div className="flex flex-wrap items-center justify-end gap-1">
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => {
                            setEditing(template);
                            setEditorOpen(true);
                          }}
                        >
                          <Pencil className="h-3.5 w-3.5" /> Ubah
                        </Button>
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => setVersionFor(template)}
                        >
                          <FileUp className="h-3.5 w-3.5" /> Unggah Versi Baru
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() =>
                            template.active
                              ? setDeactivateTarget(template)
                              : void toggleActive(template)
                          }
                          title={template.active ? 'Nonaktifkan' : 'Aktifkan'}
                        >
                          {template.active ? (
                            <PowerOff className="h-3.5 w-3.5" />
                          ) : (
                            <Power className="h-3.5 w-3.5" />
                          )}
                          {template.active ? 'Nonaktifkan' : 'Aktifkan'}
                        </Button>
                      </div>
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </TableWrapper>
        )}
        {items.length > 0 && (
          <Pagination
            page={currentPage}
            pages={pages}
            perPage={10}
            total={items.length}
            label="template"
            onPageChange={setPage}
          />
        )}
      </Card>

      <Dialog
        open={!!history}
        onOpenChange={(open) => {
          if (!open) setHistory(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Riwayat versi</DialogTitle>
            <DialogDescription>{history?.label} · Waktu unggah dalam WIB</DialogDescription>
          </DialogHeader>
          <DialogBody>
            {versions.isLoading && <LoadingBlock />}
            {versions.isError && (
              <ErrorBlock
                message="Riwayat belum dapat dimuat."
                onRetry={() => void versions.refetch()}
              />
            )}
            {versions.data?.length === 0 && <p>Belum ada versi tersimpan.</p>}
            {history &&
              versions.data?.map((version) => (
                <div
                  className="flex flex-wrap items-center justify-between gap-3 border-b border-line py-3"
                  key={version.id}
                >
                  <div className="min-w-0">
                    <div className="mb-1 flex flex-wrap items-center gap-2">
                      <strong className="text-brand-dark">Versi {version.version}</strong>
                      {version.id === history.versionId && (
                        <Badge variant="success">Saat ini</Badge>
                      )}
                    </div>
                    <p className="break-all text-sm">{version.originalFilename}</p>
                    <p className="text-xs text-ink-muted">{version.createdAt}</p>
                  </div>
                  <Button
                    variant="secondary"
                    disabled={!!downloading}
                    onClick={() =>
                      void downloadVersion({ ...history, versionId: version.id }, 'source')
                    }
                  >
                    Unduh v{version.version}
                  </Button>
                </div>
              ))}
          </DialogBody>
        </DialogContent>
      </Dialog>
      <TemplateEditorDialog
        open={editorOpen || (params.get('baru') === '1' && !requestedVersion)}
        onOpenChange={(open) => {
          setEditorOpen(open);
          if (!open) {
            setEditing(null);
            clearShortcut();
          }
        }}
        template={editing}
        codes={codesQuery.data ?? []}
        maxBytes={templatesQuery.data?.maxTemplateBytes ?? 4194304}
        onSaved={refresh}
      />

      <VersionUploadDialog
        open={!!(versionFor || requestedTemplate)}
        onOpenChange={(open) => {
          if (!open) {
            setVersionFor(null);
            clearShortcut();
          }
        }}
        template={versionFor ?? requestedTemplate ?? null}
        maxBytes={templatesQuery.data?.maxTemplateBytes ?? 4194304}
        onSaved={refresh}
      />

      <ConfirmDialog
        open={!!deactivateTarget}
        onOpenChange={(open) => {
          if (!open) setDeactivateTarget(null);
        }}
        title="Nonaktifkan template?"
        description={
          <>
            Template <strong>{deactivateTarget?.label}</strong> tidak akan muncul pada pilihan
            pembuatan surat. Riwayat dan arsip lama tetap utuh.
          </>
        }
        confirmLabel="Nonaktifkan"
        destructive
        loading={deactivating}
        onConfirm={() => void deactivate()}
      />
    </div>
  );
}
